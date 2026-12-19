import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CreditCard,
  Globe2,
  RefreshCw,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { formatDate, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import ConfirmModal from "@madrasha/shared-ui/src/components/ui/ConfirmModal";
import { cancelSubscription, editSubscriptionPayment, getSubscription, recordSubscriptionPayment, type SubscriptionSnapshot } from "../../../services/subscriptionApi";
import { planToolsText } from "./plan-tools.text";

const DAY = 86_400_000;

/**
 * Institution subscription overview: plan + status hero with the term's
 * progress, KPI tiles, limit/retention/domain notices, payments and refund.
 */
export default function MadrasaSubscriptionCard({
  madrasaId,
  initial,
  onChanged,
  onBusyChange,
  part = "summary",
}: {
  /** summary = compact plan/term card; payments = payment history + refund. */
  part?: "summary" | "payments";
  madrasaId: number;
  initial?: SubscriptionSnapshot;
  onChanged?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useText(planToolsText);
  const lang = useLang();
  const show = useToastStore((state) => state.show);
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(!initial);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [installment, setInstallment] = useState("");
  const [installmentMethod, setInstallmentMethod] = useState("cash");
  const [editingPayment, setEditingPayment] = useState<{ id: number; amount: string; method: string } | null>(null);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setData(await getSubscription(madrasaId));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [madrasaId]);
  useEffect(() => {
    if (initial) setData(initial);
    else void load();
  }, [initial, load]);

  const n = (v: number) => formatNumber(v, lang);
  const money = (amount: number | null) => (amount == null ? t.customPrice : `৳${n(amount)}`);
  const date = (value: string | null) =>
    value ? formatDate(value, lang, { day: "numeric", month: "short", year: "numeric" }) : "—";

  async function refund() {
    if (!data?.subscription_id || busy) return;
    setBusy(true);
    try {
      await cancelSubscription(madrasaId, data.subscription_id);
      setConfirm(false);
      show(t.refunded, "success");
      await load();
      onChanged?.();
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      show(message || t.failed, "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveInstallment() {
    if (!data?.subscription_id || !Number(installment) || busy) return;
    setBusy(true);
    try {
      await recordSubscriptionPayment(madrasaId, data.subscription_id, { amount: Number(installment), payment_method: installmentMethod });
      setInstallment("");
      show(lang === "bn" ? "কিস্তির টাকা জমা হয়েছে" : "Installment recorded", "success");
      await load();
      onChanged?.();
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      show(message || t.failed, "error");
    } finally { setBusy(false); }
  }
  async function saveEditedPayment() {
    if (!data?.subscription_id || !editingPayment || !Number(editingPayment.amount) || busy) return;
    setBusy(true);
    try {
      await editSubscriptionPayment(madrasaId, data.subscription_id, editingPayment.id, { amount: Number(editingPayment.amount), payment_method: editingPayment.method || "manual" });
      setEditingPayment(null);
      show(lang === "bn" ? "আগের জমার হিসাব সংশোধন হয়েছে" : "Payment record updated", "success");
      await load();
      onChanged?.();
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      show(message || t.failed, "error");
    } finally { setBusy(false); }
  }

  const expired = data?.days_since_expiry != null;
  const isActive = data?.plan_status === "active" && !expired;
  const statusLabel = expired ? t.expired : data?.plan_status === "active" ? t.active : t.suspended;

  // Share of the term already used (0-100), for the progress bar.
  let termPct: number | null = null;
  if (data?.start_date && data?.end_date) {
    const start = new Date(data.start_date).getTime();
    const end = new Date(data.end_date).getTime();
    if (end > start) termPct = Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)));
  }
  const days = data?.days_remaining;
  const termTone = expired || (days != null && days <= 7) ? "bg-rose-500" : days != null && days <= 30 ? "bg-amber-500" : "bg-teal-500";

  const usagePct = data && data.student_limit > 0 ? Math.min(100, Math.round((data.usage.students / data.student_limit) * 100)) : null;

  const isPayments = part === "payments";
  const header = (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
      <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300">
          {isPayments ? <Wallet size={17} /> : <CreditCard size={17} />}
        </span>
        <span className="truncate">{isPayments ? t.paymentsTitle : t.subscription}</span>
      </h2>
      <button
        type="button"
        disabled={loading || busy}
        onClick={() => void load()}
        aria-label={t.refresh}
        title={t.refresh}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
      >
        <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
      </button>
    </div>
  );

  let content: ReactNode;
  if (loading && !data) {
    content = <div role="status" aria-label={t.loading} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />;
  } else if (failed) {
    content = (
      <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
        {t.failed}{" "}
        <button type="button" onClick={() => void load()} className="font-semibold underline underline-offset-4">
          {t.retry}
        </button>
      </p>
    );
  } else if (!data?.plan_name) {
    content = <p className="text-sm text-slate-500 dark:text-slate-400">{t.noSubscription}</p>;
  } else if (!isPayments) {
    /* Compact subscription summary */
    content = (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-slate-900 dark:text-slate-100">
              {lang === "bn" ? data.plan_name_bn || data.plan_name : data.plan_name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{data.cycle === "RENEWAL" ? t.renewalCycle : t.firstCycle}</p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              isActive
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
            }`}
          >
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-rose-500"}`} />
            {statusLabel}
          </span>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">{date(data.start_date)} → {date(data.end_date)}</span>
            <span className={`font-semibold tabular-nums ${expired ? "text-rose-600 dark:text-rose-400" : "text-slate-700 dark:text-slate-200"}`}>
              {expired ? t.expiredDaysAgo(n(data.days_since_expiry ?? 0)) : days != null ? t.daysLeft(n(days)) : null}
            </span>
          </div>
          {termPct != null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-label={t.periodLabel} aria-valuenow={termPct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${termTone}`} style={{ width: `${termPct}%` }} />
            </div>
          )}
        </div>

        <dl className="grid grid-cols-3 gap-2">
          <Kpi label={t.paid} value={money(data.price_paid)} />
          <Kpi label={t.nextRenewal} value={money(data.next_renewal_price)} />
          <Kpi label={t.usage} value={`${n(data.usage.students)}/${n(data.student_limit)}`} bar={usagePct} warn={!!data.over_limit} />
        </dl>

        {data.over_limit && (
          <Notice tone="amber" icon={AlertTriangle} title={t.overLimit}>
            <p>{t.extra}: {money(data.over_limit.extra_charge)} ({n(data.over_limit.extra_students)})</p>
            {data.over_limit.upgrade_to && (
              <p>{t.upgrade}: {data.over_limit.upgrade_to.plan_name} · {money(data.over_limit.upgrade_to.charge)}</p>
            )}
            <p className="font-semibold">{t.recommendation}: {data.over_limit.recommended === "UPGRADE" ? t.upgradePlan : t.payExtra}</p>
          </Notice>
        )}
        {data.plan_status !== "active" && data.retention_notice && (
          <Notice tone="amber" icon={AlertTriangle}>{data.retention_notice}</Notice>
        )}
        {data.custom_domain && (
          <Notice tone={data.custom_domain.is_active ? "slate" : "amber"} icon={Globe2} title={t.domainService}>
            <span dir="ltr">{data.custom_domain.domain}</span> · {date(data.custom_domain.end_date)} ·{" "}
            {data.custom_domain.is_active ? t.active : t.domainExpired}
          </Notice>
        )}
      </div>
    );
  } else {
    /* Payment history + refund */
    content = (
      <div className="flex flex-1 flex-col gap-4">
        {data.payments.length ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  {[t.date, t.amount, t.method, t.status, ""].map((label, index) => (
                    <th key={`${label}-${index}`} className="px-3 py-2 text-start font-semibold">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.payments.map((payment, i) => (
                  <tr key={`${payment.date}:${i}`} className="text-slate-700 dark:text-slate-200">
                    <td className="whitespace-nowrap px-3 py-2">{date(payment.date)}</td>
                    <td className="px-3 py-2 font-semibold tabular-nums">{editingPayment?.id === payment.id ? <input type="number" min="0.01" step="0.01" value={editingPayment.amount} onChange={(e) => setEditingPayment({ ...editingPayment, amount: e.target.value })} aria-label={lang === "bn" ? "জমার পরিমাণ সম্পাদনা" : "Edit amount paid"} className="h-8 w-28 rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900" /> : money(payment.amount)}</td>
                    <td className="px-3 py-2">{editingPayment?.id === payment.id ? <select value={editingPayment.method} onChange={(e) => setEditingPayment({ ...editingPayment, method: e.target.value })} aria-label={lang === "bn" ? "পেমেন্ট মাধ্যম সম্পাদনা" : "Edit payment method"} className="h-8 rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900"><option value="cash">{lang === "bn" ? "নগদ" : "Cash"}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{lang === "bn" ? "ব্যাংক" : "Bank"}</option><option value="manual">{t.manual}</option></select> : payment.method === "manual" ? t.manual : payment.method || "—"}</td>
                    <td className="px-3 py-2">
                      <PaymentStatus status={payment.status} labels={{ paid: t.paymentPaid, pending: t.paymentPending, failed: t.paymentFailed }} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-end">{payment.status === "paid" && payment.subscription_id === data.subscription_id && (editingPayment?.id === payment.id ? <span className="inline-flex gap-2"><button type="button" disabled={busy || Number(editingPayment.amount) <= 0} onClick={() => void saveEditedPayment()} className="text-xs font-semibold text-teal-700 disabled:opacity-50">{lang === "bn" ? "সংরক্ষণ" : "Save"}</button><button type="button" disabled={busy} onClick={() => setEditingPayment(null)} className="text-xs text-slate-500">{lang === "bn" ? "বাতিল" : "Cancel"}</button></span> : <button type="button" disabled={busy} onClick={() => setEditingPayment({ id: payment.id, amount: String(payment.amount ?? ""), method: payment.method || "manual" })} className="text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300">{lang === "bn" ? "সম্পাদনা" : "Edit"}</button>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            {t.noPayments}
          </p>
        )}
        {data.subscription_id && (() => {
          const total = Number(data.price ?? 0);
          const paid = Number(data.price_paid ?? 0);
          const due = Math.max(0, total - paid);
          return <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/20">
            <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="text-slate-600 dark:text-slate-300">{lang === "bn" ? "মোট / জমা / বাকি" : "Total / Paid / Due"}</span><strong className="tabular-nums">৳{n(total)} / ৳{n(paid)} / ৳{n(due)}</strong></div>
            {due > 0 && <div className="mt-3 flex flex-wrap gap-2"><input aria-label={lang === "bn" ? "কিস্তির পরিমাণ" : "Installment amount"} type="number" min="1" max={due} value={installment} onChange={(e) => setInstallment(e.target.value)} placeholder={lang === "bn" ? "কিস্তির পরিমাণ" : "Installment amount"} className="h-9 min-w-40 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /><select aria-label={lang === "bn" ? "পেমেন্ট মাধ্যম" : "Payment method"} value={installmentMethod} onChange={(e) => setInstallmentMethod(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="cash">{lang === "bn" ? "নগদ" : "Cash"}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{lang === "bn" ? "ব্যাংক" : "Bank"}</option></select><button type="button" disabled={busy || Number(installment) <= 0 || Number(installment) > due} onClick={() => void saveInstallment()} className="h-9 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{lang === "bn" ? "কিস্তি জমা" : "Record installment"}</button></div>}
          </div>;
        })()}
        <div className="mt-auto flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-xs text-slate-500 dark:text-slate-400">{t.refundHint}</p>
          <button
            type="button"
            disabled={!data.refund.eligible || !data.subscription_id || data.refund.amount == null || busy}
            onClick={() => setConfirm(true)}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-white px-3 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-400"
          >
            {t.refund}
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      {header}
      {content}
      {isPayments && (
        <ConfirmModal
          open={confirm}
          title={t.refund}
          message={t.refundConfirm(formatNumber(data?.refund.amount ?? 0, lang))}
          confirmText={t.refund}
          danger
          loading={busy}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          onConfirm={() => void refund()}
        />
      )}
    </section>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  bar,
  warn = false,
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  bar?: number | null;
  warn?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60">
      <dt className="flex items-center gap-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
        {Icon && <Icon size={14} aria-hidden="true" />}
        {label}
      </dt>
      <dd className={`mt-0.5 truncate text-sm font-bold tabular-nums ${warn ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"}`}>
        {value}
      </dd>
      {bar != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full ${bar >= 100 ? "bg-rose-500" : bar >= 85 ? "bg-amber-500" : "bg-teal-500"}`}
            style={{ width: `${bar}%` }}
          />
        </div>
      )}
    </div>
  );
}

const NOTICE_TONES = {
  amber: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  slate: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200",
};

function Notice({
  tone,
  icon: Icon,
  title,
  children,
}: {
  tone: keyof typeof NOTICE_TONES;
  icon: LucideIcon;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${NOTICE_TONES[tone]}`}>
      <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

function PaymentStatus({ status, labels }: { status: string | null; labels: { paid: string; pending: string; failed: string } }) {
  const map: Record<string, [string, string]> = {
    paid: [labels.paid, "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"],
    pending: [labels.pending, "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"],
    failed: [labels.failed, "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"],
  };
  const hit = status ? map[status] : undefined;
  if (!hit) return <span>{status || "—"}</span>;
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${hit[1]}`}>{hit[0]}</span>;
}
