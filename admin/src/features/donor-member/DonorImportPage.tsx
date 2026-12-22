import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronUp, DatabaseZap, Download, RefreshCw, UserPlus, Link2, X } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { donorMemberApi } from "../../services/donorMemberApi";
import { accountsPrintText } from "../accounts/accounts.text";
import { useAccountOptions } from "../accounts/useAccountOptions";
import { donorMemberText } from "./donorMember.text";
import { donorPortalText } from "./donorPortal.text";
import {
  DONOR_FREQUENCIES,
  type DonorArea,
  type DonorFrequency,
  type DonorImportEntry,
  type DonorImportFilter,
  type DonorImportGroup,
  type DonorImportItem,
  type DonorImportResult,
  type DonorMemberListItem,
  type DonorMemberType,
} from "./donorMember.types";
import { currentMonthDhaka, displayDate, taka, toAsciiNumber } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, MemberAvatar, MetricTile, PageHeading, panel, SelectField, Spinner } from "./components/DonorBits";

const SEARCH_DEBOUNCE_MS = 400;
const MIN_COUNTS = [1, 2, 3, 5, 10];

type Action = "create" | "link" | "skip";

type RowPlan = {
  action: Action;
  name: string;
  phone: string;
  address: string;
  typeId: string;
  areaId: string;
  pledgeOn: boolean;
  pledgeAmount: string;
  frequency: DonorFrequency;
  startMonth: string;
  link: { memberNo: number; name: string } | null;
};

const planFor = (group: DonorImportGroup): RowPlan => ({
  action: group.match ? "link" : "skip",
  name: group.name,
  phone: group.phone ?? "",
  address: group.address ?? "",
  typeId: "",
  areaId: "",
  pledgeOn: false,
  pledgeAmount: "",
  frequency: "MONTHLY",
  startMonth: currentMonthDhaka(),
  link: group.match,
});

const rowError = (plan: RowPlan | undefined) => {
  if (!plan || plan.action === "skip") return "";
  if (plan.action === "create" && !plan.name.trim()) return "name";
  if (plan.action === "link" && !plan.link) return "member";
  return "";
};

