import { useMemo } from "react";
import { CalendarDays, Clock3 } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "./teacherPortal.text";
import { normalizeRoutine, timeRange, WEEK_ORDER } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";

export default function TeacherRoutinePage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const { data, loading, error, reload } = useTeacherQuery<unknown>("/teacher-portal/routine", undefined, true);
  const byDay = useMemo(() => normalizeRoutine(data), [data]);
  const today = new Date().getDay();
  const total = [...byDay.values()].reduce((sum, rows) => sum + rows.length, 0);

  return (
    <div className="space-y-6">
      <PageHeader title={t.routine} subtitle={t.routineSubtitle} />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading ? (
        <LoadingBlock />
      ) : !error && total === 0 ? (
        <EmptyState title={t.noRoutine} hint={t.noRoutineHint} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {WEEK_ORDER.map((day) => {
            const rows = byDay.get(day) || [];
            const isToday = day === today;
            return (
              <section
                key={day}
                aria-current={isToday ? "date" : undefined}
                className={`rounded-2xl border bg-white p-4 shadow-sm ${
                  isToday ? "border-emerald-400 ring-2 ring-emerald-200" : "border-slate-200"
                } ${rows.length === 0 ? "opacity-70" : ""}`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-bold text-slate-900">
                    <CalendarDays size={18} className={isToday ? "text-emerald-600" : "text-slate-400"} />
                    {t.weekdays[day]}
                    {isToday && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">{t.today}</span>
                    )}
                  </h2>
                  {rows.length > 0 && <span className="text-xs text-slate-500">{t.classCount(n(rows.length))}</span>}
                </div>
                {rows.length === 0 ? (
                  <p className="text-sm text-slate-400">{t.noClassThisDay}</p>
                ) : (
                  <ul className="space-y-2">
                    {rows.map((row, index) => (
                      <li key={row.id ?? index} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                        <span className="mt-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                          <Clock3 size={13} />
                          {n(timeRange(row.startTime, row.endTime) || String(row.period ?? ""))}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{row.bookName || row.subject}</p>
                          <p className="text-sm text-slate-500">{row.className}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
