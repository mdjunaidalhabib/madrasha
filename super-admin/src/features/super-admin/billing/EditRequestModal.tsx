import { useState, type FormEvent } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { commonText, toAsciiDigits, useText } from "@madrasha/shared-ui/src/i18n";
import { updatePurchaseRequest, type PurchaseRequest } from "../../../services/superAdminBillingApi";
import { billingText } from "./billing.text";
import { fmtMoney, sanitizeDecimalText } from "./billingHelpers";

const inputClass =
  "w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const moneyText = (value: string) => (value.trim() ? sanitizeDecimalText(toAsciiDigits(value)) : "");

/**
 * Corrects a recharge request. The money is editable only while the request is
 * pending; once approved it is already in the wallet. Mount with key={request.id}.
 */
export default function EditRequestModal({
  request,
  onClose,
  onSaved,
}: {
  request: PurchaseRequest;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useText(billingText);
  const c = useText(commonText);
  const { show } = useToastStore();
  const pending = request.status === "PENDING";

  // Requests from before the Taka balance carry no balanceAmount.
  const currentBalance = request.balanceAmount ?? request.package?.balanceAmount ?? request.amount;
  const [amount, setAmount] = useState(String(Number(request.amount)));
  const [method, setMethod] = useState(request.paymentMethodLabel ?? "");
  const [transactionRef, setTransactionRef] = useState(request.transactionRef ?? "");
  const [note, setNote] = useState(request.note ?? "");
  const [saving, setSaving] = useState(false);

  // Same rule as the backend: what was received is added; only the full
  // package price earns the package's bonus.
  const paid = Number(amount);
  const balanceToAdd =
    paid === Number(request.amount)
      ? Number(currentBalance)
      : paid === Number(request.package?.price)
        ? Number(request.package?.balanceAmount)
        : paid;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (pending && !(paid > 0)) {
      show(t.errRequestAmount, "error");
      return;
    }
    setSaving(true);
    try {
      await updatePurchaseRequest(request.id, {
        ...(pending ? { amount: paid } : {}),
        paymentMethodLabel: method,
        transactionRef,
        note,
      });
      show(t.requestUpdated, "success");
      onSaved();
    } catch (err: any) {
      show(err?.response?.data?.message || t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  }

  const label = "mb-1 block text-xs text-gray-600 dark:text-slate-400";

  return (
    <Modal open title={t.editRequestTitle} onClose={() => (saving ? null : onClose())}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border bg-gray-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="font-medium text-gray-900 dark:text-slate-100">{request.madrasa?.name}</div>
          <div className="text-xs text-gray-500 dark:text-slate-400">
            {request.channel} — {request.package?.name ?? t.anyAmount} — ৳ {fmtMoney(request.amount)}
          </div>
        </div>

        {pending ? (
          <label className="block">
            <span className={label}>{t.amountReceived}</span>
            <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(moneyText(e.target.value))} />
            <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
              {t.balanceAdds}: ৳ {fmtMoney(balanceToAdd)}
            </span>
          </label>
        ) : (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-400">
            {t.approvedMoneyLocked}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className={label}>{t.paymentMethod}</span>
            <input className={inputClass} maxLength={150} value={method} onChange={(e) => setMethod(e.target.value)} />
          </label>
          <label>
            <span className={label}>{t.transactionNo}</span>
            <input className={inputClass} maxLength={120} value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} />
          </label>
        </div>

        <label className="block">
          <span className={label}>{t.note}</span>
          <textarea rows={3} className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border bg-white px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {c.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? t.pleaseWait : c.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}
