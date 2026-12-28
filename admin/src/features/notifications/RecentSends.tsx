import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, History, Inbox, Loader2, RotateCcw, XCircle } from "lucide-react";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import {
  notificationApi,
  type NotificationChannel,
  type NotificationLogItem,
  type SmsQueueItem,
  type SmsQueueStatus,
} from "../../services/phase4Api";
import { notificationsText } from "./notifications.text";

const RECENT_LIMIT = 10;
const POLL_MS = 2000;

const STATUS_CLASS: Record<SmsQueueStatus, string> = {
  PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  PROCESSING: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  SENT: "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
  FAILED: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
};

const STATUS_ICON = { PENDING: Clock, PROCESSING: Loader2, SENT: CheckCircle2, FAILED: XCircle };

const isWaiting = (item: SmsQueueItem) => item.status === "PENDING" || item.status === "PROCESSING";

const fetchRecent = async (channel: NotificationChannel): Promise<SmsQueueItem[]> => {
  if (channel === "SMS") return (await notificationApi.listQueue(RECENT_LIMIT)).data.data || [];
  const res = await notificationApi.list({ channel: "EMAIL", limit: RECENT_LIMIT });
  const logs: NotificationLogItem[] = (res.data as any)?.data || [];
  return logs.map((log) => ({
    id: log.id,
    recipient: log.recipient,
    recipientName: null,
    message: log.subject ? `${log.subject} — ${log.message}` : log.message,
    status: log.status,
    lastError: log.errorMessage ?? null,
    createdAt: log.createdAt,
    sentAt: log.sentAt ?? null,
  }));
};

interface RecentSendsProps {
  channel: NotificationChannel;
  /** Bump after each send to reload at once. */
  refreshKey: number;
  /** Called when a reload finds nothing left to send (balance is final). */
  onLoaded?: () => void;
}

/** Last sends with live status. Polls only while an SMS is still waiting. */
const RecentSends = ({ channel, refreshKey, onLoaded }: RecentSendsProps) => {
  const t = useText(notificationsText);
  const lang = useLang();
  const [data, setData] = useState<{ channel: NotificationChannel; items: SmsQueueItem[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const retryLock = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let waiting = false;

    const load = async () => {
      try {
        const items = await fetchRecent(channel);
        if (cancelled) return;
        waiting = channel === "SMS" && items.some(isWaiting);
        setData({ channel, items });
        setFailed(false);
        if (!waiting) onLoaded?.();
      } catch (err) {
        if (cancelled) return;
        logger.error("LOAD RECENT SENDS ERROR:", err);
        setFailed(true);
      }
      // A failed poll keeps trying as long as something was still waiting.
      if (waiting) timer = window.setTimeout(load, POLL_MS);
    };

    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [channel, refreshKey, retryKey, onLoaded]);

  const resend = async (id: number) => {
    if (retryLock.current) return;
    retryLock.current = true;
    setRetryingId(id);
    try {
      await notificationApi.retryQueued(id);
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || t.sendFailed, "error");
    } finally {
      retryLock.current = false;
      setRetryingId(null);
      setRetryKey((k) => k + 1);
    }
  };

  const items = data?.channel === channel ? data.items : null;
  const waitingCount = items?.filter(isWaiting).length ?? 0;
  const statusLabel: Record<SmsQueueStatus, string> = {
    PENDING: t.queueWaiting,
    PROCESSING: t.queueSending,
    SENT: t.statusSent,
    FAILED: t.failed,
  };
  const note = "flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400";

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <History size={18} className="text-indigo-600 dark:text-indigo-400" aria-hidden />
          {t.recentSends}
          {waitingCount > 0 && (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS.PENDING}`}>
              {t.waitingCount(localizeDigits(waitingCount, lang))}
            </span>
          )}
        </h2>
        <Link to="/communication/history" className="inline-flex items-center text-sm font-medium text-indigo-600 hover:underline max-sm:min-h-10 dark:text-indigo-400">
          {t.fullHistory}
        </Link>
      </div>

      {failed && (
        <button
          type="button"
          onClick={() => setRetryKey((k) => k + 1)}
          className="w-full px-4 py-3 text-center text-sm text-red-600 underline dark:text-red-400"
        >
          {t.recentLoadFailed}
        </button>
      )}

      {!items ? (
        !failed && <div className={note}>{t.loading}</div>
      ) : items.length === 0 ? (
        <div className={note}>
          <Inbox size={30} className="text-slate-300 dark:text-slate-600" aria-hidden />
          {t.noRecent}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto">
          {items.map((item) => {
            const StatusIcon = STATUS_ICON[item.status];
            return (
            <li key={item.id} className="px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-slate-800 dark:text-slate-200">
                    {item.recipientName || item.recipient}
                  </span>
                  {item.recipientName && (
                    <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{item.recipient}</span>
                  )}
                </span>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[item.status]}`}>
                  <StatusIcon size={13} className={item.status === "PROCESSING" ? "animate-spin" : ""} aria-hidden />
                  {statusLabel[item.status]}
                </span>
              </div>
              <p title={item.message} className="mt-1.5 line-clamp-2 break-words text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {item.message}
              </p>
              {item.status === "FAILED" && item.lastError && (
                <p className="mt-1.5 break-words rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
                  {t.errorLabel} {item.lastError}
                </p>
              )}
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <time dateTime={item.sentAt || item.createdAt} className="text-xs tabular-nums text-gray-500 dark:text-slate-400">
                  {formatDateTime(item.sentAt || item.createdAt, lang, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
                {channel === "SMS" && item.status === "FAILED" && (
                  <button
                    type="button"
                    disabled={retryingId !== null}
                    onClick={() => void resend(item.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 max-sm:min-h-10 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    <RotateCcw size={13} aria-hidden />
                    {retryingId === item.id ? t.sending : t.resend}
                  </button>
                )}
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default RecentSends;
