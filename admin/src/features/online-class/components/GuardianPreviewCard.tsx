import { CalendarDays, EyeOff, Info, Smartphone, Video } from "lucide-react";
import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { onlineClassText } from "../onlineClass.text";
import { daysBetweenKeys, dhakaDateKey, formatClock, formatKeyDate } from "../onlineClassFormat";
import type { Platform } from "../onlineClass.types";
import { panel } from "./ui";

const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

/** Live mock of the guardian-portal class card, next to the create/edit form. */
export default function GuardianPreviewCard({
  bookName,
  className,
  teacherName,
  title,
  platform,
  mode,
  date,
  weekdays,
  startTime,
  duration,
  purdah,
  autoAttendance,
}: {
  bookName: string;
  className: string;
  teacherName: string;
  title: string;
  platform: Platform;
  mode: "ONCE" | "WEEKLY";
  date: string;
  weekdays: number[];
  startTime: string;
  duration: number;
  purdah: boolean;
  autoAttendance: boolean;
}) {
  const t = useText(onlineClassText);
  const lang = useLang();

  const onceLabel = () => {
    if (!date) return t.common.dash;
    const diff = daysBetweenKeys(dhakaDateKey(), date);
    if (diff === 0) return t.common.today;
    if (diff === 1) return t.common.tomorrow;
    return formatKeyDate(date, lang, t);
  };

  const dayChip =
    mode === "WEEKLY"
      ? weekdays.length
        ? WEEK_ORDER.filter((d) => weekdays.includes(d))
            .map((d) => t.common.weekdaysShort[d])
            .join(" · ")
        : t.form.pickDays
      : onceLabel();

  let timeRange = t.common.dash;
  const [h, m] = startTime.split(":").map(Number);
  if (!Number.isNaN(h) && !Number.isNaN(m) && startTime) {
    const endTotal = h * 60 + m + (duration || 0);
    const eh = Math.floor(endTotal / 60) % 24;
    const em = endTotal % 60;
    timeRange = `${formatClock(h, m, lang, t)} – ${formatClock(eh, em, lang, t)}`;
  }

  return (
    <div className="space-y-4">
      <div className={`${panel} p-4`}>
        <div className="mb-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Smartphone size={15} aria-hidden="true" />
          {t.form.previewTitle}
        </div>
        <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950">
          <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm dark:border-teal-900/60 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex max-w-[70%] items-center gap-1.5 truncate rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[13px] leading-6 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CalendarDays size={12} aria-hidden="true" />
                <span className="truncate">{dayChip}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[13px] text-cyan-700 dark:text-cyan-300">
                <Video size={13} aria-hidden="true" />
                {t.common.platform[platform]}
              </span>
            </div>
            <div className={`mt-3 text-lg font-semibold leading-snug ${bookName ? "text-slate-900 dark:text-slate-100" : "text-slate-300 dark:text-slate-600"}`}>
              {bookName || t.form.placeholderBook}
            </div>
            {title && <div className="text-sm text-slate-600 dark:text-slate-400">{title}</div>}
            <div className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {[teacherName, className].filter(Boolean).join(" · ") || t.common.dash}
            </div>
            <div className="mt-2 text-[15px] tabular-nums text-slate-700 dark:text-slate-300">{timeRange}</div>
            {purdah && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <EyeOff size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                {t.form.purdahPreview}
              </div>
            )}
            <div className="mt-3 rounded-xl bg-teal-700 py-2.5 text-center text-[15px] font-semibold text-white dark:bg-teal-600">{t.form.join}</div>
          </div>
        </div>
      </div>

      <div className={`${panel} p-4`}>
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300">
            <Info size={16} aria-hidden="true" />
          </span>
          <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <div className="mb-0.5 font-semibold text-teal-800 dark:text-teal-200">{t.form.joinOpensTitle}</div>
            {t.form.joinOpensBody} {autoAttendance && t.form.joinOpensAuto}
          </div>
        </div>
      </div>
    </div>
  );
}
