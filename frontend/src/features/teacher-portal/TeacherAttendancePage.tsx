import { useState } from "react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import StatTile from "@madrasha/shared-ui/src/components/ui/StatTile";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { formatDate, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "./teacherPortal.text";
import { attendanceCount, currentMonth } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError } from "./TeacherUi";

type AttendanceRow = { id?: number; date: string; status: string; inTime?: string | null; outTime?: string | null };
type AttendanceData = { summary?: Record<string, any> | null; recent?: AttendanceRow[]; records?: AttendanceRow[] };

export default function TeacherAttendancePage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const [month, setMonth] = useState(currentMonth());
  const { data, loading, error, reload } = useTeacherQuery<AttendanceData>("/teacher-portal/attendance", { month }, true);
  const summary = data?.summary;
  const rows = data?.recent || data?.records || [];
  const present = attendanceCount(summary, "PRESENT");
  const late = attendanceCount(summary, "LATE");
  const absent = attendanceCount(summary, "ABSENT");
  const leave = attendanceCount(summary, "LEAVE");
  const recorded = present + late + absent + leave;
  const percentage =
    summary?.percentage ?? (recorded > 0 ? Math.round(((present + late) / recorded) * 100) : 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.attendance}
        subtitle={t.attendanceSubtitle}
        actions={
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium text-slate-600">{t.month}</span>
            <Input
              type="month"
              value={month}
              max={currentMonth()}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="w-44"
            />
          </label>
        }
      />
      {error && <LoadError onRetry={() => void reload()} />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 sm:gap-4">
        <StatTile label={t.attendanceStatus.PRESENT} value={present} tone="emerald" loading={loading} />
        <StatTile label={t.attendanceStatus.ABSENT} value={absent} tone="rose" loading={loading} />
        <StatTile label={t.attendanceStatus.LATE} value={late} tone="amber" loading={loading} />
        <StatTile label={t.attendanceStatus.LEAVE} value={leave} tone="indigo" loading={loading} />
        <StatTile label={t.attendanceRate} value={percentage} variant="percentage" tone="blue" loading={loading} />
      </div>
      <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="border-b px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">{t.recentRecords}</h2>
        </div>
        <ul className="divide-y">
          {!loading && rows.length === 0 && <li className="px-5 py-6 text-center text-slate-400">{t.noRecords}</li>}
          {rows.map((row, index) => (
            <li key={row.id ?? `${row.date}-${index}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="font-medium text-slate-800">
                {formatDate(row.date, lang, { weekday: "short", day: "numeric", month: "short" })}
              </span>
              <span className="flex items-center gap-3 text-slate-500">
                {row.inTime && <span>{t.inTime} {n(row.inTime)}</span>}
                {row.outTime && <span>{t.outTime} {n(row.outTime)}</span>}
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    row.status === "PRESENT"
                      ? "bg-emerald-50 text-emerald-700"
                      : row.status === "ABSENT"
                        ? "bg-rose-50 text-rose-700"
                        : row.status === "LATE"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {t.attendanceStatus[row.status] || row.status}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
