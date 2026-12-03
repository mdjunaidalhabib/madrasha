import { useMemo, useState } from "react";
import { ArrowRightLeft, History, Wallet, BadgePercent } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { formatNumber, getText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { carryForwardApi } from "../../services/phase2Api";
import { previousDuesText } from "./PreviousSessionDues.text";

export type DueInvoice = {
  id: number;
  title: string;
  month?: string | null;
  amount: string | number;
  paidAmount: string | number;
  waivedAmount?: string | number;
  status: string;
  dueDate: string;
  sessionId?: number | null;
  sessionName?: string | null;
};

const remaining = (inv: DueInvoice) =>
  Math.max(Number(inv.amount) - Number(inv.paidAmount) - Number(inv.waivedAmount || 0), 0);

const METHODS = ["CASH", "BKASH", "NAGAD", "BANK", "ONLINE"] as const;

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** আগের সেশনের বকেয়া on ফি গ্রহণ: dues carried into the student's current
 * session (kept apart from this session's fees), plus any earlier-session due
 * not carried yet. Rows are the original old invoices, so the page's normal
 * checkbox -> pay flow works on them too; "জমা নিন"/"মওকুফ" here apply one
 * amount oldest-first through the backend carry-forward endpoints. */
export default function PreviousSessionDuesCard({
  studentId,
  carried,
  uncarried,
  checkedIds,
  onToggle,
  canCollect,
  canWaive,
  canManage,
  onChanged,
  monthLabel,
}: {
  studentId: number | null;
  carried: DueInvoice[];
  uncarried: DueInvoice[];
  checkedIds: Set<number>;
  onToggle: (invoiceId: number) => void;
  canCollect: boolean;
  canWaive: boolean;
  canManage: boolean;
  onChanged: () => void;
  monthLabel: (month: string) => string;
}) {
  const t = useText(previousDuesText);
  const lang = useLang();
  const money = (v: number) => formatNumber(v, lang);

  const openCarried = useMemo(() => carried.filter((inv) => remaining(inv) > 0), [carried]);
  const openUncarried = useMemo(() => uncarried.filter((inv) => remaining(inv) > 0), [uncarried]);
  const carriedTotal = useMemo(() => openCarried.reduce((s, inv) => s + remaining(inv), 0), [openCarried]);
  const uncarriedTotal = useMemo(() => openUncarried.reduce((s, inv) => s + remaining(inv), 0), [openUncarried]);

  const groups = useMemo(() => {
    const map = new Map<string, DueInvoice[]>();
    for (const inv of openCarried) {
      const key = inv.sessionName || t.unknownSession;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(inv);
    }
    return [...map.entries()];
  }, [openCarried, t.unknownSession]);

  const uncarriedSessionNames = useMemo(
    () => [...new Set(openUncarried.map((inv) => inv.sessionName || t.unknownSession))].join(", "),
    [openUncarried, t.unknownSession],
  );

  const [busy, setBusy] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [waiveOpen, setWaiveOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("CASH");
  const [paidAt, setPaidAt] = useState(todayIso());
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [reason, setReason] = useState("");

  if (!studentId || (openCarried.length === 0 && openUncarried.length === 0)) return null;

  const toast = (msg: string, kind: "success" | "error") => useToastStore.getState().show(msg, kind);
  const errorMessage = (err: any) => err?.response?.data?.message || getText(previousDuesText).failed;

  const openPay = () => {
    setAmount(String(carriedTotal));
    setMethod("CASH");
    setPaidAt(todayIso());
    setNote("");
    setNotify(true);
    setPayOpen(true);
  };
  const openWaive = () => {
    setAmount("");
    setReason("");
    setWaiveOpen(true);
  };

  const validAmount = () => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0 || n > carriedTotal + 0.001) {
      toast(getText(previousDuesText).invalidAmount, "error");
      return null;
    }
    return Math.round(n * 100) / 100;
  };

  const submitPay = async () => {
    const n = validAmount();
    if (n == null) return;
    try {
      setBusy(true);
      const res = await carryForwardApi.pay(studentId, {
        amount: n,
        method,
        note: note.trim() || undefined,
        paid_at: paidAt || undefined,
        notify_guardian: notify,
      });
      const data = res.data?.data;
      const tx = getText(previousDuesText);
      if (data?.failed) toast(tx.partialStop, "error");
      else toast(tx.paid(money(Number(data?.paid ?? n)), money(Number(data?.remaining_previous_due ?? 0))), "success");
      setPayOpen(false);
      onChanged();
    } catch (err) {
      logger.error("PAY PREVIOUS DUES ERROR:", err);
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitWaive = async () => {
    const n = validAmount();
    if (n == null) return;
    if (!reason.trim()) {
      toast(getText(previousDuesText).reasonRequired, "error");
      return;
    }
    try {
      setBusy(true);
      const res = await carryForwardApi.waive(studentId, { amount: n, reason: reason.trim() });
      toast(getText(previousDuesText).waived(money(Number(res.data?.data?.waived ?? n))), "success");
      setWaiveOpen(false);
      onChanged();
    } catch (err) {
      logger.error("WAIVE PREVIOUS DUES ERROR:", err);
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const carryNow = async () => {
    try {
      setBusy(true);
      const res = await carryForwardApi.carry(studentId);
      const tx = getText(previousDuesText);
      toast(Number(res.data?.data?.invoices) > 0 ? tx.carried : tx.nothingToCarry, "success");
      onChanged();
    } catch (err) {
      logger.error("CARRY DUES ERROR:", err);
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const row = (inv: DueInvoice) => (
    <label
      key={inv.id}
      className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-amber-50/60 dark:hover:bg-amber-950/20"
    >
      <span className="flex min-w-0 items-center gap-2">
        {canCollect && (
          <input
            type="checkbox"
            checked={checkedIds.has(inv.id)}
            onChange={() => onToggle(inv.id)}
            className="h-4 w-4 shrink-0 accent-amber-600"
          />
        )}
        <span className="truncate text-gray-800 dark:text-slate-200">
          {inv.title}
          {inv.month ? <span className="text-gray-400 dark:text-slate-500"> · {monthLabel(inv.month)}</span> : null}
        </span>
      </span>
      <span className="shrink-0 font-semibold text-rose-600 dark:text-rose-400">৳{money(remaining(inv))}</span>
    </label>
  );

  const inputCls =
    "h-10 w-full rounded-md border border-gray-300 px-3 text-base outline-none focus:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
  const labelCls = "mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400";

  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-amber-200 bg-white shadow-sm dark:border-amber-900/50 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-amber-100 bg-amber-50/70 px-3 py-3 dark:border-amber-900/40 dark:bg-amber-950/20 sm:px-4">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
            <History size={17} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 sm:text-base">{t.title}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-slate-400">{t.hint}</p>
          </div>
        </div>
        {openCarried.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-lg font-extrabold text-rose-600 dark:text-rose-400">৳{money(carriedTotal)}</span>
            {canWaive && (
              <button
                type="button"
                onClick={openWaive}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <BadgePercent size={15} />
                {t.waive}
              </button>
            )}
            {canCollect && (
              <button
                type="button"
                onClick={openPay}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-medium text-white transition hover:bg-amber-700"
              >
                <Wallet size={15} />
                {t.collect}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 p-3 sm:p-4">
        {groups.map(([sessionName, items]) => (
          <div key={sessionName}>
            <div className="mb-1 flex items-center justify-between px-2.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <span>{t.fromSession(localizeDigits(sessionName, lang))}</span>
              <span>
                {t.total}: ৳{money(items.reduce((s, inv) => s + remaining(inv), 0))}
              </span>
            </div>
            <div className="divide-y divide-gray-100 rounded-lg border border-gray-100 dark:divide-slate-800 dark:border-slate-800">
              {items.map(row)}
            </div>
          </div>
        ))}

        {openUncarried.length > 0 && (
          <div className="rounded-lg border border-dashed border-gray-300 p-2.5 dark:border-slate-700">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-gray-700 dark:text-slate-300">{t.notCarriedTitle}</div>
                <div className="text-xs text-gray-500 dark:text-slate-400">
                  {t.notCarriedHint(localizeDigits(uncarriedSessionNames, lang), money(uncarriedTotal))}
                </div>
              </div>
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={carryNow}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  <ArrowRightLeft size={13} />
                  {t.carryNow}
                </button>
              )}
            </div>
            <div className="divide-y divide-gray-100 dark:divide-slate-800">{openUncarried.map(row)}</div>
          </div>
        )}
      </div>

      <Modal open={payOpen} title={t.payTitle} onClose={() => !busy && setPayOpen(false)} maxWidthClassName="max-w-md">
        <div className="flex flex-col gap-3">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            {t.payHint}
          </p>
          <div>
            <label className={labelCls}>{t.amount}</label>
            <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
            <p className="mt-1 text-[11px] text-gray-400 dark:text-slate-500">{t.maxHint(money(carriedTotal))}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>{t.method}</label>
              <select value={method} onChange={(e) => setMethod(e.target.value as (typeof METHODS)[number])} className={inputCls}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t.methods[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>{t.date}</label>
              <input type="date" value={paidAt} max={todayIso()} onChange={(e) => setPaidAt(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>{t.note}</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="h-4 w-4 accent-amber-600" />
            {t.notifyGuardian}
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPayOpen(false)}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={submitPay}
              className="h-10 rounded-lg bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {busy ? t.processing : t.submitPay}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={waiveOpen} title={t.waiveTitle} onClose={() => !busy && setWaiveOpen(false)} maxWidthClassName="max-w-md">
        <div className="flex flex-col gap-3">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs leading-relaxed text-gray-600 dark:bg-slate-800 dark:text-slate-300">
            {t.waiveHint}
          </p>
          <div>
            <label className={labelCls}>{t.amount}</label>
            <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
            <p className="mt-1 text-[11px] text-gray-400 dark:text-slate-500">{t.maxHint(money(carriedTotal))}</p>
          </div>
          <div>
            <label className={labelCls}>{t.reason}</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setWaiveOpen(false)}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={submitWaive}
              className="h-10 rounded-lg bg-gray-800 px-4 text-sm font-medium text-white hover:bg-gray-900 disabled:opacity-60 dark:bg-slate-200 dark:text-slate-900"
            >
              {busy ? t.processing : t.submitWaive}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
