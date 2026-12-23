import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Ban,
  CalendarRange,
  CheckCheck,
  Clock3,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  KeyRound,
  Link2,
  MessageSquareWarning,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  SearchX,
  Trash2,
  Users,
} from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { searchPeople } from "../../utils/personSearch";
import { onlineClassApi } from "../../services/onlineClassApi";
import { onlineClassText } from "./onlineClass.text";
import {
  classHeadline,
  classWithSection,
  effectiveState,
  formatDayDate,
  formatFileSize,
  formatTime,
  formatTimeRange,
  isHttpUrl,
  percent,
} from "./onlineClassFormat";
import type { AttendanceRow, AttendanceStatus, AttendanceSummary, MarkableStatus, MaterialDTO, OnlineClassDetail } from "./onlineClass.types";
import { EmptyPanel, MetricTile, PageHeading, PlatformBadge, PortalCreatorBadge, RowMenu, StateChip } from "./components/OnlineClassBits";
import { useNow, useOnlineClassPerms } from "./components/onlineClassHooks";
import ClassActionModals, { type ClassAction } from "./components/ClassActionModals";
import MaterialModal from "./components/MaterialModal";
import { useClassActions } from "./components/useClassActions";
import { btn, field, panel } from "./components/ui";

type StatusFilter = "ALL" | AttendanceStatus;
const FILTERS: StatusFilter[] = ["ALL", "PRESENT", "LATE", "ABSENT", "PENDING"];
const MARKS: MarkableStatus[] = ["PRESENT", "LATE", "ABSENT"];
const LIVE_REFRESH_MS = 30_000;

const STATUS_CHIP: Record<AttendanceStatus, string> = {
  PRESENT: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300",
  LATE: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300",
  ABSENT: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300",
  PENDING: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
};
const MARK_ACTIVE: Record<MarkableStatus, string> = {
  PRESENT: "bg-emerald-600 text-white shadow-sm dark:bg-emerald-600",
  LATE: "bg-amber-500 text-white shadow-sm dark:bg-amber-500",
  ABSENT: "bg-rose-600 text-white shadow-sm dark:bg-rose-600",
};

const summarize = (rows: AttendanceRow[]): AttendanceSummary => ({
  total: rows.length,
  present: rows.filter((r) => r.status === "PRESENT").length,
  late: rows.filter((r) => r.status === "LATE").length,
  absent: rows.filter((r) => r.status === "ABSENT").length,
  pending: rows.filter((r) => r.status === "PENDING").length,
});

