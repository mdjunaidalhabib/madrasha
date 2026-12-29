import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, FolderOpen, GraduationCap, PenLine, RefreshCw } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { cachedGet, BULK_SMS_TIMEOUT_MS } from "../../services/api";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { ABSENT_MARK } from "@madrasha/shared-ui/src/utils/reportUtils";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";

import OverviewGrid from "../../components/ResultPanel/OverviewGrid";
import { isEntryComplete } from "../../components/ResultPanel/entryProgress";
import FullResultTable from "../../components/ResultPanel/FullResultTable";
import StudentMarksEditModal from "../../components/ResultPanel/StudentMarksEditModal";
import ResultStatsCards from "../../components/ResultPanel/ResultStatsCards";
import ResultCorrectionsPanel from "../../components/ResultPanel/ResultCorrectionsPanel";
import RecalculateResultsModal from "../../components/ResultPanel/RecalculateResultsModal";
import { correctionItemsForCell, type CorrectionItem } from "../../components/ResultPanel/correctionDiff";
import { RESULT_PERMISSIONS } from "../../components/ResultPanel/resultStatus";
import {
  useClassFailMark,
  useDivisionGradeScales,
} from "../../components/ResultPanel/useClassGrading";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { resultsText } from "./results.text";

interface Division {
  division_id: number;
  division_name_bn: string;
}
interface Exam {
  id: number;
  name: string;
}
interface ClassItem {
  class_id: number;
  class_name_bn: string;
  division_id: number;
}
interface StatusItem {
  class_id: number;
  division_id: number;
  exam_id: number;
  result_master_id: number | null;
  publish_status: string | null;
  total_students: number;
  entered_students: number;
  started_students?: number;
  total_subjects?: number;
  completed_subjects?: number;
}
interface SummaryMark {
  book_id: number;
  book_name: string;
  mark: number;
  is_absent?: boolean;
}
interface SummaryItem {
  result_master_id: number;
  student_id: number;
  registration_no: number;
  roll?: number | null;
  name_bn: string;
  total: number;
  average: number;
  general_grade?: string;
  madrasa_grade?: string;
  status: string;
  rank_no: number;
  place_no?: number | null;
  publish_status?: string;
  marks?: SummaryMark[];
}
interface Book {
  book_id: number;
  book_name?: string;
  full_marks?: number;
  is_miyari?: boolean;
  pass_mark?: number | null;
}
interface GradeItem {
  id: string | number;
  name: string;
  min_mark?: number;
  max_mark?: number;
}

const extractArray = (res: any) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  return [];
};

