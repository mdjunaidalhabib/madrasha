import { useEffect, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import { formatDate, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import {
  editSubscriptionPayment,
  getPaymentHistory,
  type HistoryPayment,
  type PaymentHistoryData,
  type PaymentHistoryTerm,
} from "../../../services/subscriptionApi";
import { paymentHistoryText } from "./paymentHistory.text";

/** The calendar day in Dhaka (UTC+6) as yyyy-mm-dd, for <input type="date">. */
const dhakaDay = (value: string | number) => new Date(new Date(value).getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
const inputCls = "h-8 rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900";
const METHODS = ["cash", "bKash", "Nagad", "bank", "manual"];

type Draft = { id: number; amount: string; method: string; date: string };

/** Every payment of the institution, grouped by the term it was paid for. */
export default function PaymentHistory({
  madrasaId,
  currentId,
  refreshKey,
  disabled,
  onSaved,
}: {
  madrasaId: number;
  /** Only this subscription's payments can be edited. */
  currentId: number | null;
  /** Reloads the history whenever it changes. */
  refreshKey: unknown;
  disabled: boolean;
  onSaved: () => void;
}) {
  const t = useText(paymentHistoryText);
  const lang = useLang();
  const show = useToastStore((state) => state.show);
  const [data, setData] = useState<PaymentHistoryData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    getPaymentHistory(madrasaId)
      .then((res) => !cancelled && setData(res))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [madrasaId, refreshKey, attempt]);

  const n = (v: number) => formatNumber(v, lang);
  const money = (v: number) => `৳${n(v)}`;
  const date = (v: string | null) => (v ? formatDate(v, lang, { day: "numeric", month: "short", year: "numeric" }) : "—");
  const methodLabel = (m: string | null) => (m === "cash" ? t.cash : m === "bank" ? t.bank : m === "manual" ? t.manual : m || "—");
  const busy = saving || disabled;
  const today = dhakaDay(Date.now());

  async function save(subscriptionId: number) {
    if (!draft || busy) return;
    setSaving(true);
    try {
      await editSubscriptionPayment(madrasaId, subscriptionId, draft.id, {
        amount: Number(draft.amount),
        payment_method: draft.method,
        payment_date: draft.date,
      });
      setDraft(null);
      show(t.saved, "success");
      onSaved();
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      show(message || t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  }

  const editNotes = (payment: HistoryPayment) =>
    payment.edits.map((edit, i) => {
      const changes = [
        edit.amount && `${money(edit.amount.from)} → ${money(edit.amount.to)}`,
        edit.date && `${date(edit.date.from)} → ${date(edit.date.to)}`,
        edit.method && `${methodLabel(edit.method.from)} → ${methodLabel(edit.method.to)}`,
      ].filter(Boolean);
      return (
        <p key={i} className="text-xs text-amber-700 dark:text-amber-300">
          {t.edited(date(edit.at))}{changes.length > 0 && `: ${changes.join(", ")}`}
        </p>
      );
    });

  const table = (payments: HistoryPayment[], total: number | null, subscriptionId: number | null) => {
    let paidSoFar = 0;
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              {[t.serial, t.date, t.amount, t.method, ...(total != null ? [t.balance] : []), ""].map((label, i) => (
                <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-semibold">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {payments.map((payment, i) => {
              const paid = payment.status === "paid";
              if (paid) paidSoFar += payment.amount;
              const editing = draft?.id === payment.id ? draft : null;
              return (
                <tr key={payment.id} className="align-top text-slate-700 dark:text-slate-200">
                  <td className="px-3 py-2 tabular-nums">{n(i + 1)}</td>
                  <td className="px-3 py-2">
                    {editing ? (
                      <input type="date" max={today} value={editing.date} onChange={(e) => setDraft({ ...editing, date: e.target.value })} aria-label={t.date} className={inputCls} />
                    ) : (
                      <span className="whitespace-nowrap">{date(payment.date)}</span>
                    )}
                    {editNotes(payment)}
                  </td>
                  <td className="px-3 py-2 font-semibold tabular-nums">
                    {editing ? (
                      <input type="number" min="0.01" step="0.01" value={editing.amount} onChange={(e) => setDraft({ ...editing, amount: e.target.value })} aria-label={t.amount} className={`${inputCls} w-28`} />
                    ) : (
                      money(payment.amount)
                    )}
                    {!paid && (
                      <span className="ms-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        {payment.status === "failed" ? t.failedStatus : t.pending}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {editing ? (
                      <select value={editing.method} onChange={(e) => setDraft({ ...editing, method: e.target.value })} aria-label={t.method} className={inputCls}>
                        {(METHODS.includes(editing.method) ? METHODS : [editing.method, ...METHODS]).map((m) => (
                          <option key={m} value={m}>{methodLabel(m)}</option>
                        ))}
                      </select>
                    ) : (
                      methodLabel(payment.method)
                    )}
                    {payment.transaction_id && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.txn}: <span dir="ltr">{payment.transaction_id}</span></p>
                    )}
                  </td>
                  {total != null && (
                    <td className="px-3 py-2 tabular-nums">{paid ? money(Math.max(0, total - paidSoFar)) : "—"}</td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {paid && subscriptionId != null && subscriptionId === currentId && (editing ? (
                      <span className="inline-flex gap-2">
                        <button type="button" disabled={busy || !(Number(editing.amount) > 0) || !editing.date || editing.date > today} onClick={() => void save(subscriptionId)} className="text-xs font-semibold text-teal-700 disabled:opacity-50 dark:text-teal-300">{t.save}</button>
                        <button type="button" disabled={busy} onClick={() => setDraft(null)} className="text-xs text-slate-500 dark:text-slate-400">{t.cancel}</button>
                      </span>
                    ) : (
                      <button type="button" disabled={busy} onClick={() => setDraft({ id: payment.id, amount: String(payment.amount), method: payment.method || "manual", date: dhakaDay(payment.date) })} className="text-xs font-semibold text-indigo-700 hover:underline disabled:opacity-50 dark:text-indigo-300">{t.edit}</button>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const termCard = (term: PaymentHistoryTerm) => {
    const isCurrent = term.id === currentId;
    const refunded = !!term.refunded_at;
    const [badge, badgeCls] = refunded
      ? [t.refunded, "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"]
      : isCurrent
        ? [t.current, "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"]
        : [t.past, "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"];
    const due = refunded ? 0 : Math.max(0, term.total - term.paid);
    // The zero "pending" row written by an unpaid purchase is not a payment.
    const payments = term.payments.filter((p) => p.status === "paid" || p.amount > 0);
    return (
      <details key={term.id} open={isCurrent} className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-start gap-2">
            <ChevronDown size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400 transition group-open:rotate-180" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {(lang === "bn" && term.plan_name_bn) || term.plan_name}
                <span className={`rounded-full px-2 py-0.5 text-xs ${badgeCls}`}>{badge}</span>
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {term.cycle === "RENEWAL" ? t.renewal : t.first} · {date(term.start_date)} → {date(term.end_date)}
              </span>
            </span>
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            {term.discount > 0 && (
              <>
                <span>{t.planFee} <strong className="tabular-nums text-slate-800 dark:text-slate-100">{money(term.total + term.discount)}</strong></span>
                <span>{t.discount} <strong className="tabular-nums text-emerald-700 dark:text-emerald-300">− {money(term.discount)}</strong></span>
              </>
            )}
            <span>{t.total} <strong className="tabular-nums text-slate-800 dark:text-slate-100">{money(term.total)}</strong></span>
            <span>{t.paid} <strong className="tabular-nums text-emerald-700 dark:text-emerald-300">{money(term.paid)}</strong></span>
            <span>{t.due} <strong className={`tabular-nums ${due > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-100"}`}>{money(due)}</strong></span>
          </span>
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-700">
          {payments.length ? table(payments, term.total, term.id) : <p className="p-3 text-sm text-slate-500 dark:text-slate-400">{t.noPayment}</p>}
          {refunded && (
            <p className="border-t border-slate-100 px-3 py-2 text-sm font-medium text-rose-700 dark:border-slate-800 dark:text-rose-300">
              {t.refundLine(money(term.refund_amount ?? 0), date(term.refunded_at))}
            </p>
          )}
        </div>
      </details>
    );
  };

  const all = data ? [...data.terms.flatMap((term) => term.payments), ...data.unlinked].filter((p) => p.status === "paid" && p.amount > 0) : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"><History size={15} aria-hidden="true" />{t.title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.hint}</p>
        </div>
        {all.length > 0 && (
          <p className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">
            {t.grandTotal(money(all.reduce((sum, p) => sum + p.amount, 0)), n(all.length))}
          </p>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {t.failed}{" "}
          <button type="button" onClick={() => setAttempt((v) => v + 1)} className="font-semibold underline underline-offset-4">{t.retry}</button>
        </p>
      )}
      {!data && !failed && <div role="status" aria-label={t.loading} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}
      {data && !data.terms.length && !data.unlinked.length && (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{t.empty}</p>
      )}
      {data?.terms.map(termCard)}
      {!!data?.unlinked.length && (
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          <p className="px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{t.unlinked}</p>
          {table(data.unlinked, null, null)}
        </div>
      )}
    </div>
  );
}
