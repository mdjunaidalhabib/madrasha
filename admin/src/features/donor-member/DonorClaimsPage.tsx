import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, ExternalLink, Inbox, Printer, RefreshCw, Settings2, ShieldOff, XCircle } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { useAccountOptions } from "../accounts/useAccountOptions";
import { donorMemberText } from "./donorMember.text";
import { donorPortalText } from "./donorPortal.text";
import { DONOR_CLAIM_STATUSES, type DonorClaim, type DonorClaimStatus, type DonorMemberDetail, type DonorMemberType, type DonorReceipt } from "./donorMember.types";
import { displayDate, taka, toAsciiNumber, todayDhaka } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, PageHeading, panel, SelectField, Spinner, useDonorPerms } from "./components/DonorBits";
import { ClaimMethodBadge, CopyButton } from "./components/DonorPortalBits";
import DonorReceiptModal from "./components/DonorReceiptModal";

const PAGE_SIZE = 20;

const STATUS_TAB_TONE: Record<DonorClaimStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200",
  REJECTED: "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-200",
};

const isStatus = (value: string | null): value is DonorClaimStatus => DONOR_CLAIM_STATUSES.includes(value as DonorClaimStatus);

export default function DonorClaimsPage() {
  const t = useText(donorMemberText);
  const c = useText(donorPortalText).claims;
  const lang = useLang();
  const { ownOnly, canManage } = useDonorPerms();
  const [params, setParams] = useSearchParams();
  const status: DonorClaimStatus = isStatus(params.get("status")) ? (params.get("status") as DonorClaimStatus) : "PENDING";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [items, setItems] = useState<DonorClaim[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Partial<Record<DonorClaimStatus, number>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [approving, setApproving] = useState<DonorClaim | null>(null);
  const [rejecting, setRejecting] = useState<DonorClaim | null>(null);
  const [receipt, setReceipt] = useState<DonorReceipt | null>(null);
  const [printingId, setPrintingId] = useState<number | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (ownOnly) return;
      if (!silent) setLoading(true);
      try {
        const res = await donorMemberApi.claims({ status, page, pageSize: PAGE_SIZE }, silent);
        setItems(res.items);
        setTotal(res.total);
        // The list sends every tab total; older shapes only carry pendingCount.
        setCounts((prev) => res.counts ?? { ...prev, [status]: res.total, PENDING: status === "PENDING" ? res.total : res.pendingCount });
        setError(false);
      } catch {
        if (!silent) setError(true);
      } finally {
        setLoading(false);
      }
    },
    [status, page, ownOnly],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const setTab = (next: DonorClaimStatus) => setParams(next === "PENDING" ? {} : { status: next }, { replace: true });
  const setPage = (next: number) => {
    const query: Record<string, string> = {};
    if (status !== "PENDING") query.status = status;
    if (next > 1) query.page = String(next);
    setParams(query, { replace: true });
  };

  const afterReview = () => void load(true);

  const viewReceipt = async (claim: DonorClaim) => {
    if (!claim.paymentId) return;
    setPrintingId(claim.id);
    try {
      setReceipt(await donorMemberApi.receipt(claim.paymentId));
    } catch {
      // interceptor toasts
    } finally {
      setPrintingId(null);
    }
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pending = counts.PENDING ?? 0;

  if (ownOnly) {
    return (
      <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
        <PageHeading title={c.title} backTo="/donor-members/my" backLabel={t.common.backToList} />
        <section className={panel}>
          <EmptyPanel icon={ShieldOff} title={c.ownOnly} hint={c.ownOnlyHint} />
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
      <PageHeading
        title={
          <span className="flex flex-wrap items-center gap-3">
            {c.title}
            {pending > 0 && (
              <span className="rounded-full bg-amber-100 px-3 py-0.5 text-sm font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                {c.pendingBadge(localizeDigits(pending, lang))}
              </span>
            )}
          </span>
        }
        subtitle={c.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <>
            <button type="button" className={btn.icon} onClick={() => afterReview()} title={t.common.retry} aria-label={t.common.retry}>
              <RefreshCw size={16} />
            </button>
            {canManage && (
              <Link to="/donor-members/portal" className={btn.secondary}>
                <Settings2 size={16} aria-hidden="true" />
                {c.portalSettings}
              </Link>
            )}
          </>
        }
      />

      <div role="tablist" className="flex flex-wrap gap-2">
        {DONOR_CLAIM_STATUSES.map((tab) => {
          const active = tab === status;
          const count = counts[tab];
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab)}
              className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition ${
                active
                  ? "border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              {c.status[tab]}
              {count !== undefined && (
                <span className={`min-w-6 rounded-md px-1.5 text-[13px] tabular-nums leading-6 ${active ? "bg-white/20 text-white" : STATUS_TAB_TONE[tab]}`}>
                  {localizeDigits(count, lang)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : error ? (
        <section className={panel}>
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
        </section>
      ) : items.length === 0 ? (
        <section className={panel}>
          <EmptyPanel icon={Inbox} title={c.empty[status]} hint={status === "PENDING" ? c.emptyHint : undefined} />
        </section>
      ) : (
        <div className="space-y-3">
          {items.map((claim) => (
            <ClaimCard
              key={claim.id}
              claim={claim}
              printing={printingId === claim.id}
              onApprove={() => setApproving(claim)}
              onReject={() => setRejecting(claim)}
              onReceipt={() => void viewReceipt(claim)}
            />
          ))}
          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-3 pt-1 text-sm text-slate-600 dark:text-slate-400">
              <button type="button" className={btn.outlineSm} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {c.prev}
              </button>
              <span>{c.page(localizeDigits(page, lang), localizeDigits(pageCount, lang))}</span>
              <button type="button" className={btn.outlineSm} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                {c.next}
              </button>
            </div>
          )}
        </div>
      )}

      {approving && (
        <ApproveDialog
          claim={approving}
          onClose={() => setApproving(null)}
          onDone={(r) => {
            setApproving(null);
            setReceipt(r);
            afterReview();
          }}
        />
      )}
      {rejecting && (
        <RejectDialog
          claim={rejecting}
          onClose={() => setRejecting(null)}
          onDone={() => {
            setRejecting(null);
            afterReview();
          }}
        />
      )}
      <DonorReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}

function ClaimCard({
  claim,
  printing,
  onApprove,
  onReject,
  onReceipt,
}: {
  claim: DonorClaim;
  printing: boolean;
  onApprove: () => void;
  onReject: () => void;
  onReceipt: () => void;
}) {
  const t = useText(donorMemberText);
  const c = useText(donorPortalText).claims;
  const lang = useLang();
  const when = (iso: string | null) => (iso ? formatDateTime(iso, lang, { dateStyle: "medium", timeStyle: "short" }) : "");

  return (
    <article className={`${panel} p-4 sm:p-5`}>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              to={`/donor-members/${claim.member.memberNo}`}
              className="text-lg font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-300"
            >
              {claim.member.name || t.common.dash}
            </Link>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {t.common.memberNo} {localizeDigits(claim.member.memberNo, lang)}
              {claim.member.phone && <> · {localizeDigits(claim.member.phone, lang)}</>}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[26px] font-semibold leading-tight tabular-nums text-slate-900 dark:text-slate-100">{taka(claim.amount, lang)}</span>
            <ClaimMethodBadge method={claim.method} />
          </div>

          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{c.trxId}</dt>
              <dd className="flex items-center gap-1">
                <span dir="ltr" className="select-all font-mono text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                  {claim.trxId || t.common.dash}
                </span>
                {claim.trxId && <CopyButton value={claim.trxId} label={c.copyTrx} copiedText={c.copied} />}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{c.sender}</dt>
              <dd dir="ltr" className="text-start tabular-nums text-slate-800 dark:text-slate-200">
                {claim.senderNumber ? localizeDigits(claim.senderNumber, lang) : t.common.dash}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{c.paidOn}</dt>
              <dd className="tabular-nums text-slate-800 dark:text-slate-200">{displayDate(claim.paidOn, lang) || t.common.dash}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{c.submittedAt}</dt>
              <dd className="text-slate-800 dark:text-slate-200">{when(claim.createdAt) || t.common.dash}</dd>
            </div>
            {claim.note && (
              <div className="sm:col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">{c.note}</dt>
                <dd className="text-slate-800 dark:text-slate-200">{claim.note}</dd>
              </div>
            )}
          </dl>

          {claim.status !== "PENDING" && (
            <div
              className={`rounded-xl border px-3 py-2 text-sm ${
                claim.status === "APPROVED"
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                  : "border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
              }`}
            >
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {claim.status === "APPROVED" ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
                {c.status[claim.status]}
                {(claim.reviewedByName || claim.reviewedAt) && (
                  <span className="font-normal opacity-80">· {c.reviewedBy(claim.reviewedByName || t.common.dash, when(claim.reviewedAt))}</span>
                )}
              </p>
              {claim.status === "APPROVED" && claim.receiptNo && (
                <p className="mt-0.5">
                  {c.receipt}: <span className="font-semibold tabular-nums">{localizeDigits(claim.receiptNo, lang)}</span>
                </p>
              )}
              {claim.status === "REJECTED" && claim.rejectReason && (
                <p className="mt-0.5">
                  {c.rejectReason}: {claim.rejectReason}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 md:flex-col md:items-stretch">
          {claim.status === "PENDING" ? (
            <>
              <button type="button" className={btn.primary} onClick={onApprove}>
                <CheckCircle2 size={16} aria-hidden="true" />
                {c.approve}
              </button>
              <button type="button" className={btn.dangerSoft} onClick={onReject}>
                <XCircle size={16} aria-hidden="true" />
                {c.reject}
              </button>
            </>
          ) : (
            claim.status === "APPROVED" &&
            claim.paymentId && (
              <button type="button" className={btn.secondary} onClick={onReceipt} disabled={printing}>
                {printing ? <Spinner /> : <Printer size={16} aria-hidden="true" />}
                {c.viewReceipt}
              </button>
            )
          )}
          <Link to={`/donor-members/${claim.member.memberNo}`} className={btn.outlineSm}>
            <ExternalLink size={14} aria-hidden="true" />
            {c.viewMember}
          </Link>
        </div>
      </div>
    </article>
  );
}

function ApproveDialog({ claim, onClose, onDone }: { claim: DonorClaim; onClose: () => void; onDone: (receipt: DonorReceipt) => void }) {
  const t = useText(donorMemberText);
  const a = useText(donorPortalText).claims.approveDialog;
  const lang = useLang();
  const { incomeFunds, loading: optionsLoading } = useAccountOptions();
  const [amount, setAmount] = useState(String(claim.amount || ""));
  const [paidOn, setPaidOn] = useState(claim.paidOn || todayDhaka());
  const [fundName, setFundName] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [sendSms, setSendSms] = useState(true);
  const [member, setMember] = useState<DonorMemberDetail | null>(null);
  const [amountError, setAmountError] = useState("");
  const [fundError, setFundError] = useState("");
  const [busy, setBusy] = useState(false);

  // Default fund/খাত from the member's type (DB-relative names, never hardcoded).
  useEffect(() => {
    let alive = true;
    Promise.all([donorMemberApi.get(claim.member.memberNo), donorMemberApi.types().catch(() => [] as DonorMemberType[])])
      .then(([detail, types]) => {
        if (!alive) return;
        setMember(detail);
        const typeId = detail.typeId ?? detail.type?.id;
        const type = types.find((item) => item.id === typeId);
        setFundName((prev) => prev || type?.fundName || detail.type?.fundName || "");
        setCategoryName((prev) => prev || type?.categoryName || detail.type?.categoryName || "");
        setSendSms(!!detail.phone && detail.smsOptIn);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [claim.member.memberNo]);

  const categories = useMemo(() => incomeFunds.find((fund) => fund.name === fundName)?.categories ?? [], [incomeFunds, fundName]);
  const fundOptions = useMemo(() => {
    const names = incomeFunds.map((fund) => fund.name);
    return fundName && !names.includes(fundName) ? [fundName, ...names] : names;
  }, [incomeFunds, fundName]);
  const categoryOptions = categoryName && !categories.includes(categoryName) ? [categoryName, ...categories] : categories;
  const smsPossible = member ? !!member.phone && member.smsOptIn : !!claim.member.phone;
  const value = toAsciiNumber(amount);

  const submit = async () => {
    let invalid = false;
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      setAmountError(a.invalidAmount);
      invalid = true;
    }
    if (!fundName || !categoryName) {
      setFundError(a.fundRequired);
      invalid = true;
    }
    if (invalid) return;
    setBusy(true);
    try {
      const res = await donorMemberApi.approveClaim(claim.id, {
        amount: value,
        paidOn: paidOn || undefined,
        fundName,
        categoryName,
        sendSms: smsPossible && sendSms,
      });
      useToastStore.getState().show(a.done(localizeDigits(res.receipt.receiptNo || "", lang)), "success");
      onDone(res.receipt);
    } catch {
      // interceptor toasts (409 already reviewed, etc.)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={a.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{a.intro(claim.member.name, claim.trxId || t.common.dash)}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={a.amount}
            required
            error={amountError}
            hint={Number.isFinite(value) && value !== claim.amount ? a.amountChanged(taka(claim.amount, lang)) : undefined}
          >
            <input
              className={`${field.input} text-lg font-semibold ${amountError ? field.invalid : ""}`}
              inputMode="decimal"
              autoFocus
              value={localizeDigits(amount, lang)}
              onChange={(e) => {
                setAmountError("");
                setAmount(localizeDigits(e.target.value, "en").replace(/[^\d.]/g, ""));
              }}
            />
          </FormField>
          <FormField label={a.paidOn}>
            <input type="date" className={field.input} value={paidOn} max={todayDhaka()} onChange={(e) => setPaidOn(e.target.value)} />
          </FormField>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>
              {a.fund} <span className="text-rose-600 dark:text-rose-400">*</span>
            </span>
            <SelectField
              value={fundName}
              invalid={!!fundError && !fundName}
              disabled={optionsLoading}
              onChange={(v) => {
                setFundError("");
                setFundName(v);
                setCategoryName("");
              }}
              ariaLabel={a.fund}
            >
              <option value="">{a.selectFund}</option>
              {fundOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>
              {a.category} <span className="text-rose-600 dark:text-rose-400">*</span>
            </span>
            <SelectField
              value={categoryName}
              invalid={!!fundError && !categoryName}
              disabled={optionsLoading || !fundName}
              onChange={(v) => {
                setFundError("");
                setCategoryName(v);
              }}
              ariaLabel={a.category}
            >
              <option value="">{a.selectCategory}</option>
              {categoryOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
        </div>
        {fundError && <p className="-mt-2 text-xs text-rose-600 dark:text-rose-400">{fundError}</p>}

        <label
          className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 ${
            smsPossible ? "cursor-pointer border-slate-200 dark:border-slate-700" : "cursor-not-allowed border-slate-200 opacity-60 dark:border-slate-700"
          }`}
        >
          <input
            type="checkbox"
            checked={smsPossible && sendSms}
            disabled={!smsPossible}
            onChange={(e) => setSendSms(e.target.checked)}
            className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-teal-600"
          />
          <span className="min-w-0">
            <span className="block text-sm text-slate-800 dark:text-slate-100">{a.sendSms}</span>
            {!smsPossible && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{a.smsUnavailable}</span>}
          </span>
        </label>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={() => void submit()} disabled={busy}>
            {busy ? <Spinner light /> : <CheckCircle2 size={16} aria-hidden="true" />}
            {a.submit}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function RejectDialog({ claim, onClose, onDone }: { claim: DonorClaim; onClose: () => void; onDone: () => void }) {
  const t = useText(donorMemberText);
  const r = useText(donorPortalText).claims.rejectDialog;
  const lang = useLang();
  const [reason, setReason] = useState("");
  const [sendSms, setSendSms] = useState(!!claim.member.phone);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!reason.trim()) {
      setError(r.reasonRequired);
      return;
    }
    setBusy(true);
    try {
      await donorMemberApi.rejectClaim(claim.id, { reason: reason.trim(), sendSms: !!claim.member.phone && sendSms });
      useToastStore.getState().show(r.done, "success");
      onDone();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={r.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{r.intro(claim.member.name, taka(claim.amount, lang))}</p>
        <FormField label={r.reason} required error={error}>
          <textarea
            className={`${field.input} h-auto min-h-[88px] py-2.5 ${error ? field.invalid : ""}`}
            autoFocus
            maxLength={255}
            value={reason}
            placeholder={r.reasonPlaceholder}
            onChange={(e) => {
              setError("");
              setReason(e.target.value);
            }}
          />
        </FormField>
        {claim.member.phone && (
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-800 dark:text-slate-100">
            <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-teal-600" />
            <span>{r.sendSms}</span>
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.danger} onClick={() => void submit()} disabled={busy}>
            {busy && <Spinner light />}
            {r.submit}
          </button>
        </div>
      </div>
    </Modal>
  );
}
