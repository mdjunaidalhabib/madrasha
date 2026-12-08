import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Ban, CalendarCheck2, GraduationCap, RefreshCw, UserCheck } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import DataExportPrintActions from "../../components/common/DataExportPrintActions";
import { useSessionScopeStore } from "../../store/sessionScopeStore";
import { onlineClassApi } from "../../services/onlineClassApi";
import { onlineClassText } from "./onlineClass.text";
import { addDaysKey, dhakaDateKey, formatKeyDate } from "./onlineClassFormat";
import type { FormOptions, ReportResponse } from "./onlineClass.types";
import { EmptyPanel, MetricTile, PageHeading, SelectField } from "./components/OnlineClassBits";
import { btn, field, panel } from "./components/ui";

type ReportTab = "byClass" | "byTeacher" | "byStudent";
type Quick = "last7" | "last30" | "thisMonth";

const rangeFor = (quick: Quick): { from: string; to: string } => {
  const today = dhakaDateKey();
  if (quick === "last7") return { from: addDaysKey(today, -6), to: today };
  if (quick === "thisMonth") return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: addDaysKey(today, -29), to: today };
};

function PercentBar({ value }: { value: number | null }) {
  const lang = useLang();
  if (value === null || value === undefined) return <span className="text-slate-400 dark:text-slate-500">—</span>;
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const bar = pct >= 75 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className="flex min-w-[140px] items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-11 text-end text-sm tabular-nums text-slate-700 dark:text-slate-300">{localizeDigits(pct, lang)}%</span>
    </div>
  );
}

