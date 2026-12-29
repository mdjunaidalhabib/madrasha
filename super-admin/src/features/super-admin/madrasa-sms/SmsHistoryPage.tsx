import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import SearchInput from "@madrasha/shared-ui/src/components/ui/SearchInput";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { analyzeSms, useSmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { formatDateTime, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { madrasaSmsApi, type SmsLog, type SmsStatus } from "../../../services/madrasaSmsApi";
import { fmtInt } from "../billing/billingHelpers";
import ResendFailedModal from "./ResendFailedModal";
import { madrasaSmsText } from "./madrasaSms.text";
import { Empty, LoadFailed, panel, taka, useSmsPage } from "./smsUi";

const STATUSES: SmsStatus[] = ["SENT", "FAILED", "PENDING"];
const TONES: Record<SmsStatus, string> = {
  SENT: "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
  FAILED: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  PENDING: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

export default function SmsHistoryPage() {
  const t = useText(madrasaSmsText);
  const lang = useLang();
  const limits = useSmsLimits();
  const { madrasaId, overview, reload: reloadOverview } = useSmsPage();
  const [params, setParams] = useSearchParams();
  const status = STATUSES.find((s) => s === params.get("status"));
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<SmsLog[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  /** First page, or the page after `before`. A newer call cancels the older one. */
  const load = useCallback(
    async (before?: number) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setFailed(false);
      setLoadingMore(!!before);
      try {
        const page = await madrasaSmsApi.history(madrasaId, { status, q: search || undefined, before }, controller.signal);
        if (controller.signal.aborted) return;
        setRows((old) => (before && old ? [...old, ...page.rows] : page.rows));
        setHasMore(page.hasMore);
      } catch (err) {
        if (controller.signal.aborted) return;
        logger.error("Load institution SMS history failed:", err);
        // A failed "show more" keeps the rows already on screen.
        if (!before) setFailed(true);
      }
      setLoadingMore(false);
    },
    [madrasaId, status, search],
  );

  useEffect(() => {
    setRows(null);
    void load();
    return () => request.current?.abort();
  }, [load]);

  const refresh = () => {
    void load();
    void reloadOverview();
  };

  const resend = (log: SmsLog) => {
    const count = Math.max(1, analyzeSms(log.message, limits).segments);
    useConfirmStore.getState().show({
      title: t.resendTitle,
      message: t.resendMessage(log.recipient, fmtInt(count), taka(count * overview.wallet.pricePerUnit, 4)),
      confirmText: t.resend,
      onConfirm: async () => {
        setResendingId(log.id);
        try {
          await madrasaSmsApi.resend(madrasaId, log.id);
          useToastStore.getState().show(t.resent, "success");
        } catch (err) {
          // The API layer has already shown the reason.
          logger.error("Resend institution SMS failed:", err);
        }
        setResendingId(null);
        refresh();
      },
    });
  };

  return (
    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder={t.search} className="min-w-0 flex-1 basis-56" />
        <select
          aria-label={t.status}
          value={status ?? ""}
          onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {}, { replace: true })}
          className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="">{t.allStatuses}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t.statuses[s]}</option>)}
        </select>
        <Button variant="secondary" onClick={refresh}>{t.refresh}</Button>
        <Button onClick={() => setBulkOpen(true)} disabled={resendingId !== null}>{t.resendAll}</Button>
      </div>

      {failed ? (
        <LoadFailed onRetry={() => void load()} />
      ) : !rows ? (
        <SkeletonList items={6} />
      ) : rows.length === 0 ? (
        <Empty>{t.noHistory}</Empty>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((log) => (
            <li key={log.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span dir="ltr" className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{log.recipient}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES[log.status]}`}>{t.statuses[log.status]}</span>
                <time dateTime={log.sentAt ?? log.createdAt} className="ms-auto text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {formatDateTime(log.sentAt ?? log.createdAt, lang, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                </time>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">{log.message}</p>
              {log.status === "FAILED" && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 break-words text-xs text-red-600 dark:text-red-400">{log.errorMessage && `${t.reason} ${log.errorMessage}`}</p>
                  <button
                    type="button"
                    disabled={resendingId !== null}
                    onClick={() => resend(log)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-50 px-3 text-xs font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-60 dark:bg-teal-950/40 dark:text-teal-300"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    {resendingId === log.id ? t.resending : t.resend}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {rows && hasMore && !failed && (
        <div className="mt-3 text-center">
          <Button variant="secondary" disabled={loadingMore} onClick={() => void load(rows[rows.length - 1].id)}>{t.more}</Button>
        </div>
      )}

      {bulkOpen && (
        <ResendFailedModal
          madrasaId={madrasaId}
          onClose={(changed) => {
            setBulkOpen(false);
            if (changed) refresh();
          }}
        />
      )}
    </section>
  );
}
