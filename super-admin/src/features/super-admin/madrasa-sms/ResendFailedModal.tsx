import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { madrasaSmsApi, type FailedSmsSummary } from "../../../services/madrasaSmsApi";
import { fmtInt } from "../billing/billingHelpers";
import { madrasaSmsText } from "./madrasaSms.text";
import { Empty, LoadFailed, taka } from "./smsUi";

/** Same limit as MAX_RESEND_BATCH in the backend. */
const BATCH = 20;
const RANGES = [1, 7, 30];

/** Failed SMS of a period: exact count and cost first, then a second question. */
export default function ResendFailedModal({ madrasaId, onClose }: { madrasaId: number; onClose: (changed: boolean) => void }) {
  const t = useText(madrasaSmsText);
  const c = useText(commonText);
  const [days, setDays] = useState(7);
  const [attempt, setAttempt] = useState(0);
  const [summary, setSummary] = useState<FailedSmsSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    let alive = true;
    setSummary(null);
    setFailed(false);
    madrasaSmsApi
      .failed(madrasaId, days)
      .then((data) => alive && setSummary(data))
      .catch((err) => {
        logger.error("Load failed SMS summary failed:", err);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [madrasaId, days, attempt]);

  const after = summary ? summary.balance - summary.totalCost : 0;
  // Tolerance for float noise.
  const short = after < -0.0001;
  const blocked = !summary || !summary.ids.length || summary.isFrozen || short;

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
        const data = await madrasaSmsApi.resendFailed(madrasaId, ids.slice(i, i + BATCH), i === 0 ? ids.length : undefined);
        sent += data.sent;
        skipped += data.skipped;
        reason = data.error || reason;
        // Nothing got through (gateway down, balance gone): the rest would fail too.
        if (data.sent === 0 && data.failed > 0) break;
      }
    } catch (err) {
      logger.error("Resend failed SMS batch failed:", err);
      reason = t.stopped;
    }
    const left = ids.length - sent - skipped;
    useToastStore.getState().show([t.result(fmtInt(sent), fmtInt(left)), left > 0 ? reason : ""].filter(Boolean).join(" "), left > 0 ? "error" : "success");
    sending.current = false;
    onClose(true);
  };

  return (
    <Modal open title={t.resendAll} onClose={() => !sending.current && onClose(false)}>
      <div className="space-y-4">
        <div role="group" aria-label={t.range} className="grid grid-cols-3 gap-2">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              disabled={confirming}
              onClick={() => setDays(range)}
              className={`h-10 rounded-lg border px-2 text-sm font-medium disabled:opacity-60 ${
                days === range
                  ? "border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {range === 1 ? t.today : t.lastDays(fmtInt(range))}
            </button>
          ))}
        </div>

        {failed ? (
          <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />
        ) : !summary ? (
          <Empty>{c.loading}</Empty>
        ) : !summary.ids.length ? (
          <Empty>{t.noFailed}</Empty>
        ) : (
          <>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-sm dark:divide-slate-800 dark:border-slate-700">
              {[
                [t.failedMessages, fmtInt(summary.ids.length)],
                [t.totalSms, fmtInt(summary.smsCount)],
                [t.balance, taka(summary.balance)],
                [t.totalCost, taka(summary.totalCost, 4)],
                [t.after, taka(Math.max(0, after))],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</dd>
                </div>
              ))}
            </dl>
            {summary.hasMore && <p className="text-sm text-amber-700 dark:text-amber-400">{t.hasMore(fmtInt(summary.ids.length))}</p>}
            {(summary.isFrozen || short || confirming) && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                {summary.isFrozen ? t.frozenHint : short ? t.short(taka(-after, 4)) : t.confirmAll(fmtInt(summary.smsCount), taka(summary.totalCost, 4))}
              </p>
            )}
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={!!progress} onClick={() => (confirming ? setConfirming(false) : onClose(false))}>{c.cancel}</Button>
          <Button
            disabled={blocked || !!progress}
            // detail > 1 is a double click: it must not answer the second question too.
            onClick={(e) => {
              if (e.detail > 1) return;
              if (confirming) void send();
              else setConfirming(true);
            }}
          >
            {progress ? t.progress(fmtInt(progress.done), fmtInt(progress.total)) : confirming ? t.yesSend : t.next}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
