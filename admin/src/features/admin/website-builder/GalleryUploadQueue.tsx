import { CheckCircle2, Clock3, Loader2, RotateCcw, X, XCircle } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { websiteText } from "./website.text";

export type GalleryUploadStatus = "pending" | "uploading" | "done" | "failed";

export type GalleryUploadItem = {
  key: string;
  file: File;
  name: string;
  /** Object URL of the picked file - revoked when the panel is closed. */
  preview: string;
  status: GalleryUploadStatus;
  error?: string;
};

type Props = {
  items: GalleryUploadItem[];
  running: boolean;
  onRetryFailed: () => void;
  onClose: () => void;
};

const STATUS_RING: Record<GalleryUploadStatus, string> = {
  pending: "border-slate-200 dark:border-slate-700",
  uploading: "border-blue-500 ring-2 ring-blue-200 dark:ring-blue-900",
  done: "border-emerald-400 dark:border-emerald-600",
  failed: "border-rose-400 dark:border-rose-600",
};

/** Live bulk-upload panel for the website gallery: overall "x / y" with a
 * progress bar, done / remaining / failed counts, and one thumbnail per
 * picked photo showing exactly which one is uploading, which are done and
 * which failed (with the server's reason on hover / under the name). */
export default function GalleryUploadQueue({ items, running, onRetryFailed, onClose }: Props) {
  const t = useText(websiteText);
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);

  const total = items.length;
  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "failed").length;
  const finished = done + failed;
  const remaining = total - finished;
  const current = items.find((item) => item.status === "uploading");
  const percent = total ? Math.round((finished / total) * 100) : 0;

  return (
    <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold text-slate-800 dark:text-slate-100">
            {running ? t.queueUploading(n(Math.min(finished + 1, total)), n(total)) : t.queueFinished(n(done), n(total))}
          </p>
          <p className="mt-0.5 truncate text-sm text-slate-500 dark:text-slate-400">
            {running && current ? t.queueCurrent(current.name) : failed ? t.queueFailedHint : t.queueAllDone}
          </p>
        </div>
        {!running && (
          <div className="flex shrink-0 items-center gap-2">
            {failed > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-rose-700"
              >
                <RotateCcw size={14} /> {t.queueRetry(n(failed))}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.queueClose}
              title={t.queueClose}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${failed && !running ? "bg-amber-500" : "bg-blue-600"}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 size={14} /> {t.queueDone}: {n(done)}</span>
        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400"><Clock3 size={14} /> {t.queueRemaining}: {n(remaining)}</span>
        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400"><XCircle size={14} /> {t.queueFailed}: {n(failed)}</span>
        <span className="ms-auto font-semibold text-slate-700 dark:text-slate-300">{n(percent)}%</span>
      </div>

      <ul className="mt-3 grid max-h-72 grid-cols-4 gap-2 overflow-y-auto pe-1 sm:grid-cols-6 lg:grid-cols-8">
        {items.map((item, index) => (
          <li key={item.key} className="min-w-0" title={item.error ? `${item.name}\n${item.error}` : item.name}>
            <div className={`relative aspect-square overflow-hidden rounded-lg border-2 bg-slate-100 dark:bg-slate-800 ${STATUS_RING[item.status]}`}>
              <img src={item.preview} alt="" className={`h-full w-full object-cover ${item.status === "pending" ? "opacity-50" : ""}`} />
              <span className="absolute start-1 top-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{n(index + 1)}</span>
              <span className="absolute inset-0 flex items-center justify-center">
                {item.status === "uploading" && <span className="rounded-full bg-white/90 p-1 dark:bg-slate-900/90"><Loader2 size={18} className="animate-spin text-blue-600" /></span>}
                {item.status === "done" && <span className="absolute end-1 top-1 rounded-full bg-white"><CheckCircle2 size={16} className="text-emerald-600" /></span>}
                {item.status === "failed" && <span className="rounded-full bg-white/90 p-1 dark:bg-slate-900/90"><XCircle size={18} className="text-rose-600" /></span>}
              </span>
            </div>
            <p className={`mt-1 truncate text-[11px] ${item.status === "failed" ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}`}>
              {item.status === "failed" && item.error ? item.error : item.name}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
