import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { notificationApi } from "../../services/phase4Api";
import { StatTile } from "../billing/MessageCreditNotice";
import { billingText } from "../billing/billing.text";
import { notificationsText } from "./notifications.text";

const PERIODS = ["all", 1, 7, 30] as const;
type Period = (typeof PERIODS)[number];

interface DeleteFailedModalProps {
  /** `changed`: something was deleted, reload the history. */
  onClose: (changed: boolean) => void;
}

/** Deletes every failed SMS of a period: the count first, then a second question. */
const DeleteFailedModal = ({ onClose }: DeleteFailedModalProps) => {
  const t = useText(notificationsText);
  const b = useText(billingText);
  const c = useText(commonText);
  const lang = useLang();
  const [period, setPeriod] = useState<Period>("all");
  const [found, setFound] = useState<{ count: number; upToId: number | null } | "error" | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFound(null);
    notificationApi
      .failedSmsCount(period)
      .then((res) => !cancelled && setFound(res.data.data))
      .catch((err) => {
        logger.error("LOAD FAILED SMS COUNT ERROR:", err);
        if (!cancelled) setFound("error");
      });
    return () => {
      cancelled = true;
    };
  }, [period, reloadKey]);

  const ready = found && found !== "error" && found.count > 0 && found.upToId ? { ...found, upToId: found.upToId } : null;
  const num = (value: number) => formatNumber(value, lang);

  const remove = async () => {
    if (!ready || deleting) return;
    setDeleting(true);
    try {
      const { data } = await notificationApi.deleteFailedSms(period, ready.upToId);
      useToastStore.getState().show(t.deleteAllDone(num(data.data.deleted)), "success");
      onClose(true);
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || c.deleteFailed, "error");
      setDeleting(false);
    }
  };

  return (
    <Modal open title={t.deleteAllFailed} onClose={() => !deleting && onClose(false)} maxWidthClassName="max-w-lg">
      <div className="flex flex-col gap-4">
        <div role="group" aria-label={t.resendAllRange} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PERIODS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              disabled={confirming}
              onClick={() => setPeriod(value)}
              className={`h-11 rounded-xl border px-2 text-sm font-medium transition disabled:opacity-60 ${
                period === value
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {value === "all" ? t.rangeAll : value === 1 ? t.rangeToday : t.rangeDays(num(value))}
            </button>
          ))}
        </div>

        {!found ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t.loading}</p>
        ) : found === "error" ? (
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="py-6 text-center text-sm text-red-600 underline dark:text-red-400"
          >
            {t.resendAllLoadFailed}
          </button>
        ) : found.count === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t.deleteAllNone}</p>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700">
            <StatTile label={t.failedMessages} value={b.unitCount(num(found.count))} />
          </div>
        )}

        {confirming && ready && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
          >
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
            {t.confirmDelete(num(ready.count))}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 max-sm:*:h-11 max-sm:*:flex-1">
          <button
            type="button"
            disabled={deleting}
            onClick={() => (confirming ? setConfirming(false) : onClose(false))}
            className="h-10 rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-600 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={!ready || deleting}
            // detail > 1 is a double click: it must not answer the second question too.
            onClick={(e) => {
              if (e.detail > 1) return;
              if (confirming) void remove();
              else setConfirming(true);
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            {deleting && <Loader2 size={16} className="animate-spin" aria-hidden />}
            {confirming ? t.yesDelete : ready ? t.deleteAllButton(num(ready.count)) : c.delete}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default DeleteFailedModal;
