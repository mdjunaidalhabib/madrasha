import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, Target, Users, CalendarClock, CheckCircle2, UserRound, Flame, ChevronRight } from "lucide-react";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import adminApi from "../../../services/adminApi";
import { type LeadSummaryData, statusLabels, statusColors } from "./lead.types";

/** Summary fields added with the lead CRM; optional so an older API still renders. */
type Summary = LeadSummaryData & { uncontacted?: number; uncontactedOverdue?: number; mine?: number; hot?: number };

type Tile = { label: string; value: number | undefined; hint?: string; icon: typeof Users; color: string; to: string };

export default function LeadSummary({ refresh = 0, recent = false }: { refresh?: number; recent?: boolean }) {
  const bn = useLang() === "bn";
  const fmt = (n: number) => n.toLocaleString(bn ? "bn-BD" : "en-GB");
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    adminApi.get("/super/leads/summary", { signal: controller.signal }).then((res) => setData(res.data.data)).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [refresh, retry]);
  if (error) return <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{bn ? "লিডের সারসংক্ষেপ লোড হয়নি।" : "Could not load lead summary."} <button type="button" className="font-semibold underline" onClick={() => setRetry((v) => v + 1)}>{bn ? "আবার চেষ্টা" : "Retry"}</button></div>;

  const overdue = data?.uncontactedOverdue ?? 0;
  const stats: Tile[] = [
    { label: bn ? "মোট লিড" : "Total leads", value: data?.total, icon: Users, color: "text-indigo-500", to: "/leads" },
    {
      label: bn ? "নতুন লিড" : "New leads", value: data?.counts.NEW, icon: Target, color: "text-blue-500", to: "/leads?status=NEW",
      hint: data?.uncontacted !== undefined ? (bn ? `যোগাযোগ বাকি ${fmt(data.uncontacted)}` : `${fmt(data.uncontacted)} not contacted`) : undefined,
    },
    { label: bn ? "ফলোআপ বাকি" : "Follow-ups due", value: data?.due, icon: CalendarClock, color: "text-amber-500", to: "/leads?due=true" },
    { label: bn ? "আমার লিড" : "My leads", value: data ? data.mine ?? 0 : undefined, icon: UserRound, color: "text-violet-500", to: "/leads?assigned=me" },
    { label: bn ? "হট লিড" : "Hot leads", value: data ? data.hot ?? 0 : undefined, icon: Flame, color: "text-orange-500", to: "/leads?hot=true" },
    { label: bn ? "গ্রাহক হয়েছেন" : "Converted", value: data?.counts.CONVERTED, icon: CheckCircle2, color: "text-emerald-500", to: "/leads?status=CONVERTED" },
  ];
  return <section aria-label={bn ? "লিডের সারসংক্ষেপ" : "Lead overview"} className="space-y-3 sm:space-y-4">
    <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex"><h2 className="text-lg font-bold text-slate-900 dark:text-white">{bn ? "লিড ও গ্রোথ" : "Leads & growth"}<span className="ml-3 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">{bn ? "আজ" : "Today"}: {data ? fmt(data.today) : "…"}</span></h2><div className="flex items-center gap-4"><Link to="/leads/analytics" className="text-sm font-semibold text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-300">{bn ? "অ্যানালিটিক্স" : "Analytics"}</Link><Link to="/leads" className="flex items-center gap-1 text-sm font-semibold text-indigo-600 dark:text-indigo-300">{bn ? "সব লিড দেখুন" : "Manage leads"}<ArrowUpRight size={16} /></Link></div></div>
    {overdue > 0 && <Link to="/leads?status=NEW&sort=newest" role="alert" className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 transition hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:bg-rose-950/70"><AlertTriangle size={18} aria-hidden="true" className="shrink-0 text-rose-600 dark:text-rose-400" /><span className="min-w-0 flex-1">{bn ? `${fmt(overdue)} টি নতুন লিডে ১৫ মিনিটের বেশি যোগাযোগ হয়নি` : `${fmt(overdue)} new lead${overdue === 1 ? "" : "s"} not contacted for over 15 minutes`}</span><span className="flex shrink-0 items-center gap-0.5 font-semibold">{bn ? "এখনই দেখুন" : "Act now"}<ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" /></span></Link>}
    {/* Phone: one swipeable row; tablet+: grid. */}
    <div className="flex snap-x gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:pb-0 xl:grid-cols-6 [&::-webkit-scrollbar]:hidden">{stats.map(({ label, value, hint, icon: Icon, color, to }) => <Link key={label} to={to} className="w-36 min-w-0 shrink-0 snap-start rounded-2xl border border-slate-200 bg-white p-4 transition sm:w-auto sm:p-5 hover:border-indigo-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span><Icon size={19} aria-hidden="true" className={color} /></div><p className="mt-2 text-2xl font-bold tabular-nums sm:mt-3 sm:text-3xl text-slate-900 dark:text-white">{value === undefined ? "…" : fmt(value)}</p>{hint && <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{hint}</p>}</Link>)}</div>
    {recent && data && <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"><div className="border-b border-slate-100 px-5 py-4 text-sm font-semibold dark:border-slate-700 dark:text-white">{bn ? "সাম্প্রতিক ডেমো অনুরোধ" : "Latest demo requests"}</div>{data.recent.length ? data.recent.map((lead) => <Link key={lead.id} to={`/leads?search=${encodeURIComponent(lead.phone)}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"><div><p className="text-sm font-semibold text-slate-900 dark:text-white">{lead.institution}</p><p className="mt-1 text-xs text-slate-500">{lead.name} · {lead.phone} · {lead.utmCampaign || lead.utmSource || (lead.fbclid ? "Facebook" : "Website")}</p></div><span className={`rounded-full px-3 py-1 text-xs font-medium ${statusColors[lead.status]}`}>{statusLabels[lead.status][bn ? 0 : 1]}</span></Link>) : <p className="p-6 text-sm text-slate-500">{bn ? "এখনও কোনো লিড আসেনি। ডেমো পেজের লিংক দিয়ে শুরু করুন।" : "No leads yet. Share your demo page to get started."}</p>}</div>}
  </section>;
}
