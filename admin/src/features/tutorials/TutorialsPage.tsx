import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GraduationCap, PlayCircle, SearchX, Video } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { TUTORIAL_MODULE_KEYS, tutorialCatalogText } from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import SearchInput from "../../components/common/SearchInput";
import type { TutorialVideo } from "../../services/tutorialApi";
import TutorialCard from "./TutorialCard";
import TutorialPlayerModal from "./TutorialPlayerModal";
import { tutorialsText } from "./tutorials.text";
import { useTutorialLocalizer, useTutorialVideos, useWatchedTutorials } from "./useTutorialVideos";

const ALL = "all";
const MODULE_ORDER = new Map<string, number>(TUTORIAL_MODULE_KEYS.map((key, i) => [key, i]));
const moduleRank = (key: string) => MODULE_ORDER.get(key) ?? MODULE_ORDER.size;

const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

export default function TutorialsPage() {
  const t = useText(tutorialsText);
  const catalog = useText(tutorialCatalogText);
  const lang = useLang();
  const num = (n: number) => localizeDigits(n, lang);
  const localize = useTutorialLocalizer();
  const watched = useWatchedTutorials();
  const { videos, loading } = useTutorialVideos();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState("");
  const [module, setModule] = useState<string>(ALL);
  const [playlist, setPlaylist] = useState<TutorialVideo[] | null>(null);

  const moduleLabel = useCallback(
    (key: string) => (catalog.modules as Record<string, string>)[key] || key,
    [catalog],
  );

  // Catalog order first, then the super admin's own order inside each module.
  const ordered = useMemo(
    () => [...videos].sort((a, b) => moduleRank(a.module) - moduleRank(b.module)),
    [videos],
  );

  const moduleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const video of ordered) counts.set(video.module, (counts.get(video.module) ?? 0) + 1);
    return [...counts.entries()];
  }, [ordered]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ordered.filter((video) => {
      if (module !== ALL && video.module !== module) return false;
      if (!q) return true;
      const text = [
        video.title,
        video.title_en,
        video.description,
        video.description_en,
        moduleLabel(video.module),
        ...video.page_keys.map((key) => catalog.pages[key] || ""),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [ordered, module, query, moduleLabel, catalog]);

  const grouped = module === ALL && !query.trim();
  const sections = useMemo(() => {
    if (!grouped) return [];
    const map = new Map<string, TutorialVideo[]>();
    for (const video of filtered) {
      const list = map.get(video.module);
      if (list) list.push(video);
      else map.set(video.module, [video]);
    }
    return [...map.entries()];
  }, [filtered, grouped]);

  // Deep link: ?v=<id> opens that video (with its module as the playlist).
  const requestedId = Number(searchParams.get("v")) || null;
  const deepLinkVideo = requestedId ? ordered.find((video) => video.id === requestedId) : undefined;
  const activePlaylist =
    playlist ?? (deepLinkVideo ? ordered.filter((video) => video.module === deepLinkVideo.module) : null);
  const currentId = deepLinkVideo ? deepLinkVideo.id : null;

  const setVideoParam = (id: number | null) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("v", String(id));
        else next.delete("v");
        return next;
      },
      // Opening pushes (browser Back closes the player); switching/closing replaces.
      { replace: !!searchParams.get("v") },
    );
  };

  const openVideo = (list: TutorialVideo[], id: number) => {
    setPlaylist(list);
    setVideoParam(id);
  };

  const closePlayer = () => {
    setPlaylist(null);
    setVideoParam(null);
  };

  const watchedCount = videos.filter((video) => watched.has(video.id)).length;
  const progress = videos.length ? Math.round((watchedCount / videos.length) * 100) : 0;

  const chipClass = (active: boolean) =>
    `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition ${
      active
        ? "border-teal-600 bg-teal-600 text-white shadow-sm shadow-teal-700/20"
        : "border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-teal-700 dark:hover:text-teal-300"
    }`;
  const countClass = (active: boolean) =>
    `rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
    }`;

  const renderCards = (list: TutorialVideo[]) => (
    <div className={GRID}>
      {list.map((video) => (
        <TutorialCard key={video.id} video={video} watched={watched.has(video.id)} onPlay={() => openVideo(list, video.id)} />
      ))}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-teal-600 via-teal-700 to-indigo-800 p-5 text-white shadow-lg shadow-teal-900/10 sm:p-7">
        <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 end-1/3 h-48 w-48 rounded-full bg-indigo-400/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
              <GraduationCap size={30} />
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{t.title}</h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-teal-50/90 sm:text-base">{t.subtitle}</p>
            </div>
          </div>
          {!loading && videos.length > 0 && (
            <div className="w-full shrink-0 rounded-xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur md:w-72">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Video size={16} />
                {t.totalVideos(num(videos.length))}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-emerald-300 transition-all duration-500" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-2 text-xs text-teal-50/90">{t.watchedProgress(num(watchedCount), num(videos.length))}</div>
            </div>
          )}
        </div>
      </section>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-11 w-full max-w-md rounded-md" />
          <div className="flex gap-2">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-24 rounded-full" />
            ))}
          </div>
          <div className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <Skeleton className="aspect-video w-full rounded-none" />
                <div className="space-y-2 p-3.5">
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : videos.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-300">
            <PlayCircle size={32} />
          </span>
          <h2 className="mt-4 text-lg font-bold text-slate-800 dark:text-slate-100">{t.emptyTitle}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.emptyBody}</p>
        </div>
      ) : (
        <>
          {/* Toolbar */}
          <div className="space-y-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              size="lg"
              placeholder={t.searchPlaceholder}
              className="w-full max-w-md"
            />
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              <button type="button" className={chipClass(module === ALL)} onClick={() => setModule(ALL)}>
                {t.all}
                <span className={countClass(module === ALL)}>{num(videos.length)}</span>
              </button>
              {moduleCounts.map(([key, count]) => (
                <button key={key} type="button" className={chipClass(module === key)} onClick={() => setModule(key)}>
                  {moduleLabel(key)}
                  <span className={countClass(module === key)}>{num(count)}</span>
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
              <SearchX size={36} className="text-slate-400" />
              <h2 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-100">{t.noResultsTitle}</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.noResultsBody}</p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setModule(ALL);
                }}
                className="mt-4 h-9 rounded-lg border border-teal-300 px-4 text-sm font-medium text-teal-700 transition hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950"
              >
                {t.clearFilters}
              </button>
            </div>
          ) : grouped ? (
            <div className="space-y-8">
              {sections.map(([key, list]) => (
                <section key={key} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="h-6 w-1.5 rounded-full bg-gradient-to-b from-teal-500 to-indigo-500" />
                    <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">{moduleLabel(key)}</h2>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {t.videosCount(num(list.length))}
                    </span>
                    <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  </div>
                  {renderCards(list)}
                </section>
              ))}
            </div>
          ) : (
            renderCards(filtered)
          )}
        </>
      )}

      <TutorialPlayerModal
        videos={activePlaylist}
        currentId={currentId}
        onChange={(id) => setVideoParam(id)}
        onClose={closePlayer}
      />
    </div>
  );
}