export default function DonorImportPage() {
  const t = useText(donorMemberText);
  const im = useText(donorPortalText).import;
  const lang = useLang();
  const { incomeFunds } = useAccountOptions();

  const [filter, setFilter] = useState<DonorImportFilter>({ minCount: 1 });
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [groups, setGroups] = useState<DonorImportGroup[]>([]);
  const [totalGroups, setTotalGroups] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [plans, setPlans] = useState<Record<string, RowPlan>>({});
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  const [entries, setEntries] = useState<Record<string, DonorImportEntry[] | "loading" | "error">>({});
  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<DonorImportResult | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    donorMemberApi.types().then(setTypes).catch(() => undefined);
    donorMemberApi.areas().then((list) => setAreas(list.filter((a) => a.id && a.isActive))).catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const params: DonorImportFilter = {
        from: filter.from || undefined,
        to: filter.to || undefined,
        fund: filter.fund || undefined,
        minCount: filter.minCount || 1,
        search: debounced ? localizeDigits(debounced, "en") : undefined,
      };
      const res = await donorMemberApi.importCandidates(params);
      if (id !== seq.current) return;
      setGroups(res.groups);
      setTotalGroups(res.totalGroups);
      // Keep choices already made for groups that are still listed.
      setPlans((prev) => Object.fromEntries(res.groups.map((g) => [g.key, prev[g.key] ?? planFor(g)])));
      setError(false);
    } catch {
      if (id === seq.current) setError(true);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [filter, debounced]);

  useEffect(() => {
    void load();
  }, [load]);

  // Entries are filtered by date/fund too - drop the cache when those change.
  useEffect(() => {
    setEntries({});
    setOpenKeys({});
  }, [filter.from, filter.to, filter.fund]);

  const toggleEntries = (key: string) => {
    const next = !openKeys[key];
    setOpenKeys((prev) => ({ ...prev, [key]: next }));
    if (next && (!entries[key] || entries[key] === "error")) {
      setEntries((prev) => ({ ...prev, [key]: "loading" }));
      donorMemberApi
        .importEntries(key, { from: filter.from || undefined, to: filter.to || undefined, fund: filter.fund || undefined })
        .then((list) => setEntries((prev) => ({ ...prev, [key]: list })))
        .catch(() => setEntries((prev) => ({ ...prev, [key]: "error" })));
    }
  };

  const update = (key: string, patch: Partial<RowPlan>) => setPlans((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const bulk = (mode: "matched" | "restNew" | "skip") =>
    setPlans((prev) => {
      const next = { ...prev };
      for (const group of groups) {
        const plan = next[group.key] ?? planFor(group);
        if (mode === "skip") next[group.key] = { ...plan, action: "skip" };
        else if (mode === "matched" && group.match) next[group.key] = { ...plan, action: "link", link: plan.link ?? group.match };
        else if (mode === "restNew" && plan.action === "skip" && !group.match) next[group.key] = { ...plan, action: "create" };
      }
      return next;
    });

  const counts = useMemo(() => {
    let create = 0;
    let link = 0;
    let entryCount = 0;
    let invalid = 0;
    for (const group of groups) {
      const plan = plans[group.key];
      if (!plan || plan.action === "skip") continue;
      if (plan.action === "create") create += 1;
      else link += 1;
      entryCount += group.accountIds.length || group.count;
      if (rowError(plan)) invalid += 1;
    }
    return { create, link, entries: entryCount, invalid };
  }, [groups, plans]);

  const buildItems = (): DonorImportItem[] =>
    groups.flatMap((group): DonorImportItem[] => {
      const plan = plans[group.key];
      if (!plan || plan.action === "skip" || !group.accountIds.length) return [];
      if (plan.action === "link" && plan.link) return [{ accountIds: group.accountIds, memberNo: plan.link.memberNo }];
      if (plan.action !== "create") return [];
      const pledgeAmount = toAsciiNumber(plan.pledgeAmount);
      return [
        {
          accountIds: group.accountIds,
          create: {
            name: plan.name.trim(),
            phone: localizeDigits(plan.phone.trim(), "en") || undefined,
            address: plan.address.trim() || undefined,
            typeId: plan.typeId ? Number(plan.typeId) : undefined,
            areaId: plan.areaId ? Number(plan.areaId) : undefined,
            pledge:
              plan.pledgeOn && Number.isFinite(pledgeAmount) && pledgeAmount > 0
                ? { amount: pledgeAmount, frequency: plan.frequency, startMonth: plan.startMonth || currentMonthDhaka() }
                : undefined,
          },
        },
      ];
    });

  const apply = () => {
    if (counts.create + counts.link === 0) {
      useToastStore.getState().show(im.nothing, "error");
      return;
    }
    if (counts.invalid > 0) {
      setShowErrors(true);
      useToastStore.getState().show(im.fixErrors, "error");
      return;
    }
    const n = (v: number) => localizeDigits(v, lang);
    useConfirmStore.getState().show({
      title: im.confirmTitle,
      message: im.confirmMessage(n(counts.create), n(counts.link), n(counts.entries)),
      confirmText: im.apply,
      onConfirm: async () => {
        setApplying(true);
        try {
          const res = await donorMemberApi.applyImport(buildItems());
          setResult(res);
          setOpenKeys({});
          setEntries({});
          setShowErrors(false);
          void load();
        } catch {
          // interceptor toasts
        } finally {
          setApplying(false);
        }
      },
    });
  };

  const fundNames = incomeFunds.map((fund) => fund.name);

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-28">
      <PageHeading title={im.title} subtitle={im.subtitle} backTo="/donor-members" backLabel={t.common.backToList} />

      <p className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
        {im.lockWarning}
      </p>

      {/* Step 1 - filter */}
      <section className={`${panel} p-4 sm:p-5`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1.6fr]">
          <FormField label={im.from}>
            <input type="date" className={field.input} value={filter.from ?? ""} onChange={(e) => setFilter((prev) => ({ ...prev, from: e.target.value }))} />
          </FormField>
          <FormField label={im.to}>
            <input type="date" className={field.input} value={filter.to ?? ""} onChange={(e) => setFilter((prev) => ({ ...prev, to: e.target.value }))} />
          </FormField>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{im.fund}</span>
            <SelectField value={filter.fund ?? ""} onChange={(v) => setFilter((prev) => ({ ...prev, fund: v }))} ariaLabel={im.fund}>
              <option value="">{im.allFunds}</option>
              {fundNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{im.minCount}</span>
            <SelectField value={filter.minCount ?? 1} onChange={(v) => setFilter((prev) => ({ ...prev, minCount: Number(v) }))} ariaLabel={im.minCount}>
              {MIN_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {im.minCountOption(localizeDigits(count, lang))}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{im.search}</span>
            <SearchInput value={search} onChange={setSearch} placeholder={im.search} size="lg" className="w-full" />
          </div>
        </div>
      </section>

      {/* Step 2 - candidates */}
      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {loading ? <Spinner /> : im.groupsFound(localizeDigits(groups.length, lang), localizeDigits(totalGroups, lang))}
          </p>
          {groups.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn.outlineSm} onClick={() => bulk("matched")}>
                <Link2 size={14} aria-hidden="true" />
                {im.bulk.allMatched}
              </button>
              <button type="button" className={btn.outlineSm} onClick={() => bulk("restNew")}>
                <UserPlus size={14} aria-hidden="true" />
                {im.bulk.restNew}
              </button>
              <button type="button" className={btn.outlineSm} onClick={() => bulk("skip")}>
                <X size={14} aria-hidden="true" />
                {im.bulk.allSkip}
              </button>
            </div>
          )}
        </div>

        {loading && groups.length === 0 ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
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
        ) : groups.length === 0 ? (
          <EmptyPanel icon={DatabaseZap} title={im.empty} hint={im.emptyHint} />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {groups.map((group) => (
              <CandidateRow
                key={group.key}
                group={group}
                plan={plans[group.key] ?? planFor(group)}
                open={!!openKeys[group.key]}
                entries={entries[group.key]}
                types={types}
                areas={areas}
                showError={showErrors}
                onToggle={() => toggleEntries(group.key)}
                onChange={(patch) => update(group.key, patch)}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Step 3 - apply bar */}
      {groups.length > 0 && (
        <div className="sticky bottom-3 z-10">
          <div className={`${panel} flex flex-col gap-3 p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between sm:px-5`}>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              {im.summary(localizeDigits(counts.create, lang), localizeDigits(counts.link, lang), localizeDigits(counts.entries, lang))}
            </p>
            <button type="button" className={btn.primary} onClick={apply} disabled={applying || counts.create + counts.link === 0}>
              {applying ? <Spinner light /> : <Download size={16} aria-hidden="true" />}
              {applying ? im.applying : im.apply}
            </button>
          </div>
        </div>
      )}

      {result && (
        <Modal open title={im.resultTitle} onClose={() => setResult(null)} maxWidthClassName="max-w-lg">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <MetricTile label={im.result.created} value={localizeDigits(result.created, lang)} tone="emerald" />
              <MetricTile label={im.result.linked} value={localizeDigits(result.linked, lang)} tone="teal" />
              <MetricTile label={im.result.payments} value={localizeDigits(result.payments, lang)} tone="slate" />
              <MetricTile label={im.result.skipped} value={localizeDigits(result.skipped, lang)} tone={result.skipped > 0 ? "amber" : "slate"} />
            </div>
            {result.skipped > 0 && <p className="text-sm text-slate-600 dark:text-slate-400">{im.resultSkippedHint}</p>}
            <div className="flex justify-end">
              <button type="button" className={btn.primary} onClick={() => setResult(null)}>
                {im.close}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CandidateRow({
  group,
  plan,
  open,
  entries,
  types,
  areas,
  showError,
  onToggle,
  onChange,
}: {
  group: DonorImportGroup;
  plan: RowPlan;
  open: boolean;
  entries: DonorImportEntry[] | "loading" | "error" | undefined;
  types: DonorMemberType[];
  areas: DonorArea[];
  showError: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<RowPlan>) => void;
}) {
  const t = useText(donorMemberText);
  const im = useText(donorPortalText).import;
  const ap = useText(accountsPrintText);
  const lang = useLang();
  const err = showError ? rowError(plan) : "";
  const actions: Action[] = ["create", "link", "skip"];
  const range =
    group.firstDate && group.lastDate && group.firstDate !== group.lastDate
      ? `${displayDate(group.firstDate, lang)} – ${displayDate(group.lastDate, lang)}`
      : displayDate(group.firstDate || group.lastDate, lang);

  return (
    <li className={`px-4 py-3 sm:px-5 ${err ? "bg-rose-50/60 dark:bg-rose-950/20" : plan.action === "skip" ? "" : "bg-teal-50/30 dark:bg-teal-950/10"}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{group.name || t.common.dash}</p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            {group.phone ? localizeDigits(group.phone, lang) : t.common.dash}
            {group.address && <> · {group.address}</>}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-600 dark:text-slate-400">
            <span>
              {im.col.entries}: <b className="tabular-nums">{localizeDigits(group.count, lang)}</b>
            </span>
            <span>
              {im.col.total}: <b className="tabular-nums text-emerald-700 dark:text-emerald-400">{taka(group.total, lang)}</b>
            </span>
            {range && <span className="tabular-nums">{range}</span>}
            {group.funds.length > 0 && <span>{group.funds.join(", ")}</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {group.match ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                {im.match(localizeDigits(group.match.memberNo, lang), group.match.name)}
              </span>
            ) : (
              <span className="inline-flex rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">{im.noMatch}</span>
            )}
            <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-300" onClick={onToggle}>
              {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
              {open ? im.hideEntries : im.showEntries}
            </button>
          </div>
        </div>

        <div role="radiogroup" aria-label={im.col.action} className="inline-flex shrink-0 self-start rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900 lg:self-center">
          {actions.map((action) => (
            <button
              key={action}
              type="button"
              role="radio"
              aria-checked={plan.action === action}
              onClick={() => onChange({ action, link: action === "link" ? plan.link ?? group.match : plan.link })}
              className={`h-8 rounded-lg px-3 text-sm transition ${
                plan.action === action
                  ? action === "skip"
                    ? "bg-slate-200 font-medium text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                    : "bg-teal-700 font-medium text-white dark:bg-teal-600"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {im.action[action]}
            </button>
          ))}
        </div>
      </div>

      {plan.action === "create" && <NewMemberFields plan={plan} types={types} areas={areas} nameError={err === "name"} onChange={onChange} />}
      {plan.action === "link" && (
        <MemberPicker value={plan.link} error={err === "member"} onChange={(link) => onChange({ link })} />
      )}

      {open && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          {entries === "loading" || !entries ? (
            <p className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
              <Spinner /> {im.entriesLoading}
            </p>
          ) : entries === "error" ? (
            <p className="px-4 py-3 text-sm text-rose-600 dark:text-rose-400">{t.common.loadFailed}</p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-3 py-2 text-start font-medium">{im.entryCol.date}</th>
                  <th className="px-3 py-2 text-start font-medium">{im.entryCol.receipt}</th>
                  <th className="px-3 py-2 text-start font-medium">{im.entryCol.fund}</th>
                  <th className="px-3 py-2 text-start font-medium">{im.entryCol.method}</th>
                  <th className="px-3 py-2 text-start font-medium">{im.entryCol.description}</th>
                  <th className="px-3 py-2 text-end font-medium">{im.entryCol.amount}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 tabular-nums text-slate-700 dark:text-slate-300">{displayDate(entry.entryDate, lang)}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600 dark:text-slate-400">{entry.receiptNo ? localizeDigits(entry.receiptNo, lang) : t.common.dash}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{[entry.fund, entry.category].filter(Boolean).join(" / ") || t.common.dash}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                      {(entry.paymentMethod && ap.methodNames[entry.paymentMethod.toUpperCase()]) || entry.paymentMethod || t.common.dash}
                    </td>
                    <td className="max-w-[280px] truncate px-3 py-2 text-slate-600 dark:text-slate-400" title={entry.description ?? undefined}>
                      {entry.description || t.common.dash}
                    </td>
                    <td className="px-3 py-2 text-end font-semibold tabular-nums text-slate-800 dark:text-slate-200">{taka(entry.amount, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </li>
  );
}

function NewMemberFields({
  plan,
  types,
  areas,
  nameError,
  onChange,
}: {
  plan: RowPlan;
  types: DonorMemberType[];
  areas: DonorArea[];
  nameError: boolean;
  onChange: (patch: Partial<RowPlan>) => void;
}) {
  const t = useText(donorMemberText);
  const nm = useText(donorPortalText).import.newMember;
  const lang = useLang();
  const activeTypes = types.filter((type) => type.isActive || String(type.id) === plan.typeId);

  const pickType = (value: string) => {
    const type = types.find((item) => String(item.id) === value);
    onChange({
      typeId: value,
      ...(type ? { frequency: type.frequency, pledgeAmount: plan.pledgeAmount || (type.defaultAmount ? String(type.defaultAmount) : "") } : {}),
    });
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FormField label={nm.name} required error={nameError ? nm.nameRequired : undefined}>
          <input className={`${field.input} ${nameError ? field.invalid : ""}`} maxLength={200} value={plan.name} onChange={(e) => onChange({ name: e.target.value })} />
        </FormField>
        <FormField label={nm.phone}>
          <input className={field.input} inputMode="tel" maxLength={30} value={localizeDigits(plan.phone, lang)} onChange={(e) => onChange({ phone: localizeDigits(e.target.value, "en") })} />
        </FormField>
        <FormField label={nm.address}>
          <input className={field.input} maxLength={255} value={plan.address} onChange={(e) => onChange({ address: e.target.value })} />
        </FormField>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>{nm.type}</span>
          <SelectField value={plan.typeId} onChange={pickType} ariaLabel={nm.type}>
            <option value="">{nm.noType}</option>
            {activeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>{nm.area}</span>
          <SelectField value={plan.areaId} onChange={(v) => onChange({ areaId: v })} ariaLabel={nm.area}>
            <option value="">{nm.noArea}</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </SelectField>
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
        <input type="checkbox" checked={plan.pledgeOn} onChange={(e) => onChange({ pledgeOn: e.target.checked })} className="h-[18px] w-[18px] accent-teal-600" />
        {nm.pledge}
      </label>
      {plan.pledgeOn && (
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label={nm.pledgeAmount}>
            <input
              className={field.input}
              inputMode="decimal"
              value={localizeDigits(plan.pledgeAmount, lang)}
              onChange={(e) => onChange({ pledgeAmount: localizeDigits(e.target.value, "en").replace(/[^\d.]/g, "") })}
            />
          </FormField>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{nm.frequency}</span>
            <SelectField value={plan.frequency} onChange={(v) => onChange({ frequency: v as DonorFrequency })} ariaLabel={nm.frequency}>
              {DONOR_FREQUENCIES.map((freq) => (
                <option key={freq} value={freq}>
                  {t.common.frequency[freq]}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField label={nm.startMonth}>
            <input type="month" className={field.input} value={plan.startMonth} onChange={(e) => onChange({ startMonth: e.target.value })} />
          </FormField>
        </div>
      )}
    </div>
  );
}

/** বিদ্যমান সদস্য বাছাই - shared SearchInput, matches only নাম / সদস্য নং / ফোন (backend). */
function MemberPicker({
  value,
  error,
  onChange,
}: {
  value: { memberNo: number; name: string } | null;
  error: boolean;
  onChange: (value: { memberNo: number; name: string } | null) => void;
}) {
  const t = useText(donorMemberText);
  const lm = useText(donorPortalText).import.linkMember;
  const lang = useLang();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<DonorMemberListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setMatches([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const id = ++seq.current;
    const timer = window.setTimeout(async () => {
      try {
        const res = await donorMemberApi.list({ search: localizeDigits(q, "en"), pageSize: 8 }, true);
        if (id === seq.current) setMatches(res.items);
      } catch {
        if (id === seq.current) setMatches([]);
      } finally {
        if (id === seq.current) setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  if (value) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
        <span className="text-slate-500 dark:text-slate-400">{lm.label}:</span>
        <Link to={`/donor-members/${value.memberNo}`} className="font-medium text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-300">
          {lm.selected(localizeDigits(value.memberNo, lang), value.name)}
        </Link>
        <button type="button" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300" onClick={() => onChange(null)}>
          {lm.change}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 max-w-md">
      <SearchInput value={query} onChange={setQuery} placeholder={t.common.searchPlaceholder} size="md" className="w-full" aria-invalid={error || undefined}>
        {query.trim() && (
          <div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900">
            {searching && matches.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
                <Spinner />
              </div>
            ) : matches.length === 0 ? (
              <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">{lm.noMatch}</div>
            ) : (
              <ul className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {matches.map((item) => (
                  <li key={item.memberNo}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        onChange({ memberNo: item.memberNo, name: item.name });
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2 text-start transition hover:bg-teal-50 dark:hover:bg-teal-950/30"
                    >
                      <MemberAvatar src={item.photoUrl} name={item.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-slate-900 dark:text-slate-100">{item.name}</span>
                        <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                          {t.common.memberNo} {localizeDigits(item.memberNo, lang)}
                          {item.phone && <> · {localizeDigits(item.phone, lang)}</>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </SearchInput>
      {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{lm.required}</p>}
    </div>
  );
}
