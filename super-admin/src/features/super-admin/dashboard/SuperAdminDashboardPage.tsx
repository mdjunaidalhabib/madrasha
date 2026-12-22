import ChartCard from "@madrasha/shared-ui/src/components/ui/ChartCard";
import DeferredContent from "@madrasha/shared-ui/src/components/ui/DeferredContent";
import { lazy, useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, ArrowUpRight, Building2, CheckCircle2, CirclePause, Trash2,
  GraduationCap, Plus, Search, Inbox, CalendarClock, AlertTriangle, ShieldCheck, Target,
} from "lucide-react";

import adminApi from "../../../services/adminApi";
import Card from "@madrasha/shared-ui/src/components/ui/Card";
import Badge from "@madrasha/shared-ui/src/components/ui/Badge";
import {
  formatDate,
  formatNumber,
  useLang,
  useText,
} from "@madrasha/shared-ui/src/i18n";
import { dashboardText } from "./dashboard.text";
import { Link } from "react-router-dom";
import PlatformActivityTable from "../activity/PlatformActivityTable";
import { useAdminAuthStore } from "../../../store/adminAuthStore";
import { shellText } from "../../../components/sidebar/shell.text";
import { GROUP_TONES, TONE_CLASSES, groupNavItems } from "../../../components/sidebar/navConfig";
import { openServiceSearch } from "../../../components/topbar/CommandPalette";
import { prefetchSuperAdminRoute } from "../../../app/routePrefetch";

const SuperAdminDashboardChart = lazy(
  () => import("./SuperAdminDashboardChart"),
);

type ActivityItem = {
  id: number;
  madrasa_name: string | null;
  user_name: string | null;
  action: string | null;
  entity: string | null;
  entity_id: number | null;
  details: string | null;
  created_at: string;
};

type PlanItem = {
  madrasa_name: string;
  slug: string;
  plan_name: string;
  end_date: string;
  days_left?: number;
  days_overdue?: number;
};

type Stats = {
  totalMadrasas: number;
  activeMadrasas: number;
  inactiveMadrasas: number;
  trashedMadrasas: number;
  totalStudents: number;

  recentActivities: ActivityItem[];
  expiringPlans: PlanItem[];
  expiredPlans: PlanItem[];
};

type Trends = {
  madrasaGrowth: { period: string; count: number }[];
  revenue: { period: string; total: number }[];
};

type KpiTone = "teal" | "emerald" | "amber" | "rose" | "indigo" | "sky";

const KPI_TONES: Record<KpiTone, { icon: string; bar: string }> = {
  teal: { icon: "bg-teal-50 text-teal-600 ring-teal-100 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/20", bar: "from-teal-400 to-emerald-500" },
  emerald: { icon: "bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20", bar: "from-emerald-400 to-green-500" },
  amber: { icon: "bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20", bar: "from-amber-400 to-orange-500" },
  rose: { icon: "bg-rose-50 text-rose-600 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20", bar: "from-rose-400 to-pink-500" },
  sky: { icon: "bg-sky-50 text-sky-600 ring-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20", bar: "from-sky-400 to-blue-500" },
  indigo: { icon: "bg-indigo-50 text-indigo-600 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/20", bar: "from-indigo-400 to-blue-500" },
};

function KpiCard({ label, value, icon: Icon, tone, to, hint, loading }: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone: KpiTone;
  to?: string;
  hint?: ReactNode;
  loading?: boolean;
}) {
  const toneCls = KPI_TONES[tone];
  const body = (
    <>
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${toneCls.bar} opacity-80`} />
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${toneCls.icon}`}>
          <Icon size={20} />
        </span>
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-20 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-700/60" />
      ) : (
        <p className="mt-1 text-[1.75rem] font-bold leading-tight tabular-nums text-slate-900 dark:text-white">{value}</p>
      )}
      {hint && <p className="mt-1.5 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </>
  );
  const cls = "relative block overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900";
  return to ? (
    <Link to={to} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-900/5 motion-reduce:transition-none motion-reduce:hover:translate-y-0`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function SectionTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

function PlanRow({ x, right, danger }: { x: PlanItem; right: ReactNode; danger?: boolean }) {
  const lang = useLang();
  const t = useText(dashboardText);
  return (
    <li className="flex items-center gap-3 px-5 py-3.5">
      <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${danger ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" : "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"}`}>
        {(x.madrasa_name || "?").trim().charAt(0)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{x.madrasa_name}</p>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
          {x.plan_name} · {danger ? t.ended : t.ends}: {formatDate(x.end_date, lang)}
        </p>
      </div>
      <div className="shrink-0">{right}</div>
    </li>
  );
}

