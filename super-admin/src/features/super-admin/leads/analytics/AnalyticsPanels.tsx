import type { ReactNode } from "react";
import { Clock3, Gauge, Handshake, PhoneCall, Presentation, Timer, TrendingUp, Users, type LucideIcon } from "lucide-react";
import type { Lang } from "@madrasha/shared-ui/src/i18n";
import { cardCls, fmtDec, fmtNum, fmtPct, lostReasonLabels, rate, type LeadAnalytics } from "./analytics.types";

/** Single-series bar fill (validated blue, light/dark steps). */
export const BAR_FILL = "bg-[#257de0] dark:bg-[#338ced]";

export function Panel({ title, subtitle, actions, children, className = "" }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`${cardCls} ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

/* ============================ KPI tiles ============================ */
type Kpi = { label: string; value: string; hint?: string; icon: LucideIcon };

export function KpiTiles({ data, lang }: { data: LeadAnalytics; lang: Lang }) {
  const bn = lang === "bn";
  const { funnel, speed } = data;
  const minutes = (m: number | null) =>
    m === null ? "—" : m >= 120 ? `${fmtDec(m / 60, lang)} ${bn ? "ঘণ্টা" : "h"}` : `${fmtDec(m, lang, m < 10 ? 1 : 0)} ${bn ? "মিনিট" : "min"}`;
  const tiles: Kpi[] = [
    { label: bn ? "মোট লিড" : "Total leads", value: fmtNum(funnel.total, lang), icon: Users },
    { label: bn ? "যোগাযোগ হার" : "Contact rate", value: fmtPct(rate(funnel.contacted, funnel.total), lang), hint: bn ? `${fmtNum(funnel.contacted, lang)} জনের সাথে যোগাযোগ` : `${fmtNum(funnel.contacted, lang)} contacted`, icon: PhoneCall },
    { label: bn ? "ডেমো" : "Demos", value: fmtNum(funnel.demo, lang), icon: Presentation },
    { label: bn ? "গ্রাহক" : "Customers", value: fmtNum(funnel.converted, lang), icon: Handshake },
    { label: bn ? "রূপান্তর হার" : "Conversion rate", value: fmtPct(rate(funnel.converted, funnel.total), lang), hint: bn ? "মোট লিডের তুলনায়" : "of all leads", icon: TrendingUp },
    { label: bn ? "গড় প্রথম সাড়া" : "Avg first response", value: minutes(speed.avgFirstResponseMinutes), hint: speed.medianFirstResponseMinutes === null ? undefined : `${bn ? "মিডিয়ান" : "Median"} ${minutes(speed.medianFirstResponseMinutes)}`, icon: Clock3 },
    { label: bn ? "৫ মিনিটে সাড়া" : "Answered in 5 min", value: fmtPct(speed.within5Min, lang), icon: Timer },
    { label: bn ? "গড় রূপান্তর সময়" : "Avg days to convert", value: speed.avgDaysToConvert === null ? "—" : `${fmtDec(speed.avgDaysToConvert, lang)} ${bn ? "দিন" : "days"}`, icon: Gauge },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map(({ label, value, hint, icon: Icon }) => (
        <div key={label} className={`${cardCls} p-4`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
            <Icon size={17} aria-hidden="true" className="shrink-0 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
          {hint && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
      ))}
    </div>
  );
}

/* ============================ Funnel ============================ */
export function FunnelPanel({ data, lang }: { data: LeadAnalytics; lang: Lang }) {
  const bn = lang === "bn";
  const { funnel } = data;
  const stages = [
    { label: bn ? "মোট লিড" : "Leads", value: funnel.total },
    { label: bn ? "যোগাযোগ হয়েছে" : "Contacted", value: funnel.contacted },
    { label: bn ? "ডেমো" : "Demo", value: funnel.demo },
    { label: bn ? "গ্রাহক" : "Converted", value: funnel.converted },
  ];
  return (
    <Panel
      title={bn ? "রূপান্তর ফানেল" : "Conversion funnel"}
      subtitle={bn ? `ধাপে ধাপে কত লিড এগিয়েছে · আগ্রহী নন ${fmtNum(funnel.lost, lang)}` : `How far leads got · lost ${fmtNum(funnel.lost, lang)}`}
    >
      <ol className="space-y-4">
        {stages.map((s, i) => {
          const share = rate(s.value, funnel.total);
          const prev = i > 0 ? stages[i - 1].value : 0;
          const drop = i > 0 && prev > 0 ? 1 - s.value / prev : null;
          return (
            <li key={s.label} title={`${s.label}: ${fmtNum(s.value, lang)} (${fmtPct(share, lang)})`}>
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">{s.label}</span>
                <span className="tabular-nums text-slate-900 dark:text-slate-100">
                  <strong className="font-semibold">{fmtNum(s.value, lang)}</strong>
                  <span className="ms-2 text-xs text-slate-500 dark:text-slate-400">{fmtPct(share, lang)}</span>
                  {drop !== null && drop > 0 && (
                    <span className="ms-2 text-xs text-slate-500 dark:text-slate-400">
                      ({bn ? "আগের ধাপ থেকে" : "from previous"} −{fmtPct(drop, lang)})
                    </span>
                  )}
                </span>
              </div>
              <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800">
                <div className={`h-3 rounded ${BAR_FILL}`} style={{ width: `${Math.max(share * 100, s.value > 0 ? 1 : 0)}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

/* ============================ Lost reasons ============================ */
export function LostReasonsPanel({ data, lang }: { data: LeadAnalytics; lang: Lang }) {
  const bn = lang === "bn";
  const rows = [...data.lostReasons].filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Panel title={bn ? "হারানোর কারণ" : "Lost reasons"} subtitle={bn ? `মোট ${fmtNum(total, lang)} টি লিড আগ্রহী নন` : `${fmtNum(total, lang)} lost leads`}>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{bn ? "এই সময়ে কোনো লিড হারায়নি।" : "No lost leads in this period."}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const label = r.reason ? lostReasonLabels[r.reason]?.[bn ? 0 : 1] ?? r.reason : bn ? "কারণ উল্লেখ নেই" : "No reason given";
            return (
              <li key={r.reason ?? "none"} className="grid grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate text-slate-700 dark:text-slate-200" title={label}>{label}</span>
                <div className="h-2.5 rounded bg-slate-100 dark:bg-slate-800">
                  <div className={`h-2.5 rounded ${BAR_FILL}`} style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
                <span className="w-20 text-end tabular-nums text-slate-900 dark:text-slate-100">
                  {fmtNum(r.count, lang)} <span className="text-xs text-slate-500 dark:text-slate-400">{fmtPct(rate(r.count, total), lang)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Conversion-rate cell: a thin bar + the number. */
export function RateBar({ value, lang }: { value: number; lang: Lang }) {
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="hidden h-1.5 w-16 rounded bg-slate-100 dark:bg-slate-800 sm:block" aria-hidden="true">
        <span className={`block h-1.5 rounded ${BAR_FILL}`} style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} />
      </span>
      <span className="w-12 text-end tabular-nums">{fmtPct(value, lang)}</span>
    </span>
  );
}
