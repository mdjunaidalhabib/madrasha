import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BarChart3, Eye, HandCoins, HandHeart, Layers, Pencil, Plus, RefreshCw, SearchX, UserCheck, UserRoundCheck, Users, Wallet } from "lucide-react";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { CardInfoList, CardInfoRow } from "../../components/common/CardInfoList";
import { PhoneWithActions } from "../../components/common/PhoneActions";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import {
  DONOR_STATUSES,
  type DonorArea,
  type DonorCollector,
  type DonorMemberListResponse,
  type DonorMemberStatus,
  type DonorMemberType,
} from "./donorMember.types";
import { collectorPath, displayDate, taka } from "./donorMemberFormat";
import {
  btn,
  DueBadge,
  EmptyPanel,
  MemberAvatar,
  MemberStatusChip,
  MetricTile,
  PageHeading,
  panel,
  RowMenu,
  SelectField,
  useDonorPerms,
  type RowMenuItem,
} from "./components/DonorBits";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 350;

/** Area filter value: the area id, or "n:<name>" for a legacy id-less area. */
const areaValue = (area: DonorArea) => (area.id ? String(area.id) : `n:${area.name}`);

const isStatus = (value: string | null): value is DonorMemberStatus => !!value && (DONOR_STATUSES as string[]).includes(value);

