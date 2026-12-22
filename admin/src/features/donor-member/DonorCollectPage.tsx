import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeftRight, ExternalLink, HandCoins, Search } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { donorMemberApi } from "../../services/donorMemberApi";
import { useAccountOptions } from "../accounts/useAccountOptions";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type {
  DonorCollector,
  DonorMemberListItem,
  DonorMemberType,
  DonorPaymentBody,
  DonorReceipt,
  DonorReceiptBook,
  DonorStatement,
} from "./donorMember.types";
import { monthLabel, taka, toAsciiNumber, todayDhaka } from "./donorMemberFormat";
import {
  btn,
  DueBadge,
  EmptyPanel,
  field,
  FormField,
  MemberAvatar,
  MemberStatusChip,
  PageHeading,
  panel,
  PERIOD_TONE,
  SelectField,
  Spinner,
  useDonorPerms,
} from "./components/DonorBits";
import { ReceiptLeafField } from "./components/DonorOpsBits";
import { apiErrorMessage, needsForce } from "./donorOpsHelpers";
import DonorReceiptModal from "./components/DonorReceiptModal";

const SEARCH_DEBOUNCE_MS = 300;
const MAX_PERIOD_CHIPS = 12;

type CollectForm = {
  amount: string;
  paidOn: string;
  method: string;
  fundName: string;
  categoryName: string;
  note: string;
  sendSms: boolean;
  collectorId: string;
  leaf: string;
};

const findType = (types: DonorMemberType[], data: DonorStatement) => {
  const id = data.member.typeId ?? data.member.type?.id;
  return types.find((type) => type.id === id) ?? null;
};

