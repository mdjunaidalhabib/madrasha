import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  History,
  Lock,
  MessageSquareWarning,
  Save,
  Search,
  Send,
  UserRound,
} from "lucide-react";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { formatDateTime, localizeDigits, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import { componentKey, type MarkComponent, type MarksSheet, type SheetStudent } from "./teacherPortal.types";
import { LoadError, LoadingBlock, SubmissionChip } from "./TeacherUi";

/** One student's editable state. Marks stay strings while typing ("4", "4.", "45.5"). */
type RowDraft = {
  mark: string;
  isAbsent: boolean;
  isExempted: boolean;
  note: string;
  components: Record<string, string>;
};
type Drafts = Record<number, RowDraft>;
type LocalBackup = { savedAt: number; rows: Drafts };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function rowFromStudent(s: SheetStudent, components: MarkComponent[]): RowDraft {
  const comp: Record<string, string> = {};
  components.forEach((c, i) => {
    const key = componentKey(c, i);
    comp[key] = str(s.components?.[key]);
  });
  return {
    mark: s.isAbsent ? "" : str(s.mark),
    isAbsent: !!s.isAbsent,
    isExempted: !!s.isExempted,
    note: str(s.note),
    components: comp,
  };
}

/** Parse "৪৫.৫" / "45.5" -> 45.5; "" -> null; garbage -> NaN. */
function parseMark(value: string): number | null {
  const v = toAsciiDigits(value.trim()).replace(",", ".");
  if (!v) return null;
  if (!/^\d*\.?\d*$/.test(v) || v === ".") return NaN;
  return Number(v);
}

function sameDrafts(a: Drafts, b: Drafts) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default function TeacherMarksSheetPage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const toast = useToastStore();
  const confirm = useConfirmStore((s) => s.show);
  const slug = useTenantSlug();
  const base = getTenantTeacherBase(slug);
  const teacherId = useTeacherAuthStore((s) => s.teacher?.id);
  const { examId = "", classId = "", bookId = "" } = useParams();
  const storageKey = `ems:teacher-marks:${slug}:${teacherId ?? 0}:${examId}:${classId}:${bookId}`;

  const [sheet, setSheet] = useState<MarksSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [rows, setRows] = useState<Drafts>({});
  const [baseline, setBaseline] = useState<Drafts>({});
  const [backup, setBackup] = useState<LocalBackup | null>(null);
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  const components = useMemo(() => sheet?.components?.filter(Boolean) ?? [], [sheet]);
  const hasComponents = components.length > 0;
  const fullMark = Number(sheet?.fullMark || 0);
  const editable = !!sheet?.editable;
  const dirty = editable && !sameDrafts(rows, baseline);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await teacherPortalApi.get("/teacher-portal/marks/sheet", {
        params: { exam_id: examId, class_id: classId, book_id: bookId },
        silent: true,
      });
      const data = unwrap<MarksSheet>(res);
      const comps = data.components?.filter(Boolean) ?? [];
      const server: Drafts = {};
      for (const s of data.students || []) server[s.studentId] = rowFromStudent(s, comps);
      setSheet(data);
      setRows(server);
      setBaseline(server);
      // A local copy that differs from the server means typing was not saved.
      let local: LocalBackup | null = null;
      try {
        local = JSON.parse(localStorage.getItem(storageKey) || "null");
      } catch {
        local = null;
      }
      if (local?.rows && data.editable) {
        const merged: Drafts = { ...server };
        for (const id of Object.keys(server)) if (local.rows[Number(id)]) merged[Number(id)] = local.rows[Number(id)];
        if (!sameDrafts(merged, server)) setBackup({ savedAt: local.savedAt, rows: merged });
        else localStorage.removeItem(storageKey);
      } else if (local) {
        localStorage.removeItem(storageKey);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [examId, classId, bookId, storageKey]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep a local copy of every unsaved keystroke (debounced).
  useEffect(() => {
    if (!editable || backup) return;
    const timer = window.setTimeout(() => {
      try {
        if (dirty) localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), rows } satisfies LocalBackup));
        else localStorage.removeItem(storageKey);
      } catch {
        // storage full/blocked: nothing else to do
      }
    }, 300);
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
    ({ currentLocation, nextLocation }) => dirty && busy === null && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    confirm({
      title: t.unsavedTitle,
      message: t.unsavedMessage,
      confirmText: t.leave_,
      danger: true,
      onConfirm: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
  }, [blocker, confirm, t]);

  // ---- validation / counters ----
  const errorOf = useCallback(
    (value: string, max: number): string | null => {
      const v = parseMark(value);
      if (v === null) return null;
      if (Number.isNaN(v)) return t.invalidNumber;
      if (v < 0) return t.negative;
      if (max > 0 && v > max) return t.overFull(n(max));
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, lang],
  );

  const rowTotal = (row: RowDraft): number | null => {
    if (!hasComponents) return parseMark(row.mark);
    const values = components.map((c, i) => parseMark(row.components[componentKey(c, i)] || ""));
    if (values.every((v) => v === null)) return null;
    return values.reduce<number>((sum, v) => sum + (v && !Number.isNaN(v) ? v : 0), 0);
  };
  const rowEntered = (row: RowDraft) => {
    if (row.isAbsent || row.isExempted) return true;
    if (!hasComponents) return parseMark(row.mark) !== null;
    return components.every((c, i) => parseMark(row.components[componentKey(c, i)] || "") !== null);
  };
  const rowHasError = (row: RowDraft) => {
    if (row.isAbsent || row.isExempted) return false;
    if (!hasComponents) return !!errorOf(row.mark, fullMark);
    return (
      components.some((c, i) => !!errorOf(row.components[componentKey(c, i)] || "", Number(c.fullMark))) ||
      (fullMark > 0 && (rowTotal(row) ?? 0) > fullMark)
    );
  };

  const students = useMemo(() => sheet?.students || [], [sheet]);
  const enteredCount = students.filter((s) => rows[s.studentId] && rowEntered(rows[s.studentId])).length;
  const errorCount = students.filter((s) => rows[s.studentId] && rowHasError(rows[s.studentId])).length;
  const visible = useMemo(() => {
    const q = toAsciiDigits(query.trim().toLowerCase());
    if (!q) return students;
    return students.filter((s) =>
      [s.nameBn, s.roll, s.registrationNo].some((v) => toAsciiDigits(String(v ?? "").toLowerCase()).includes(q)),
    );
  }, [students, query]);

  const update = (id: number, patch: Partial<RowDraft>) =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const focusNext = (index: number) => {
    const next = inputs.current.slice(index + 1).find((el) => el && !el.disabled);
    if (next) {
      next.focus();
      next.select();
    } else {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  };

  // ---- save / submit ----
  const payloadRows = () =>
    students.map((s) => {
      const row = rows[s.studentId];
      const skip = row.isAbsent || row.isExempted;
      const comps: Record<string, number | null> = {};
      components.forEach((c, i) => {
        const key = componentKey(c, i);
        comps[key] = skip ? null : parseMark(row.components[key] || "");
      });
      return {
        student_id: s.studentId,
        mark: skip ? null : rowTotal(row),
        is_absent: row.isAbsent,
        is_exempted: row.isExempted,
        note: row.note.trim() || null,
        ...(hasComponents ? { components: comps } : {}),
      };
    });

  const save = async (quiet = false) => {
    if (errorCount > 0) {
      setShowErrors(true);
      toast.push("error", t.fixErrors);
      return false;
    }
    const snapshot = rows;
    setBusy("save");
    try {
      await teacherPortalApi.post("/teacher-portal/marks/sheet", {
        exam_id: Number(examId),
        class_id: Number(classId),
        book_id: Number(bookId),
        rows: payloadRows(),
      });
      setBaseline(snapshot);
      setSheet((prev) =>
        prev && (!prev.submission || prev.submission.status === "NOT_STARTED" || prev.submission.status === "REJECTED")
          ? { ...prev, submission: { ...(prev.submission || {}), status: prev.submission?.status === "REJECTED" ? "REJECTED" : "DRAFT" } }
          : prev,
      );
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      if (!quiet) toast.push("success", t.draftSaved);
      return true;
    } catch (err: any) {
      // 409 MARKS_LOCKED: someone locked it meanwhile - reload as read-only.
      if (err?.response?.status === 409) void load();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const submit = () => {
    if (errorCount > 0) {
      setShowErrors(true);
      toast.push("error", t.fixErrors);
      return;
    }
    const missing = students.length - enteredCount;
    if (missing > 0) {
      setShowErrors(true);
      toast.push("error", t.submitIncomplete(n(missing)));
      return;
    }
    confirm({
      title: t.submitConfirmTitle,
      message: t.submitConfirmMessage,
      confirmText: t.submit,
      onConfirm: async () => {
        if (dirty || !sheet?.submission || sheet.submission.status === "NOT_STARTED") {
          const ok = await save(true);
          if (!ok) return;
        }
        setBusy("submit");
        try {
          await teacherPortalApi.post("/teacher-portal/marks/submit", {
            exam_id: Number(examId),
            class_id: Number(classId),
            book_id: Number(bookId),
          });
          toast.push("success", t.submitted);
          await load();
        } catch {
          // toasted by the interceptor
        } finally {
          setBusy(null);
        }
      },
    });
  };

  // ---- render ----
  if (loading && !sheet) return <LoadingBlock />;
  if (loadFailed && !sheet) return <LoadError onRetry={() => void load()} />;
  if (!sheet) return null;

  const status = sheet.submission?.status || "NOT_STARTED";
  let inputIndex = -1;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link to={`${base}/marks`} className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
            <ArrowLeft size={15} className="rtl:rotate-180" />
            {t.sheetBack}
          </Link>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{sheet.book?.name}</h1>
          <p className="text-sm text-slate-600">
            {sheet.exam?.name} · {sheet.class?.name}
            {sheet.class?.divisionName ? ` · ${sheet.class.divisionName}` : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <SubmissionChip status={status} />
            <span className="rounded-full bg-slate-100 px-2.5 py-1">
              {t.fullMark}: <strong>{n(fullMark)}</strong>
            </span>
            {sheet.passMark != null && (
              <span className="rounded-full bg-slate-100 px-2.5 py-1">
                {t.passMark}: <strong>{n(sheet.passMark)}</strong>
              </span>
            )}
            {hasComponents &&
              components.map((c, i) => (
                <span key={componentKey(c, i)} className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">
                  {c.name}: {n(c.fullMark)}
                </span>
              ))}
          </div>
        </div>
      </div>

      {/* Banners */}
      {status === "REJECTED" && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <MessageSquareWarning size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{t.returnedBanner}</p>
            {sheet.submission?.comment && (
              <p className="mt-1">
                {t.rejectComment}: {sheet.submission.comment}
              </p>
            )}
          </div>
        </div>
      )}
      {!editable && (
        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {status === "VERIFIED" ? (
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
          ) : (
            <Lock size={18} className="mt-0.5 shrink-0" />
          )}
          <p>
            {status === "SUBMITTED" ? t.readOnlySubmitted : status === "VERIFIED" ? t.readOnlyVerified : t.readOnly}
            {sheet.lockReason ? ` ${sheet.lockReason}` : ""}
          </p>
        </div>
      )}
      {backup && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <p className="flex items-center gap-2 font-semibold">
            <History size={17} />
            {t.restoreTitle}
          </p>
          <p className="mt-1">{t.restoreMessage(formatDateTime(backup.savedAt, lang, { dateStyle: "medium", timeStyle: "short" }))}</p>
          <div className="mt-3 flex gap-2">
            <Button
              className="px-3 py-1.5 text-sm"
              onClick={() => {
                setRows(backup.rows);
                setBackup(null);
                toast.push("success", t.restored);
              }}
            >
              {t.restore}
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
              {t.discard}
            </Button>
          </div>
        </div>
      )}
      {!online && editable && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm text-slate-700">
          <CloudOff size={17} />
          {t.offlineHint}
        </div>
      )}

      {/* Search */}
      {students.length > 8 && (
        <label className="relative block">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchStudent}
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pe-3 ps-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30"
          />
        </label>
      )}

      {/* Student rows */}
      {students.length === 0 ? (
        <EmptyState title={t.noStudents} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-white shadow-sm">
          {visible.map((s) => {
            const row = rows[s.studentId];
            if (!row) return null;
            const skip = row.isAbsent || row.isExempted;
            const singleError = !hasComponents && !skip ? errorOf(row.mark, fullMark) : null;
            const missing = showErrors && !rowEntered(row);
            const total = rowTotal(row);
            const totalOver = hasComponents && !skip && fullMark > 0 && (total ?? 0) > fullMark;
            return (
              <li
                key={s.studentId}
                className={`px-3 py-3 sm:px-4 ${rowHasError(row) ? "bg-rose-50/60" : missing ? "bg-amber-50/60" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-sm font-bold text-slate-700">
                    {s.roll != null ? n(s.roll) : "—"}
                  </span>
                  <span className="hidden h-10 w-10 shrink-0 overflow-hidden rounded-full bg-slate-100 text-slate-400 min-[380px]:grid min-[380px]:place-items-center">
                    {s.photo ? <img src={s.photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <UserRound size={20} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{s.nameBn}</p>
                    <p className="text-xs text-slate-500">
                      {t.regShort} {s.registrationNo != null ? n(s.registrationNo) : "—"}
                      {hasComponents && total !== null && !skip && (
                        <span className={`ms-2 font-semibold ${totalOver ? "text-rose-600" : "text-slate-700"}`}>
                          {t.total}: {n(total)}
                        </span>
                      )}
                      {row.isExempted && <span className="ms-2 text-indigo-600">{t.exempted}</span>}
                    </p>
                  </div>
                  {!hasComponents && (
                    <div className="w-[5.5rem] shrink-0">
                      {(() => {
                        inputIndex += 1;
                        const idx = inputIndex;
                        return (
                          <input
                            ref={(el) => {
                              inputs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="decimal"
                            enterKeyHint="next"
                            autoComplete="off"
                            aria-label={`${s.nameBn} — ${t.markPlaceholder}`}
                            aria-invalid={!!singleError}
                            placeholder={skip ? "—" : t.markPlaceholder}
                            disabled={!editable || skip}
                            value={skip ? "" : row.mark}
                            onChange={(e) => update(s.studentId, { mark: e.target.value })}
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                focusNext(idx);
                              }
                            }}
                            className={`teacher-marks-input h-11 w-full rounded-xl border px-2 text-center text-lg font-semibold tabular-nums outline-none transition disabled:bg-slate-100 disabled:text-slate-400 ${
                              singleError
                                ? "border-rose-500 text-rose-700 focus:ring-2 focus:ring-rose-400/40"
                                : missing
                                  ? "border-amber-400 focus:ring-2 focus:ring-amber-400/40"
                                  : "border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30"
                            }`}
                          />
                        );
                      })()}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!editable || row.isExempted}
                    aria-pressed={row.isAbsent}
                    onClick={() => update(s.studentId, { isAbsent: !row.isAbsent })}
                    className={`h-11 shrink-0 rounded-xl border px-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                      row.isAbsent
                        ? "border-rose-500 bg-rose-500 text-white"
                        : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span className="min-[420px]:hidden">{t.absentShort}</span>
                    <span className="hidden min-[420px]:inline">{t.absent}</span>
                  </button>
                </div>
                {singleError && <p className="mt-1 text-end text-xs font-medium text-rose-600">{singleError}</p>}

                {hasComponents && (
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {components.map((c, ci) => {
                      const key = componentKey(c, ci);
                      inputIndex += 1;
                      const idx = inputIndex;
                      const value = row.components[key] || "";
                      const err = !skip ? errorOf(value, Number(c.fullMark)) : null;
                      return (
                        <label key={key} className="block">
                          <span className="mb-0.5 block truncate text-xs text-slate-500">
                            {c.name} ({n(c.fullMark)})
                          </span>
                          <input
                            ref={(el) => {
                              inputs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="decimal"
                            enterKeyHint="next"
                            autoComplete="off"
                            aria-invalid={!!err}
                            disabled={!editable || skip}
                            value={skip ? "" : value}
                            placeholder={skip ? "—" : t.markPlaceholder}
                            onChange={(e) =>
                              update(s.studentId, { components: { ...row.components, [key]: e.target.value } })
                            }
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                focusNext(idx);
                              }
                            }}
                            className={`teacher-marks-input h-10 w-full rounded-lg border px-2 text-center font-semibold tabular-nums outline-none disabled:bg-slate-100 ${
                              err
                                ? "border-rose-500 text-rose-700"
                                : showErrors && !skip && parseMark(value) === null
                                  ? "border-amber-400"
                                  : "border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30"
                            }`}
                          />
                          {err && <span className="mt-0.5 block text-xs text-rose-600">{err}</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
                {totalOver && <p className="mt-1 text-xs font-medium text-rose-600">{t.overFull(n(fullMark))}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {/* Sticky action bar */}
      <div className="teacher-marks-bar teacher-no-print -mx-1 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">
              <span className="sm:hidden">{t.enteredShort(n(enteredCount), n(students.length))}</span>
              <span className="hidden sm:inline">{t.entered(n(enteredCount), n(students.length))}</span>
            </p>
            <p className={`flex items-center gap-1 text-xs ${errorCount ? "text-rose-600" : dirty ? "text-amber-700" : "text-emerald-700"}`}>
              {errorCount > 0 ? (
                <>
                  <AlertTriangle size={12} />
                  {t.fixErrors}
                </>
              ) : !editable ? (
                <>
                  <Lock size={12} />
                  {t.locked}
                </>
              ) : dirty ? (
                t.localBackup
              ) : (
                <>
                  <CheckCircle2 size={12} />
                  {t.allSaved}
                </>
              )}
            </p>
          </div>
          {editable && (
            <>
              <Button
                variant="secondary"
                disabled={busy !== null || !dirty}
                onClick={() => void save()}
                className="h-11 shrink-0 px-3 text-sm"
              >
                <Save size={16} className="me-1.5 inline" />
                {busy === "save" ? t.savingDraft : t.saveDraft}
              </Button>
              <Button disabled={busy !== null || students.length === 0} onClick={submit} className="h-11 shrink-0 px-4 text-sm">
                <Send size={16} className="me-1.5 inline" />
                {busy === "submit" ? t.submitting : t.submit}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
