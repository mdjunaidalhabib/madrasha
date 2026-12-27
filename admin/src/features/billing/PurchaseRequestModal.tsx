import { useEffect, useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { billingApi, type BillingChannel, type MessagePackage } from "../../services/billingApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { getText, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { billingText } from "./billing.text";
import { taka } from "./taka";

/** A package, or (pkg null) any amount from `minRecharge` up. */
export type RechargeTarget = { channel: BillingChannel; pkg: MessagePackage | null; minRecharge: number };

interface PurchaseRequestModalProps {
  target: RechargeTarget | null;
  onClose: () => void;
  onSuccess: () => void;
}

const PurchaseRequestModal = ({ target, onClose, onSuccess }: PurchaseRequestModalProps) => {
  const tx = useText(billingText);
  const lang = useLang();
  const pkg = target?.pkg ?? null;
  const [amountText, setAmountText] = useState("");
  const [paymentMethodLabel, setPaymentMethodLabel] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setAmountText("");
    setPaymentMethodLabel("");
    setTransactionRef("");
    setNote("");
  }, [target]);

  const handleSubmit = async () => {
    if (!target) return;
    const amount = Number(amountText);
    if (!pkg && !(amount > 0 && amount >= target.minRecharge)) {
      useToastStore.getState().show(getText(billingText).enterAmount(taka(target.minRecharge, lang)), "error");
      return;
    }
    if (!paymentMethodLabel.trim()) {
      useToastStore.getState().show(getText(billingText).enterPaymentMethod, "error");
      return;
    }

    try {
      setSubmitting(true);
      await billingApi.createPurchaseRequest({
        channel: target.channel,
        ...(pkg ? { packageId: pkg.id } : { amount }),
        paymentMethodLabel: paymentMethodLabel.trim(),
        transactionRef: transactionRef.trim() || undefined,
        note: note.trim() || undefined,
      });
      useToastStore
        .getState()
        .show(
          getText(billingText).requestSent(target.channel === "SMS" ? "SMS" : getText(billingText).email),
          "success",
        );
      onSuccess();
      onClose();
    } catch (err: any) {
      logger.error("CREATE PURCHASE REQUEST ERROR:", err);
      const msg = err?.response?.data?.message || getText(billingText).requestFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={!!target} title={tx.requestTitle} onClose={onClose} maxWidthClassName="max-w-md">
      {target && (
        <div className="flex flex-col gap-3">
          {pkg ? (
            <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
              <p className="font-semibold text-gray-800 dark:text-slate-100">
                {pkg.name} · ৳{taka(pkg.price, lang)}
              </p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{tx.getsBalance(taka(pkg.balanceAmount, lang))}</p>
            </div>
          ) : (
            <div>
              <label htmlFor="recharge-amount" className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
                {tx.amount} <span className="text-red-500">*</span>
              </label>
              <input
                id="recharge-amount"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(toAsciiDigits(e.target.value).replace(/[^\d.]/g, ""))}
                placeholder={`৳${taka(target.minRecharge, lang)}`}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-base font-semibold outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{tx.anyAmountHint(taka(target.minRecharge, lang))}</p>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
              {tx.paymentMethod} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={paymentMethodLabel}
              onChange={(e) => setPaymentMethodLabel(e.target.value)}
              placeholder={tx.paymentMethodPlaceholder}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
              {tx.transactionIdOptional}
            </label>
            <input
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
              {tx.noteOptional}
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="w-full rounded-md border border-gray-300 p-2 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="h-10 w-full rounded-lg bg-blue-600 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? tx.sending : tx.sendRequest}
          </button>
        </div>
      )}
    </Modal>
  );
};

export default PurchaseRequestModal;