export default function DonorCollectPage() {
  const t = useText(donorMemberText);
  const c = t.collect;
  const o = useText(donorOpsText);
  const lang = useLang();
  const { canManage } = useDonorPerms();
  const [params, setParams] = useSearchParams();
  const memberParam = Number(params.get("member")) || 0;
  const { incomeFunds, paymentMethods, loading: optionsLoading } = useAccountOptions();

  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<DonorMemberListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [statement, setStatement] = useState<DonorStatement | null>(null);
  const [loadingMember, setLoadingMember] = useState(false);
  const [form, setForm] = useState<CollectForm>({
    amount: "",
    paidOn: todayDhaka(),
    method: "",
    fundName: "",
    categoryName: "",
    note: "",
    sendSms: true,
    collectorId: "",
    leaf: "",
  });
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [books, setBooks] = useState<DonorReceiptBook[] | null>(null);
  const [leafError, setLeafError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [fundError, setFundError] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<DonorReceipt | null>(null);
  const searchSeq = useRef(0);
  const typesRef = useRef<DonorMemberType[]>([]);

  useEffect(() => {
    donorMemberApi
      .types()
      .then((list) => {
        typesRef.current = list;
        setTypes(list);
      })
      .catch(() => undefined);
    // Optional extras - a role without access simply doesn't see them.
    donorMemberApi.collectors().then((list) => setCollectors(list)).catch(() => undefined);
    donorMemberApi
      .receiptBooks()
      .then((list) => setBooks(list.filter((book) => book.status === "ACTIVE")))
      .catch(() => setBooks(null));
  }, []);

  // Live member search (নাম / সদস্য নং / ফোন only - enforced by the backend).
  useEffect(() => {
    const query = search.trim();
    if (!query) {
      setMatches([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const seq = ++searchSeq.current;
    const timer = window.setTimeout(async () => {
      try {
        const res = await donorMemberApi.list({ search: localizeDigits(query, "en"), pageSize: 8 }, true);
        if (seq === searchSeq.current) setMatches(res.items);
      } catch {
        if (seq === searchSeq.current) setMatches([]);
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const memberType = useMemo(() => (statement ? findType(types, statement) : null), [statement, types]);

  const defaultsFor = useCallback(
    (data: DonorStatement, type: DonorMemberType | null): Partial<CollectForm> => {
      const due = data.totals.totalDue;
      const fallback = data.member.currentPledge?.amount ?? 0;
      return {
        amount: String(due > 0 ? due : fallback || ""),
        fundName: type?.fundName || data.member.type?.fundName || "",
        categoryName: type?.categoryName || data.member.type?.categoryName || "",
        sendSms: !!data.member.phone && data.member.smsOptIn,
        collectorId: data.member.collectorId ? String(data.member.collectorId) : "",
        leaf: "",
      };
    },
    [],
  );

  const loadMember = useCallback(
    async (memberNo: number) => {
      setLoadingMember(true);
      try {
        const data = await donorMemberApi.statement(memberNo, false);
        setStatement(data);
        setAmountError("");
        setFundError("");
        setLeafError("");
        setForm((prev) => ({ ...prev, note: "", paidOn: todayDhaka(), ...defaultsFor(data, findType(typesRef.current, data)) }));
      } catch {
        setStatement(null);
      } finally {
        setLoadingMember(false);
      }
    },
    [defaultsFor],
  );

  useEffect(() => {
    if (memberParam > 0) void loadMember(memberParam);
    else setStatement(null);
  }, [memberParam, loadMember]);

  // Types usually arrive after the statement - fill the type's fund/খাত once they do.
  useEffect(() => {
    if (!memberType) return;
    setForm((prev) => ({
      ...prev,
      fundName: prev.fundName || memberType.fundName || "",
      categoryName: prev.categoryName || memberType.categoryName || "",
    }));
  }, [memberType]);

  useEffect(() => {
    if (!form.method && paymentMethods.length) setForm((prev) => ({ ...prev, method: paymentMethods[0] }));
  }, [paymentMethods, form.method]);

  const pick = (memberNo: number) => {
    setSearch("");
    setMatches([]);
    setParams({ member: String(memberNo) }, { replace: true });
  };

  const changeMember = () => {
    setStatement(null);
    setParams({}, { replace: true });
  };

  const categories = useMemo(() => incomeFunds.find((fund) => fund.name === form.fundName)?.categories ?? [], [incomeFunds, form.fundName]);
  // Keep a fund/খাত coming from the type selectable even if it was renamed in settings since.
  const fundOptions = useMemo(() => {
    const names = incomeFunds.map((fund) => fund.name);
    return form.fundName && !names.includes(form.fundName) ? [form.fundName, ...names] : names;
  }, [incomeFunds, form.fundName]);
  const categoryOptions = form.categoryName && !categories.includes(form.categoryName) ? [form.categoryName, ...categories] : categories;

  const member = statement?.member;
  const totals = statement?.totals;
  const duePeriods = (statement?.periods ?? []).filter((p) => p.status === "DUE" || p.status === "PARTIAL");
  const smsPossible = !!member?.phone && !!member?.smsOptIn;
  const amountValue = toAsciiNumber(form.amount);
  const extra = totals && Number.isFinite(amountValue) ? amountValue - totals.totalDue : 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!member) return;
    let invalid = false;
    if (!form.amount.trim() || !Number.isFinite(amountValue) || amountValue <= 0) {
      setAmountError(t.form.invalidAmount);
      invalid = true;
    }
    if (!form.fundName || !form.categoryName) {
      setFundError(c.fundRequired);
      invalid = true;
    }
    const leafNo = form.leaf ? Number(form.leaf) : undefined;
    if (form.leaf && (!Number.isInteger(leafNo) || (leafNo as number) <= 0)) {
      setLeafError(o.leaf.invalid);
      invalid = true;
    }
    if (invalid) return;

    const body: DonorPaymentBody = {
      amount: amountValue,
      paidOn: form.paidOn || todayDhaka(),
      method: form.method || undefined,
      note: form.note.trim() || undefined,
      fundName: form.fundName,
      categoryName: form.categoryName,
      sendSms: smsPossible && form.sendSms,
      collectorId: form.collectorId ? Number(form.collectorId) : undefined,
      bookReceiptNo: leafNo,
    };

    const save = async (payload: DonorPaymentBody) => {
      setSaving(true);
      setLeafError("");
      try {
        const res = await donorMemberApi.collect(member.memberNo, payload);
        useToastStore.getState().show(c.done(localizeDigits(res.receipt.receiptNo || "", lang)), "success");
        setReceipt(res.receipt);
        void loadMember(member.memberNo);
        // The used leaf is no longer "next" - refresh the hint.
        if (payload.bookReceiptNo) donorMemberApi.receiptBooks().then((list) => setBooks(list.filter((book) => book.status === "ACTIVE"))).catch(() => undefined);
      } catch (err) {
        if (!payload.bookReceiptNo) return;
        const message = apiErrorMessage(err);
        // Book belongs to another collector - a manager may accept it anyway.
        if (canManage && !payload.force && needsForce(err)) {
          useConfirmStore.getState().show({
            title: o.leaf.forceTitle,
            message,
            confirmText: o.leaf.forceConfirm,
            onConfirm: () => save({ ...payload, force: true }),
          });
          return;
        }
        setLeafError(message);
      } finally {
        setSaving(false);
      }
    };
    await save(body);
  };

  const collectorNumber = form.collectorId ? Number(form.collectorId) : null;
  const collectorOptions = collectors.filter((item) => item.isActive || String(item.id) === form.collectorId);

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
      <PageHeading title={c.title} subtitle={c.subtitle} backTo="/donor-members" backLabel={t.common.backToList} />

      {!memberParam ? (
        <section className={`${panel} p-4 sm:p-6`}>
          <label className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">{c.searchLabel}</label>
          <SearchInput value={search} onChange={setSearch} placeholder={t.common.searchPlaceholder} size="lg" className="w-full" autoFocus>
            {search.trim() && (
              <div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900">
                {searching && matches.length === 0 ? (
                  <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
                    <Spinner /> {c.searching}
                  </div>
                ) : matches.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">{c.noMatch}</div>
                ) : (
                  <ul className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {matches.map((item) => (
                      <li key={item.memberNo}>
                        <button
                          type="button"
                          onClick={() => pick(item.memberNo)}
                          className="flex w-full items-center gap-3 px-4 py-2.5 text-start transition hover:bg-teal-50 dark:hover:bg-teal-950/30"
                        >
                          <MemberAvatar src={item.photoUrl} name={item.name} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-slate-900 dark:text-slate-100">{item.name}</span>
                            <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                              {t.common.memberNo} {localizeDigits(item.memberNo, lang)}
                              {item.phone && <> · {localizeDigits(item.phone, lang)}</>}
                              {item.area && <> · {item.area}</>}
                            </span>
                          </span>
                          <DueBadge amount={item.totalDue} text={taka(item.totalDue, lang)} noDueText={t.common.noDue} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </SearchInput>
          <div className="mt-8">
            <EmptyPanel icon={Search} title={c.pickHint} />
          </div>
        </section>
      ) : loadingMember && !statement ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : !member || !totals ? (
        <section className={panel}>
          <EmptyPanel
            icon={Search}
            title={t.common.notFound}
            action={
              <button type="button" className={btn.secondary} onClick={changeMember}>
                <ArrowLeftRight size={15} aria-hidden="true" />
                {c.change}
              </button>
            }
          />
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
          {/* Member card */}
          <section className={`${panel} p-4 sm:p-5`}>
            <div className="flex items-start gap-4">
              <MemberAvatar src={member.photoUrl} name={member.name} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{member.name}</h2>
                  <MemberStatusChip status={member.status} />
                </div>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {t.common.memberNo} {localizeDigits(member.memberNo, lang)}
                  {member.phone && <> · {localizeDigits(member.phone, lang)}</>}
                  {member.area && <> · {member.area}</>}
                </p>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  {member.type?.name || t.common.noType}
                  {member.currentPledge && (
                    <> · {t.common.perFrequency(formatNumber(member.currentPledge.amount, lang), t.common.frequencyUnit[member.currentPledge.frequency])}</>
                  )}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={btn.outlineSm} onClick={changeMember}>
                    <ArrowLeftRight size={15} aria-hidden="true" />
                    {c.change}
                  </button>
                  <Link to={`/donor-members/${member.memberNo}`} className={btn.outlineSm}>
                    <ExternalLink size={15} aria-hidden="true" />
                    {c.viewProfile}
                  </Link>
                </div>
              </div>
            </div>

            {member.status !== "ACTIVE" && (
              <p className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle size={16} aria-hidden="true" />
                {c.inactiveWarning}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className={`rounded-2xl border p-4 ${totals.totalDue > 0 ? "border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30" : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30"}`}>
                <p className="text-sm text-slate-600 dark:text-slate-400">{c.dueNow}</p>
                <p className={`mt-1 text-[26px] font-semibold tabular-nums ${totals.totalDue > 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                  {taka(totals.totalDue, lang)}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-400">{c.advanceNow}</p>
                <p className="mt-1 text-[26px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">{taka(totals.advanceBalance, lang)}</p>
              </div>
            </div>

            <div className="mt-5">
              <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">{c.duePeriods}</h3>
              {duePeriods.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">{c.noDuePeriods}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {duePeriods.slice(0, MAX_PERIOD_CHIPS).map((period) => (
                    <span key={period.periodStart} className={`rounded-lg border px-2.5 py-1 text-[13px] ${PERIOD_TONE[period.status]}`}>
                      {monthLabel(period.periodStart, t, lang)} · {taka(Math.max(0, period.amount - period.paid), lang)}
                    </span>
                  ))}
                  {duePeriods.length > MAX_PERIOD_CHIPS && (
                    <span className="rounded-lg px-2 py-1 text-[13px] text-slate-500">{c.morePeriods(localizeDigits(duePeriods.length - MAX_PERIOD_CHIPS, lang))}</span>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Collect form */}
          <form onSubmit={submit} className={`${panel} space-y-4 p-4 sm:p-5`} noValidate>
            <FormField label={c.amount} required error={amountError}>
              <div className="flex gap-2">
                <input
                  className={`${field.input} text-lg font-semibold ${amountError ? field.invalid : ""}`}
                  inputMode="decimal"
                  autoFocus
                  value={localizeDigits(form.amount, lang)}
                  onChange={(e) => {
                    setAmountError("");
                    setForm((prev) => ({ ...prev, amount: localizeDigits(e.target.value, "en").replace(/[^\d.]/g, "") }));
                  }}
                />
                {totals.totalDue > 0 && (
                  <button type="button" className={`${btn.soft} h-11`} onClick={() => setForm((prev) => ({ ...prev, amount: String(totals.totalDue) }))}>
                    {c.payAll}
                  </button>
                )}
              </div>
            </FormField>
            {extra > 0 && <p className="-mt-2 text-xs text-sky-700 dark:text-sky-300">{c.advanceNote(taka(extra, lang))}</p>}

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={c.paidOn}>
                <input type="date" className={field.input} value={form.paidOn} max={todayDhaka()} onChange={(e) => setForm((prev) => ({ ...prev, paidOn: e.target.value }))} />
              </FormField>
              <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span>{c.method}</span>
                <SelectField value={form.method} onChange={(v) => setForm((prev) => ({ ...prev, method: v }))} disabled={optionsLoading} ariaLabel={c.method}>
                  {paymentMethods.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span>
                  {c.fund} <span className="text-rose-600 dark:text-rose-400">*</span>
                </span>
                <SelectField
                  value={form.fundName}
                  invalid={!!fundError && !form.fundName}
                  disabled={optionsLoading}
                  onChange={(v) => {
                    setFundError("");
                    setForm((prev) => ({ ...prev, fundName: v, categoryName: "" }));
                  }}
                  ariaLabel={c.fund}
                >
                  <option value="">{c.selectFund}</option>
                  {fundOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span>
                  {c.category} <span className="text-rose-600 dark:text-rose-400">*</span>
                </span>
                <SelectField
                  value={form.categoryName}
                  invalid={!!fundError && !form.categoryName}
                  disabled={optionsLoading || !form.fundName}
                  onChange={(v) => {
                    setFundError("");
                    setForm((prev) => ({ ...prev, categoryName: v }));
                  }}
                  ariaLabel={c.category}
                >
                  <option value="">{c.selectCategory}</option>
                  {categoryOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </SelectField>
              </div>
            </div>
            {fundError && <p className="-mt-2 text-xs text-rose-600 dark:text-rose-400">{fundError}</p>}

            {collectorOptions.length > 0 && (
              <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span>{o.collectExtra.collector}</span>
                <SelectField value={form.collectorId} onChange={(v) => setForm((prev) => ({ ...prev, collectorId: v }))} ariaLabel={o.collectExtra.collector}>
                  <option value="">{o.collectExtra.office}</option>
                  {collectorOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </SelectField>
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{o.collectExtra.collectorHint}</span>
              </div>
            )}

            <ReceiptLeafField
              value={form.leaf}
              onChange={(v) => {
                setLeafError("");
                setForm((prev) => ({ ...prev, leaf: v }));
              }}
              error={leafError}
              books={books}
              collectorId={collectorNumber}
            />

            <FormField label={c.note}>
              <input className={field.input} value={form.note} maxLength={500} onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))} />
            </FormField>

            <label
              className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 transition ${
                smsPossible
                  ? "cursor-pointer border-slate-200 hover:border-teal-300 hover:bg-teal-50/40 dark:border-slate-700 dark:hover:border-teal-800 dark:hover:bg-teal-950/20"
                  : "cursor-not-allowed border-slate-200 opacity-60 dark:border-slate-700"
              }`}
            >
              <input
                type="checkbox"
                checked={smsPossible && form.sendSms}
                disabled={!smsPossible}
                onChange={(e) => setForm((prev) => ({ ...prev, sendSms: e.target.checked }))}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-teal-600"
              />
              <span className="min-w-0">
                <span className="block text-sm text-slate-800 dark:text-slate-100">{c.sendSms}</span>
                {!smsPossible && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{c.smsUnavailable}</span>}
              </span>
            </label>

            <button type="submit" className={`${btn.primary} h-12 w-full text-base`} disabled={saving}>
              {saving ? <Spinner light /> : <HandCoins size={18} aria-hidden="true" />}
              {saving ? c.submitting : c.submit}
            </button>
          </form>
        </div>
      )}

      <DonorReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
