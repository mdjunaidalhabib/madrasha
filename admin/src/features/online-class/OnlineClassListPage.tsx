import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Ban,
  BarChart3,
  CalendarDays,
  CalendarRange,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SearchX,
  Trash2,
  UserCheck,
  Users,
  Video,
} from "lucide-react";
import { commonText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { useSessionScopeStore } from "../../store/sessionScopeStore";
import { onlineClassApi } from "../../services/onlineClassApi";
import { onlineClassText } from "./onlineClass.text";
import {
  classHeadline,
  classWithSection,
  effectiveState,
  formatDuration,
  formatRelativeDay,
  formatTime,
  formatTimeRange,
  minutesUntil,
  percent,
} from "./onlineClassFormat";
import type { FormOptions, OnlineClassDTO, OnlineClassListResponse, OnlineClassStats, OnlineClassTab } from "./onlineClass.types";
import {
  AttendanceMeter,
  EmptyPanel,
  LiveDot,
  MetricTile,
  PageHeading,
  PlatformBadge,
  PortalCreatorBadge,
  RowMenu,
  SelectField,
  StateChip,
  type RowMenuItem,
} from "./components/OnlineClassBits";
import { stateDotClass, useNow, useOnlineClassPerms } from "./components/onlineClassHooks";
import ClassActionModals, { type ClassAction } from "./components/ClassActionModals";
import { useClassActions } from "./components/useClassActions";
import { btn, panel } from "./components/ui";

const TABS: OnlineClassTab[] = ["today", "upcoming", "past", "cancelled"];
const PAGE_SIZE = 20;
const REFRESH_MS = 45_000;
const SEARCH_DEBOUNCE_MS = 350;

const STATE_RAIL: Record<string, string> = {
  LIVE: "bg-emerald-500",
  SOON: "bg-amber-500",
  SCHEDULED: "bg-teal-500",
  ENDED: "bg-slate-300 dark:bg-slate-600",
  CANCELLED: "bg-rose-400",
};

const isTab = (value: string | null): value is OnlineClassTab => !!value && (TABS as string[]).includes(value);

export default function OnlineClassListPage() {
  const t = useText(onlineClassText);
  const c = useText(commonText);
  const lang = useLang();
  const navigate = useNavigate();
  const now = useNow(30_000);
  const { canManage } = useOnlineClassPerms();
  const num = (n: number) => localizeDigits(n, lang);

  const [params, setParams] = useSearchParams();
  const tab: OnlineClassTab = isTab(params.get("tab")) ? (params.get("tab") as OnlineClassTab) : "today";
  const classId = params.get("class") || "";
  const teacherId = params.get("teacher") || "";
  const q = params.get("q") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const session = useSessionScopeStore((s) => s.selection);
  const [search, setSearch] = useState(q);
  const [options, setOptions] = useState<FormOptions>({ classes: [], teachers: [] });
  const [stats, setStats] = useState<OnlineClassStats | null>(null);
  const [data, setData] = useState<OnlineClassListResponse | null>(null);
  const [todayItems, setTodayItems] = useState<OnlineClassDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [action, setAction] = useState<ClassAction>(null);
  const requestId = useRef(0);

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          if (!("page" in patch)) next.delete("page");
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // Debounced search box -> ?q=
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = window.setTimeout(() => updateParams({ q: search.trim() || null }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, q, updateParams]);

  useEffect(() => {
    onlineClassApi
      .formOptions()
      .then(setOptions)
      .catch(() => undefined);
  }, []);

  const load = useCallback(
    async (silent: boolean) => {
      const id = ++requestId.current;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const [list, nextStats] = await Promise.all([
          onlineClassApi.list(
            {
              tab,
              class_id: classId ? Number(classId) : undefined,
              teacher_id: teacherId ? Number(teacherId) : undefined,
              q: q || undefined,
              page,
              limit: PAGE_SIZE,
              session,
            },
            silent,
          ),
          onlineClassApi.stats(true, session).catch(() => null),
        ]);
        if (id !== requestId.current) return;
        setData(list);
        if (nextStats) setStats(nextStats);
        setError(false);
        setLastUpdated(Date.now());

        // The live strip shows on every tab - fetch today's classes when another tab is open.
        if (tab === "today") setTodayItems(list.items);
        else if (nextStats && nextStats.live_now > 0) {
          const today = await onlineClassApi.list({ tab: "today", limit: 50, session }, true).catch(() => null);
          if (id === requestId.current) setTodayItems(today?.items ?? []);
        } else setTodayItems([]);
      } catch {
        if (id === requestId.current && !silent) setError(true);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [tab, classId, teacherId, q, page, session],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  // Auto-refresh states/attendance while the tab is visible.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void load(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const refresh = useCallback(() => void load(true), [load]);
  const { join, copyLink, restore } = useClassActions(refresh);

  const items = useMemo(() => data?.items ?? [], [data]);
  const counts = data?.counts;
  const liveItems = useMemo(() => todayItems.filter((cls) => effectiveState(cls, now) === "LIVE"), [todayItems, now]);
  const filtersActive = Boolean(classId || teacherId || q);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / (data.limit || PAGE_SIZE))) : 1;

  // "এখন" divider between what already happened today and what is still to come.
  const nowIndex = useMemo(() => {
    if (tab !== "today" || items.length < 2) return -1;
    const idx = items.findIndex((cls) => {
      const state = effectiveState(cls, now);
      return new Date(cls.starts_at).getTime() > now && state !== "LIVE" && state !== "CANCELLED";
    });
    return idx > 0 ? idx : -1;
  }, [items, now, tab]);

  const detailPath = (cls: OnlineClassDTO) => `/online-classes/${cls.id}`;

  const menuFor = (cls: OnlineClassDTO): RowMenuItem[] => {
    const state = effectiveState(cls, now);
    return [
      { label: t.common.details, icon: Eye, onClick: () => navigate(detailPath(cls)) },
      { label: t.common.edit, icon: Pencil, onClick: () => navigate(`/online-classes/${cls.id}/edit`), hidden: !canManage || state === "CANCELLED" },
      { label: t.common.copyLink, icon: Copy, onClick: () => void copyLink(cls), hidden: state === "CANCELLED" },
      { label: t.common.restore, icon: RotateCcw, onClick: () => void restore(cls), hidden: !canManage || state !== "CANCELLED" },
      { label: t.common.cancelClass, icon: Ban, onClick: () => setAction({ kind: "cancel", cls }), hidden: !canManage || state === "CANCELLED" || state === "ENDED" },
      { label: t.common.delete, icon: Trash2, onClick: () => setAction({ kind: "delete", cls }), hidden: !canManage, danger: true },
    ];
  };

  /** The one obvious next step for the row, by state. */
  const renderPrimary = (cls: OnlineClassDTO) => {
    const state = effectiveState(cls, now);
    if (state === "LIVE")
      return (
        <button type="button" className={btn.liveSm} onClick={() => join(cls)}>
          <ExternalLink size={15} aria-hidden="true" />
          {t.common.goToClass}
        </button>
      );
    if (state === "SOON")
      return (
        <button type="button" className={btn.solidSm} onClick={() => join(cls)}>
          <Play size={15} aria-hidden="true" />
          {t.common.startClass}
        </button>
      );
    if (state === "SCHEDULED")
      return (
        <button type="button" className={btn.soft} onClick={() => void copyLink(cls)}>
          <Copy size={15} aria-hidden="true" />
          {t.common.copyLink}
        </button>
      );
    if (state === "ENDED") {
      if (cls.recording_url)
        return (
          <a href={cls.recording_url} target="_blank" rel="noopener noreferrer" className={btn.soft}>
            <Film size={15} aria-hidden="true" />
            {t.common.recording}
          </a>
        );
      return canManage ? (
        <Link to={`${detailPath(cls)}#recording`} className={btn.soft}>
          <Film size={15} aria-hidden="true" />
          {t.common.addRecording}
        </Link>
      ) : null;
    }
    return canManage ? (
      <button type="button" className={btn.soft} onClick={() => void restore(cls)}>
        <RotateCcw size={15} aria-hidden="true" />
        {t.common.restore}
      </button>
    ) : null;
  };

  const renderSecondary = (cls: OnlineClassDTO) => {
    const state = effectiveState(cls, now);
    if ((state === "SOON" || state === "SCHEDULED") && canManage)
      return (
        <Link to={`/online-classes/${cls.id}/edit`} className={btn.outlineSm}>
          {t.common.edit}
        </Link>
      );
    return (
      <Link to={detailPath(cls)} className={btn.outlineSm}>
        {state === "LIVE" || state === "ENDED" ? t.common.attendance : t.common.details}
      </Link>
    );
  };

  const timeSub = (cls: OnlineClassDTO) =>
    tab === "today"
      ? formatDuration(cls.duration_minutes, lang, t)
      : `${formatRelativeDay(cls.starts_at, lang, t)} · ${formatDuration(cls.duration_minutes, lang, t)}`;

  const showAttendance = (cls: OnlineClassDTO) => {
    const state = effectiveState(cls, now);
    return state === "LIVE" || state === "ENDED";
  };

  const renderClassCell = (cls: OnlineClassDTO) => (
    <div className="min-w-0">
      <Link
        to={detailPath(cls)}
        className="font-semibold text-slate-900 underline-offset-2 hover:text-teal-700 hover:underline dark:text-slate-100 dark:hover:text-teal-300"
      >
        {classHeadline(cls)}
      </Link>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-slate-500 dark:text-slate-400">
        <span>{classWithSection(cls)}</span>
        {cls.title && cls.book_name && <span className="truncate">· {cls.title}</span>}
        {cls.series_id && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 text-[11px] leading-5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <CalendarRange size={11} aria-hidden="true" />
            {t.common.series}
          </span>
        )}
      </div>
    </div>
  );

  const statValue = (value: number | null | undefined) => (value === null || value === undefined ? t.common.dash : num(value));

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading
        title={t.list.title}
        subtitle={t.list.subtitle}
        actions={
          <>
            <Link to="/online-classes/recordings" className={btn.secondary}>
              <Film size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{t.list.recordings}</span>
            </Link>
            <Link to="/online-classes/report" className={btn.secondary}>
              <BarChart3 size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{t.list.report}</span>
            </Link>
            {canManage && (
              <Link to="/online-classes/new" className={btn.primary}>
                <Plus size={17} aria-hidden="true" />
                {t.list.newClass}
              </Link>
            )}
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label={t.list.stats.today} value={statValue(stats?.today)} icon={CalendarDays} tone="teal" loading={!stats && loading} />
        <MetricTile
          label={t.list.stats.liveNow}
          value={statValue(stats?.live_now)}
          tone={stats && stats.live_now > 0 ? "emerald" : "slate"}
          live={!!stats && stats.live_now > 0}
          icon={stats && stats.live_now > 0 ? undefined : Video}
          loading={!stats && loading}
        />
        <MetricTile label={t.list.stats.thisWeek} value={statValue(stats?.this_week)} icon={CalendarRange} tone="teal" loading={!stats && loading} />
        <MetricTile
          label={t.list.stats.avgAttendance}
          value={stats?.avg_attendance_30d === null || stats?.avg_attendance_30d === undefined ? t.common.dash : `${num(Math.round(stats.avg_attendance_30d))}%`}
          icon={UserCheck}
          tone="teal"
          loading={!stats && loading}
        />
      </div>

      {/* Live now */}
      {liveItems.length > 0 && (
        <section className={`${panel} relative overflow-hidden border-emerald-200 dark:border-emerald-900/60`} aria-live="polite">
          <span className="absolute inset-y-0 start-0 w-1 bg-emerald-500" aria-hidden="true" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {liveItems.slice(0, 3).map((cls) => {
              const pct = percent(cls.attendance.joined, cls.attendance.total);
              const left = Math.max(0, minutesUntil(cls.ends_at, now));
              return (
                <div key={cls.id} className="flex flex-col gap-4 p-4 ps-5 sm:p-5 sm:ps-6 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
                      <LiveDot />
                      <span className="font-semibold">{t.list.liveLabel}</span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="tabular-nums text-slate-600 dark:text-slate-400">{t.common.endsIn(num(left))}</span>
                    </div>
                    <h2 className="mt-1.5 truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {classHeadline(cls)} <span className="font-normal text-slate-500 dark:text-slate-400">— {classWithSection(cls)}</span>
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-slate-600 dark:text-slate-400">
                      <span>{cls.teacher_name || t.common.noTeacher}</span>
                      <PortalCreatorBadge cls={cls} compact />
                      <span className="tabular-nums">{formatTimeRange(cls.starts_at, cls.ends_at, lang, t)}</span>
                      <PlatformBadge platform={cls.platform} compact />
                    </div>
                  </div>
                  <div className="w-full shrink-0 lg:w-56">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                        <Users size={14} aria-hidden="true" />
                        {t.list.joinedProgress(num(cls.attendance.joined), num(cls.attendance.total))}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950/60">
                      <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-700" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button type="button" className={`${btn.liveSm} h-10 px-4`} onClick={() => join(cls)}>
                      <ExternalLink size={16} aria-hidden="true" />
                      {t.common.goToClass}
                    </button>
                    <Link to={detailPath(cls)} className={`${btn.outlineSm} h-10 px-4`}>
                      {t.list.viewAttendance}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
          {liveItems.length > 3 && (
            <div className="border-t border-slate-100 px-6 py-2.5 text-sm text-emerald-700 dark:border-slate-800 dark:text-emerald-300">
              {t.list.liveMore(num(liveItems.length - 3))}
            </div>
          )}
        </section>
      )}

      {/* List */}
      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 dark:border-slate-800 sm:p-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="-mx-1 overflow-x-auto px-1">
            <div role="tablist" aria-label={t.list.title} className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
              {TABS.map((key) => {
                const active = key === tab;
                const count = counts?.[key];
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => updateParams({ tab: key === "today" ? null : key })}
                    className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm transition ${
                      active
                        ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    }`}
                  >
                    {key === "today" && stats && stats.live_now > 0 && <LiveDot small />}
                    {t.list.tabs[key]}
                    {count !== undefined && (
                      <span
                        className={`min-w-[22px] rounded-full px-1.5 text-center text-xs leading-5 tabular-nums ${
                          active ? "bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200" : "bg-white/70 text-slate-500 dark:bg-slate-900/60 dark:text-slate-400"
                        }`}
                      >
                        {num(count)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="sm:w-44">
              <SelectField small value={classId} onChange={(v) => updateParams({ class: v || null })} ariaLabel={t.list.allClasses}>
                <option value="">{t.list.allClasses}</option>
                {options.classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="sm:w-44">
              <SelectField small value={teacherId} onChange={(v) => updateParams({ teacher: v || null })} ariaLabel={t.list.allTeachers}>
                <option value="">{t.list.allTeachers}</option>
                {options.teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <SearchInput value={search} onChange={setSearch} placeholder={t.list.searchPlaceholder} className="col-span-2 sm:w-64" />
          </div>
        </div>

        {loading && !data ? (
          <ListSkeleton />
        ) : error ? (
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load(false)}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        ) : items.length === 0 ? (
          filtersActive ? (
            <EmptyPanel
              icon={SearchX}
              title={t.list.emptyFiltered}
              action={
                <button
                  type="button"
                  className={btn.secondary}
                  onClick={() => {
                    setSearch("");
                    updateParams({ class: null, teacher: null, q: null });
                  }}
                >
                  {t.list.clearFilters}
                </button>
              }
            />
          ) : (
            <EmptyPanel
              icon={Video}
              title={t.list.empty[tab]}
              hint={tab === "today" || tab === "upcoming" ? t.list.emptyHint : undefined}
              action={
                canManage && (tab === "today" || tab === "upcoming") ? (
                  <Link to="/online-classes/new" className={btn.primary}>
                    <Plus size={17} aria-hidden="true" />
                    {t.list.newClass}
                  </Link>
                ) : undefined
              }
            />
          )
        ) : (
          <div className={refreshing ? "opacity-90 transition-opacity" : "transition-opacity"}>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] border-collapse text-[15px]">
                <thead>
                  <tr className="bg-slate-50 text-start text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="py-3 pe-4 ps-5 text-start font-medium">{t.list.col.time}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.classBook}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.teacher}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.platform}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.attendance}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.status}</th>
                    <th className="py-3 pe-5 ps-4 text-end font-medium">{t.list.col.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((cls, index) => {
                    const state = effectiveState(cls, now);
                    return (
                      <Fragment key={cls.id}>
                        {index === nowIndex && <NowDivider label={t.list.nowMarker(formatTime(now, lang, t))} colSpan={7} />}
                        <tr
                          className={`group border-t border-slate-100 transition-colors hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/30 ${
                            state === "LIVE" ? "bg-emerald-50/40 dark:bg-emerald-950/10" : ""
                          } ${state === "CANCELLED" ? "text-slate-500" : ""}`}
                        >
                          <td className="relative py-3.5 pe-4 ps-5 align-top">
                            {tab === "today" && (
                              <>
                                <span
                                  className={`absolute start-[9px] w-px bg-slate-200 dark:bg-slate-700 ${index === 0 ? "top-6" : "top-0"} ${index === items.length - 1 ? "h-6" : "bottom-0"}`}
                                  aria-hidden="true"
                                />
                                <span className={`absolute start-[5px] top-[22px] h-[9px] w-[9px] rounded-full ring-4 ${stateDotClass(state)}`} aria-hidden="true" />
                              </>
                            )}
                            <div className={`whitespace-nowrap font-semibold tabular-nums text-slate-900 dark:text-slate-100 ${state === "CANCELLED" ? "line-through decoration-rose-400/70" : ""}`}>
                              {formatTime(cls.starts_at, lang, t)}
                            </div>
                            <div className="mt-0.5 whitespace-nowrap text-[13px] text-slate-500 dark:text-slate-400">{timeSub(cls)}</div>
                          </td>
                          <td className="max-w-[280px] px-4 py-3.5 align-top">
                            {renderClassCell(cls)}
                          </td>
                          <td className="px-4 py-3.5 align-top text-slate-700 dark:text-slate-300">
                            {cls.teacher_name || <span className="text-slate-400 dark:text-slate-500">{t.common.dash}</span>}
                            <div className="mt-1"><PortalCreatorBadge cls={cls} compact /></div>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <PlatformBadge platform={cls.platform} />
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <AttendanceMeter joined={cls.attendance.joined} total={cls.attendance.total} show={showAttendance(cls)} />
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <StateChip cls={cls} now={now} />
                          </td>
                          <td className="py-3 pe-4 ps-4 align-top">
                            <div className="flex items-center justify-end gap-1.5">
                              {renderPrimary(cls)}
                              {renderSecondary(cls)}
                              <RowMenu items={menuFor(cls)} label={t.common.moreActions} />
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {items.map((cls, index) => {
                const state = effectiveState(cls, now);
                return (
                  <li key={cls.id}>
                    {index === nowIndex && (
                      <div className="flex items-center gap-2 bg-teal-50/60 px-4 py-1.5 text-xs font-medium text-teal-700 dark:bg-teal-950/30 dark:text-teal-300">
                        <span className="h-px flex-1 bg-teal-300 dark:bg-teal-800" />
                        {t.list.nowMarker(formatTime(now, lang, t))}
                        <span className="h-px flex-1 bg-teal-300 dark:bg-teal-800" />
                      </div>
                    )}
                    <div className={`relative space-y-3 p-4 ps-5 ${state === "LIVE" ? "bg-emerald-50/50 dark:bg-emerald-950/15" : ""}`}>
                      <span className={`absolute inset-y-3 start-0 w-1 rounded-e-full ${STATE_RAIL[state]}`} aria-hidden="true" />
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatTime(cls.starts_at, lang, t)}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{timeSub(cls)}</div>
                        </div>
                        <div className="flex items-center gap-1">
                          <StateChip cls={cls} now={now} />
                          <RowMenu items={menuFor(cls)} label={t.common.moreActions} />
                        </div>
                      </div>
                      {renderClassCell(cls)}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
                        <span>{cls.teacher_name || t.common.noTeacher}</span>
                        <PortalCreatorBadge cls={cls} compact />
                        <PlatformBadge platform={cls.platform} compact />
                        {showAttendance(cls) && (
                          <span className="tabular-nums">
                            {t.common.joinedOf(num(cls.attendance.joined), num(cls.attendance.total))} {t.common.joinedSuffix}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 [&>*]:flex-1">
                        {renderPrimary(cls)}
                        {renderSecondary(cls)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {data && totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">{t.list.pageOf(num(page), num(totalPages))}</span>
            <div className="flex gap-2">
              <button type="button" className={btn.outlineSm} disabled={page <= 1} onClick={() => updateParams({ page: page > 2 ? String(page - 1) : null })}>
                {c.previous}
              </button>
              <button type="button" className={btn.outlineSm} disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
                {c.next}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-teal-100 bg-teal-50/60 px-4 py-3 text-sm text-teal-900 dark:border-teal-900/40 dark:bg-teal-950/20 dark:text-teal-200 sm:flex-row sm:items-center sm:justify-between">
          <span className="leading-relaxed">{t.list.reminderNote}</span>
          {lastUpdated && (
            <button
              type="button"
              onClick={refresh}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg px-2 py-1 text-xs text-teal-800 hover:bg-teal-100 dark:text-teal-300 dark:hover:bg-teal-900/40 sm:self-auto"
              title={t.common.refresh}
            >
              <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
              {t.common.updatedAt(formatTime(lastUpdated, lang, t))}
            </button>
          )}
        </div>
      </section>

      <ClassActionModals action={action} onClose={() => setAction(null)} onDone={refresh} />
    </div>
  );
}

function NowDivider({ label, colSpan }: { label: string; colSpan: number }) {
  return (
    <tr aria-hidden="true">
      <td colSpan={colSpan} className="p-0">
        <div className="relative flex items-center gap-2 py-1 ps-[3px]">
          <span className="h-[13px] w-[13px] shrink-0 rounded-full border-2 border-teal-500 bg-white dark:bg-slate-900" />
          <span className="h-px flex-1 bg-teal-400/70 dark:bg-teal-700" />
          <span className="rounded-full bg-teal-600 px-2.5 text-xs leading-5 text-white dark:bg-teal-700">{label}</span>
          <span className="h-px w-6 bg-teal-400/70 dark:bg-teal-700" />
        </div>
      </td>
    </tr>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="w-20 space-y-2">
            <div className="h-4 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3 w-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="flex-1 space-y-2">
            <div className="h-4 w-48 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="hidden h-6 w-24 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800 md:block" />
          <div className="hidden h-6 w-20 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800 md:block" />
          <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-700" />
        </div>
      ))}
    </div>
  );
}