export default function SuperAdminDashboardPage() {
  const t = useText(dashboardText);
  const s = useText(shellText);
  const lang = useLang();
  const admin = useAdminAuthStore((st) => st.admin);
  const n = (v: number) => formatNumber(v, lang);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [trendsLoading, setTrendsLoading] = useState(true);
  const [leads, setLeads] = useState<{ newCount: number; uncontacted?: number } | null>(null);

  useEffect(() => {
    load();
    loadTrends();
    adminApi.get("/super/leads/summary")
      .then((res) => setLeads({ newCount: res.data.data?.counts?.NEW ?? 0, uncontacted: res.data.data?.uncontacted }))
      .catch(() => setLeads({ newCount: 0 }));
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      const res = await adminApi.get("/super/dashboard-stats");
      setStats(res.data);
    } finally {
      setLoading(false);
    }
  };

  const loadTrends = async () => {
    try {
      setTrendsLoading(true);
      const res = await adminApi.get("/super/dashboard-trends?groupBy=monthly");
      setTrends(res.data);
    } finally {
      setTrendsLoading(false);
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? s.goodMorning : hour < 17 ? s.goodAfternoon : s.goodEvening;
  const total = stats?.totalMadrasas ?? 0;
  const activeRate = total ? Math.round(((stats?.activeMadrasas ?? 0) / total) * 100) : 0;
  const serviceGroups = groupNavItems().map(([g, items]) => [g, items.filter((i) => i.to !== "/dashboard")] as const).filter(([, items]) => items.length);
  const serviceCount = serviceGroups.reduce((sum, [, items]) => sum + items.length, 0);

  return (
    <div className="space-y-8">
      {/* HERO */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0b1220] p-6 text-white shadow-xl shadow-slate-900/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_100%_0%,rgba(45,212,191,0.28),transparent_60%),radial-gradient(50%_70%_at_0%_100%,rgba(99,102,241,0.22),transparent_60%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[36px] border-white/[0.04]" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-200 ring-1 ring-inset ring-white/10">
              <ShieldCheck size={14} aria-hidden="true" />
              {formatDate(new Date(), lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </p>
            <h1 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">
              {greeting}{admin?.name ? `, ${admin.name}` : ""} 👋
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">{t.heroSubtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/madrasas/new" className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-teal-500/25 transition hover:brightness-110">
              <Plus size={16} aria-hidden="true" />{t.newInstitution}
            </Link>
            <Link to="/billing/requests" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-inset ring-white/15 transition hover:bg-white/15">
              <Inbox size={16} aria-hidden="true" />{t.billingRequests}
            </Link>
            <button type="button" onClick={openServiceSearch} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-inset ring-white/15 transition hover:bg-white/15">
              <Search size={16} aria-hidden="true" />{t.searchServices}
              <kbd className="hidden rounded border border-white/15 px-1.5 font-sans text-[10px] text-slate-300 sm:inline">Ctrl K</kbd>
            </button>
          </div>
        </div>
      </section>

      {/* KPI */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiCard label={t.newLeads} value={n(leads?.newCount ?? 0)} icon={Target} tone="sky" to="/leads?status=NEW&sort=newest" loading={!leads} hint={leads?.uncontacted !== undefined ? t.leadsNotContacted(n(leads.uncontacted)) : undefined} />
        <KpiCard label={t.totalInstitutions} value={n(total)} icon={Building2} tone="teal" to="/madrasas" loading={loading} hint={stats ? t.activeRate(n(activeRate)) : undefined} />
        <KpiCard label={t.active} value={n(stats?.activeMadrasas ?? 0)} icon={CheckCircle2} tone="emerald" to="/madrasas" loading={loading} />
        <KpiCard label={t.inactive} value={n(stats?.inactiveMadrasas ?? 0)} icon={CirclePause} tone="amber" to="/madrasas" loading={loading} />
        <KpiCard label={t.inTrash} value={n(stats?.trashedMadrasas ?? 0)} icon={Trash2} tone="rose" to="/madrasas/trash" loading={loading} />
        <KpiCard label={t.totalStudents} value={n(stats?.totalStudents ?? 0)} icon={GraduationCap} tone="indigo" loading={loading} />
      </section>

      {/* SERVICES HUB */}
      <section>
        <SectionTitle
          title={t.servicesTitle}
          subtitle={t.servicesSubtitle}
          action={<span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{t.servicesCount(n(serviceCount))}</span>}
        />
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {serviceGroups.map(([group, items]) => {
            const tone = TONE_CLASSES[GROUP_TONES[group]];
            return (
              <div key={group} className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className={`mb-2 px-1 text-xs font-semibold uppercase tracking-[0.14em] ${tone.text}`}>{s.groups[group]}</p>
                <ul className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          onMouseEnter={() => prefetchSuperAdminRoute(item.to)}
                          onFocus={() => prefetchSuperAdminRoute(item.to)}
                          className="sa-service-card group flex items-center gap-3 rounded-xl border border-transparent p-2.5 hover:border-slate-200 hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
                        >
                          <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-md ${tone.tile}`}>
                            <Icon size={19} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{s.nav[item.label]}</span>
                            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{s.navDesc[item.label]}</span>
                          </span>
                          <ArrowRight size={16} aria-hidden="true" className="sa-service-arrow shrink-0 text-slate-400 rtl:rotate-180" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* CHARTS */}
      <section className="grid gap-6 xl:grid-cols-2">
        <DeferredContent
          fallback={
            <ChartCard title={t.growthTitle} subtitle={t.growthSubtitle} loading height="h-64">
              {null}
            </ChartCard>
          }
        >
          <SuperAdminDashboardChart variant={0} trends={trends} trendsLoading={trendsLoading} />
        </DeferredContent>

        <DeferredContent
          fallback={
            <ChartCard title={t.revenueTitle} subtitle={t.revenueSubtitle} loading height="h-64">
              {null}
            </ChartCard>
          }
        >
          <SuperAdminDashboardChart variant={1} trends={trends} trendsLoading={trendsLoading} />
        </DeferredContent>
      </section>

      {/* SUBSCRIPTION HEALTH */}
      <section>
        <SectionTitle
          title={t.plansHealth}
          action={
            <Link to="/plans" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
              {t.viewAll}<ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
              <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"><CalendarClock size={18} /></span>
              <h3 className="flex-1 text-base font-bold text-slate-900 dark:text-slate-100">{t.expiringTitle}</h3>
              {!!stats?.expiringPlans?.length && <Badge tone="yellow">{n(stats.expiringPlans.length)}</Badge>}
            </div>
            {loading ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
            ) : !stats?.expiringPlans?.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.noExpiring}</p>
            ) : (
              <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {stats.expiringPlans.map((x, i) => (
                  <PlanRow
                    key={`${x.slug}-${i}`}
                    x={x}
                    right={
                      <Badge tone={(x.days_left ?? 0) <= 1 ? "red" : (x.days_left ?? 0) <= 3 ? "yellow" : "green"}>
                        {t.daysLeft(n(x.days_left ?? 0))}
                      </Badge>
                    }
                  />
                ))}
              </ul>
            )}
          </Card>

          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
              <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300"><AlertTriangle size={18} /></span>
              <h3 className="flex-1 text-base font-bold text-slate-900 dark:text-slate-100">{t.expiredTitle}</h3>
              {!!stats?.expiredPlans?.length && <Badge tone="red">{n(stats.expiredPlans.length)}</Badge>}
            </div>
            {loading ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
            ) : !stats?.expiredPlans?.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.noExpired}</p>
            ) : (
              <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {stats.expiredPlans.map((x, i) => (
                  <PlanRow key={`${x.slug}-${i}`} x={x} danger right={<Badge tone="red">{t.daysOverdue(n(x.days_overdue ?? 0))}</Badge>} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </section>

      {/* RECENT ACTIVITY */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.recentActivity}</h3>
          <Link to="/activity" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
            {t.viewAll}<ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        {!stats?.recentActivities?.length ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.noActivity}</p>
        ) : (
          <PlatformActivityTable rows={stats.recentActivities} compact />
        )}
      </Card>
    </div>
  );
}
