import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronRight, FileText, Lock, MessageSquareWarning, Paperclip } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import Badge from "@madrasha/shared-ui/src/components/ui/Badge";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import type { QpTask } from "./teacherDutyQp.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { DeadlineCountdown, QpStatusChip } from "./TeacherDutyQpUi";
import { formatDeadline } from "./teacherDutyQpHooks";

type Filter = "all" | "pending" | "done";
const isDone = (task: QpTask) => task.status === "SUBMITTED" || task.status === "APPROVED";

export default function TeacherQuestionPapersPage() {
  const t = useText(teacherDutyQpText).qp;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const { data, loading, error, reload } = useTeacherQuery<QpTask[]>("/teacher-portal/question-papers/tasks", undefined, true);
  const [filter, setFilter] = useState<Filter>("all");
  const tasks = useMemo(() => data || [], [data]);
  const counts = { all: tasks.length, pending: tasks.filter((x) => !isDone(x)).length, done: tasks.filter(isDone).length };

  // exam -> class -> books, keeping the backend's order.
  const groups = useMemo(() => {
    const visible = tasks.filter((x) => filter === "all" || (filter === "done" ? isDone(x) : !isDone(x)));
    const exams = new Map<
      number,
      { name: string; deadline: string | null; classes: Map<number, { name: string; division?: string | null; books: QpTask[] }> }
    >();
    for (const task of visible) {
      const exam = exams.get(task.examId) || { name: task.examName, deadline: task.deadline, classes: new Map() };
      const cls = exam.classes.get(task.classId) || { name: task.className, division: task.divisionName, books: [] };
      cls.books.push(task);
      exam.classes.set(task.classId, cls);
      exams.set(task.examId, exam);
    }
    return [...exams.entries()];
  }, [tasks, filter]);

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} subtitle={t.subtitle} />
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
        <EmptyState title={t.empty} hint={t.emptyHint} />
      ) : (
        groups.map(([examId, exam]) => (
          <section key={examId} className="space-y-4">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <FileText size={19} className="text-emerald-600" />
                {exam.name}
              </h2>
              <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <CalendarClock size={15} className="text-slate-400" />
                {exam.deadline ? (
                  <>
                    {t.deadline}: <strong className="font-semibold text-slate-800">{formatDeadline(exam.deadline, lang)}</strong>
                  </>
                ) : (
                  t.noDeadline
                )}
              </p>
            </div>
            {[...exam.classes.entries()].map(([classId, cls]) => (
              <div key={classId} className="rounded-2xl border bg-white shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                  <h3 className="font-semibold text-slate-800">{cls.name}</h3>
                  {cls.division && <span className="text-xs text-slate-500">{cls.division}</span>}
                </div>
                <ul className="divide-y">
                  {cls.books.map((task) => {
                    const done = isDone(task);
                    return (
                      <li key={task.bookId}>
                        <Link
                          to={`${base}/question-papers/${task.examId}/${task.classId}/${task.bookId}`}
                          className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{task.bookName}</span>
                              <QpStatusChip status={task.status} />
                              <DeadlineCountdown deadline={task.deadline} done={done} />
                              {task.overdue && done && <Badge tone="red">{t.late}</Badge>}
                              {!task.editable && (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                                  <Lock size={12} />
                                </span>
                              )}
                            </div>
                            {task.fileCount > 0 && (
                              <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                                <Paperclip size={12} />
                                {t.files(n(task.fileCount))}
                              </p>
                            )}
                            {task.status === "RETURNED" && task.reviewComment && (
                              <p className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
                                <MessageSquareWarning size={14} className="mt-0.5 shrink-0" />
                                <span>
                                  {t.reviewComment}: {task.reviewComment}
                                </span>
                              </p>
                            )}
                          </div>
                          <span
                            className={`hidden shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold sm:inline ${
                              task.editable ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {task.editable ? t.upload : t.open}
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
