import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { formatDateTime, formatNumber, localizeDigits, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { cachedGet } from "../../services/api";
import {
  questionPaperSubmissionApi,
  type QpDetail,
  type QpFile,
  type QpListResponse,
  type QpRow,
  type QpStatus,
} from "../../services/questionPaperSubmissionApi";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { qpSubmissionsText } from "./questionPaperSubmissions.text";

type Exam = { id: number; name: string; year?: string | number };
type Tab = "all" | QpStatus | "overdue";

const TABS: Tab[] = ["all", "NOT_STARTED", "DRAFT", "SUBMITTED", "RETURNED", "APPROVED", "overdue"];

const STATUS_STYLE: Record<QpStatus, string> = {
  NOT_STARTED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  DRAFT: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  SUBMITTED: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  APPROVED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  RETURNED: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
};

const CONTROL =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200";

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const isDone = (status: QpStatus) => status === "SUBMITTED" || status === "APPROVED";
/** Deadline passed and the paper is still with the teacher. */
const isPending = (row: QpRow) => row.overdue && !isDone(row.status);
/** Submitted, but after the deadline. */
const isLate = (row: QpRow) => row.overdue && isDone(row.status);

const rowKey = (row: QpRow) => `${row.classId}-${row.bookId}-${row.teacher?.id ?? 0}-${row.submissionId ?? "x"}`;

/** ISO -> value for <input type="datetime-local"> in the browser's local time. */
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const fmtTime = (iso: string | null | undefined, lang: Lang) =>
  iso ? formatDateTime(iso, lang, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

const fmtSize = (bytes: number, lang: Lang) => {
  const n = Number(bytes) || 0;
  const text = n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  return localizeDigits(text, lang);
};

const errorMessage = (err: any, fallback: string) => err?.response?.data?.message || fallback;

const isImage = (mime: string) => /^image\//.test(mime);
const isPdf = (mime: string) => mime === "application/pdf";

function StatusChip({ status, label }: { status: QpStatus; label: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {label}
    </span>
  );
}

function TeacherCell({ row, phoneLabel }: { row: QpRow; phoneLabel: string }) {
  const name = row.teacher?.name || "-";
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {row.teacher?.photo ? (
        <img
          src={row.teacher.photo}
          alt=""
          loading="lazy"
          className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
        />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
          {name.trim().charAt(0) || "?"}
        </span>
      )}
      <div className="min-w-0">
        <div className="truncate font-medium text-slate-800 dark:text-slate-100">{name}</div>
        {row.teacher?.phone && (
          <a
            href={`tel:${row.teacher.phone}`}
            title={phoneLabel}
            className="text-xs text-slate-500 hover:text-indigo-600 dark:text-slate-400"
          >
            {row.teacher.phone}
          </a>
        )}
      </div>
    </div>
  );
}

const QuestionPaperSubmissionsPage = () => {
  const t = useText(qpSubmissionsText);
  const lang = useLang();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canManage = hasPermission(user, permissions, "exam.manage");

  const [params, setParams] = useSearchParams();
  const examId = params.get("exam") || "";
  const classFilter = params.get("class") || "";
  const tab = (params.get("status") as Tab) || "all";
  const setParam = useCallback(
    (key: string, value: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set(key, value);
          else next.delete(key);
          if (key === "exam") {
            next.delete("class");
            next.delete("status");
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const [exams, setExams] = useState<Exam[]>([]);
  const [data, setData] = useState<QpListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);

  const [deadlineInput, setDeadlineInput] = useState("");
  const [savingDeadline, setSavingDeadline] = useState(false);
  const [remindAvailable, setRemindAvailable] = useState(true);
  const [reminding, setReminding] = useState(false);

  const [detailId, setDetailId] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await cachedGet("/exams", { params: { active_only: true } });
        const list = normalizeArray(res) as Exam[];
        setExams(list);
        if (!examId && list.length === 1) setParam("exam", String(list[0].id));
      } catch (err) {
        logger.error("QP SUBMISSIONS EXAM LOAD ERROR:", err);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!examId) {
      setData(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    questionPaperSubmissionApi
      .list({ exam_id: Number(examId) }, controller.signal)
      .then((res) => {
        setData(res);
        setDeadlineInput(toLocalInput(res?.exam?.deadline));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        logger.error("QP SUBMISSIONS LOAD ERROR:", err);
        setLoadError(true);
        setData(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [examId, reload]);

  const rows = useMemo(() => (Array.isArray(data?.rows) ? data!.rows : []), [data]);

  const classOptions = useMemo(() => {
    const seen = new Map<number, string>();
    for (const row of rows) {
      if (!seen.has(row.classId)) {
        seen.set(row.classId, row.divisionName ? `${row.className} (${row.divisionName})` : row.className);
      }
    }
    return Array.from(seen, ([id, name]) => ({ id, name }));
  }, [rows]);

  const classRows = useMemo(
    () => (classFilter ? rows.filter((row) => String(row.classId) === classFilter) : rows),
    [rows, classFilter],
  );

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: classRows.length, NOT_STARTED: 0, DRAFT: 0, SUBMITTED: 0, APPROVED: 0, RETURNED: 0, overdue: 0 };
    for (const row of classRows) {
      c[row.status] = (c[row.status] || 0) + 1;
      if (isPending(row)) c.overdue += 1;
    }
    return c;
  }, [classRows]);

  const visibleRows = useMemo(() => {
    if (tab === "all") return classRows;
    if (tab === "overdue") return classRows.filter(isPending);
    return classRows.filter((row) => row.status === tab);
  }, [classRows, tab]);

  const tabLabel = (key: Tab) => (key === "all" ? t.all : key === "overdue" ? t.overdue : t[key]);

  const examDeadline = data?.exam?.deadline ?? null;
  const deadlinePassed = !!examDeadline && new Date(examDeadline).getTime() < Date.now();

  const saveDeadline = async () => {
    if (!examId) return;
    if (!deadlineInput) {
      useToastStore.getState().show(t.deadlineRequired, "error");
      return;
    }
    const iso = new Date(deadlineInput).toISOString();
    try {
      setSavingDeadline(true);
      await questionPaperSubmissionApi.setDeadline(Number(examId), iso);
      useToastStore.getState().show(t.deadlineSaved, "success");
      setReload((n) => n + 1);
    } catch (err) {
      useToastStore.getState().show(errorMessage(err, t.deadlineFailed), "error");
    } finally {
      setSavingDeadline(false);
    }
  };

  const clearDeadline = () => {
    if (!examId) return;
    useConfirmStore.getState().show({
      title: t.clearDeadlineTitle,
      message: t.clearDeadlineMessage,
      confirmText: t.clearDeadline,
      danger: true,
      onConfirm: async () => {
        try {
          await questionPaperSubmissionApi.setDeadline(Number(examId), null);
          useToastStore.getState().show(t.deadlineCleared, "success");
          setDeadlineInput("");
          setReload((n) => n + 1);
        } catch (err) {
          useToastStore.getState().show(errorMessage(err, t.deadlineFailed), "error");
        }
      },
    });
  };

  const sendReminder = () => {
    if (!examId) return;
    useConfirmStore.getState().show({
      title: t.remindTitle,
      message: t.remindMessage,
      confirmText: t.remind,
      onConfirm: async () => {
        try {
          setReminding(true);
          const res = await questionPaperSubmissionApi.remind(Number(examId));
          const sent = Number(res?.sent ?? res?.count ?? res?.sentCount);
          useToastStore
            .getState()
            .show(Number.isFinite(sent) ? t.remindSentCount(formatNumber(sent, lang)) : t.remindSent, "success");
        } catch (err: any) {
          if (err?.response?.status === 404) {
            setRemindAvailable(false);
            useToastStore.getState().show(t.remindUnavailable, "info");
          } else {
            useToastStore.getState().show(errorMessage(err, t.remindFailed), "error");
          }
        } finally {
          setReminding(false);
        }
      },
    });
  };

  const openRow = (row: QpRow) => {
    if (row.submissionId) setDetailId(row.submissionId);
  };

  const lateBadge = (row: QpRow) =>
    isLate(row) ? (
      <span
        title={t.lateHint}
        className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
      >
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {t.late}
      </span>
    ) : isPending(row) ? (
      <span
        title={t.overdueHint}
        className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300"
      >
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {t.overdue}
      </span>
    ) : null;

  const viewButton = (row: QpRow) =>
    row.submissionId ? (
      <button
        type="button"
        onClick={() => openRow(row)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-600 dark:text-slate-200 dark:hover:text-indigo-300"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        {t.view}
      </button>
    ) : null;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          examId ? (
            <>
              {canManage && remindAvailable && (
                <button
                  type="button"
                  disabled={reminding || loading}
                  onClick={sendReminder}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <BellRing className="h-4 w-4" aria-hidden="true" />
                  {t.remind}
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => setReload((n) => n + 1)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
                {t.refresh}
              </button>
            </>
          ) : undefined
        }
      />

      {/* Filters + deadline */}
      <div className="mb-3 grid gap-3 lg:grid-cols-[1fr_auto]">
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <label className="flex min-w-[220px] flex-[1_1_240px] flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.exam}
            <select value={examId} onChange={(e) => setParam("exam", e.target.value)} className={CONTROL}>
              <option value="">{t.selectExam}</option>
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.name}
                  {exam.year ? ` (${localizeDigits(String(exam.year), lang)})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[180px] flex-[1_1_200px] flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.class}
            <select
              value={classFilter}
              disabled={!examId || classOptions.length === 0}
              onChange={(e) => setParam("class", e.target.value)}
              className={`${CONTROL} disabled:opacity-60`}
            >
              <option value="">{t.allClasses}</option>
              {classOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {examId && data && (
          <div
            className={`flex flex-wrap items-end gap-2 rounded-xl border p-3 shadow-sm ${
              deadlinePassed
                ? "border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30"
                : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            }`}
          >
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {t.deadline}
              </span>
              {canManage ? (
                <input
                  type="datetime-local"
                  value={deadlineInput}
                  onChange={(e) => setDeadlineInput(e.target.value)}
                  className={CONTROL}
                />
              ) : (
                <span className="h-9 text-sm font-semibold leading-9 text-slate-800 dark:text-slate-100">
                  {examDeadline ? fmtTime(examDeadline, lang) : t.noDeadline}
                </span>
              )}
            </div>
            {canManage && (
              <>
                <button
                  type="button"
                  disabled={savingDeadline || !deadlineInput || deadlineInput === toLocalInput(examDeadline)}
                  onClick={saveDeadline}
                  className="h-9 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {t.setDeadline}
                </button>
                {examDeadline && (
                  <button
                    type="button"
                    disabled={savingDeadline}
                    onClick={clearDeadline}
                    className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-600 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300"
                  >
                    {t.clearDeadline}
                  </button>
                )}
              </>
            )}
            {canManage && !examDeadline && (
              <span className="basis-full text-xs text-slate-500 dark:text-slate-400">{t.noDeadline}</span>
            )}
          </div>
        )}
      </div>

      {!examId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          <FileText className="mx-auto mb-2 h-8 w-8 text-slate-400" aria-hidden="true" />
          {t.noExamSelected}
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-rose-200 p-6 text-center text-rose-700 dark:border-rose-900 dark:text-rose-300">
          <p className="mb-3">{t.loadFailed}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300 px-3 text-sm font-medium"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t.retry}
          </button>
        </div>
      ) : loading && !data ? (
        <SkeletonList items={6} />
      ) : (
        <>
          {/* Status tabs with counts */}
          <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist">
            {TABS.map((key) => {
              const active = tab === key;
              const warn = key === "overdue" && counts.overdue > 0;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setParam("status", key === "all" ? "" : key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "border-indigo-500 bg-indigo-600 text-white"
                      : warn
                        ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {tabLabel(key)}
                  <span
                    className={`rounded-full px-1.5 text-xs ${
                      active ? "bg-white/20" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {formatNumber(counts[key], lang)}
                  </span>
                </button>
              );
            })}
          </div>

          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              {rows.length === 0 ? t.emptyExam : t.empty}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900 md:block">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 text-start">{t.class}</th>
                        <th className="px-4 py-2.5 text-start">{t.book}</th>
                        <th className="px-4 py-2.5 text-start">{t.teacher}</th>
                        <th className="px-4 py-2.5 text-start">{t.status}</th>
                        <th className="px-4 py-2.5 text-center">{t.files}</th>
                        <th className="px-4 py-2.5 text-start">{t.submittedAt}</th>
                        <th className="px-4 py-2.5 text-end">{t.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {visibleRows.map((row) => (
                        <tr
                          key={rowKey(row)}
                          onClick={() => openRow(row)}
                          className={`${row.submissionId ? "cursor-pointer" : ""} ${
                            isPending(row)
                              ? "bg-red-50/70 hover:bg-red-50 dark:bg-red-950/20"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-800 dark:text-slate-100">{row.className}</div>
                            {row.divisionName && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">{row.divisionName}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{row.bookName}</td>
                          <td className="px-4 py-2.5">
                            <TeacherCell row={row} phoneLabel={t.phone} />
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusChip status={row.status} label={t[row.status]} />
                              {lateBadge(row)}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-700 dark:text-slate-200">
                            {formatNumber(row.fileCount || 0, lang)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                            {fmtTime(row.submittedAt, lang) || "-"}
                          </td>
                          <td className="px-4 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
                            {viewButton(row)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile cards */}
              <div className="grid gap-2 md:hidden">
                {visibleRows.map((row) => (
                  <div
                    key={rowKey(row)}
                    className={`rounded-xl border p-3 shadow-sm ${
                      isPending(row)
                        ? "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20"
                        : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                    }`}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{row.bookName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.className}
                          {row.divisionName ? ` · ${row.divisionName}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusChip status={row.status} label={t[row.status]} />
                        {lateBadge(row)}
                      </div>
                    </div>
                    <TeacherCell row={row} phoneLabel={t.phone} />
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {t.files}: {formatNumber(row.fileCount || 0, lang)}
                        {row.submittedAt ? ` · ${fmtTime(row.submittedAt, lang)}` : ""}
                      </span>
                      {viewButton(row)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {detailId !== null && (
        <SubmissionDetailModal
          id={detailId}
          row={rows.find((r) => r.submissionId === detailId) || null}
          canManage={canManage}
          onClose={() => setDetailId(null)}
          onChanged={() => setReload((n) => n + 1)}
        />
      )}
    </div>
  );
};

function SubmissionDetailModal({
  id,
  row,
  canManage,
  onClose,
  onChanged,
}: {
  id: number;
  row: QpRow | null;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useText(qpSubmissionsText);
  const lang = useLang();
  const [detail, setDetail] = useState<QpDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [comment, setComment] = useState("");
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: QpFile; url: string } | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      setDetail(await questionPaperSubmissionApi.detail(id));
    } catch (err) {
      logger.error("QP SUBMISSION DETAIL ERROR:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Blob URLs hold the whole file in memory - free them on close/switch.
  const setPreviewUrl = (next: { file: QpFile; url: string } | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = next?.url ?? null;
    setPreview(next);
  };
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const fetchBlob = async (file: QpFile) => {
    const blob = await questionPaperSubmissionApi.downloadFile(id, file.id);
    // Re-type with the stored mime so the browser's PDF/image viewer kicks in.
    return file.mime && blob.type !== file.mime ? new Blob([blob], { type: file.mime }) : blob;
  };

  const openPreview = async (file: QpFile) => {
    if (!isImage(file.mime) && !isPdf(file.mime)) {
      useToastStore.getState().show(t.previewUnsupported, "info");
      return;
    }
    try {
      setBusyFile(file.id);
      const blob = await fetchBlob(file);
      setPreviewUrl({ file, url: URL.createObjectURL(blob) });
    } catch (err) {
      logger.error("QP PREVIEW ERROR:", err);
      useToastStore.getState().show(t.previewFailed, "error");
    } finally {
      setBusyFile(null);
    }
  };

  const download = async (file: QpFile) => {
    try {
      setBusyFile(file.id);
      const blob = await fetchBlob(file);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name || "question-paper";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      logger.error("QP DOWNLOAD ERROR:", err);
      useToastStore.getState().show(t.downloadFailed, "error");
    } finally {
      setBusyFile(null);
    }
  };

  const status = detail?.status || row?.status;
  const canApprove = canManage && status === "SUBMITTED";
  const canReturn = canManage && (status === "SUBMITTED" || status === "APPROVED");

  const approve = () => {
    useConfirmStore.getState().show({
      title: t.approveTitle,
      message: t.approveMessage,
      confirmText: t.approve,
      onConfirm: async () => {
        try {
          await questionPaperSubmissionApi.approve(id, comment.trim() || undefined);
          useToastStore.getState().show(t.approved, "success");
          setComment("");
          onChanged();
          await load();
        } catch (err) {
          useToastStore.getState().show(errorMessage(err, t.actionFailed), "error");
        }
      },
    });
  };

  const sendBack = () => {
    const text = comment.trim();
    if (!text) {
      useToastStore.getState().show(t.commentRequired, "error");
      return;
    }
    useConfirmStore.getState().show({
      title: t.returnTitle,
      message: t.returnMessage,
      confirmText: t.returnBack,
      danger: true,
      onConfirm: async () => {
        try {
          await questionPaperSubmissionApi.returnBack(id, text);
          useToastStore.getState().show(t.returned, "success");
          setComment("");
          onChanged();
          await load();
        } catch (err) {
          useToastStore.getState().show(errorMessage(err, t.actionFailed), "error");
        }
      },
    });
  };

  const teacherName = detail?.teacher?.name || row?.teacher?.name || "";
  const heading = [detail?.bookName || row?.bookName, detail?.className || row?.className].filter(Boolean).join(" · ");
  const files = Array.isArray(detail?.files) ? detail!.files : [];
  const late = !!(detail?.overdue ?? row?.overdue) && (status === "SUBMITTED" || status === "APPROVED");

  return (
    <Modal open title={t.detailTitle} onClose={onClose} maxWidthClassName="max-w-4xl">
      {loading && !detail ? (
        <SkeletonList items={4} />
      ) : failed ? (
        <div className="p-4 text-center text-rose-700 dark:text-rose-300">
          <p className="mb-3">{t.detailLoadFailed}</p>
          <button type="button" onClick={load} className="rounded-lg border border-rose-300 px-3 py-1.5 text-sm">
            {t.retry}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-lg font-semibold text-slate-800 dark:text-slate-100">{heading}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400">
                {teacherName}
                {(detail?.teacher?.phone || row?.teacher?.phone) && ` · ${detail?.teacher?.phone || row?.teacher?.phone}`}
              </div>
              {(detail?.submittedAt || row?.submittedAt) && (
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.submittedAt}: {fmtTime(detail?.submittedAt || row?.submittedAt, lang)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {status && <StatusChip status={status} label={t[status]} />}
              {late && (
                <span
                  title={t.lateHint}
                  className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {t.late}
                </span>
              )}
            </div>
          </div>

          {status === "DRAFT" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {t.draftHint}
            </div>
          )}

          {/* Files */}
          <div>
            <div className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t.files} ({formatNumber(files.length, lang)})
            </div>
            {files.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">
                {status === "NOT_STARTED" ? t.notSubmittedYet : t.noFiles}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {files.map((file) => {
                  const previewable = isImage(file.mime) || isPdf(file.mime);
                  const active = preview?.file.id === file.id;
                  return (
                    <li key={file.id} className={`flex items-center gap-3 px-3 py-2 ${active ? "bg-indigo-50/60 dark:bg-indigo-950/30" : ""}`}>
                      {isImage(file.mime) ? (
                        <ImageIcon className="h-5 w-5 shrink-0 text-sky-500" aria-hidden="true" />
                      ) : (
                        <FileText className="h-5 w-5 shrink-0 text-rose-500" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100" title={file.name}>
                          {file.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {fmtSize(file.size, lang)}
                          {file.uploadedAt ? ` · ${fmtTime(file.uploadedAt, lang)}` : ""}
                        </div>
                      </div>
                      {previewable && (
                        <button
                          type="button"
                          disabled={busyFile === file.id}
                          onClick={() => (active ? setPreviewUrl(null) : openPreview(file))}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:border-indigo-400 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
                        >
                          {active ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                          {active ? t.closePreview : t.preview}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyFile === file.id}
                        onClick={() => download(file)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:border-indigo-400 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {t.download}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {preview && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
              {isImage(preview.file.mime) ? (
                <img src={preview.url} alt={preview.file.name} className="mx-auto max-h-[70vh] w-auto object-contain" />
              ) : (
                <iframe title={preview.file.name} src={preview.url} className="h-[70vh] w-full bg-white" />
              )}
            </div>
          )}

          {detail?.note && (
            <div>
              <div className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{t.teacherNote}</div>
              <p className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {detail.note}
              </p>
            </div>
          )}

          {(detail?.reviewComment || row?.reviewComment) && (
            <div>
              <div className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{t.lastReview}</div>
              <p className="whitespace-pre-wrap rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                {detail?.reviewComment || row?.reviewComment}
              </p>
              {(detail?.reviewedAt || row?.reviewedAt) && (
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.reviewedBy(detail?.reviewedByName || row?.reviewedByName || "", fmtTime(detail?.reviewedAt || row?.reviewedAt, lang))}
                </div>
              )}
            </div>
          )}

          {(canApprove || canReturn) && (
            <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-700">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t.comment}
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder={t.commentPlaceholder}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                />
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                {canReturn && (
                  <button
                    type="button"
                    onClick={sendBack}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 text-sm font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    {t.returnBack}
                  </button>
                )}
                {canApprove && (
                  <button
                    type="button"
                    onClick={approve}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {t.approve}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default QuestionPaperSubmissionsPage;
