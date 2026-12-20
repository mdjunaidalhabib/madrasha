import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, RefreshCw } from "lucide-react";
import ErrorState from "@madrasha/shared-ui/src/components/ui/ErrorState";
import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import SaPageHeader from "../../../../components/ui/SaPageHeader";
import adminApi from "../../../../services/adminApi";
import { FunnelPanel, KpiTiles, LostReasonsPanel, Panel, RateBar } from "./AnalyticsPanels";
import SortableTable, { type Column } from "./SortableTable";
import TrendChart from "./TrendChart";
import {
  addDays, cardCls, dhakaToday, fmtDay, fmtNum, isYmd, LEAD_SOURCE_KEYS, rate, sourceLabel,
  type BreakdownRow, type LeadAnalytics,
} from "./analytics.types";

type Preset = "7" | "30" | "90" | "month" | "custom";
const PRESETS: Preset[] = ["7", "30", "90", "month", "custom"];

/** from/to (Asia/Dhaka days) for a preset; custom keeps the given days. */
function resolveRange(preset: Preset, from: string | null, to: string | null) {
  const today = dhakaToday();
  if (preset === "custom" && isYmd(from) && isYmd(to)) return from <= to ? { from, to } : { from: to, to: from };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  const days = preset === "7" ? 7 : preset === "90" ? 90 : 30;
  return { from: addDays(today, -(days - 1)), to: today };
}

type Assignee = LeadAnalytics["byAssignee"][number];

/**
 * Lead analytics: funnel, response speed, source/campaign performance, lost
 * reasons, per-assignee results and the weekly trend for a date range.
 */
