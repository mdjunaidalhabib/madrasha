import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronRight, HandCoins, RefreshCw, UserX, Users, Wallet, Banknote, CalendarCheck } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import api from "../../services/api";
import { donorMemberApi } from "../../services/donorMemberApi";
import type { AccountOptions } from "../../services/accountFundApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorMemberListItem, DonorMyCollector, DonorReceipt, DonorReceiptBook, DonorStatement } from "./donorMember.types";
import { taka, toAsciiNumber, todayDhaka } from "./donorMemberFormat";
import { btn, DueBadge, EmptyPanel, field, FormField, MemberAvatar, PageHeading, panel, SelectField, Spinner, useDonorPerms } from "./components/DonorBits";
import { ReceiptLeafField } from "./components/DonorOpsBits";
import { apiErrorMessage } from "./donorOpsHelpers";
import DonorReceiptModal from "./components/DonorReceiptModal";

const SEARCH_DEBOUNCE_MS = 300;

/** আমার আদায় - mobile-first page for a collector (donor_member.own, or collect with a linked collector). */
export default function DonorMyCollectionPage() {
  const o = useText(donorOpsText);
  const m = o.my;
  const t = useText(donorMemberText);
  const lang = useLang();
  const [me, setMe] = useState<DonorMyCollector | null>(null);
  const [meLoading, setMeLoading] = useState(true);
  const [meError, setMeError] = useState(false);
  const [books, setBooks] = useState<DonorReceiptBook[] | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [dueOnly, setDueOnly] = useState(true);
  const [items, setItems] = useState<DonorMemberListItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [picked, setPicked] = useState<DonorMemberListItem | null>(null);
  const [receipt, setReceipt] = useState<DonorReceipt | null>(null);
  const seq = useRef(0);

  const loadMe = useCallback(async () => {
    setMeLoading(true);
    try {
      const data = await donorMemberApi.myCollector();
      setMe(data);
      setMeError(false);
      if (data.collector) {
        // Receipt books are optional here - a collector without access simply gets no leaf hint.
        const collectorId = data.collector.id;
        donorMemberApi
          .receiptBooks()
          .then((list) => setBooks(list.filter((book) => book.status === "ACTIVE" && (!book.collector || book.collector.id === collectorId))))
          .catch(() => setBooks(null));
      }
    } catch {
      setMeError(true);
    } finally {
      setMeLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const collectorId = me?.collector?.id ?? null;

  const loadList = useCallback(async () => {
    if (!collectorId) return;
    const mine = ++seq.current;
    setListLoading(true);
    try {
      const res = await donorMemberApi.list(
        { collectorId, search: query ? localizeDigits(query, "en") : undefined, due: dueOnly ? "only" : undefined, status: "ACTIVE", pageSize: 200 },
        true,
      );
      if (mine === seq.current) setItems(res.items);
    } catch {
      if (mine === seq.current) setItems([]);
    } finally {
      if (mine === seq.current) setListLoading(false);
    }
  }, [collectorId, query, dueOnly]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Due first, biggest due on top.
  const sorted = useMemo(() => [...items].sort((a, b) => b.totalDue - a.totalDue || a.memberNo - b.memberNo), [items]);

  if (meLoading && !me) {
    return (
      <div className="mx-auto w-full max-w-[720px] space-y-4 pb-8">
        <div className="h-14 w-56 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (meError || !me) {
    return (
      <div className="mx-auto w-full max-w-[720px] space-y-4 pb-8">
        <PageHeading title={m.title} />
        <section className={panel}>
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void loadMe()}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        </section>
      </div>
    );
  }

  if (!me.collector) {
    return (
      <div className="mx-auto w-full max-w-[720px] space-y-4 pb-8">
        <PageHeading title={m.title} />
        <section className={panel}>
          <EmptyPanel icon={UserX} title={m.noCollector} hint={m.noCollectorHint} />
        </section>
      </div>
    );
  }

  const tiles = [
    { label: m.tiles.members, value: localizeDigits(me.memberCount, lang), icon: Users, tone: "text-teal-700 bg-teal-50 dark:bg-teal-950/40 dark:text-teal-300" },
    { label: m.tiles.due, value: taka(me.totalDue, lang), icon: Wallet, tone: "text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300" },
    { label: m.tiles.cash, value: taka(me.cashInHand, lang), icon: Banknote, tone: "text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300" },
    { label: m.tiles.today, value: taka(me.todayCollected, lang), icon: CalendarCheck, tone: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300" },
  ];

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-4 pb-8">
      <PageHeading
        title={m.title}
        subtitle={`${me.collector.name} · ${m.subtitle}`}
        actions={
          <button
            type="button"
            className={btn.outlineSm}
            onClick={() => {
              void loadMe();
              void loadList();
            }}
            aria-label={m.refresh}
            title={m.refresh}
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <div key={tile.label} className={`${panel} p-4`}>
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tile.tone}`}>
              <tile.icon size={20} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{tile.label}</p>
            <p className="mt-0.5 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{tile.value}</p>
          </div>
        ))}
      </div>

      <section className={`${panel} overflow-hidden`}>
        <div className="space-y-3 border-b border-slate-100 p-3 dark:border-slate-800">
          <SearchInput value={search} onChange={setSearch} placeholder={t.common.searchPlaceholder} size="lg" className="w-full" />
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} className="h-[18px] w-[18px] accent-teal-600" />
            {m.dueOnly}
          </label>
        </div>
        {listLoading && items.length === 0 ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <EmptyPanel icon={Users} title={m.empty} />
        ) : (
          <ul className={`divide-y divide-slate-100 dark:divide-slate-800 ${listLoading ? "opacity-70" : ""}`}>
            {sorted.map((item) => (
              <li key={item.memberNo}>
                <button
                  type="button"
                  onClick={() => setPicked(item)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-teal-50/60 active:bg-teal-50 dark:hover:bg-teal-950/20"
                >
                  <MemberAvatar src={item.photoUrl} name={item.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-slate-900 dark:text-slate-100">{item.name}</span>
                    <span className="block truncate text-[13px] text-slate-500 dark:text-slate-400">
                      {t.common.memberNo} {localizeDigits(item.memberNo, lang)}
                      {item.area && <> · {item.area}</>}
                      {item.phone && <> · {localizeDigits(item.phone, lang)}</>}
                    </span>
                  </span>
                  <DueBadge amount={item.totalDue} text={taka(item.totalDue, lang)} noDueText={t.common.noDue} />
                  <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:rotate-180" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CollectSheet
        member={picked}
        collectorId={me.collector.id}
        books={books}
        onClose={() => setPicked(null)}
        onDone={(res) => {
          setPicked(null);
          setReceipt(res);
          void loadMe();
          void loadList();
        }}
      />
      <DonorReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}

function CollectSheet({
  member,
  collectorId,
  books,
  onClose,
  onDone,
}: {
  member: DonorMemberListItem | null;
  collectorId: number;
  books: DonorReceiptBook[] | null;
  onClose: () => void;
  onDone: (receipt: DonorReceipt) => void;
}) {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const m = o.my;
  const lang = useLang();
  const { canAccountsRead } = useDonorPerms();
  const [statement, setStatement] = useState<DonorStatement | null>(null);
  const [options, setOptions] = useState<AccountOptions | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [leaf, setLeaf] = useState("");
  const [sendSms, setSendSms] = useState(true);
  const [amountError, setAmountError] = useState("");
  const [leafError, setLeafError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStatement(null);
    setAmountError("");
    setLeafError("");
    setLeaf("");
    setBusy(false);
    if (!member) return;
    setAmount(member.totalDue > 0 ? String(member.totalDue) : member.pledge ? String(member.pledge.amount) : "");
    setSendSms(!!member.phone);
    donorMemberApi
      .statement(member.memberNo)
      .then((data) => {
        setStatement(data);
        setSendSms(!!data.member.phone && data.member.smsOptIn);
      })
      .catch(() => undefined);
  }, [member]);

  // Payment methods come from হিসাব বিভাগ settings - only readable with accounts.read.
  useEffect(() => {
    if (!member || options || !canAccountsRead) return;
    api
      .get<AccountOptions>("/accounts/options", { silent: true })
      .then((res) => setOptions(res.data))
      .catch(() => undefined);
  }, [member, options, canAccountsRead]);

  if (!member) return null;

  const type = statement?.member.type;
  const fundMissing = !!statement && !(type?.fundName && type?.categoryName);
  const smsPossible = !!statement?.member.phone && !!statement?.member.smsOptIn;
  const methods = options?.paymentMethods ?? [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = toAsciiNumber(amount);
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      setAmountError(t.form.invalidAmount);
      return;
    }
    const leafNo = leaf ? Number(leaf) : undefined;
    if (leaf && (!Number.isInteger(leafNo) || (leafNo as number) <= 0)) {
      setLeafError(o.leaf.invalid);
      return;
    }
    setBusy(true);
    setLeafError("");
    try {
      const res = await donorMemberApi.collect(member.memberNo, {
        amount: value,
        paidOn: todayDhaka(),
        method: method || undefined,
        collectorId,
        bookReceiptNo: leafNo,
        fundName: type?.fundName || undefined,
        categoryName: type?.categoryName || undefined,
        sendSms: smsPossible && sendSms,
      });
      useToastStore.getState().show(m.done(localizeDigits(res.receipt.receiptNo || "", lang)), "success");
      onDone(res.receipt);
    } catch (err) {
      if (leafNo) setLeafError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={m.sheetTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="flex items-center gap-3">
          <MemberAvatar src={member.photoUrl} name={member.name} />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{member.name}</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {t.common.memberNo} {localizeDigits(member.memberNo, lang)}
            </p>
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${member.totalDue > 0 ? "border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30" : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30"}`}>
          <p className="text-sm text-slate-600 dark:text-slate-400">{m.dueNow}</p>
          <p className={`mt-1 text-[26px] font-semibold tabular-nums ${member.totalDue > 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
            {taka(statement?.totals.totalDue ?? member.totalDue, lang)}
          </p>
        </div>

        {fundMissing && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">{m.fundMissing}</p>
        )}

        <FormField label={m.amount} required error={amountError}>
          <div className="flex gap-2">
            <input
              className={`${field.input} h-12 text-lg font-semibold ${amountError ? field.invalid : ""}`}
              inputMode="decimal"
              autoFocus
              value={localizeDigits(amount, lang)}
              onChange={(e) => {
                setAmountError("");
                setAmount(localizeDigits(e.target.value, "en").replace(/[^\d.]/g, ""));
              }}
            />
            {member.totalDue > 0 && (
              <button type="button" className={`${btn.soft} h-12`} onClick={() => setAmount(String(statement?.totals.totalDue ?? member.totalDue))}>
                {m.payAll}
              </button>
            )}
          </div>
        </FormField>

        {methods.length > 0 && (
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{m.method}</span>
            <SelectField value={method} onChange={setMethod} ariaLabel={m.method}>
              <option value="">—</option>
              {methods.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
        )}

        <ReceiptLeafField
          value={leaf}
          onChange={(v) => {
            setLeafError("");
            setLeaf(v);
          }}
          error={leafError}
          books={books}
          collectorId={collectorId}
          label={m.leafNo}
        />

        <label className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 ${smsPossible ? "cursor-pointer border-slate-200 dark:border-slate-700" : "cursor-not-allowed border-slate-200 opacity-60 dark:border-slate-700"}`}>
          <input
            type="checkbox"
            checked={smsPossible && sendSms}
            disabled={!smsPossible}
            onChange={(e) => setSendSms(e.target.checked)}
            className="h-[18px] w-[18px] shrink-0 accent-teal-600"
          />
          <span className="text-sm text-slate-800 dark:text-slate-100">{m.sendSms}</span>
        </label>

        <button type="submit" className={`${btn.primary} h-12 w-full text-base`} disabled={busy || fundMissing || !statement}>
          {busy ? <Spinner light /> : <HandCoins size={18} aria-hidden="true" />}
          {m.submit}
        </button>
      </form>
    </Modal>
  );
}
