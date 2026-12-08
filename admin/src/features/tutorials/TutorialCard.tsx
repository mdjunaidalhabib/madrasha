import { CheckCircle2, Play } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import {
  formatTutorialDuration,
  tutorialCatalogText,
  youtubeThumbnail,
} from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import type { TutorialVideo } from "../../services/tutorialApi";
import { tutorialsText } from "./tutorials.text";
import { isNewTutorial, useTutorialLocalizer } from "./useTutorialVideos";

type Props = {
  video: TutorialVideo;
  watched: boolean;
  onPlay: () => void;
};

const MAX_PAGE_CHIPS = 3;

export default function TutorialCard({ video, watched, onPlay }: Props) {
  const t = useText(tutorialsText);
  const catalog = useText(tutorialCatalogText);
  const lang = useLang();
  const localize = useTutorialLocalizer();
  const { title, description } = localize(video);
  const duration = formatTutorialDuration(video.duration_sec);
  const pageLabels = video.page_keys.map((key) => catalog.pages[key]).filter(Boolean);

  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-start shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg hover:shadow-teal-900/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-700"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
        <img
          src={youtubeThumbnail(video.youtube_id)}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/0 to-black/0 opacity-80 transition group-hover:opacity-100" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-teal-700 shadow-lg ring-4 ring-white/30 transition duration-200 group-hover:scale-110 group-hover:bg-teal-600 group-hover:text-white">
            <Play size={24} className="ms-1 fill-current" />
          </span>
        </span>
        <div className="absolute start-2 top-2 flex gap-1.5">
          {isNewTutorial(video) && (
            <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950 shadow">{t.newBadge}</span>
          )}
          {watched && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
              <CheckCircle2 size={12} />
              {t.watched}
            </span>
          )}
        </div>
        {duration && (
          <span className="absolute bottom-2 end-2 rounded-md bg-black/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
            {localizeDigits(duration, lang)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-800 group-hover:text-teal-700 dark:text-slate-100 dark:group-hover:text-teal-300">
          {title}
        </h3>
        {description && (
          <p className="line-clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
        )}
        {pageLabels.length > 0 && (
          <div className="mt-auto flex flex-wrap gap-1 pt-1.5">
            {pageLabels.slice(0, MAX_PAGE_CHIPS).map((label) => (
              <span
                key={label}
                className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300"
              >
                {label}
              </span>
            ))}
            {pageLabels.length > MAX_PAGE_CHIPS && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                +{localizeDigits(pageLabels.length - MAX_PAGE_CHIPS, lang)}
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
}
