import { useCallback, useEffect, useRef, useState } from "react";
import { notificationApi, type NotificationLogItem, type NotificationStatus } from "../../services/phase4Api";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { RotateCcw, Trash2 } from "lucide-react";
import ResendFailedModal from "./ResendFailedModal";
import DeleteFailedModal from "./DeleteFailedModal";
import NotificationHistoryList from "./NotificationHistoryList";
import { commonText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { notificationsText } from "./notifications.text";

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const NotificationHistoryPage = () => {
  const t = useText(notificationsText);
  const c = useText(commonText);
  const lang = useLang();
  const [logs, setLogs] = useState<NotificationLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");

  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canSend = hasPermission(user, permissions, "notifications.send");
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState<"resend" | "delete" | null>(null);
  const resendLock = useRef(false);

  const loadLogs = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await notificationApi.list({ status: (statusFilter as NotificationStatus) || undefined });
      setLogs(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD NOTIFICATIONS ERROR:", err);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const resend = async (id: number) => {
    if (resendLock.current) return;
    resendLock.current = true;
    setResendingId(id);
    try {
      await notificationApi.resend(id);
      useToastStore.getState().show(t.resent, "success");
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || t.sendFailed, "error");
    }
    await loadLogs(true);
    resendLock.current = false;
    setResendingId(null);
  };

  const closeBulk = (changed: boolean) => {
    setBulkOpen(null);
    if (changed) void loadLogs(true);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
        <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">{t.sendHistory}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{t.historySubtitle}</p>
        </div>
        {canSend && (
          <div className="flex flex-wrap gap-2 max-sm:w-full">
          <button
            type="button"
            disabled={resendingId !== null}
            onClick={() => setBulkOpen("delete")}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 max-sm:w-full sm:h-10 dark:border-red-900 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <Trash2 size={16} aria-hidden />
            {t.deleteAllFailed}
          </button>
          <button
            type="button"
            disabled={resendingId !== null}
            onClick={() => setBulkOpen("resend")}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60 max-sm:w-full sm:h-10"
          >
            <RotateCcw size={16} aria-hidden />
            {t.resendAll}
          </button>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-slate-300">{t.allRecords}</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 min-w-0 rounded-lg border border-gray-300 px-2 text-sm outline-none sm:h-9 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">{t.allStatuses}</option>
            <option value="SENT">{t.statusSent}</option>
            <option value="FAILED">{t.failed}</option>
          </select>
        </div>

        <NotificationHistoryList logs={logs} loading={loading} onResend={canSend ? resend : undefined} resendingId={resendingId} />
      </div>

      {bulkOpen === "resend" && <ResendFailedModal onClose={closeBulk} />}
      {bulkOpen === "delete" && <DeleteFailedModal onClose={closeBulk} />}
    </div>
  );
};

export default NotificationHistoryPage;
