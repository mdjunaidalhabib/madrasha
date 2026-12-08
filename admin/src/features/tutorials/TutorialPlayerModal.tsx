import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, ListVideo, PlayCircle, X } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import {
  formatTutorialDuration,
  youtubeEmbedUrl,
  youtubeThumbnail,
  youtubeWatchUrl,
} from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import type { TutorialVideo } from "../../services/tutorialApi";
import { tutorialsText } from "./tutorials.text";
import { markTutorialWatched, useTutorialLocalizer, useWatchedTutorials } from "./useTutorialVideos";

type Props = {
  /** The playlist; `null`/empty = closed. */
  videos: TutorialVideo[] | null;
  currentId: number | null;
  onChange: (id: number) => void;
  onClose: () => void;
};

export default function TutorialPlayerModal({ videos, currentId, onChange, onClose }: Props) {
  const t = useText(tutorialsText);
  const lang = useLang();
  const localize = useTutorialLocalizer();
  const watched = useWatchedTutorials();
  const panelRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const list = videos ?? [];
  const index = list.findIndex((video) => video.id === currentId);
  const current = index >= 0 ? list[index] : undefined;
  const open = !!current;

  // Body scroll lock + focus in/out + Esc.
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (current) markTutorialWatched(current.id);
    activeItemRef.current?.scrollIntoView({ block: "nearest" });
  }, [current]);

  if (!current) return null;

  const { title, description } = localize(current);
  const hasPrev = index > 0;
  const hasNext = index < list.length - 1;
  const num = (n: number) => localizeDigits(n, lang);

  const navButton =
    "inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-sm font-medium text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-stretch justify-center p-0 sm:items-center sm:p-4 md:p-6">
      <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex max-h-full w-full max-w-6xl flex-col overflow-hidden bg-slate-900 text-slate-100 shadow-2xl outline-none ring-1 ring-white/10 sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white">
            <PlayCircle size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold sm:text-base">{title}</div>
            {list.length > 1 && (
              <div className="text-xs text-slate-400">{t.position(num(index + 1), num(list.length))}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            title={t.close}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* Player + details */}
          <div className="min-w-0 lg:flex-1 lg:overflow-y-auto">
            <div className="relative aspect-video w-full bg-black">
              <iframe
                key={current.youtube_id}
                src={youtubeEmbedUrl(current.youtube_id)}
                title={title}
                className="absolute inset-0 h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>

            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={navButton} disabled={!hasPrev} onClick={() => hasPrev && onChange(list[index - 1].id)}>
                  <ChevronLeft size={16} className="rtl:-scale-x-100" />
                  {t.previous}
                </button>
                <button type="button" className={navButton} disabled={!hasNext} onClick={() => hasNext && onChange(list[index + 1].id)}>
                  {t.next}
                  <ChevronRight size={16} className="rtl:-scale-x-100" />
                </button>
                <a
                  href={youtubeWatchUrl(current.youtube_id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ms-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-sm font-semibold text-white transition hover:bg-red-700"
                >
                  <ExternalLink size={15} />
                  {t.watchOnYoutube}
                </a>
              </div>
              <h2 className="text-lg font-bold leading-snug text-white">{title}</h2>
              {description && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{description}</p>
              )}
            </div>
          </div>

          {/* Playlist */}
          {list.length > 1 && (
            <aside className="border-t border-white/10 lg:flex lg:w-80 lg:shrink-0 lg:flex-col lg:border-s lg:border-t-0">
              <div className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-200">
                <ListVideo size={16} className="text-teal-400" />
                {t.playlist}
                <span className="ms-auto text-xs font-normal text-slate-400">{t.videosCount(num(list.length))}</span>
              </div>
              <div className="space-y-1 px-2 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {list.map((video, i) => {
                  const active = video.id === current.id;
                  const item = localize(video);
                  const duration = formatTutorialDuration(video.duration_sec);
                  return (
                    <button
                      key={video.id}
                      ref={active ? activeItemRef : undefined}
                      type="button"
                      onClick={() => onChange(video.id)}
                      aria-current={active ? "true" : undefined}
                      className={`flex w-full items-start gap-2.5 rounded-lg p-2 text-start transition ${
                        active ? "bg-teal-500/15 ring-1 ring-teal-400/40" : "hover:bg-white/5"
                      }`}
                    >
                      <span className="mt-1 w-5 shrink-0 text-center text-xs tabular-nums text-slate-500">{num(i + 1)}</span>
                      <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-slate-800">
                        <img src={youtubeThumbnail(video.youtube_id, "mq")} alt="" loading="lazy" className="h-full w-full object-cover" />
                        {duration && (
                          <span className="absolute bottom-1 end-1 rounded bg-black/80 px-1 text-[10px] font-semibold tabular-nums text-white">
                            {localizeDigits(duration, lang)}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`line-clamp-2 text-[13px] leading-snug ${active ? "font-semibold text-white" : "text-slate-200"}`}>
                          {item.title}
                        </span>
                        <span className="mt-1 flex items-center gap-1 text-[11px]">
                          {active ? (
                            <span className="text-teal-300">{t.nowPlaying}</span>
                          ) : watched.has(video.id) ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <CheckCircle2 size={12} />
                              {t.watched}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
