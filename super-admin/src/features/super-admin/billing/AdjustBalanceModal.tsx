import { useEffect, useState, type FormEvent } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { commonText, toAsciiDigits, useText } from "@madrasha/shared-ui/src/i18n";
import {
  getMadrasaBillingSubscriptions,
  manualCredit,
  setBalanceFrozen,
  type BillingChannel,
  type MessageWallet,
} from "../../../services/superAdminBillingApi";
import { billingText } from "./billing.text";
import { fmtMoney, sanitizeDecimalText } from "./billingHelpers";

const inputClass =
  "w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const labelClass = "mb-1 block text-xs text-gray-600 dark:text-slate-400";

/** Adds to an institution's SMS/Email balance, or freezes/unfreezes it. */
export default function AdjustBalanceModal({
  madrasa,
  channel: initialChannel = "SMS",
  onClose,
  onSaved,
}: {
  madrasa: { id: number; name: string };
  channel?: BillingChannel;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const t = useText(billingText);
  const c = useText(commonText);
  const { show } = useToastStore();

  const [channel, setChannel] = useState<BillingChannel>(initialChannel);
  const [wallets, setWallets] = useState<MessageWallet[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [mode, setMode] = useState<"add" | "freeze">("add");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getMadrasaBillingSubscriptions(madrasa.id)
      .then((res) => {
        if (alive) setWallets((res?.data ?? []) as MessageWallet[]);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, [madrasa.id]);

  const wallet = wallets?.find((w) => w.channel === channel);
  const current = Number(wallet?.balance ?? 0);
  const isFrozen = !!wallet?.frozenAt;
  const value = Number(amount) || 0;
  const adding = mode === "add";
  const ready = !!wallets && (adding ? value > 0 : !!wallet);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    try {
      if (adding) {
        await manualCredit(madrasa.id, { channel, delta: value, note: note.trim() || undefined });
        show(t.balanceAdjusted, "success");
      } else {
        await setBalanceFrozen(madrasa.id, !isFrozen, { channel, note: note.trim() || undefined });
        show(isFrozen ? t.balanceUnfrozen : t.balanceFrozen, "success");
      }
      onSaved?.();
      onClose();
    } catch (err: any) {
      show(err?.response?.data?.message || t.saveFailed, "error");
      setSaving(false);
    }
  }

  const choice = (active: boolean, tone: string) =>
    `flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${
      active ? tone : "bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;

  return (
    <Modal open title={t.adjustTitle} onClose={() => (saving ? null : onClose())}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border bg-gray-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="font-medium text-gray-900 dark:text-slate-100">{madrasa.name}</div>
          <div className="text-xs text-gray-500 dark:text-slate-400">
            {loadFailed ? t.loadFailed : `${t.currentBalance}: ${wallets ? `৳ ${fmtMoney(current)}` : c.loading}`}
          </div>
          {isFrozen && (
            <div className="mt-1 text-xs font-medium text-sky-700 dark:text-sky-300">
              ❄️ {t.frozen}
              {wallet?.freezeNote && ` — ${wallet.freezeNote}`}
            </div>
          )}
        </div>

        <div className="flex gap-2">
          {(["SMS", "EMAIL"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={channel === key}
              onClick={() => setChannel(key)}
              className={choice(channel === key, "border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300")}
            >
              {key === "SMS" ? "SMS" : "Email"}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={adding}
            onClick={() => setMode("add")}
            className={choice(adding, "border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400")}
          >
            + {t.adjustAdd}
          </button>
          <button
            type="button"
            aria-pressed={!adding}
            onClick={() => setMode("freeze")}
            className={choice(!adding, "border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300")}
          >
            ❄️ {isFrozen ? t.unfreeze : t.freeze}
          </button>
        </div>

        {adding ? (
          <label className="block">
            <span className={labelClass}>{t.adjustAmount}</span>
            <input
              autoFocus
              className={inputClass}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim() ? sanitizeDecimalText(toAsciiDigits(e.target.value)) : "")}
            />
            {wallets && value > 0 && (
              <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
                {t.balanceAfter}: ৳ {fmtMoney(current + value)}
              </span>
            )}
          </label>
        ) : (
          <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-300">
            {wallets && !wallet ? t.noWallet : isFrozen ? t.unfreezeHint : t.freezeHint}
          </p>
        )}

        {(adding || !isFrozen) && (
          <label className="block">
            <span className={labelClass}>{t.adjustNote}</span>
            <textarea rows={2} maxLength={300} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}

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
            disabled={saving || !ready}
            className={`rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
              !adding ? "bg-sky-600 hover:bg-sky-700" : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {saving ? t.pleaseWait : adding ? t.adjustAdd : isFrozen ? t.unfreeze : t.freeze}
          </button>
        </div>
      </form>
    </Modal>
  );
}