export default function OnlineClassDetailPage() {
  const { id } = useParams();
  const classId = Number(id);
  const t = useText(onlineClassText);
  const lang = useLang();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useNow(30_000);
  const { canManage, canAttendance } = useOnlineClassPerms();
  const num = (n: number) => localizeDigits(n, lang);

  const [cls, setCls] = useState<OnlineClassDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [serverSummary, setServerSummary] = useState<AttendanceSummary | null>(null);
  const [attLoading, setAttLoading] = useState(true);
  const [savingIds, setSavingIds] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [query, setQuery] = useState("");
  const [recordingUrl, setRecordingUrl] = useState("");
  const [recordingError, setRecordingError] = useState("");
  const [savingRecording, setSavingRecording] = useState(false);
  const [materialOpen, setMaterialOpen] = useState(false);
  const [action, setAction] = useState<ClassAction>(null);
  const recordingRef = useRef<HTMLInputElement>(null);

  const loadClass = useCallback(async () => {
    try {
      const data = await onlineClassApi.get(classId);
      setCls(data);
      setRecordingUrl(data.recording_url ?? "");
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [classId]);

  const loadAttendance = useCallback(
    async (silent = false) => {
      if (!silent) setAttLoading(true);
      try {
        const res = await onlineClassApi.attendance(classId, silent);
        setRows(res.rows);
        setServerSummary(res.summary);
      } catch {
        // keep what we have
      } finally {
        setAttLoading(false);
      }
    },
    [classId],
  );

  useEffect(() => {
    if (!Number.isFinite(classId) || classId <= 0) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    void loadClass();
    void loadAttendance();
  }, [classId, loadClass, loadAttendance]);

  const state = cls ? effectiveState(cls, now) : null;

  // Joins keep arriving while the class is live.
  useEffect(() => {
    if (state !== "LIVE") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadAttendance(true);
    }, LIVE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [state, loadAttendance]);

  // /online-classes/:id#recording (from the list's "রেকর্ডিং যোগ করুন").
  useEffect(() => {
    if (!cls || location.hash !== "#recording") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("recording")?.scrollIntoView({ behavior: "smooth", block: "center" });
      recordingRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [cls, location.hash]);

  const reloadAll = useCallback(() => {
    void loadClass();
    void loadAttendance(true);
  }, [loadClass, loadAttendance]);
  const { join, copyLink, restore } = useClassActions(reloadAll);

  const summary = rows.length ? summarize(rows) : serverSummary ?? { total: 0, present: 0, late: 0, absent: 0, pending: 0 };

  const filteredRows = useMemo(() => {
    const byStatus = filter === "ALL" ? rows : rows.filter((r) => r.status === filter);
    return query.trim() ? searchPeople(byStatus, query) : byStatus;
  }, [rows, filter, query]);

  const filterCount = (f: StatusFilter) => (f === "ALL" ? summary.total : summary[f.toLowerCase() as keyof AttendanceSummary]);

  const saveRows = async (changes: { student_id: number; status: MarkableStatus }[]) => {
    if (!changes.length) return;
    const ids = new Set(changes.map((c) => c.student_id));
    const previous = rows;
    setRows((current) =>
      current.map((r) => {
        const change = changes.find((c) => c.student_id === r.student_id);
        return change ? { ...r, status: change.status, source: "MANUAL" } : r;
      }),
    );
    setSavingIds((prev) => new Set([...prev, ...ids]));
    try {
      const res = await onlineClassApi.saveAttendance(classId, changes);
      if (res.rows.length) setRows(res.rows);
      setServerSummary(res.summary);
      if (changes.length > 1) useToastStore.getState().show(t.detail.attendanceSaved, "success");
    } catch {
      setRows(previous);
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((sid) => next.delete(sid));
        return next;
      });
    }
  };

  const markAllPresent = () => {
    const targets = rows.filter((r) => r.status !== "PRESENT" && r.status !== "LATE");
    if (!targets.length) {
      useToastStore.getState().show(t.detail.nothingToMark, "info");
      return;
    }
    useConfirmStore.getState().show({
      title: t.detail.markAllTitle,
      message: t.detail.markAllConfirm(num(targets.length)),
      confirmText: t.detail.markAllPresent,
      onConfirm: () => saveRows(targets.map((r) => ({ student_id: r.student_id, status: "PRESENT" as const }))),
    });
  };

  const notifyAbsent = () => {
    if (!summary.absent) {
      useToastStore.getState().show(t.detail.noAbsent, "info");
      return;
    }
    useConfirmStore.getState().show({
      title: t.detail.notifyTitle,
      message: t.detail.notifyConfirm(num(summary.absent)),
      confirmText: t.detail.notifySend,
      onConfirm: async () => {
        const res = await onlineClassApi.notifyAbsent(classId);
        useToastStore.getState().show(t.detail.notifyDone(num(res?.sent ?? 0), num(res?.skipped ?? 0)), "success");
      },
    });
  };

  const saveRecording = async (value: string | null) => {
    if (value !== null && !isHttpUrl(value)) {
      setRecordingError(t.detail.recordingInvalid);
      return;
    }
    setRecordingError("");
    setSavingRecording(true);
    try {
      const updated = await onlineClassApi.saveRecording(classId, value ? value.trim() : null);
      setCls((prev) => (prev ? { ...prev, ...updated, materials: prev.materials } : prev));
      setRecordingUrl(updated?.recording_url ?? value ?? "");
      useToastStore.getState().show(value ? t.detail.recordingSaved : t.detail.recordingRemoved, "success");
    } catch {
      // interceptor toast
    } finally {
      setSavingRecording(false);
    }
  };

  const deleteMaterial = (material: MaterialDTO) => {
    useConfirmStore.getState().show({
      title: t.detail.materialDeleteTitle,
      message: t.detail.materialDeleteConfirm(material.title),
      confirmText: t.common.delete,
      danger: true,
      onConfirm: async () => {
        await onlineClassApi.removeMaterial(classId, material.id);
        setCls((prev) => (prev ? { ...prev, materials: prev.materials.filter((m) => m.id !== material.id), material_count: Math.max(0, prev.material_count - 1) } : prev));
        useToastStore.getState().show(t.detail.materialDeleted, "success");
      },
    });
  };

  if (loading) return <DetailSkeleton />;

  if (notFound || !cls || !state) {
    return (
      <div className={`${panel} mx-auto max-w-xl`}>
        <EmptyPanel
          icon={SearchX}
          title={t.form.notFound}
          action={
            <Link to="/online-classes" className={btn.secondary}>
              {t.form.backToList}
            </Link>
          }
        />
      </div>
    );
  }

  const cancelled = state === "CANCELLED";
  const canEditAttendance = canAttendance && !cancelled;
  const rate = percent(summary.present + summary.late, summary.total);

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading
        backTo="/online-classes"
        backLabel={t.detail.back}
        title={
          <>
            {classHeadline(cls)} <span className="font-normal text-slate-500 dark:text-slate-400">— {classWithSection(cls)}</span>
          </>
        }
        meta={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1 text-[15px] text-slate-600 dark:text-slate-400">
            <StateChip cls={cls} now={now} />
            <PlatformBadge platform={cls.platform} />
            <span>{cls.teacher_name || t.common.noTeacher}</span>
            <PortalCreatorBadge cls={cls} />
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span>{formatDayDate(cls.starts_at, lang, t)}</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock3 size={14} aria-hidden="true" />
              {formatTimeRange(cls.starts_at, cls.ends_at, lang, t)}
            </span>
            {cls.series_id && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 text-xs leading-6 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <CalendarRange size={12} aria-hidden="true" />
                {t.common.series}
              </span>
            )}
            {cls.title && cls.book_name && <span className="w-full text-sm text-slate-500 dark:text-slate-400">{cls.title}</span>}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {state === "LIVE" && (
              <button type="button" className={`${btn.liveSm} h-10 px-4`} onClick={() => join(cls)}>
                <ExternalLink size={16} aria-hidden="true" />
                {t.common.goToClass}
              </button>
            )}
            {(state === "SOON" || state === "SCHEDULED") && (
              <button type="button" className={btn.primary} onClick={() => join(cls)}>
                <Play size={16} aria-hidden="true" />
                {t.common.startClass}
              </button>
            )}
            {canManage && cancelled && (
              <button type="button" className={btn.primary} onClick={() => void restore(cls)}>
                <RotateCcw size={16} aria-hidden="true" />
                {t.common.restore}
              </button>
            )}
            {canAttendance && (state === "ENDED" || state === "LIVE") && summary.absent > 0 && (
              <button type="button" className={btn.dangerSoft} onClick={notifyAbsent}>
                <MessageSquareWarning size={16} aria-hidden="true" />
                {t.detail.notifyAbsent}
              </button>
            )}
            <button type="button" className={btn.secondary} onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{t.detail.print}</span>
            </button>
            <RowMenu
              label={t.common.moreActions}
              items={[
                { label: t.common.edit, icon: Pencil, onClick: () => navigate(`/online-classes/${cls.id}/edit`), hidden: !canManage || cancelled },
                { label: t.common.copyLink, icon: Copy, onClick: () => void copyLink(cls), hidden: cancelled },
                { label: t.common.cancelClass, icon: Ban, onClick: () => setAction({ kind: "cancel", cls }), hidden: !canManage || cancelled || state === "ENDED" },
                { label: t.common.delete, icon: Trash2, onClick: () => setAction({ kind: "delete", cls }), hidden: !canManage, danger: true },
              ]}
            />
          </div>
        }
      />

      {cancelled && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          <Ban size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.detail.cancelledBanner}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile
          label={t.detail.tiles.total}
          value={num(summary.total)}
          icon={Users}
          tone="teal"
          loading={attLoading && !rows.length}
          sub={summary.total ? t.detail.tiles.rate(num(rate)) : undefined}
        />
        <MetricTile label={t.detail.tiles.present} value={num(summary.present)} tone="emerald" loading={attLoading && !rows.length} />
        <MetricTile label={t.detail.tiles.late} value={num(summary.late)} tone="amber" loading={attLoading && !rows.length} />
        <MetricTile
          label={t.detail.tiles.absent}
          value={num(summary.absent)}
          tone="rose"
          loading={attLoading && !rows.length}
          sub={summary.pending ? t.detail.tiles.pending(num(summary.pending)) : undefined}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Attendance */}
        <section className={`${panel} overflow-hidden`}>
          <div className="space-y-3 border-b border-slate-100 p-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.detail.attendanceTitle}</h2>
                <p className="text-[13px] text-slate-500 dark:text-slate-400">{canEditAttendance || cancelled ? t.detail.attendanceHint : t.detail.readOnly}</p>
              </div>
              {canEditAttendance && rows.length > 0 && (
                <button type="button" className={`${btn.soft} print:hidden`} onClick={markAllPresent}>
                  <CheckCheck size={16} aria-hidden="true" />
                  {t.detail.markAllPresent}
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between print:hidden">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
                {FILTERS.map((f) => {
                  const active = filter === f;
                  const count = filterCount(f);
                  if (f === "PENDING" && !count) return null;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(f)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] transition ${
                        active
                          ? "border-teal-600 bg-teal-600 text-white dark:border-teal-600 dark:bg-teal-600"
                          : "border-slate-200 bg-white text-slate-600 hover:border-teal-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-teal-700"
                      }`}
                    >
                      {f === "ALL" ? t.detail.all : t.detail.status[f]}
                      <span className={`tabular-nums ${active ? "text-white/80" : "text-slate-400 dark:text-slate-500"}`}>{num(count)}</span>
                    </button>
                  );
                })}
              </div>
              <SearchInput value={query} onChange={setQuery} size="sm" className="sm:w-56" />
            </div>
          </div>

          {attLoading && !rows.length ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="h-9 w-9 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                  <div className="h-4 flex-1 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyPanel icon={Users} title={t.detail.noStudents} />
          ) : filteredRows.length === 0 ? (
            <EmptyPanel icon={SearchX} title={t.detail.noMatch} />
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[620px] border-collapse text-[15px]">
                  <thead>
                    <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                      <th className="w-16 px-4 py-2.5 text-start font-medium">{t.detail.col.roll}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{t.detail.col.name}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{t.detail.col.joinedAt}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{t.detail.col.status}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{t.detail.col.source}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row) => (
                      <tr key={row.student_id} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="px-4 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">{row.roll ? localizeDigits(row.roll, lang) : t.common.dash}</td>
                        <td className="px-4 py-2.5">
                          <StudentCell row={row} />
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{row.joined_at ? formatTime(row.joined_at, lang, t) : t.common.dash}</td>
                        <td className="px-4 py-2.5">
                          {canEditAttendance ? (
                            <StatusPicker row={row} saving={savingIds.has(row.student_id)} onPick={(status) => void saveRows([{ student_id: row.student_id, status }])} />
                          ) : (
                            <StatusChip status={row.status} />
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-[13px] text-slate-500 dark:text-slate-400">{row.source ? t.detail.source[row.source] : t.common.dash}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 sm:hidden">
                {filteredRows.map((row) => (
                  <li key={row.student_id} className="space-y-2.5 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <StudentCell row={row} />
                      <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {row.joined_at ? formatTime(row.joined_at, lang, t) : ""}
                      </span>
                    </div>
                    {canEditAttendance ? (
                      <StatusPicker row={row} saving={savingIds.has(row.student_id)} onPick={(status) => void saveRows([{ student_id: row.student_id, status }])} full />
                    ) : (
                      <StatusChip status={row.status} />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* Side column */}
        <aside className="space-y-4">
          <section id="recording" className={`${panel} scroll-mt-4 p-4`}>
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Film size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
              {t.detail.recordingTitle}
            </h2>
            {canManage ? (
              <>
                <label className={field.label}>
                  {t.detail.recordingLabel}
                  <input
                    ref={recordingRef}
                    type="url"
                    dir="ltr"
                    value={recordingUrl}
                    onChange={(e) => setRecordingUrl(e.target.value)}
                    placeholder="https://youtu.be/..."
                    aria-invalid={!!recordingError || undefined}
                    className={`${field.input} ${recordingError ? field.invalid : ""}`}
                  />
                  {recordingError && <span className={field.error}>{recordingError}</span>}
                </label>
                <button
                  type="button"
                  className={`${btn.primary} mt-3 w-full`}
                  disabled={savingRecording || !recordingUrl.trim() || recordingUrl.trim() === (cls.recording_url ?? "")}
                  onClick={() => void saveRecording(recordingUrl.trim())}
                >
                  {t.detail.recordingSave}
                </button>
              </>
            ) : null}
            {cls.recording_url && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a href={cls.recording_url} target="_blank" rel="noopener noreferrer" className={btn.soft}>
                  <ExternalLink size={15} aria-hidden="true" />
                  {t.detail.recordingOpen}
                </a>
                {canManage && (
                  <button type="button" className="text-sm text-rose-600 hover:underline dark:text-rose-400" disabled={savingRecording} onClick={() => void saveRecording(null)}>
                    {t.detail.recordingRemove}
                  </button>
                )}
              </div>
            )}
            {!cls.recording_url && !canManage && <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.dash}</p>}
            <p className={`${field.hint} mt-2.5 text-[13px] leading-relaxed`}>{state === "ENDED" ? t.detail.recordingHint : t.detail.recordingNotEnded}</p>
          </section>

          <section className={`${panel} p-4`}>
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <FileText size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
              {t.detail.materialsTitle}
            </h2>
            {cls.materials.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">{t.detail.noMaterials}</p>
            ) : (
              <ul className="space-y-2">
                {cls.materials.map((material) => (
                  <MaterialItem key={material.id} material={material} canDelete={canManage} onDelete={() => deleteMaterial(material)} />
                ))}
              </ul>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => setMaterialOpen(true)}
                className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-teal-300 bg-teal-50/60 text-sm font-medium text-teal-800 transition hover:bg-teal-50 dark:border-teal-800 dark:bg-teal-950/20 dark:text-teal-200 dark:hover:bg-teal-950/40 print:hidden"
              >
                <Plus size={16} aria-hidden="true" />
                {t.detail.addMaterial}
              </button>
            )}
          </section>

          {!cancelled && (
            <section className={`${panel} space-y-3 p-4 print:hidden`}>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Link2 size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
                {t.detail.meetingLink}
              </h2>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                <span dir="ltr" className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-300" title={cls.meeting_url}>
                  {cls.meeting_url}
                </span>
                <button type="button" className={btn.icon} onClick={() => void copyLink(cls)} title={t.common.copyLink} aria-label={t.common.copyLink}>
                  <Copy size={15} />
                </button>
              </div>
              {cls.meeting_password && (
                <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <KeyRound size={15} className="text-slate-400" aria-hidden="true" />
                  <span dir="ltr">{cls.meeting_password}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                {(
                  [
                    [cls.sms_reminder, t.form.toggles.smsTitle],
                    [cls.push_reminder, t.form.toggles.pushTitle],
                    [cls.auto_attendance, t.form.toggles.autoTitle],
                    [cls.purdah_notice, t.form.toggles.purdahTitle],
                  ] as const
                ).map(([on, label]) => (
                  <span
                    key={label}
                    className={`inline-flex items-center gap-1 rounded-md px-2 text-xs leading-6 ${
                      on ? "bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200" : "bg-slate-100 text-slate-400 line-through dark:bg-slate-800 dark:text-slate-500"
                    }`}
                    title={on ? t.detail.on : t.detail.off}
                  >
                    {label}
                  </span>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      <MaterialModal
        open={materialOpen}
        classId={cls.id}
        onClose={() => setMaterialOpen(false)}
        onAdded={(material) => setCls((prev) => (prev ? { ...prev, materials: [...prev.materials, material], material_count: prev.material_count + 1 } : prev))}
      />
      <ClassActionModals
        action={action}
        onClose={() => setAction(null)}
        onDone={() => {
          if (action?.kind === "delete") navigate("/online-classes", { replace: true });
          else reloadAll();
        }}
      />
    </div>
  );
}

function StudentCell({ row }: { row: AttendanceRow }) {
  const lang = useLang();
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {row.photo_url ? (
        <img src={row.photo_url} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700" />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm text-teal-700 ring-1 ring-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:ring-teal-900/60">
          {row.name.trim().charAt(0)}
        </span>
      )}
      <div className="min-w-0">
        <div className="truncate font-medium text-slate-900 dark:text-slate-100">{row.name}</div>
        {row.registration_no && <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{localizeDigits(row.registration_no, lang)}</div>}
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: AttendanceStatus }) {
  const t = useText(onlineClassText);
  return <span className={`inline-flex rounded-full border px-2.5 text-[13px] leading-6 ${STATUS_CHIP[status]}`}>{t.detail.status[status]}</span>;
}

function StatusPicker({ row, saving, onPick, full }: { row: AttendanceRow; saving: boolean; onPick: (status: MarkableStatus) => void; full?: boolean }) {
  const t = useText(onlineClassText);
  return (
    <div
      role="radiogroup"
      aria-label={row.name}
      className={`inline-flex gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/60 ${full ? "w-full" : ""} ${saving ? "opacity-60" : ""}`}
    >
      {MARKS.map((status) => {
        const active = row.status === status;
        return (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={saving}
            onClick={() => !active && onPick(status)}
            className={`h-7 rounded-md px-2.5 text-[13px] transition ${full ? "flex-1" : ""} ${
              active ? MARK_ACTIVE[status] : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100"
            }`}
          >
            {t.detail.status[status]}
          </button>
        );
      })}
    </div>
  );
}

function MaterialItem({ material, canDelete, onDelete }: { material: MaterialDTO; canDelete: boolean; onDelete: () => void }) {
  const t = useText(onlineClassText);
  const lang = useLang();
  const Icon = material.kind === "FILE" ? ImageIcon : material.kind === "LINK" ? Link2 : FileText;
  const meta = material.kind === "FILE" ? formatFileSize(material.file_size, lang) || t.detail.kindLabel.FILE : t.detail.kindLabel[material.kind];
  const content = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{material.title}</span>
        {material.kind === "TEXT" && material.body ? (
          <span className="line-clamp-2 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">{material.body}</span>
        ) : (
          <span className="block text-xs text-slate-500 dark:text-slate-400">{meta}</span>
        )}
      </span>
    </>
  );
  return (
    <li className="group flex items-center gap-2 rounded-xl border border-slate-200 p-2 transition hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600">
      {material.url ? (
        <a href={material.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5">
          {content}
        </a>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5">{content}</div>
      )}
      {canDelete && (
        <button type="button" onClick={onDelete} className={`${btn.icon} h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400 print:hidden`} title={t.common.delete} aria-label={t.common.delete}>
          <Trash2 size={15} />
        </button>
      )}
    </li>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5">
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-8 w-80 max-w-full animate-pulse rounded-lg bg-slate-200 dark:bg-slate-700" />
        <div className="h-5 w-96 max-w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[104px] animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-72 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    </div>
  );
}
