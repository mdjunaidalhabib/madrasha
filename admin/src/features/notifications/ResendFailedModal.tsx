import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Wallet } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { notificationApi, type FailedSmsSummary } from "../../services/phase4Api";
import { StatTile } from "../billing/MessageCreditNotice";
import { billingText } from "../billing/billing.text";
import { taka } from "../billing/taka";
import { notificationsText } from "./notifications.text";

/** Same limit as MAX_RESEND_BATCH in the backend. */
const BATCH = 20;
const RANGES = [1, 7, 30] as const;

interface ResendFailedModalProps {
  /** `changed`: something was sent, reload the history. */
  onClose: (changed: boolean) => void;
}

/** Every failed SMS of a period, its exact cost first, then one confirm to send. */
const ResendFailedModal = ({ onClose }: ResendFailedModalProps) => {
  const t = useText(notificationsText);
  const b = useText(billingText);
  const c = useText(commonText);
  const lang = useLang();
  const [days, setDays] = useState<number>(7);
  const [loaded, setLoaded] = useState<{ days: number; summary: FailedSmsSummary | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    notificationApi
      .failedSummary(days)
      .then((res) => !cancelled && setLoaded({ days, summary: res.data.data }))
      .catch((err) => {
        logger.error("LOAD FAILED SMS SUMMARY ERROR:", err);
        if (!cancelled) setLoaded({ days, summary: null });
      });
    return () => {
      cancelled = true;
    };
  }, [days, reloadKey]);

  const summary = loaded?.days === days ? loaded.summary : null;
  const num = (value: number) => formatNumber(value, lang);
  const money = (value: number) =>
    value > 0 && value < 1 ? b.poisha(num(Math.round(value * 10000) / 100)) : `৳${taka(value, lang)}`;
  const after = summary ? summary.balance - summary.totalCost : 0;
  // Tolerance for float noise.
  const short = !!summary && after < -0.0001;
  const blocked = !summary || summary.ids.length === 0 || summary.isFrozen || short;

  const send = async () => {
    if (sending.current || !summary || blocked) return;
    sending.current = true;
    const { ids } = summary;
    let sent = 0;
    let skipped = 0;
    let reason = "";
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        setProgress({ done: i, total: ids.length });
        const { data } = await notificationApi.resendFailed(ids.slice(i, i + BATCH), i === 0 ? ids.length : undefined);
        sent += data.data.sent;
        skipped += data.data.skipped;
        reason = data.data.error || reason;
        // Nothing got through (gateway down, balance gone): the rest would fail too.
        if (data.data.sent === 0 && data.data.failed > 0) break;
      }
    } catch (err: any) {
      reason = err?.response?.data?.message || t.sendFailed;
    }
    const left = ids.length - sent - skipped;
    const text = [t.resendAllResult(num(sent), num(left)), left > 0 ? reason : ""].filter(Boolean).join(" ");
    useToastStore.getState().show(text, left > 0 ? "error" : "success");
    sending.current = false;
    onClose(true);
  };

  return (
    <Modal open title={t.resendAll} onClose={() => !sending.current && onClose(false)} maxWidthClassName="max-w-lg">
      <div className="flex flex-col gap-4">
        <div role="group" aria-label={t.resendAllRange} className="grid grid-cols-3 gap-2">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              disabled={confirming}
              onClick={() => setDays(range)}
              className={`h-11 rounded-xl border px-2 text-sm font-medium transition disabled:opacity-60 ${
                days === range
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {range === 1 ? t.rangeToday : t.rangeDays(num(range))}
            </button>
          ))}
        </div>

        {!loaded ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.loading}</p>
        ) : !summary ? (
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="py-8 text-center text-sm text-red-600 underline dark:text-red-400"
          >
            {t.resendAllLoadFailed}
          </button>
        ) : summary.ids.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.resendAllNone}</p>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                <Wallet size={17} className="shrink-0" aria-hidden />
                {b.balanceLeft(taka(summary.balance, lang))}
                <span className="ms-auto text-xs font-normal">{b.unitPrice(money(summary.pricePerSms), "SMS")}</span>
              </div>
              <div className="grid grid-cols-2 border-t border-slate-200 dark:border-slate-700 sm:grid-cols-4">
                <StatTile label={t.failedMessages} value={b.unitCount(num(summary.ids.length))} />
                <StatTile label={b.totalSms} value={b.unitCount(num(summary.smsCount))} />
                <StatTile label={b.totalCost} value={money(summary.totalCost)} tone="text-indigo-700 dark:text-indigo-300" />
                <StatTile
                  label={b.balanceAfter}
                  value={`৳${taka(Math.max(0, after), lang)}`}
                  tone={short ? "text-red-600 dark:text-red-400" : ""}
                />
              </div>
              {(summary.isFrozen || short) && (
                <p className="flex items-start gap-2 border-t border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                  {summary.isFrozen ? b.balanceFrozen("SMS") : t.resendAllShort(money(-after))}
                </p>
              )}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.resendAllNote}</p>
            {summary.hasMore && <p className="text-sm text-amber-700 dark:text-amber-400">{t.resendAllMore(num(summary.ids.length))}</p>}
          </>
        )}

        {confirming && summary && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
            {t.confirmResend(num(summary.smsCount), money(summary.totalCost), `৳${taka(Math.max(0, after), lang)}`)}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 max-sm:*:h-11 max-sm:*:flex-1">
          <button
            type="button"
            disabled={progress !== null}
            onClick={() => (confirming ? setConfirming(false) : onClose(false))}
            className="h-10 rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-600 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={blocked || progress !== null}
            // detail > 1 is a double click: it must not answer the second question too.
            onClick={(e) => {
              if (e.detail > 1) return;
              if (confirming) void send();
              else setConfirming(true);
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {progress && <Loader2 size={16} className="animate-spin" aria-hidden />}
            {progress
              ? t.resendAllProgress(num(progress.done), num(progress.total))
              : confirming
                ? t.yesSend
              : summary && summary.ids.length > 0
                ? t.resendAllConfirm(num(summary.smsCount), money(summary.totalCost))
                : t.resend}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ResendFailedModal;