export default function DonorMemberListPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText).common;
  const lang = useLang();
  const navigate = useNavigate();
  const { canManage, canCollect, canRead } = useDonorPerms();
  const num = (n: number) => localizeDigits(n, lang);

  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const status = isStatus(params.get("status")) ? (params.get("status") as DonorMemberStatus) : "";
  const typeId = params.get("type") || "";
  const area = params.get("area") || "";
  const collectorId = params.get("collector") || "";
  const dueOnly = params.get("due") === "only";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [search, setSearch] = useState(q);
  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [data, setData] = useState<DonorMemberListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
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

  useEffect(() => {
    if (search.trim() === q) return;
    const timer = window.setTimeout(() => updateParams({ q: search.trim() || null }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, q, updateParams]);

  useEffect(() => {
    donorMemberApi.types().then(setTypes).catch(() => undefined);
    donorMemberApi.areas().then(setAreas).catch(() => undefined);
    if (canManage || canRead) donorMemberApi.collectors().then(setCollectors).catch(() => undefined);
  }, [canManage, canRead]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await donorMemberApi.list(
        {
          search: q || undefined,
          status: status || undefined,
          typeId: typeId ? Number(typeId) : undefined,
          area: area.startsWith("n:") ? area.slice(2) : undefined,
          areaId: area && !area.startsWith("n:") ? Number(area) : undefined,
          collectorId: collectorId ? Number(collectorId) : undefined,
          due: dueOnly ? "only" : undefined,
          page,
          pageSize: PAGE_SIZE,
        },
        true,
      );
      if (id !== requestId.current) return;
      setData(res);
      setError(false);
    } catch {
      if (id === requestId.current) setError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [q, status, typeId, area, collectorId, dueOnly, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items ?? [];
  const filtersActive = Boolean(q || status || typeId || area || collectorId || dueOnly);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const detailPath = (memberNo: number) => `/donor-members/${memberNo}`;

  const menuFor = (memberNo: number): RowMenuItem[] => [
    { label: t.common.details, icon: Eye, onClick: () => navigate(detailPath(memberNo)) },
    { label: t.common.collect, icon: HandCoins, onClick: () => navigate(`/donor-members/collect?member=${memberNo}`), hidden: !canCollect },
    { label: t.common.edit, icon: Pencil, onClick: () => navigate(`${detailPath(memberNo)}/edit`), hidden: !canManage },
  ];

  const pledgeText = (item: DonorMemberListResponse["items"][number]) =>
    item.pledge ? t.common.perFrequency(formatNumber(item.pledge.amount, lang), t.common.frequencyUnit[item.pledge.frequency]) : t.common.dash;

  const clearFilters = () => {
    setSearch("");
    updateParams({ q: null, status: null, type: null, area: null, collector: null, due: null });
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading
        title={t.list.title}
        subtitle={t.list.subtitle}
        actions={
          <>
            <Link to="/donor-members/reports/dues" className={btn.secondary}>
              <BarChart3 size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{t.list.reports}</span>
            </Link>
            {canManage && (
              <Link to="/donor-members/collectors" className={btn.secondary}>
                <UserRoundCheck size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{o.collector}</span>
              </Link>
            )}
            {canManage && (
              <Link to="/donor-members/types" className={btn.secondary}>
                <Layers size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{t.list.types}</span>
              </Link>
            )}
            {canCollect && (
              <Link to="/donor-members/collect" className={btn.secondary}>
                <HandCoins size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{t.list.collect}</span>
              </Link>
            )}
            {canManage && (
              <Link to="/donor-members/new" className={btn.primary}>
                <Plus size={17} aria-hidden="true" />
                {t.list.newMember}
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricTile label={t.list.chips.members} value={num(data?.summary.members ?? 0)} icon={Users} tone="teal" loading={!data && loading} />
        <MetricTile label={t.list.chips.active} value={num(data?.summary.active ?? 0)} icon={UserCheck} tone="emerald" loading={!data && loading} />
        <MetricTile
          label={t.list.chips.totalDue}
          value={taka(data?.summary.totalDue ?? 0, lang)}
          icon={Wallet}
          tone={(data?.summary.totalDue ?? 0) > 0 ? "rose" : "slate"}
          loading={!data && loading}
        />
      </div>

      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 dark:border-slate-800 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput value={search} onChange={setSearch} placeholder={t.common.searchPlaceholder} className="w-full lg:w-72" />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="sm:w-40">
              <SelectField small value={status} onChange={(v) => updateParams({ status: v || null })} ariaLabel={t.list.allStatuses}>
                <option value="">{t.list.allStatuses}</option>
                {DONOR_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t.common.memberStatus[s]}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="sm:w-44">
              <SelectField small value={typeId} onChange={(v) => updateParams({ type: v || null })} ariaLabel={t.list.allTypes}>
                <option value="">{t.list.allTypes}</option>
                {types.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="sm:w-44">
              <SelectField small value={area} onChange={(v) => updateParams({ area: v || null })} ariaLabel={t.list.allAreas}>
                <option value="">{t.list.allAreas}</option>
                {areas.map((a) => (
                  <option key={areaValue(a)} value={areaValue(a)}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            </div>
            {collectors.length > 0 && (
              <div className="sm:w-44">
                <SelectField small value={collectorId} onChange={(v) => updateParams({ collector: v || null })} ariaLabel={o.allCollectors}>
                  <option value="">{o.allCollectors}</option>
                  {collectors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={dueOnly}
                onChange={(e) => updateParams({ due: e.target.checked ? "only" : null })}
                className="h-4 w-4 accent-teal-600"
              />
              {t.list.dueOnly}
            </label>
          </div>
        </div>

        {loading && !data ? (
          <ListSkeleton />
        ) : error ? (
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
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
                <button type="button" className={btn.secondary} onClick={clearFilters}>
                  {t.list.clearFilters}
                </button>
              }
            />
          ) : (
            <EmptyPanel
              icon={HandHeart}
              title={t.list.empty}
              hint={t.list.emptyHint}
              action={
                canManage ? (
                  <Link to="/donor-members/new" className={btn.primary}>
                    <Plus size={17} aria-hidden="true" />
                    {t.list.newMember}
                  </Link>
                ) : undefined
              }
            />
          )
        ) : (
          <div className={loading ? "opacity-70 transition-opacity" : "transition-opacity"}>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[980px] border-collapse text-[15px]">
                <thead>
                  <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="py-3 pe-4 ps-5 text-start font-medium">{t.list.col.member}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.type}</th>
                    <th className="px-4 py-3 text-start font-medium">{o.collector}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.pledge}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.due}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.lastPaid}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.list.col.status}</th>
                    <th className="py-3 pe-5 ps-4 text-end font-medium">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.memberNo} className="border-t border-slate-100 transition-colors hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/30">
                      <td className="py-3 pe-4 ps-5">
                        <Link to={detailPath(item.memberNo)} className="group flex items-center gap-3">
                          <MemberAvatar src={item.photoUrl} name={item.name} />
                          <span className="min-w-0">
                            <span className="block font-semibold text-slate-900 group-hover:text-teal-700 group-hover:underline dark:text-slate-100 dark:group-hover:text-teal-300">
                              {item.name}
                            </span>
                            <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                              {t.common.memberNo} {num(item.memberNo)}
                              {item.phone && <> · {localizeDigits(item.phone, lang)}</>}
                              {item.area && <> · {item.area}</>}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{item.type?.name || <span className="text-slate-400">{t.common.dash}</span>}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {item.collector ? (
                          canManage && item.collector.id ? (
                            <Link to={collectorPath(item.collector.id)} className="hover:text-teal-700 hover:underline dark:hover:text-teal-300">
                              {item.collector.name}
                            </Link>
                          ) : (
                            item.collector.name
                          )
                        ) : (
                          <span className="text-slate-400">{t.common.dash}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">{pledgeText(item)}</td>
                      <td className="px-4 py-3">
                        <DueBadge amount={item.totalDue} text={taka(item.totalDue, lang)} noDueText={t.common.noDue} />
                        {item.advanceBalance > 0 && (
                          <span className="mt-1 block text-xs text-sky-700 dark:text-sky-300">
                            {t.common.advance}: {taka(item.advanceBalance, lang)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-400">{item.lastPaidOn ? displayDate(item.lastPaidOn, lang) : t.common.never}</td>
                      <td className="px-4 py-3">
                        <MemberStatusChip status={item.status} />
                      </td>
                      <td className="py-3 pe-4 ps-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {canCollect && item.status === "ACTIVE" && (
                            <Link to={`/donor-members/collect?member=${item.memberNo}`} className={btn.soft}>
                              <HandCoins size={15} aria-hidden="true" />
                              {t.common.collect}
                            </Link>
                          )}
                          <RowMenu items={menuFor(item.memberNo)} label={t.common.moreActions} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 md:hidden">
              {items.map((item) => (
                <li key={item.memberNo} className="flex min-w-0 flex-col rounded-xl border border-slate-200 p-3 shadow-sm dark:border-slate-700">
                  <div className="mb-1 flex items-start gap-3 border-b border-slate-100 pb-3 max-[359px]:gap-2 dark:border-slate-800">
                    <MemberAvatar src={item.photoUrl} name={item.name} />
                    <div className="min-w-0 flex-1">
                      <Link to={detailPath(item.memberNo)} className="block break-words text-base font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 whitespace-nowrap max-[359px]:gap-x-1">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {t.common.memberNo} {num(item.memberNo)}
                        </span>
                        <MemberStatusChip status={item.status} />
                      </div>
                    </div>
                  </div>

                  <CardInfoList>
                    <CardInfoRow label={t.common.phone}>
                      {item.phone ? <span className="-mr-1.5 flex justify-end"><PhoneWithActions phone={item.phone} alignEnd /></span> : t.common.dash}
                    </CardInfoRow>
                    <CardInfoRow label={t.common.area}>{item.area || t.common.dash}</CardInfoRow>
                    <CardInfoRow label={t.list.col.type}>{item.type?.name || t.common.dash}</CardInfoRow>
                    <CardInfoRow label={o.collector}>{item.collector?.name || t.common.dash}</CardInfoRow>
                    <CardInfoRow label={t.common.pledge}>{pledgeText(item)}</CardInfoRow>
                    <CardInfoRow label={t.common.due}>
                      <DueBadge amount={item.totalDue} text={taka(item.totalDue, lang)} noDueText={t.common.noDue} />
                    </CardInfoRow>
                    {item.advanceBalance > 0 && <CardInfoRow label={t.common.advance}>{taka(item.advanceBalance, lang)}</CardInfoRow>}
                    <CardInfoRow label={t.common.lastPaid}>{item.lastPaidOn ? displayDate(item.lastPaidOn, lang) : t.common.never}</CardInfoRow>
                  </CardInfoList>

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                    <Link to={detailPath(item.memberNo)} className="inline-flex h-9 items-center justify-center rounded-md text-sm font-medium transition flex-1 whitespace-nowrap px-1 border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                      {t.common.details}
                    </Link>
                    {canCollect && (
                      <Link to={`/donor-members/collect?member=${item.memberNo}`} className="inline-flex h-9 items-center justify-center rounded-md text-sm font-medium transition flex-1 whitespace-nowrap bg-teal-600 px-1 text-white hover:bg-teal-700">
                        {t.common.collect}
                      </Link>
                    )}
                    {canManage && (
                      <Link
                        to={`${detailPath(item.memberNo)}/edit`}
                        aria-label={`${t.common.edit}: ${item.name}`}
                        title={t.common.edit}
                        className="inline-flex h-9 items-center justify-center rounded-md text-sm font-medium transition w-9 shrink-0 border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {data && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">
              {t.list.totalCount(num(data.total))}
              {totalPages > 1 && <> · {t.common.pageOf(num(page), num(totalPages))}</>}
            </span>
            {totalPages > 1 && (
              <div className="flex gap-2">
                <button type="button" className={btn.outlineSm} disabled={page <= 1} onClick={() => updateParams({ page: page > 2 ? String(page - 1) : null })}>
                  {t.common.previous}
                </button>
                <button type="button" className={btn.outlineSm} disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
                  {t.common.next}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="h-11 w-11 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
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
