import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  History,
  Info,
  Lock,
  Save,
  Search,
  UserRound,
} from "lucide-react";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { formatDate, formatDateTime, localizeDigits, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import {
  CLASS_ATTENDANCE_STATUSES,
  currentMonth,
  localIsoDate,
  shiftIsoDate,
  type AttendanceClassesResponse,
  type ClassAttendanceStatus,
  type ClassReport,
  type ClassSheet,
} from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";

type Marks = Record<number, ClassAttendanceStatus | null>;
type LocalDraft = { savedAt: number; rows: Marks };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Tap-button colours: selected / idle. */
const STATUS_STYLE: Record<ClassAttendanceStatus, { on: string; chip: string }> = {
  PRESENT: { on: "border-emerald-600 bg-emerald-600 text-white", chip: "bg-emerald-50 text-emerald-700" },
  ABSENT: { on: "border-rose-600 bg-rose-600 text-white", chip: "bg-rose-50 text-rose-700" },
  LATE: { on: "border-amber-500 bg-amber-500 text-white", chip: "bg-amber-50 text-amber-700" },
  LEAVE: { on: "border-indigo-600 bg-indigo-600 text-white", chip: "bg-indigo-50 text-indigo-700" },
};

const marksFromSheet = (sheet: ClassSheet): Marks => {
  const out: Marks = {};
  for (const s of sheet.students || []) out[s.studentId] = s.status ?? null;
  return out;
};

const changedIds = (rows: Marks, baseline: Marks, sheet: ClassSheet | null) =>
  (sheet?.students || [])
    .filter((s) => !s.locked && rows[s.studentId] && rows[s.studentId] !== baseline[s.studentId])
    .map((s) => s.studentId);

export default function TeacherClassAttendancePage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const confirm = useConfirmStore((s) => s.show);
  const [params, setParams] = useSearchParams();
  const [dirty, setDirty] = useState(false);

  const {
    data: meta,
    loading,
    error,
    reload,
  } = useTeacherQuery<AttendanceClassesResponse>("/teacher-portal/attendance/classes", undefined, true);
  const classes = meta?.classes || [];
  const requestedClass = Number(params.get("class"));
  const classId = classes.some((c) => c.classId === requestedClass) ? requestedClass : (classes[0]?.classId ?? null);
  const current = classes.find((c) => c.classId === classId) || null;
  const today = localIsoDate();
  const requestedDate = params.get("date") || "";
  const date = ISO_DATE.test(requestedDate) && requestedDate <= today ? requestedDate : today;
  const tab = params.get("tab") === "report" ? "report" : "sheet";

  /** Change a query param; asks first when the sheet has unsaved marks. */
  const setParam = useCallback(
    (patch: Record<string, string | null>) => {
      const apply = () =>
        setParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            for (const [key, value] of Object.entries(patch)) {
              if (value === null) next.delete(key);
              else next.set(key, value);
            }
            return next;
          },
          { replace: true },
        );
      if (!dirty) return apply();
      confirm({
        title: t.ca.unsavedTitle,
        message: t.ca.unsavedMessage,
        confirmText: t.ca.leave_,
        danger: true,
        onConfirm: () => {
          setDirty(false);
          apply();
        },
      });
    },
    [confirm, dirty, setParams, t],
  );

  // Unsaved-changes guard: browser close/reload + in-app navigation.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    confirm({
      title: t.ca.unsavedTitle,
      message: t.ca.unsavedMessage,
      confirmText: t.ca.leave_,
      danger: true,
      onConfirm: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
  }, [blocker, confirm, t]);

  if (loading && !meta) return <LoadingBlock />;
  if (error && !meta) return <LoadError onRetry={() => void reload()} />;

  const header = <PageHeader title={t.ca.title} subtitle={t.ca.subtitle} />;

  if (meta && classes.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title={t.ca.notClassTeacherTitle} hint={t.ca.notClassTeacherBody} />
      </div>
    );

  return (
    <div className="space-y-4">
      {header}

      {meta && !meta.enabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Info size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{t.ca.disabledTitle}</p>
            <p className="mt-1">{t.ca.disabledBody}</p>
          </div>
        </div>
      )}

      {/* Class picker (only when I teach several classes) */}
      {classes.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t.ca.pickClass}>
          {classes.map((c) => (
            <button
              key={c.classId}
              type="button"
              role="tab"
              aria-selected={c.classId === classId}
              onClick={() => c.classId !== classId && setParam({ class: String(c.classId) })}
              className={`shrink-0 rounded-xl border px-4 py-2 text-start text-sm transition ${
                c.classId === classId
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="block font-semibold">{c.className}</span>
              <span className={`block text-xs ${c.classId === classId ? "text-emerald-50" : "text-slate-500"}`}>
                {[c.divisionName, c.studentCount != null ? t.ca.studentCount(n(c.studentCount)) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {(["sheet", "report"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => tab !== key && setParam({ tab: key === "report" ? "report" : null })}
            className={`rounded-lg px-3 py-2 transition ${tab === key ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600"}`}
          >
            {key === "sheet" ? t.ca.tabSheet : t.ca.tabReport}
          </button>
        ))}
      </div>

      {classId != null &&
        (tab === "sheet" ? (
          <AttendanceSheet
            key={`${classId}:${date}`}
            classId={classId}
            className={current?.className || ""}
            date={date}
            today={today}
            editWindowDays={meta?.editWindowDays ?? null}
            onDate={(next) => setParam({ date: next === today ? null : next })}
            onDirtyChange={setDirty}
            onAccessChanged={() => void reload()}
          />
        ) : (
          <MonthlyReport classId={classId} />
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function AttendanceSheet({
  classId,
  className,
  date,
  today,
  editWindowDays,
  onDate,
  onDirtyChange,
  onAccessChanged,
}: {
  classId: number;
  className: string;
  date: string;
  today: string;
  editWindowDays: number | null;
  onDate: (date: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onAccessChanged: () => void;
}) {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const toast = useToastStore();
  const slug = useTenantSlug();
  const teacherId = useTeacherAuthStore((s) => s.teacher?.id);
  const storageKey = `ems:teacher-class-attendance:${slug}:${teacherId ?? 0}:${classId}:${date}`;

  const [sheet, setSheet] = useState<ClassSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [rows, setRows] = useState<Marks>({});
  const [baseline, setBaseline] = useState<Marks>({});
  const [backup, setBackup] = useState<LocalDraft | null>(null);
  const [saving, setSaving] = useState(false);
  // A past day's already-marked status needs a reason (backend reason_required).
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const dateInput = useRef<HTMLInputElement>(null);

  const editable = !!sheet?.editable;
  const students = useMemo(() => sheet?.students || [], [sheet]);
  const pending = useMemo(() => changedIds(rows, baseline, sheet), [rows, baseline, sheet]);
  const dirty = editable && pending.length > 0;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const applySheet = useCallback((data: ClassSheet) => {
    const server = marksFromSheet(data);
    setSheet(data);
    setRows(server);
    setBaseline(server);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await teacherPortalApi.get("/teacher-portal/attendance/class-sheet", {
        params: { class_id: classId, date },
        silent: true,
      });
      const data = unwrap<ClassSheet>(res);
      applySheet(data);
      // A local copy that differs from the server means marks were not saved.
      let local: LocalDraft | null = null;
      try {
        local = JSON.parse(localStorage.getItem(storageKey) || "null");
      } catch {
        local = null;
      }
      if (local?.rows && data.editable) {
        const server = marksFromSheet(data);
        const merged: Marks = { ...server };
        for (const s of data.students || []) {
          const v = local.rows[s.studentId];
          if (!s.locked && v && CLASS_ATTENDANCE_STATUSES.includes(v)) merged[s.studentId] = v;
        }
        if (changedIds(merged, server, data).length > 0) setBackup({ savedAt: local.savedAt, rows: merged });
        else localStorage.removeItem(storageKey);
      } else if (local) {
        localStorage.removeItem(storageKey);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [applySheet, classId, date, storageKey]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep a local copy of every unsaved tap (debounced), like the marks sheet.
  useEffect(() => {
    if (!editable || backup) return;
    const timer = window.setTimeout(() => {
      try {
        if (dirty) localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), rows } satisfies LocalDraft));
        else localStorage.removeItem(storageKey);
      } catch {
        // storage full/blocked
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rows, dirty, editable, storageKey, backup]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const counts = useMemo(() => {
    const c = { total: students.length, PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0, unmarked: 0 };
    for (const s of students) {
      const v = rows[s.studentId];
      if (v) c[v] += 1;
      else c.unmarked += 1;
    }
    return c;
  }, [students, rows]);

  const visible = useMemo(() => {
    const q = toAsciiDigits(query.trim()).toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.nameBn.toLowerCase().includes(q) ||
        String(s.roll ?? "") === q ||
        String(s.registrationNo ?? "").includes(q),
    );
  }, [students, query]);

  const setStatus = (studentId: number, status: ClassAttendanceStatus) =>
    setRows((prev) => ({ ...prev, [studentId]: status }));

  const markAllPresent = () => {
    const ids = students.filter((s) => !s.locked && !rows[s.studentId]).map((s) => s.studentId);
    if (ids.length === 0) return toast.push("info", t.ca.allPresentNone);
    setRows((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = "PRESENT";
      return next;
    });
    toast.push("success", t.ca.allPresentDone(n(ids.length)));
  };

  const needsReason =
    !!sheet &&
    date < today &&
    pending.some((id) => {
      const before = students.find((s) => s.studentId === id)?.status;
      return !!before && before !== rows[id];
    });

  const save = async () => {
    if (!sheet || pending.length === 0) return;
    if (needsReason && !reason.trim()) {
      toast.push("error", t.ca.reasonRequired);
      return;
    }
    setSaving(true);
    try {
      const res = await teacherPortalApi.post("/teacher-portal/attendance/class-sheet", {
        class_id: classId,
        date,
        entries: pending.map((id) => {
          const student = students.find((s) => s.studentId === id);
          return { student_id: id, status: rows[id], ...(student?.remarks ? { remarks: student.remarks } : {}) };
        }),
        ...(needsReason ? { reason: reason.trim() } : {}),
      });
      setReason("");
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      const fresh = unwrap<ClassSheet>(res);
      if (fresh && Array.isArray(fresh.students)) applySheet(fresh);
      else await load();
      toast.push("success", t.ca.saved);
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === "CLASS_TEACHER_MARKING_DISABLED" || code === "NOT_CLASS_TEACHER") onAccessChanged();
      else if (code === "reason_required") toast.push("error", t.ca.reasonRequired);
      else if (err?.response?.status === 409 || err?.response?.status === 400) void load();
    } finally {
      setSaving(false);
    }
  };

  const dateLabel = formatDate(`${date}T12:00:00`, lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-4">
      {/* Date bar */}
      <div className="flex items-center gap-2 rounded-2xl border bg-white p-2 shadow-sm">
        <button
          type="button"
          onClick={() => onDate(shiftIsoDate(date, -1))}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
          aria-label={t.ca.prevDay}
          title={t.ca.prevDay}
        >
          <ChevronLeft size={20} className="rtl:rotate-180" />
        </button>
        <label className="relative flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-2 py-2 text-center hover:bg-slate-50">
          <CalendarDays size={18} className="shrink-0 text-emerald-600" />
          <span className="min-w-0">
            <span className="block truncate font-bold text-slate-900">{dateLabel}</span>
            {date === today && <span className="block text-xs font-medium text-emerald-700">{t.ca.goToday}</span>}
          </span>
          <input
            ref={dateInput}
            type="date"
            value={date}
            max={today}
            aria-label={t.ca.date}
            onClick={() => {
              try {
                dateInput.current?.showPicker?.();
              } catch {
                // not supported: the native control still opens
              }
            }}
            onChange={(e) => e.target.value && e.target.value <= today && onDate(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <button
          type="button"
          disabled={date >= today}
          onClick={() => onDate(shiftIsoDate(date, 1))}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          aria-label={t.ca.nextDay}
          title={t.ca.nextDay}
        >
          <ChevronRight size={20} className="rtl:rotate-180" />
        </button>
        {date !== today && (
          <button
            type="button"
            onClick={() => onDate(today)}
            className="h-11 shrink-0 rounded-xl bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            {t.ca.goToday}
          </button>
        )}
      </div>

      {loading && !sheet ? (
        <LoadingBlock />
      ) : loadFailed && !sheet ? (
        <LoadError onRetry={() => void load()} />
      ) : !sheet ? null : (
        <>
          {/* Banners */}
          {sheet.offDay ? (
            <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
              <CalendarDays size={18} className="mt-0.5 shrink-0" />
              <p>
                <strong>{sheet.offDay.title || t.ca.offDay}</strong>
                {sheet.offDay.reason ? ` — ${sheet.offDay.reason}` : ""}
              </p>
            </div>
          ) : (
            !editable && (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <Lock size={18} className="mt-0.5 shrink-0" />
                <p>{sheet.lockReason || t.ca.readOnly}</p>
              </div>
            )
          )}
          {editable && editWindowDays != null && editWindowDays > 0 && (
            <p className="text-xs text-slate-500">{t.ca.editWindow(n(editWindowDays))}</p>
          )}
          {backup && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              <p className="flex items-center gap-2 font-semibold">
                <History size={17} />
                {t.ca.restoreTitle}
              </p>
              <p className="mt-1">
                {t.ca.restoreMessage(formatDateTime(backup.savedAt, lang, { dateStyle: "medium", timeStyle: "short" }))}
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  className="px-3 py-1.5 text-sm"
                  onClick={() => {
                    setRows(backup.rows);
                    setBackup(null);
                    toast.push("success", t.ca.restored);
                  }}
                >
                  {t.ca.restore}
                </Button>
                <Button
                  variant="secondary"
                  className="px-3 py-1.5 text-sm"
                  onClick={() => {
                    try {
                      localStorage.removeItem(storageKey);
                    } catch {
                      // ignore
                    }
                    setBackup(null);
                  }}
                >
                  {t.ca.discard}
                </Button>
              </div>
            </div>
          )}
          {!online && editable && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm text-slate-700">
              <CloudOff size={17} />
              {t.ca.offline}
            </div>
          )}

          {/* Summary chips + quick action */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-white">
              {t.ca.total}: {n(counts.total)}
            </span>
            {CLASS_ATTENDANCE_STATUSES.map((key) => (
              <span key={key} className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[key].chip}`}>
                {t.ca.status[key]}: {n(counts[key])}
              </span>
            ))}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                counts.unmarked > 0 ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-500"
              }`}
            >
              {t.ca.unmarked}: {n(counts.unmarked)}
            </span>
            {editable && students.length > 0 && (
              <button
                type="button"
                onClick={markAllPresent}
                className="ms-auto inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <CheckCheck size={17} />
                {t.ca.allPresent}
              </button>
            )}
          </div>

          {students.length > 8 && (
            <label className="relative block">
              <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.ca.search}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pe-3 ps-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>
          )}

          {/* Student rows */}
          {students.length === 0 ? (
            <EmptyState title={t.ca.noStudents} />
          ) : visible.length === 0 ? (
            <p className="rounded-2xl border bg-white p-6 text-center text-sm text-slate-400">{t.ca.noMatch}</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-white shadow-sm">
              {visible.map((s) => {
                const value = rows[s.studentId] ?? null;
                const changed = !s.locked && value !== (baseline[s.studentId] ?? null);
                const readOnly = !editable || s.locked;
                const lockLabel = s.lockedReason || t.ca.lockedSource[String(s.source || "")] || t.ca.locked;
                return (
                  <li
                    key={s.studentId}
                    className={`flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4 ${
                      changed ? "bg-amber-50/60" : !value && editable && !s.locked ? "bg-orange-50/40" : ""
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-sm font-bold text-slate-700">
                        {s.roll != null && s.roll !== "" ? n(s.roll) : "—"}
                      </span>
                      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-400">
                        {s.photo ? (
                          <img src={s.photo} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <UserRound size={20} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">{s.nameBn}</p>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {s.registrationNo != null && (
                            <span>
                              {t.regShort} {n(s.registrationNo)}
                            </span>
                          )}
                          {s.locked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                              <Lock size={11} />
                              {lockLabel}
                            </span>
                          )}
                          {s.markedByName && !changed && <span>{t.ca.markedBy(s.markedByName)}</span>}
                        </p>
                      </div>
                      {readOnly && (
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                            value ? STATUS_STYLE[value].chip : "bg-slate-100 text-slate-400"
                          }`}
                        >
                          {value ? t.ca.status[value] : "—"}
                        </span>
                      )}
                    </div>
                    {!readOnly && (
                      <div className="grid grid-cols-4 gap-1.5 sm:w-[22rem] sm:shrink-0" role="radiogroup" aria-label={s.nameBn}>
                        {CLASS_ATTENDANCE_STATUSES.map((key) => {
                          const on = value === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setStatus(s.studentId, key)}
                              className={`h-11 rounded-xl border px-1 text-sm font-semibold transition active:scale-95 ${
                                on ? STATUS_STYLE[key].on : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span className="min-[400px]:hidden">{t.ca.statusShort[key]}</span>
                              <span className="hidden min-[400px]:inline">{t.ca.status[key]}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Sticky save bar */}
          {editable && students.length > 0 && (
            <div className="teacher-marks-bar teacher-no-print -mx-1 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
              {needsReason && (
                <label className="mb-2 block">
                  <span className="mb-1 block text-xs font-semibold text-amber-800">{t.ca.reasonLabel}</span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={255}
                    placeholder={t.ca.reasonPlaceholder}
                    className="h-10 w-full rounded-xl border border-amber-300 bg-amber-50/60 px-3 text-sm outline-none focus:border-amber-500"
                  />
                </label>
              )}
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {className} · {n(counts.total - counts.unmarked)}/{n(counts.total)}
                  </p>
                  <p className={`flex items-center gap-1 text-xs ${dirty ? "text-amber-700" : "text-emerald-700"}`}>
                    {dirty ? (
                      t.ca.changes(n(pending.length))
                    ) : counts.unmarked > 0 ? (
                      <span className="text-orange-700">{t.ca.remaining(n(counts.unmarked))}</span>
                    ) : (
                      <>
                        <CheckCircle2 size={12} />
                        {t.ca.noChanges}
                      </>
                    )}
                  </p>
                </div>
                <Button disabled={saving || !dirty} onClick={() => void save()} className="h-11 shrink-0 px-4 text-sm">
                  <Save size={16} className="me-1.5 inline" />
                  {saving ? t.ca.saving : t.ca.save}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const LOW_PERCENT = 75;

function MonthlyReport({ classId }: { classId: number }) {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const [month, setMonth] = useState(currentMonth());
  const { data, loading, error, reload } = useTeacherQuery<ClassReport>(
    "/teacher-portal/attendance/class-report",
    { class_id: classId, month },
    true,
  );

  const rows = useMemo(
    () =>
      (data?.students || []).map((s) => {
        const recorded = s.present + s.absent + s.late + s.leave;
        const pct =
          s.percentage != null ? Number(s.percentage) : recorded > 0 ? Math.round(((s.present + s.late) / recorded) * 100) : null;
        return { ...s, pct };
      }),
    [data],
  );
  const lowCount = rows.filter((r) => r.pct != null && r.pct < LOW_PERCENT).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-600">{t.ca.month}</span>
          <Input
            type="month"
            value={month}
            max={currentMonth()}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="w-44"
          />
        </label>
        {data?.workingDays != null && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {t.ca.workingDays(n(data.workingDays))}
          </span>
        )}
        {lowCount > 0 && (
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
            {t.ca.lowHint(n(lowCount))}
          </span>
        )}
      </div>

      {error && <LoadError onRetry={() => void reload()} />}
      {loading && !data ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        !error && <EmptyState title={t.ca.noReport} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
          <table className="w-full min-w-[28rem] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-start font-semibold">{t.roll}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t.ca.student}</th>
                {CLASS_ATTENDANCE_STATUSES.map((key) => (
                  <th key={key} className="px-2 py-2.5 text-center font-semibold" title={t.ca.status[key]}>
                    <span className="sm:hidden">{t.ca.statusShort[key]}</span>
                    <span className="hidden sm:inline">{t.ca.status[key]}</span>
                  </th>
                ))}
                <th className="px-3 py-2.5 text-end font-semibold">{t.ca.percentage}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const low = r.pct != null && r.pct < LOW_PERCENT;
                return (
                  <tr key={r.studentId} className={low ? "bg-rose-50/70" : ""}>
                    <td className="px-3 py-2.5 font-semibold text-slate-700">
                      {r.roll != null && r.roll !== "" ? n(r.roll) : "—"}
                    </td>
                    <td className="max-w-[12rem] truncate px-3 py-2.5 font-medium text-slate-900">{r.nameBn}</td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-emerald-700">{n(r.present)}</td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-rose-700">{n(r.absent)}</td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-amber-700">{n(r.late)}</td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-indigo-700">{n(r.leave)}</td>
                    <td className="px-3 py-2.5 text-end">
                      <span
                        className={`inline-block min-w-[3.25rem] rounded-full px-2 py-0.5 text-center text-xs font-bold ${
                          r.pct == null
                            ? "bg-slate-100 text-slate-400"
                            : low
                              ? "bg-rose-100 text-rose-700"
                              : r.pct < 90
                                ? "bg-amber-50 text-amber-700"
                                : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {r.pct == null ? "—" : `${n(r.pct)}%`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

