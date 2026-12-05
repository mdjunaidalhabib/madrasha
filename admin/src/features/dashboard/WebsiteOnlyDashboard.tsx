import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  GalleryHorizontalEnd,
  Images,
  Link2,
  Megaphone,
  Paintbrush,
  Palette,
  RefreshCw,
  Rocket,
  Settings2,
  Sparkles,
  Upload,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { formatDate, formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { getWebsiteOverview, type WebsiteOverview } from "../../services/websiteApi";
import { useAuthStore } from "../../store/authStore";
import { useBrandingStore } from "../../store/brandingStore";
import { getPublicSiteUrl } from "../../utils/publicSiteUrl";
import { websiteOnlyDashboardText } from "./websiteOnlyDashboard.text";

const SETTINGS = "/settings/website";
const tabLink = (tab: string, add = false) => `${SETTINGS}?tab=${tab}${add ? "&add=1" : ""}`;

type StatKey = keyof WebsiteOverview["counts"];

const STAT_TILES: { key: StatKey; icon: LucideIcon; tone: string; tab: string }[] = [
  { key: "notices", icon: Bell, tone: "from-sky-500 to-blue-600", tab: "notices" },
  { key: "gallery", icon: Images, tone: "from-fuchsia-500 to-pink-600", tab: "gallery" },
  { key: "videos", icon: Video, tone: "from-rose-500 to-red-600", tab: "video" },
  { key: "slides", icon: GalleryHorizontalEnd, tone: "from-amber-500 to-orange-600", tab: "slider" },
  { key: "committee", icon: Users, tone: "from-violet-500 to-indigo-600", tab: "committee" },
  { key: "teachers", icon: GraduationCap, tone: "from-emerald-500 to-teal-600", tab: "teachers" },
  { key: "pages", icon: FileText, tone: "from-slate-500 to-slate-700", tab: "pages" },
];

const QUICK_ACTIONS: { key: string; icon: LucideIcon; to: string; accent: string }[] = [
  { key: "notice", icon: Megaphone, to: tabLink("notices", true), accent: "text-sky-600 bg-sky-50 dark:bg-sky-950/40 dark:text-sky-400" },
  { key: "gallery", icon: Upload, to: tabLink("gallery", true), accent: "text-pink-600 bg-pink-50 dark:bg-pink-950/40 dark:text-pink-400" },
  { key: "teachers", icon: GraduationCap, to: tabLink("teachers"), accent: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400" },
  { key: "slider", icon: GalleryHorizontalEnd, to: tabLink("slider"), accent: "text-amber-600 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-400" },
  { key: "branding", icon: Paintbrush, to: "/settings/branding", accent: "text-violet-600 bg-violet-50 dark:bg-violet-950/40 dark:text-violet-400" },
  { key: "appearance", icon: Palette, to: tabLink("appearance"), accent: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 dark:text-indigo-400" },
];

function Shimmer({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/80 dark:bg-slate-700/60 ${className}`} />;
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:p-6 ${className}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function WebsiteOnlyDashboard() {
  const t = useText(websiteOnlyDashboardText);
  const lang = useLang();
  const toast = useToastStore((s) => s.show);
  const user = useAuthStore((s) => s.user);
  const slug = useAuthStore((s) => s.madrasaSlug) || "";
  const brandName = useBrandingStore((s) => s.branding?.name);

  const [data, setData] = useState<WebsiteOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await getWebsiteOverview());
    } catch (err) {
      logger.error("WEBSITE OVERVIEW ERROR:", err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const num = (n: number | undefined) => localizeDigits(n ?? 0, lang);
  const disabled = data?.website_status === "disabled";
  const live = !!data && !disabled && data.is_published !== 0;
  const publicUrl = data ? getPublicSiteUrl(data.slug || slug, data.custom_domain) : getPublicSiteUrl(slug);
  const status = disabled
    ? { label: t.statusDisabled, hint: t.statusDisabledHint, dot: "bg-rose-400", pill: "bg-rose-500/20 text-rose-50 ring-rose-300/40" }
    : live
      ? { label: t.statusLive, hint: t.statusLiveHint, dot: "bg-emerald-300", pill: "bg-emerald-400/20 text-emerald-50 ring-emerald-200/40" }
      : { label: t.statusOffline, hint: t.statusOfflineHint, dot: "bg-amber-300", pill: "bg-amber-400/20 text-amber-50 ring-amber-200/40" };

  const copyUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast(t.copied, "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(t.copyFailed, "error");
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-8">
      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-emerald-700 to-cyan-800 p-6 text-white shadow-lg shadow-teal-900/10 dark:from-teal-900 dark:via-emerald-950 dark:to-slate-900 md:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 start-1/3 h-72 w-72 rounded-full bg-cyan-300/10 blur-3xl" />
        <Globe
          aria-hidden="true"
          strokeWidth={0.6}
          className="pointer-events-none absolute -end-10 top-1/2 hidden h-72 w-72 -translate-y-1/2 text-white/10 lg:block"
        />

        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/20 backdrop-blur">
                <Sparkles size={13} />
                {t.eyebrow}
              </span>
              <span className="rounded-full bg-black/15 px-3 py-1 text-xs font-semibold text-white/90 ring-1 ring-white/10">
                {t.packageBadge}
              </span>
            </div>
            <h1 className="mt-4 text-2xl font-bold leading-snug md:text-3xl">{t.greeting(user?.name || brandName || "")}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/80 md:text-base">{t.heroSubtitle}</p>

            {/* status */}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {loading ? (
                <Shimmer className="h-8 w-44 !bg-white/20" />
              ) : (
                <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${status.pill}`}>
                  <span className="relative flex h-2.5 w-2.5">
                    {live && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${status.dot}`} />}
                    <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${status.dot}`} />
                  </span>
                  {status.label}
                </span>
              )}
              {!loading && <span className="text-xs text-white/75">{status.hint}</span>}
            </div>

            {/* url + domain */}
            <div className="mt-5 grid max-w-3xl gap-3 sm:grid-cols-2">
              <div className="min-w-0 rounded-2xl bg-white/10 p-3 ring-1 ring-white/15 backdrop-blur">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/70">
                  <Link2 size={12} />
                  {t.publicUrl}
                </p>
                {loading ? (
                  <Shimmer className="mt-2 h-5 w-full !bg-white/20" />
                ) : (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-sm" dir="ltr" title={publicUrl}>
                      {publicUrl?.replace(/^https?:\/\//, "") || "—"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyUrl()}
                      disabled={!publicUrl}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold transition hover:bg-white/25 disabled:opacity-50"
                      aria-label={t.copy}
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      <span className="hidden sm:inline">{copied ? t.copied : t.copy}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="min-w-0 rounded-2xl bg-white/10 p-3 ring-1 ring-white/15 backdrop-blur">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/70">
                  <Globe size={12} />
                  {t.customDomain}
                </p>
                {loading ? (
                  <Shimmer className="mt-2 h-5 w-2/3 !bg-white/20" />
                ) : data?.custom_domain ? (
                  <p className="mt-1.5 truncate font-mono text-sm" dir="ltr">{data.custom_domain}</p>
                ) : (
                  <p className="mt-1.5 truncate text-sm text-white/60">{t.noCustomDomain}</p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!publicUrl}
              className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-teal-800 shadow-md transition hover:-translate-y-0.5 hover:shadow-lg dark:bg-slate-100"
            >
              {t.open}
              <ExternalLink size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100" />
            </a>
            <Link
              to={SETTINGS}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 px-5 py-2.5 text-sm font-semibold ring-1 ring-white/25 transition hover:bg-white/25"
            >
              <Settings2 size={15} />
              {t.manage}
            </Link>
          </div>
        </div>

        {data?.updated_at && (
          <p className="relative mt-5 flex items-center gap-1.5 text-xs text-white/65">
            <CalendarDays size={12} />
            {t.lastUpdated(formatDateTime(data.updated_at, lang, { dateStyle: "medium", timeStyle: "short" }))}
          </p>
        )}
      </section>

      {error && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          <span>{t.loadFailed}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 shadow-sm ring-1 ring-rose-200 transition hover:bg-rose-100 dark:bg-slate-900 dark:text-rose-300 dark:ring-rose-900"
          >
            <RefreshCw size={13} />
            {t.retry}
          </button>
        </div>
      )}

      {/* ---------- Stats ---------- */}
      <Panel title={t.contentTitle} subtitle={t.contentSubtitle}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {STAT_TILES.map(({ key, icon: Icon, tone, tab }) =>
            loading ? (
              <div key={key} className="rounded-2xl border border-slate-100 p-4 dark:border-slate-800">
                <Shimmer className="h-9 w-9 rounded-xl" />
                <Shimmer className="mt-4 h-7 w-12" />
                <Shimmer className="mt-2 h-3 w-20" />
              </div>
            ) : (
              <Link
                key={key}
                to={tabLink(tab)}
                className="group relative overflow-hidden rounded-2xl border border-slate-100 bg-gradient-to-b from-white to-slate-50/60 p-4 transition hover:-translate-y-0.5 hover:border-slate-200 hover:shadow-md dark:border-slate-800 dark:from-slate-900 dark:to-slate-900/40 dark:hover:border-slate-700"
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${tone}`}>
                  <Icon size={17} />
                </span>
                <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{num(data?.counts?.[key])}</p>
                <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">{t.stats[key]}</p>
                <ArrowUpRight
                  size={14}
                  className="absolute end-3 top-3 text-slate-300 opacity-0 transition group-hover:opacity-100 rtl:-scale-x-100 dark:text-slate-600"
                />
              </Link>
            ),
          )}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* ---------- Quick actions ---------- */}
        <Panel title={t.quickTitle} subtitle={t.quickSubtitle}>
          <div className="grid gap-3 sm:grid-cols-2">
            {QUICK_ACTIONS.map(({ key, icon: Icon, to, accent }) => {
              const [label, hint] = t.quick[key] ?? ["", ""];
              return (
                <Link
                  key={key}
                  to={to}
                  className="group flex items-center gap-3 rounded-2xl border border-slate-100 p-3.5 transition hover:border-teal-200 hover:bg-teal-50/40 dark:border-slate-800 dark:hover:border-teal-900 dark:hover:bg-teal-950/20"
                >
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accent}`}>
                    <Icon size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-100">{label}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{hint}</span>
                  </span>
                  <ChevronRight
                    size={16}
                    className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-600 rtl:-scale-x-100 dark:text-slate-600"
                  />
                </Link>
              );
            })}
          </div>
        </Panel>

        {/* ---------- Recent notices ---------- */}
        <Panel
          title={t.recentTitle}
          action={
            <Link
              to={tabLink("notices")}
              className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
            >
              {t.viewAll}
            </Link>
          }
        >
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Shimmer className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-1.5">
                    <Shimmer className="h-4 w-3/4" />
                    <Shimmer className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : data?.recent_notices?.length ? (
            <ol className="relative space-y-1">
              {data.recent_notices.slice(0, 5).map((notice) => {
                const d = new Date(notice.created_at);
                const valid = !Number.isNaN(d.getTime());
                return (
                  <li key={notice.id}>
                    <Link
                      to={tabLink("notices")}
                      className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                        <span className="text-sm font-bold leading-none">{valid ? formatDate(d, lang, { day: "numeric" }) : "—"}</span>
                        <span className="mt-0.5 text-[10px] leading-none">{valid ? formatDate(d, lang, { month: "short" }) : ""}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{notice.title}</span>
                        {valid && (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            {formatDate(d, lang, { year: "numeric", month: "long", day: "numeric" })}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400">
                <Bell size={22} />
              </span>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{t.noNotices}</p>
              <p className="max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t.noNoticesHint}</p>
              <Link
                to={tabLink("notices", true)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
              >
                <Megaphone size={14} />
                {t.quick.notice?.[0]}
              </Link>
            </div>
          )}
        </Panel>
      </div>

      {/* ---------- Upgrade (info only) ---------- */}
      <section className="flex flex-col gap-4 rounded-3xl border border-indigo-100 bg-gradient-to-r from-indigo-50 via-violet-50/70 to-white p-5 dark:border-indigo-900/50 dark:from-indigo-950/40 dark:via-violet-950/20 dark:to-slate-900 sm:flex-row sm:items-center md:p-6">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100 dark:bg-indigo-950 dark:text-indigo-300 dark:ring-indigo-900">
          <Rocket size={22} />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-indigo-950 dark:text-indigo-100">{t.upgradeTitle}</h3>
          <p className="mt-1 text-sm leading-relaxed text-indigo-900/75 dark:text-indigo-200/80">{t.upgradeBody}</p>
          <p className="mt-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">{t.upgradeHint}</p>
        </div>
      </section>
    </div>
  );
}