export default function LeadAnalyticsPage() {
  const lang = useLang();
  const bn = lang === "bn";
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const presetParam = params.get("range") as Preset | null;
  const preset: Preset = presetParam && PRESETS.includes(presetParam) ? presetParam : "30";
  const range = useMemo(() => resolveRange(preset, params.get("from"), params.get("to")), [preset, params]);
  // Custom inputs are drafts until both days are valid.
  const [draft, setDraft] = useState(range);
  useEffect(() => setDraft(range), [range]);

  const [data, setData] = useState<LeadAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    adminApi
      .get("/super/leads/analytics", { params: { from: range.from, to: range.to }, signal: controller.signal })
      .then((res) => setData(res.data?.data ?? null))
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [range.from, range.to, retry]);

  const setPreset = (p: Preset) => {
    const next = new URLSearchParams(params);
    next.set("range", p);
    if (p === "custom") {
      next.set("from", range.from);
      next.set("to", range.to);
    } else {
      next.delete("from");
      next.delete("to");
    }
    setParams(next, { replace: true });
  };
  const applyCustom = (from: string, to: string) => {
    setDraft({ from, to });
    if (!isYmd(from) || !isYmd(to)) return;
    const next = new URLSearchParams(params);
    next.set("range", "custom");
    next.set("from", from);
    next.set("to", to);
    setParams(next, { replace: true });
  };

  const presetLabel: Record<Preset, string> = bn
    ? { "7": "৭ দিন", "30": "৩০ দিন", "90": "৯০ দিন", month: "এই মাস", custom: "কাস্টম" }
    : { "7": "7 days", "30": "30 days", "90": "90 days", month: "This month", custom: "Custom" };

  /* ---------- table columns ---------- */
  const countCols = useCallback(
    <T extends { leads: number; contacted: number; converted: number; demo?: number }>(withDemo: boolean): Column<T>[] => [
      { key: "leads", label: bn ? "লিড" : "Leads", align: "end", sortValue: (r) => r.leads, render: (r) => fmtNum(r.leads, lang) },
      { key: "contacted", label: bn ? "যোগাযোগ" : "Contacted", align: "end", sortValue: (r) => r.contacted, render: (r) => fmtNum(r.contacted, lang) },
      ...(withDemo
        ? [{ key: "demo", label: bn ? "ডেমো" : "Demo", align: "end" as const, sortValue: (r: T) => r.demo ?? 0, render: (r: T) => fmtNum(r.demo ?? 0, lang) }]
        : []),
      { key: "converted", label: bn ? "গ্রাহক" : "Converted", align: "end", sortValue: (r) => r.converted, render: (r) => fmtNum(r.converted, lang) },
      {
        key: "rate",
        label: bn ? "রূপান্তর হার" : "Conversion",
        align: "end",
        sortValue: (r) => rate(r.converted, r.leads),
        render: (r) => <RateBar value={rate(r.converted, r.leads)} lang={lang} />,
      },
    ],
    [bn, lang],
  );

  const sourceCols = useMemo<Column<BreakdownRow>[]>(
    () => [
      { key: "key", label: bn ? "সোর্স" : "Source", sortValue: (r) => r.key, render: (r) => <span className="font-medium">{sourceLabel(r.key, lang)}</span> },
      ...countCols<BreakdownRow>(true),
    ],
    [bn, lang, countCols],
  );
  const campaignCols = useMemo<Column<BreakdownRow>[]>(
    () => [
      {
        key: "key",
        label: bn ? "ক্যাম্পেইন" : "Campaign",
        sortValue: (r) => r.key,
        render: (r) => (
          <span className="block max-w-[16rem] truncate font-medium" title={r.key}>
            {r.key === "—" ? <span className="text-slate-400">{bn ? "ক্যাম্পেইন নেই" : "No campaign"}</span> : r.key}
          </span>
        ),
      },
      { key: "source", label: bn ? "সোর্স" : "Source", sortValue: (r) => r.source ?? "", render: (r) => <span className="text-slate-500 dark:text-slate-400">{r.source ? sourceLabel(r.source, lang) : "—"}</span> },
      ...countCols<BreakdownRow>(true),
    ],
    [bn, lang, countCols],
  );
  const assigneeCols = useMemo<Column<Assignee>[]>(
    () => [
      {
        key: "name",
        label: bn ? "দায়িত্বপ্রাপ্ত" : "Assignee",
        sortValue: (r) => r.name ?? "",
        render: (r) => (r.id === null ? <span className="italic text-slate-500 dark:text-slate-400">{bn ? "অনির্ধারিত" : "Unassigned"}</span> : <span className="font-medium">{r.name || `#${r.id}`}</span>),
      },
      ...countCols<Assignee>(false),
    ],
    [bn, lang, countCols],
  );

  const openSource = (r: BreakdownRow) => {
    const key = r.key.toLowerCase();
    navigate(LEAD_SOURCE_KEYS.includes(key) ? `/leads?source=${key.toUpperCase()}` : `/leads?search=${encodeURIComponent(r.key)}`);
  };
  const openCampaign = (r: BreakdownRow) => navigate(`/leads?search=${encodeURIComponent(r.key)}`);
  const openAssignee = (r: Assignee) => navigate(`/leads?assigned=${r.id === null ? "none" : r.id}`);

  const rangeText = `${fmtDay(range.from, lang, true)} – ${fmtDay(range.to, lang, true)}`;
  const empty = !!data && data.funnel.total === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <SaPageHeader
        className="!mb-0"
        icon={BarChart3}
        title={bn ? "লিড অ্যানালিটিক্স" : "Lead analytics"}
        subtitle={bn ? "কোন সোর্স ও ক্যাম্পেইন থেকে গ্রাহক আসছে, কত দ্রুত সাড়া দেওয়া হচ্ছে এবং কোথায় লিড হারাচ্ছে" : "Which sources and campaigns bring customers, how fast leads are answered and where they drop"}
        actions={
          <>
            <button
              type="button"
              onClick={() => setRetry((v) => v + 1)}
              disabled={loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? "animate-spin" : ""} />
              {bn ? "আপডেট" : "Refresh"}
            </button>
            <Link
              to="/leads"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
              {bn ? "লিড তালিকা" : "Lead list"}
            </Link>
          </>
        }
      >
        {/* Filters: one row above every chart. */}
        <div className="flex flex-wrap items-center gap-3">
          <div role="radiogroup" aria-label={bn ? "সময়সীমা" : "Date range"} className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
            {PRESETS.map((p) => {
              const active = p === preset;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPreset(p)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    active
                      ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-white dark:ring-slate-700"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {presetLabel[p]}
                </button>
              );
            })}
          </div>
          {preset === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                {bn ? "থেকে" : "From"}
                <input
                  type="date"
                  value={draft.from}
                  max={draft.to || undefined}
                  onChange={(e) => applyCustom(e.target.value, draft.to)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                {bn ? "পর্যন্ত" : "To"}
                <input
                  type="date"
                  value={draft.to}
                  min={draft.from || undefined}
                  max={dhakaToday()}
                  onChange={(e) => applyCustom(draft.from, e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </label>
            </div>
          )}
          <span className="text-xs text-slate-500 dark:text-slate-400 sm:ms-auto">{rangeText}</span>
        </div>
      </SaPageHeader>

      {error ? (
        <ErrorState
          title={bn ? "অ্যানালিটিক্স লোড করা যায়নি" : "Could not load analytics"}
          message={bn ? "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।" : "Check your connection and try again."}
          onRetry={() => setRetry((v) => v + 1)}
          retryText={bn ? "আবার চেষ্টা" : "Retry"}
        />
      ) : loading && !data ? (
        <AnalyticsSkeleton />
      ) : !data || empty ? (
        <div className={`${cardCls} px-6 py-14 text-center`}>
          <BarChart3 size={32} aria-hidden="true" className="mx-auto text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">{bn ? "এই সময়ে কোনো লিড আসেনি" : "No leads in this period"}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{bn ? "অন্য সময়সীমা বেছে নিন বা ডেমো পেজের লিংক শেয়ার করুন।" : "Pick another range or share your demo page."}</p>
          {preset !== "90" && (
            <button type="button" onClick={() => setPreset("90")} className="mt-4 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-300">
              {bn ? "৯০ দিনের ডেটা দেখুন" : "View the last 90 days"}
            </button>
          )}
        </div>
      ) : (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <KpiTiles data={data} lang={lang} />
          <div className="grid gap-5 lg:grid-cols-2">
            <FunnelPanel data={data} lang={lang} />
            <TrendChart data={data} lang={lang} />
          </div>
          <Panel title={bn ? "সোর্স অনুযায়ী" : "By source"} subtitle={bn ? "সারিতে ক্লিক করলে সেই সোর্সের লিড দেখাবে" : "Click a row to see its leads"} className="[&>div:last-child]:p-0">
            <SortableTable
              caption={bn ? "সোর্স অনুযায়ী লিড" : "Leads by source"}
              rows={data.bySource}
              columns={sourceCols}
              rowKey={(r) => r.key}
              defaultSort={{ key: "leads", dir: "desc" }}
              onRowClick={openSource}
              rowLabel={(r) => (bn ? `${sourceLabel(r.key, lang)} সোর্সের লিড দেখুন` : `View ${sourceLabel(r.key, lang)} leads`)}
              empty={bn ? "কোনো সোর্সের ডেটা নেই।" : "No source data."}
            />
          </Panel>
          <Panel title={bn ? "ক্যাম্পেইন অনুযায়ী" : "By campaign"} subtitle={bn ? "শীর্ষ ৩০টি ক্যাম্পেইন · সারিতে ক্লিক করলে সেই ক্যাম্পেইনের লিড দেখাবে" : "Top 30 campaigns · click a row to see its leads"} className="[&>div:last-child]:p-0">
            <SortableTable
              caption={bn ? "ক্যাম্পেইন অনুযায়ী লিড" : "Leads by campaign"}
              rows={data.byCampaign}
              columns={campaignCols}
              rowKey={(r, i) => `${r.key}-${r.source ?? ""}-${i}`}
              defaultSort={{ key: "leads", dir: "desc" }}
              onRowClick={openCampaign}
              isRowClickable={(r) => r.key !== "—"}
              rowLabel={(r) => (bn ? `${r.key} ক্যাম্পেইনের লিড দেখুন` : `View ${r.key} leads`)}
              empty={bn ? "এখনও কোনো UTM ক্যাম্পেইন নেই।" : "No UTM campaigns yet."}
            />
          </Panel>
          <div className="grid gap-5 lg:grid-cols-2">
            <LostReasonsPanel data={data} lang={lang} />
            <Panel title={bn ? "দায়িত্বপ্রাপ্ত অনুযায়ী" : "By assignee"} subtitle={bn ? "কে কত লিড সামলাচ্ছেন ও রূপান্তর করছেন" : "Who handles and converts leads"} className="[&>div:last-child]:p-0">
              <SortableTable
                caption={bn ? "দায়িত্বপ্রাপ্ত অনুযায়ী লিড" : "Leads by assignee"}
                rows={data.byAssignee}
                columns={assigneeCols}
                rowKey={(r) => String(r.id ?? "none")}
                defaultSort={{ key: "leads", dir: "desc" }}
                onRowClick={openAssignee}
                rowLabel={(r) => (bn ? `${r.name ?? "অনির্ধারিত"}-এর লিড দেখুন` : `View leads of ${r.name ?? "unassigned"}`)}
                empty={bn ? "কোনো ডেটা নেই।" : "No data."}
              />
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={`${cardCls} space-y-3 p-4`}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className={`${cardCls} space-y-4 p-5`}>
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-56 w-full" />
          </div>
        ))}
      </div>
      <div className={`${cardCls} space-y-3 p-5`}>
        <Skeleton className="h-4 w-32" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}