export default function OnlineClassReportPage() {
  const t = useText(onlineClassText);
  const lang = useLang();
  const num = (n: number) => localizeDigits(n, lang);
  const initial = rangeFor("last30");

  const session = useSessionScopeStore((s) => s.selection);
  const [options, setOptions] = useState<FormOptions>({ classes: [], teachers: [] });
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [classId, setClassId] = useState("");
  const [tab, setTab] = useState<ReportTab>("byClass");
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requestId = useRef(0);

  const invalidRange = !!from && !!to && to < from;

  useEffect(() => {
    onlineClassApi
      .formOptions()
      .then(setOptions)
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!from || !to || invalidRange) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await onlineClassApi.report({ from, to, class_id: classId ? Number(classId) : undefined, session });
      if (id !== requestId.current) return;
      setReport(res);
      setError(false);
    } catch {
      if (id === requestId.current) setError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [from, to, classId, invalidRange, session]);

  useEffect(() => {
    void load();
  }, [load]);

  // Student breakdown only exists for a single class.
  useEffect(() => {
    if (!classId && tab === "byStudent") setTab("byClass");
  }, [classId, tab]);

  const totals = useMemo(() => {
    const byClass = report?.by_class ?? [];
    const held = byClass.reduce((sum, r) => sum + (r.held || 0), 0);
    const cancelled = byClass.reduce((sum, r) => sum + (r.cancelled || 0), 0);
    const weighted = byClass.filter((r) => r.avg_attendance !== null && r.held > 0);
    const weight = weighted.reduce((sum, r) => sum + r.held, 0);
    const avg = weight ? weighted.reduce((sum, r) => sum + (r.avg_attendance ?? 0) * r.held, 0) / weight : null;
    return { held, cancelled, avg, teachers: (report?.by_teacher ?? []).filter((r) => r.held > 0).length };
  }, [report]);

  const activeQuick = (Object.keys(t.report.quick) as Quick[]).find((q) => {
    const r = rangeFor(q);
    return r.from === from && r.to === to;
  });

  const pct = (v: number | null) => (v === null || v === undefined ? "—" : `${num(Math.round(v))}%`);
  const tabLabel = t.report.tabs[tab];

  const exportConfig = useMemo((): { columns: { header: string; key: string }[]; data: Record<string, string>[] } => {
    const c = t.report.col;
    if (tab === "byTeacher") {
      return {
        columns: [
          { header: c.teacher, key: "teacher" },
          { header: c.held, key: "held" },
          { header: c.avg, key: "avg" },
        ],
        data: (report?.by_teacher ?? []).map((r) => ({ teacher: r.teacher_name, held: num(r.held), avg: pct(r.avg_attendance) })),
      };
    }
    if (tab === "byStudent") {
      return {
        columns: [
          { header: c.roll, key: "roll" },
          { header: c.name, key: "name" },
          { header: c.attended, key: "attended" },
          { header: c.total, key: "total" },
          { header: c.percent, key: "percent" },
        ],
        data: (report?.by_student ?? []).map((r) => ({
          roll: r.roll ? localizeDigits(r.roll, lang) : "—",
          name: r.name,
          attended: num(r.attended),
          total: num(r.total),
          percent: pct(r.percent),
        })),
      };
    }
    return {
      columns: [
        { header: c.cls, key: "cls" },
        { header: c.section, key: "section" },
        { header: c.held, key: "held" },
        { header: c.cancelled, key: "cancelled" },
        { header: c.avg, key: "avg" },
      ],
      data: (report?.by_class ?? []).map((r) => ({
        cls: r.class_name,
        section: r.section_name || "—",
        held: num(r.held),
        cancelled: num(r.cancelled),
        avg: pct(r.avg_attendance),
      })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, report, lang, t]);

  const th = "px-4 py-3 text-start text-sm font-medium";
  const td = "px-4 py-3";

  const renderTable = () => {
    const c = t.report.col;
    if (tab === "byStudent" && !classId) {
      return <EmptyPanel icon={GraduationCap} title={t.report.byStudentHint} />;
    }
    const rows = tab === "byClass" ? report?.by_class ?? [] : tab === "byTeacher" ? report?.by_teacher ?? [] : report?.by_student ?? [];
    if (!rows.length) return <EmptyPanel icon={BarChart3} title={t.report.empty} />;

    if (tab === "byTeacher") {
      return (
        <table className="w-full min-w-[560px] border-collapse text-[15px]">
          <thead>
            <tr className="bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              <th className={th}>{c.teacher}</th>
              <th className={`${th} text-end`}>{c.held}</th>
              <th className={th}>{c.avg}</th>
            </tr>
          </thead>
          <tbody>
            {(report?.by_teacher ?? []).map((r) => (
              <tr key={r.teacher_id} className="border-t border-slate-100 dark:border-slate-800">
                <td className={`${td} font-medium text-slate-900 dark:text-slate-100`}>{r.teacher_name}</td>
                <td className={`${td} text-end tabular-nums`}>{num(r.held)}</td>
                <td className={td}>
                  <PercentBar value={r.avg_attendance} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (tab === "byStudent") {
      return (
        <table className="w-full min-w-[620px] border-collapse text-[15px]">
          <thead>
            <tr className="bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              <th className={`${th} w-20`}>{c.roll}</th>
              <th className={th}>{c.name}</th>
              <th className={`${th} text-end`}>{c.attended}</th>
              <th className={`${th} text-end`}>{c.total}</th>
              <th className={th}>{c.percent}</th>
            </tr>
          </thead>
          <tbody>
            {(report?.by_student ?? []).map((r) => (
              <tr key={r.student_id} className="border-t border-slate-100 dark:border-slate-800">
                <td className={`${td} tabular-nums text-slate-500 dark:text-slate-400`}>{r.roll ? localizeDigits(r.roll, lang) : "—"}</td>
                <td className={`${td} font-medium text-slate-900 dark:text-slate-100`}>{r.name}</td>
                <td className={`${td} text-end tabular-nums`}>{num(r.attended)}</td>
                <td className={`${td} text-end tabular-nums`}>{num(r.total)}</td>
                <td className={td}>
                  <PercentBar value={r.percent} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return (
      <table className="w-full min-w-[680px] border-collapse text-[15px]">
        <thead>
          <tr className="bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            <th className={th}>{c.cls}</th>
            <th className={th}>{c.section}</th>
            <th className={`${th} text-end`}>{c.held}</th>
            <th className={`${th} text-end`}>{c.cancelled}</th>
            <th className={th}>{c.avg}</th>
          </tr>
        </thead>
        <tbody>
          {(report?.by_class ?? []).map((r, i) => (
            <tr key={`${r.class_id}-${r.section_name ?? ""}-${i}`} className="border-t border-slate-100 dark:border-slate-800">
              <td className={`${td} font-medium text-slate-900 dark:text-slate-100`}>{r.class_name}</td>
              <td className={`${td} text-slate-600 dark:text-slate-300`}>{r.section_name || "—"}</td>
              <td className={`${td} text-end tabular-nums`}>{num(r.held)}</td>
              <td className={`${td} text-end tabular-nums ${r.cancelled ? "text-rose-600 dark:text-rose-400" : ""}`}>{num(r.cancelled)}</td>
              <td className={td}>
                <PercentBar value={r.avg_attendance} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading backTo="/online-classes" backLabel={t.detail.back} title={t.report.title} subtitle={t.report.subtitle} />

      <div className={`${panel} flex flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-end lg:justify-between`}>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
          <label className={field.label}>
            {t.report.from}
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={`${field.input} h-10 sm:w-44`} />
          </label>
          <label className={field.label}>
            {t.report.to}
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={invalidRange || undefined}
              className={`${field.input} h-10 sm:w-44 ${invalidRange ? field.invalid : ""}`}
            />
          </label>
          <div className="col-span-2 sm:w-52">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t.form.cls}</span>
            <SelectField small value={classId} onChange={setClassId} ariaLabel={t.form.cls}>
              <option value="">{t.list.allClasses}</option>
              {options.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </SelectField>
          </div>
        </div>
        <div className="flex gap-1 self-start rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80 lg:self-auto">
          {(Object.keys(t.report.quick) as Quick[]).map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={activeQuick === q}
              onClick={() => {
                const r = rangeFor(q);
                setFrom(r.from);
                setTo(r.to);
              }}
              className={`h-8 rounded-lg px-3 text-sm transition ${
                activeQuick === q ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200" : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {t.report.quick[q]}
            </button>
          ))}
        </div>
      </div>
      {invalidRange && <p className="-mt-2 text-sm text-rose-600 dark:text-rose-400">{t.report.invalidRange}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label={t.report.tiles.held} value={num(totals.held)} icon={CalendarCheck2} tone="teal" loading={loading && !report} />
        <MetricTile label={t.report.tiles.cancelled} value={num(totals.cancelled)} icon={Ban} tone={totals.cancelled ? "rose" : "slate"} loading={loading && !report} />
        <MetricTile label={t.report.tiles.avg} value={pct(totals.avg)} icon={UserCheck} tone="teal" loading={loading && !report} />
        <MetricTile label={t.report.tiles.teachers} value={num(totals.teachers)} icon={GraduationCap} tone="teal" loading={loading && !report} />
      </div>

      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 dark:border-slate-800 sm:p-4 md:flex-row md:items-center md:justify-between">
          <div role="tablist" className="inline-flex gap-1 self-start rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
            {(["byClass", "byTeacher", "byStudent"] as ReportTab[]).map((key) => {
              const disabled = key === "byStudent" && !classId;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  disabled={disabled}
                  title={disabled ? t.report.byStudentHint : undefined}
                  onClick={() => setTab(key)}
                  className={`h-9 whitespace-nowrap rounded-lg px-3.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    tab === key ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200" : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {t.report.tabs[key]}
                </button>
              );
            })}
          </div>
          {report && exportConfig.data.length > 0 && (
            <DataExportPrintActions
              title={t.report.exportTitle(tabLabel, formatKeyDate(from, lang, t, false), formatKeyDate(to, lang, t, false))}
              columns={exportConfig.columns}
              data={exportConfig.data}
              fileName={`online-class-report-${tab}-${from}-${to}`}
            />
          )}
        </div>
        {loading && !report ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : error ? (
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
                {t.common.retry}
              </button>
            }
          />
        ) : (
          <div className={`overflow-x-auto ${loading ? "opacity-60 transition-opacity" : ""}`}>{renderTable()}</div>
        )}
      </section>
    </div>
  );
}
