import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ClipboardPen, Lock, MessageSquareWarning } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import type { MarksTask } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock, SubmissionChip } from "./TeacherUi";

type Filter = "all" | "pending" | "done";
const isDone = (task: MarksTask) => task.submissionStatus === "SUBMITTED" || task.submissionStatus === "VERIFIED";

export default function TeacherMarksTasksPage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const { data, loading, error, reload } = useTeacherQuery<MarksTask[]>("/teacher-portal/marks/tasks", undefined, true);
  const [filter, setFilter] = useState<Filter>("all");
  const tasks = useMemo(() => data || [], [data]);
  const counts = { all: tasks.length, pending: tasks.filter((x) => !isDone(x)).length, done: tasks.filter(isDone).length };

  // exam -> class -> books, keeping the backend's order.
  const groups = useMemo(() => {
    const visible = tasks.filter((x) => filter === "all" || (filter === "done" ? isDone(x) : !isDone(x)));
    const exams = new Map<number, { name: string; classes: Map<number, { name: string; division?: string | null; books: MarksTask[] }> }>();
    for (const task of visible) {
      const exam = exams.get(task.examId) || { name: task.examName, classes: new Map() };
      const cls = exam.classes.get(task.classId) || { name: task.className, division: task.divisionName, books: [] };
      cls.books.push(task);
      exam.classes.set(task.classId, cls);
      exams.set(task.examId, exam);
    }
    return [...exams.entries()];
  }, [tasks, filter]);

  const actionLabel = (task: MarksTask) =>
    !task.editable
      ? t.viewMarks
      : task.submissionStatus === "REJECTED"
        ? t.fixMarks
        : task.submissionStatus === "DRAFT"
          ? t.continueEntry
          : t.enterMarks;

  return (
    <div className="space-y-6">
      <PageHeader title={t.marks} subtitle={t.marksSubtitle} />
      {error && <LoadError onRetry={() => void reload()} />}
      {tasks.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
          {(["all", "pending", "done"] as const).map((key) => (
            <button
              key={key}
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition ${
                filter === key
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {key === "all" ? t.filterAll : key === "pending" ? t.filterPending : t.filterDone} ({n(counts[key])})
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <LoadingBlock />
      ) : !error && tasks.length === 0 ? (
        <EmptyState title={t.noTasks} hint={t.noTasksHint} />
      ) : (
        groups.map(([examId, exam]) => (
          <section key={examId} className="space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ClipboardPen size={19} className="text-emerald-600" />
              {exam.name}
            </h2>
            {[...exam.classes.entries()].map(([classId, cls]) => (
              <div key={classId} className="rounded-2xl border bg-white shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                  <h3 className="font-semibold text-slate-800">{cls.name}</h3>
                  {cls.division && <span className="text-xs text-slate-500">{cls.division}</span>}
                </div>
                <ul className="divide-y">
                  {cls.books.map((task) => {
                    const pct = task.studentCount > 0 ? Math.round((task.enteredCount / task.studentCount) * 100) : 0;
                    return (
                      <li key={task.bookId}>
                        <Link
                          to={`${base}/marks/${task.examId}/${task.classId}/${task.bookId}`}
                          className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{task.bookName}</span>
                              <SubmissionChip status={task.submissionStatus} />
                              {!task.editable && (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                                  <Lock size={12} />
                                  {t.locked}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-500">
                              <span>
                                {t.fullMark}: {n(task.fullMark)}
                              </span>
                              <span>{t.progress(n(task.enteredCount), n(task.studentCount))}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-amber-400"}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            {task.submissionStatus === "REJECTED" && task.rejectComment && (
                              <p className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
                                <MessageSquareWarning size={14} className="mt-0.5 shrink-0" />
                                <span>
                                  {t.rejectComment}: {task.rejectComment}
                                </span>
                              </p>
                            )}
                            {!task.editable && task.lockReason && <p className="text-xs text-slate-500">{task.lockReason}</p>}
                          </div>
                          <span
                            className={`hidden shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold sm:inline ${
                              task.editable ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {actionLabel(task)}
                          </span>
                          <ChevronRight size={18} className="shrink-0 text-slate-400 sm:hidden rtl:rotate-180" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