// The "Preview" page: a single screen shows every division's every class,
// crossed with every exam, as a status grid — no more picking a division /
// exam first just to see what's already entered. Clicking a card loads that
// class's detailed result below. Actual number entry lives on its own page
// (ResultEntryPage); this page only links out to it.
export default function ResultPreviewPage() {
  const t = useText(resultsText);
  const push = useToastStore((state) => state.push);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canVerifyResult =
    hasPermission(user, permissions, RESULT_PERMISSIONS.resultVerify) ||
    hasPermission(user, permissions, RESULT_PERMISSIONS.legacyFallback);
  const canApprove =
    hasPermission(user, permissions, RESULT_PERMISSIONS.resultApprove) ||
    hasPermission(user, permissions, RESULT_PERMISSIONS.legacyFallback);
  const canRequestCorrection =
    hasPermission(user, permissions, RESULT_PERMISSIONS.resultCorrect) ||
    hasPermission(user, permissions, RESULT_PERMISSIONS.legacyFallback);
  const canRecalculate =
    hasPermission(user, permissions, RESULT_PERMISSIONS.resultProcess) ||
    hasPermission(user, permissions, RESULT_PERMISSIONS.legacyFallback);
  // Same test the backend's hasFullResultAuthority applies (verify+approve,
  // or the exam-department head): such an actor may apply a correction on
  // the spot instead of waiting for a second approver.
  const canApplyCorrectionDirectly = canVerifyResult && canApprove;
  // ব্যাকএন্ডের /unpublish রুটের মতোই: result.publish অথবা legacy result.manage।
  const canUnpublish =
    hasPermission(user, permissions, RESULT_PERMISSIONS.resultPublish) ||
    hasPermission(user, permissions, RESULT_PERMISSIONS.legacyFallback);

  const examId = searchParams.get("examId") || "";
  const classId = searchParams.get("classId") || "";

  const [divisions, setDivisions] = useState<Division[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [summary, setSummary] = useState<SummaryItem[]>([]);
  const [summaryBooks, setSummaryBooks] = useState<Book[]>([]);
  const [resultMasterId, setResultMasterId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [applyingRoll, setApplyingRoll] = useState(false);
  const [canUndoRoll, setCanUndoRoll] = useState(false);
  const [correctionReloadKey, setCorrectionReloadKey] = useState(0);
  // null = closed; { masterId: null } = review every session; { masterId: n } = just that one.
  const [recalcTarget, setRecalcTarget] = useState<{ masterId: number | null } | null>(null);

  // Fail mark and grade scales are division-scoped: re-fetched whenever the
  // selected class changes (fail mark is null while loading).
  const failMark = useClassFailMark(classId);
  const selectedDivisionId =
    classes.find((c) => String(c.class_id) === classId)?.division_id ?? null;
  const { generalGrades, madrasaGrades } = useDivisionGradeScales<GradeItem>(
    classId,
    selectedDivisionId,
  );
  const [editingStudent, setEditingStudent] = useState<SummaryItem | null>(null);
  const [studentSaving, setStudentSaving] = useState(false);
  const progressTask = useProgressTask();

  const loadOverview = useCallback(async () => {
    try {
      setOverviewLoading(true);
      const res = await cachedGet("/results/overview");
      setDivisions(extractArray(res.data?.divisions));
      setExams(extractArray(res.data?.exams));
      setClasses(extractArray(res.data?.classes));
      setStatuses(extractArray(res.data?.statuses));
    } catch (err) {
      logger.error("Overview load error:", err);
      push("error", t.previewLoadFailed);
    } finally {
      setOverviewLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const loadSummary = async () => {
    if (!examId || !classId) return;

    try {
      setDetailLoading(true);

      const summaryRes = await cachedGet(
        `/results/summary?exam_id=${examId}&class_id=${classId}`,
      );
      const summaryData = extractArray(summaryRes.data);

      if (summaryData.length > 0) {
        const masterId = summaryData[0].result_master_id ?? null;
        setResultMasterId(masterId);

        const fullRes = await cachedGet(
          `/results/full-result?result_master_id=${masterId}`,
        );

        const fullStudents = extractArray(fullRes.data?.students);
        const fullBooks = extractArray(fullRes.data?.books);
        const publishStatus = summaryData[0]?.publish_status;

        setSummary(
          fullStudents.map((student: any) => ({ ...student, publish_status: publishStatus })),
        );
        setSummaryBooks(fullBooks);
        setCanUndoRoll(Boolean(summaryData[0]?.has_roll_snapshot));
      } else {
        setSummary([]);
        setSummaryBooks([]);
        setResultMasterId(null);
        setCanUndoRoll(false);
      }
    } catch (err) {
      logger.error("Load summary error:", err);
      setSummary([]);
      setSummaryBooks([]);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId, classId]);

  // Clicking a class in the overview grid normally opens its preview here.
  // But a class with no marks entered yet has nothing to preview — send the
  // teacher straight to Number Entry instead of a page that just shows empty.
  const handleSelectFromGrid = (selExamId: number, selClassId: number) => {
    const status = statuses.find((s) => s.exam_id === selExamId && s.class_id === selClassId);
    // শুধু সম্পূর্ণ এন্ট্রি (বা প্রকাশিত) হলে ফলাফল প্রিভিউ খোলে; এন্ট্রি হয়নি বা আংশিক
    // হলে সরাসরি নম্বর এন্ট্রি পেজে পাঠানো হয়, যাতে বাকি বিষয়ের নম্বর দেওয়া যায়।
    const isPublished = status?.publish_status === "PUBLISHED";
    const notEnteredYet = !status || (!isPublished && !isEntryComplete(status));

    if (notEnteredYet) {
      const params = new URLSearchParams({ examId: String(selExamId), classId: String(selClassId) });
      const cls = classes.find((c) => c.class_id === selClassId);
      if (cls) params.set("divisionId", String(cls.division_id));
      if (status?.result_master_id) params.set("resultMasterId", String(status.result_master_id));
      navigate(`/talimat/results/entry?${params.toString()}`);
      return;
    }

    setSearchParams({ examId: String(selExamId), classId: String(selClassId) });
  };

  const handleClearSelection = () => {
    setSearchParams({});
    setSummary([]);
    setSummaryBooks([]);
    setResultMasterId(null);
  };

  // "নাম্বার এন্ট্রি" always goes to the dedicated entry page. If a class is
  // already selected here, that class/exam comes along as a preset.
  const goToEntry = () => {
    const params = new URLSearchParams();
    if (examId) params.set("examId", examId);
    if (classId) {
      params.set("classId", classId);
      const cls = classes.find((c) => String(c.class_id) === classId);
      if (cls) params.set("divisionId", String(cls.division_id));
    }
    if (resultMasterId) params.set("resultMasterId", String(resultMasterId));
    navigate(`/talimat/results/entry${params.toString() ? `?${params.toString()}` : ""}`);
  };

  const handleEditStudent = (student_id: number) => {
    const found = summary.find((s) => s.student_id === student_id);
    if (!found) return;
    setEditingStudent(found);
  };

  const handleSaveStudentMarks = async (values: Record<number, number>) => {
    if (!editingStudent || !examId || !classId) return;

    const payload = Object.keys(values).map((bid) => {
      const raw = values[+bid];
      const isAbsent = raw === ABSENT_MARK;
      return {
        student_id: editingStudent.student_id,
        book_id: +bid,
        mark: isAbsent ? 0 : Number(raw),
        is_absent: isAbsent,
        exam_id: +examId,
        class_id: +classId,
      };
    });

    if (payload.length === 0) {
      return push("error", t.atLeastOneMark);
    }

    setStudentSaving(true);

    try {
      await progressTask.run(
        {
          title: t.progressStudentTitle,
          steps: [t.progressStepMarks, t.progressStepProcess, t.progressStepRefresh],
        },
        async ({ advance }) => {
          await api.post("/results/marks", { result_master_id: resultMasterId, data: payload });
          advance();
          await api.post("/results/process", {
            exam_id: +examId,
            class_id: +classId,
            result_master_id: resultMasterId,
          });
          advance();
          await loadSummary();
          await loadOverview();
          advance();
        },
      );

      setEditingStudent(null);
      push("success", t.marksUpdated);
    } catch (err: any) {
      logger.error("Save student marks error:", err);
      push("error", err?.response?.data?.message || t.saveFailed);
    } finally {
      setStudentSaving(false);
    }
  };

  // After PUBLISHED the backend rejects direct mark writes
  // (saveMarks / processResult) - the only way to change a mark is a
  // correction request, which is applied only once someone approves it in
  // ResultCorrectionsPanel. One request per changed field: an absent<->number
  // flip therefore becomes two requests (is_absent + mark), each decided on
  // its own, matching the backend's one-field-per-correction model.
  const handleSubmitCorrections = async (values: Record<number, number>, reason?: string) => {
    if (!editingStudent || !resultMasterId) return;
    if (!reason) return push("error", t.reasonRequired);

    const requests: CorrectionItem[] = [];

    for (const book of summaryBooks) {
      const original = editingStudent.marks?.find((m) => m.book_id === book.book_id);
      if (!original) continue; // no Mark row exists to correct for this subject

      const next = values[book.book_id];
      if (next === undefined) {
        return push("error", t.noEmptyMark);
      }

      requests.push(...correctionItemsForCell(editingStudent.student_id, book.book_id, original, next));
    }

    if (requests.length === 0) {
      return push("error", t.noMarksChanged);
    }

    setStudentSaving(true);

    try {
      // One all-or-nothing request for the whole report card. With
      // apply_now the server applies it immediately - but only if it
      // independently confirms full result authority; otherwise it is left
      // PENDING for a separate approver and `applied` comes back false.
      const res = await progressTask.run(
        { title: t.progCorrTitle, steps: [t.progCorrStepSubmit, t.progressStepRefresh] },
        async ({ advance }) => {
          const r = await api.post(`/results/${resultMasterId}/corrections/batch`, {
            items: requests,
            reason,
            apply_now: canApplyCorrectionDirectly,
          });
          advance();
          if (r.data?.applied) {
            await loadSummary();
            await loadOverview();
          }
          advance();
          return r;
        },
      );

      setEditingStudent(null);
      if (res.data?.applied) {
        push("success", t.correctionApplied);
      } else {
        push("success", t.correctionRequested);
      }
    } catch (err: any) {
      logger.error("Submit correction error:", err);
      push("error", err?.response?.data?.message || t.correctionFailed);
    } finally {
      setStudentSaving(false);
      setCorrectionReloadKey((k) => k + 1);
    }
  };

  const handlePublish = async () => {
    if (!resultMasterId) return push("error", t.noProcessedResult);

    try {
      setPublishing(true);
      await progressTask.run(
        { title: t.progPublishTitle, steps: [t.progPublishStep, t.progressStepRefresh] },
        async ({ advance }) => {
          await api.post("/results/publish", { result_master_id: resultMasterId }, { timeout: BULK_SMS_TIMEOUT_MS });
          advance();
          await loadSummary();
          await loadOverview();
          advance();
        },
      );
      push("success", t.resultPublished);
    } catch (err: any) {
      logger.error("Publish error:", err);
      push("error", err?.response?.data?.message || t.publishFailed);
    } finally {
      setPublishing(false);
    }
  };

  // প্রকাশিত ফলাফল অপ্রকাশিত করা: PUBLISHED -> PROCESSING। অভিভাবক পোর্টাল থেকে
  // সরে যায়, নম্বর/সামারি অক্ষত থাকে; "প্রকাশ করুন" চাপলেই আবার প্রকাশ হয়।
  const handleUnpublish = async () => {
    if (!resultMasterId) return push("error", t.noProcessedResult);

    try {
      setUnpublishing(true);
      await progressTask.run(
        { title: t.progUnpublishTitle, steps: [t.progUnpublishStep, t.progressStepRefresh] },
        async ({ advance }) => {
          await api.post(`/results/${resultMasterId}/unpublish`, {});
          advance();
          await loadSummary();
          await loadOverview();
          advance();
        },
      );
      push("success", t.resultUnpublished);
    } catch (err: any) {
      logger.error("Unpublish error:", err);
      push("error", err?.response?.data?.message || t.unpublishFailed);
    } finally {
      setUnpublishing(false);
    }
  };

  // Reassigns every roll in the class at once and can't be targeted back to
  // just one student, so this asks twice before running - the second,
  // sterner prompt is the actual point of no casual return; the first just
  // explains what's about to happen. A one-level undo (see
  // handleUndoRollByRank) still backs this up either way.
  const handleApplyRollByRank = () => {
    if (!resultMasterId) return push("error", t.noProcessedResult);

    useConfirmStore.getState().show({
      title: t.rollConfirmTitle,
      message: t.rollConfirmMessage,
      confirmText: t.proceed,
      onConfirm: () => {
        useConfirmStore.getState().show({
          title: t.finalConfirm,
          message: t.rollFinalMessage,
          confirmText: t.rollFinalConfirm,
          danger: true,
          onConfirm: async () => {
            try {
              setApplyingRoll(true);
              await progressTask.run(
                { title: t.progRollTitle, steps: [t.progRollStep, t.progressStepRefresh] },
                async ({ advance }) => {
                  await api.post("/results/apply-roll-by-rank", { result_master_id: resultMasterId });
                  advance();
                  await loadSummary();
                  await loadOverview();
                  advance();
                },
              );
              push("success", t.rollUpdated);
            } catch (err: any) {
              logger.error("Apply roll by rank error:", err);
              push("error", err?.response?.data?.message || t.rollUpdateFailed);
            } finally {
              setApplyingRoll(false);
            }
          },
        });
      },
    });
  };

  // One-level undo back to the roll numbers captured right before the last
  // applyRollByRank call (see previousRollSnapshot on ResultMaster) - not a
  // full history stack, just a way back from a merit-order apply nobody
  // meant to keep.
  const handleUndoRollByRank = () => {
    if (!resultMasterId) return;

    useConfirmStore.getState().show({
      title: t.undoRollTitle,
      message: t.undoRollMessage,
      confirmText: t.undoRollConfirm,
      onConfirm: async () => {
        try {
          setApplyingRoll(true);
          await progressTask.run(
            { title: t.progRollUndoTitle, steps: [t.progRollUndoStep, t.progressStepRefresh] },
            async ({ advance }) => {
              await api.post("/results/undo-roll-by-rank", { result_master_id: resultMasterId });
              advance();
              await loadSummary();
              await loadOverview();
              advance();
            },
          );
          push("success", t.rollRestored);
        } catch (err: any) {
          logger.error("Undo roll by rank error:", err);
          push("error", err?.response?.data?.message || t.restoreFailed);
        } finally {
          setApplyingRoll(false);
        }
      },
    });
  };

  const currentPublishStatus = summary[0]?.publish_status;
  const isPublished = currentPublishStatus === "PUBLISHED";

  const selectedClassName = classes.find((c) => String(c.class_id) === classId)?.class_name_bn;
  const selectedExamName = exams.find((e) => String(e.id) === examId)?.name;
  const selectedDivisionName = divisions.find((d) => d.division_id === selectedDivisionId)?.division_name_bn;
  const inDetail = Boolean(examId && classId);

  return (
    <div className="min-h-screen space-y-5 bg-slate-50 p-3 sm:p-6 dark:bg-slate-950">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full bg-indigo-500/10 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            {inDetail ? (
              <button
                type="button"
                onClick={handleClearSelection}
                aria-label={t.back}
                title={t.back}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40"
              >
                <ArrowLeft size={20} className="rtl:rotate-180" />
              </button>
            ) : (
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
                <GraduationCap size={24} />
              </span>
            )}
            <div className="min-w-0">
              {inDetail ? (
                <>
                  <nav className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <button type="button" onClick={handleClearSelection} className="hover:text-indigo-600 hover:underline dark:hover:text-indigo-400">
                      {t.previewTitle}
                    </button>
                    <ChevronRight size={13} className="rtl:rotate-180" />
                    <span>{selectedExamName}</span>
                  </nav>
                  <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
                    {selectedClassName}
                    {selectedDivisionName && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <FolderOpen size={12} />
                        {selectedDivisionName}
                      </span>
                    )}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">{t.detailSubtitle}</p>
                </>
              ) : (
                <>
                  <h1 className="text-lg font-bold text-slate-900 sm:text-2xl dark:text-slate-100">{t.previewTitle}</h1>
                  <p className="mt-0.5 max-w-2xl text-xs text-slate-500 sm:text-sm dark:text-slate-400">{t.previewSubtitle}</p>
                </>
              )}
            </div>
          </div>

          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {canRecalculate && (
              <button
                type="button"
                onClick={() => setRecalcTarget({ masterId: null })}
                title={t.recalcTitle}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700 sm:flex-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-800 dark:hover:bg-teal-950/40 dark:hover:text-teal-400"
              >
                <RefreshCw size={16} />
                {t.recalcAll}
              </button>
            )}
            <button
              type="button"
              onClick={goToEntry}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/30 transition hover:bg-indigo-700 sm:flex-none"
            >
              <PenLine size={16} />
              {t.marksEntry}
            </button>
          </div>
        </div>
      </header>

      {inDetail ? (
        <>
          {summary.length > 0 && (
            <ResultStatsCards
              statuses={summary.map((s) => s.status)}
              generalGrades={generalGrades}
              madrasaGrades={madrasaGrades}
            />
          )}

          <FullResultTable
            summary={summary}
            books={summaryBooks}
            failMark={failMark}
            loading={detailLoading}
            onEdit={goToEntry}
            onEditStudent={isPublished && !canRequestCorrection ? undefined : handleEditStudent}
            onPublish={handlePublish}
            publishing={publishing}
            onUnpublish={canUnpublish ? handleUnpublish : undefined}
            unpublishing={unpublishing}
            onApplyRollByRank={handleApplyRollByRank}
            applyingRoll={applyingRoll}
            canUndoRoll={canUndoRoll}
            onUndoRollByRank={handleUndoRollByRank}
            onRecalculate={canRecalculate && resultMasterId ? () => setRecalcTarget({ masterId: resultMasterId }) : undefined}
          />

          {isPublished && resultMasterId && (
            <ResultCorrectionsPanel
              resultMasterId={resultMasterId}
              students={summary}
              books={summaryBooks}
              canDecide={canApprove}
              reloadKey={correctionReloadKey}
              onApplied={async () => {
                await loadSummary();
                await loadOverview();
              }}
            />
          )}
        </>
      ) : (
        <OverviewGrid
          divisions={divisions}
          exams={exams}
          classes={classes}
          statuses={statuses}
          loading={overviewLoading}
          onSelect={handleSelectFromGrid}
        />
      )}

      {editingStudent && (
        <StudentMarksEditModal
          student={editingStudent}
          books={summaryBooks}
          failMark={failMark}
          saving={studentSaving}
          correctionMode={isPublished}
          directApply={isPublished && canApplyCorrectionDirectly}
          onClose={() => setEditingStudent(null)}
          onSave={isPublished ? handleSubmitCorrections : handleSaveStudentMarks}
        />
      )}

      <RecalculateResultsModal
        open={recalcTarget !== null}
        resultMasterId={recalcTarget?.masterId ?? null}
        onClose={() => setRecalcTarget(null)}
        onApplied={async () => {
          await loadSummary();
          await loadOverview();
        }}
      />

      <ProgressOverlay {...progressTask.overlayProps} />
    </div>
  );
}
