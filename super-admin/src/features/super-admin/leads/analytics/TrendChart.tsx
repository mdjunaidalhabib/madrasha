import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Table2, LineChart as LineIcon } from "lucide-react";
import { useThemeStore } from "@madrasha/shared-ui/src/store/themeStore";
import type { Lang } from "@madrasha/shared-ui/src/i18n";
import { Panel } from "./AnalyticsPanels";
import { fmtDay, fmtNum, fmtPct, rate, type LeadAnalytics } from "./analytics.types";

/** Categorical slots 1-2 of the validated palette, stepped per mode. */
const SERIES = {
  light: { leads: "#257de0", converted: "#f47230", grid: "#e2e8f0", axis: "#64748b", surface: "#ffffff" },
  dark: { leads: "#338ced", converted: "#e76624", grid: "#334155", axis: "#94a3b8", surface: "#0f172a" },
};

type Point = LeadAnalytics["trend"][number];

export default function TrendChart({ data, lang }: { data: LeadAnalytics; lang: Lang }) {
  const bn = lang === "bn";
  const [asTable, setAsTable] = useState(false);
  const isDark = useThemeStore((s) => s.theme) === "dark";
  const c = isDark ? SERIES.dark : SERIES.light;
  const rows = data.trend;
  const names = { leads: bn ? "লিড" : "Leads", converted: bn ? "গ্রাহক" : "Converted" };

  const toggle = (
    <button
      type="button"
      onClick={() => setAsTable((v) => !v)}
      aria-pressed={asTable}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      {asTable ? <LineIcon size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
      {asTable ? (bn ? "চার্ট দেখুন" : "Show chart") : bn ? "টেবিল দেখুন" : "Show table"}
    </button>
  );

  return (
    <Panel title={bn ? "সাপ্তাহিক ট্রেন্ড" : "Weekly trend"} subtitle={bn ? "প্রতি সপ্তাহে নতুন লিড ও গ্রাহক (সোমবার থেকে)" : "New leads and conversions per week (Monday start)"} actions={rows.length ? toggle : undefined}>
      {!rows.length ? (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{bn ? "এই সময়ে কোনো ডেটা নেই।" : "No data in this period."}</p>
      ) : asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{bn ? "সাপ্তাহিক ট্রেন্ড" : "Weekly trend"}</caption>
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="px-3 py-2 text-start font-medium">{bn ? "সপ্তাহ শুরু" : "Week of"}</th>
                <th scope="col" className="px-3 py-2 text-end font-medium">{names.leads}</th>
                <th scope="col" className="px-3 py-2 text-end font-medium">{names.converted}</th>
                <th scope="col" className="px-3 py-2 text-end font-medium">{bn ? "রূপান্তর হার" : "Conversion"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.weekStart} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{fmtDay(r.weekStart, lang, true)}</td>
                  <td className="px-3 py-2 text-end tabular-nums text-slate-900 dark:text-slate-100">{fmtNum(r.leads, lang)}</td>
                  <td className="px-3 py-2 text-end tabular-nums text-slate-900 dark:text-slate-100">{fmtNum(r.converted, lang)}</td>
                  <td className="px-3 py-2 text-end tabular-nums text-slate-900 dark:text-slate-100">{fmtPct(rate(r.converted, r.leads), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {/* Legend: identity never rides on colour alone. */}
          <ul className="mb-3 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
            {(["leads", "converted"] as const).map((k) => (
              <li key={k} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ background: c[k] }} />
                {names[k]}
              </li>
            ))}
          </ul>
          <div className="h-64" role="img" aria-label={bn ? "সাপ্তাহিক লিড ও গ্রাহকের লাইন চার্ট" : "Line chart of weekly leads and conversions"}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis
                  dataKey="weekStart"
                  tickFormatter={(v: string) => fmtDay(v, lang)}
                  stroke={c.axis}
                  tick={{ fontSize: 11, fill: c.axis }}
                  tickLine={false}
                  axisLine={{ stroke: c.grid }}
                  minTickGap={16}
                />
                <YAxis
                  stroke={c.axis}
                  tick={{ fontSize: 11, fill: c.axis }}
                  tickFormatter={(v: number) => fmtNum(v, lang)}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ stroke: c.axis, strokeWidth: 1, strokeDasharray: "3 3" }}
                  content={({ active, payload }) => {
                    const p = active && payload?.[0] ? (payload[0].payload as Point) : null;
                    if (!p) return null;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        <p className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                          {bn ? "সপ্তাহ শুরু" : "Week of"} {fmtDay(p.weekStart, lang, true)}
                        </p>
                        {(["leads", "converted"] as const).map((k) => (
                          <p key={k} className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: c[k] }} />
                            {names[k]}: <strong className="tabular-nums">{fmtNum(p[k], lang)}</strong>
                          </p>
                        ))}
                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                          {bn ? "রূপান্তর হার" : "Conversion"} {fmtPct(rate(p.converted, p.leads), lang)}
                        </p>
                      </div>
                    );
                  }}
                />
                {(["leads", "converted"] as const).map((k) => (
                  <Line
                    key={k}
                    type="monotone"
                    dataKey={k}
                    name={names[k]}
                    stroke={c[k]}
                    strokeWidth={2}
                    dot={rows.length <= 16 ? { r: 4, fill: c[k], stroke: c.surface, strokeWidth: 2 } : false}
                    activeDot={{ r: 5, fill: c[k], stroke: c.surface, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}
