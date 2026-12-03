import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  FileText,
  FolderOpen,
  Layers,
  PenLine,
  Send,
  Users,
} from "lucide-react";
import { examCoversDivision } from "../ExamPanel/examDivisionScope";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { resultPanelText } from "./resultPanel.text";
import { getEntryProgress, isEntryComplete, isEntryStarted } from "./entryProgress";

interface Division {
  division_id: number;
  division_name_bn: string;
}

interface Exam {
  id: number;
  name: string;
  division_ids?: number[];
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
  /** অন্তত একটি বিষয়ের নম্বর এন্ট্রি হয়েছে এমন শিক্ষার্থী (আংশিক এন্ট্রি ধরার জন্য)। */
  started_students?: number;
  /** ক্লাসের সক্রিয় বিষয় সংখ্যা। */
  total_subjects?: number;
  /** যে বিষয়ে ক্লাসের সব শিক্ষার্থীর নম্বর এন্ট্রি হয়েছে। */
  completed_subjects?: number;
}

interface Props {
  divisions: Division[];
  exams: Exam[];
  classes: ClassItem[];
  statuses: StatusItem[];
  loading?: boolean;
  onSelect: (examId: number, classId: number) => void;
}

type StateKey = "published" | "complete" | "partial" | "notEntered";
const STATE_ORDER: StateKey[] = ["published", "complete", "partial", "notEntered"];

// One visual token set per entry state: tile accent, pill, progress bar, KPI icon.
const STATE_STYLE: Record<
  StateKey,
  { accent: string; pill: string; dot: string; bar: string; icon: typeof Send; iconBox: string }
> = {
  published: {
    accent: "before:bg-emerald-500",
    pill: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-900",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
    icon: Send,
    iconBox: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400",
  },
  complete: {
    accent: "before:bg-blue-500",
    pill: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:ring-blue-900",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
    icon: CheckCircle2,
    iconBox: "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400",
  },
  partial: {
    accent: "before:bg-amber-400",
    pill: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:ring-amber-900",
    dot: "bg-amber-400",
    bar: "bg-amber-400",
    icon: PenLine,
    iconBox: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400",
  },
  notEntered: {
    accent: "before:bg-slate-300 dark:before:bg-slate-600",
    pill: "bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700",
    dot: "bg-slate-400",
    bar: "bg-slate-300",
    icon: CircleDashed,
    iconBox: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  },
};

const getState = (s: StatusItem | undefined): StateKey => {
  if (!s) return "notEntered";
  if (s.publish_status === "PUBLISHED") return "published";
  // "সম্পন্ন" শুধু তখনই, যখন প্রতিটি বিষয়ে সব শিক্ষার্থীর নম্বর এন্ট্রি হয়েছে।
  if (isEntryComplete(s)) return "complete";
  if (isEntryStarted(s)) return "partial";
  return "notEntered";
};

const percent = (done: number, total: number) =>
  total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

export default function OverviewGrid({
  divisions,
  exams,
  classes,
  statuses,
  loading = false,
  onSelect,
}: Props) {
  const lang = useLang();
  const t = useText(resultPanelText).overview;
  const num = (v: number | string) => localizeDigits(v, lang);
  const [examFilter, setExamFilter] = useState<number | "all">("all");
  const [stateFilter, setStateFilter] = useState<StateKey | "all">("all");

  // Every (exam, division, class) cell once, with its derived state — drives
  // the KPI strip, the per-exam progress and the tiles from a single pass.
  const cells = useMemo(() => {
    const statusMap = new Map<string, StatusItem>();
    statuses.forEach((s) => statusMap.set(`${s.exam_id}-${s.class_id}`, s));
    return exams.flatMap((exam) =>
      divisions
        .filter((div) => examCoversDivision(exam, div.division_id))
        .flatMap((div) =>
          classes
            .filter((c) => c.division_id === div.division_id)
            .map((c) => {
              const status = statusMap.get(`${exam.id}-${c.class_id}`);
              return { exam, div, cls: c, status, state: getState(status) };
            }),
        ),
    );
  }, [exams, divisions, classes, statuses]);

  if (loading) {
    return <SkeletonList items={6} />;
  }

  if (exams.length === 0 || divisions.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
          <FileText size={22} />
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t.empty}</p>
      </div>
    );
  }

  const scopedByExam = examFilter === "all" ? cells : cells.filter((c) => c.exam.id === examFilter);
  const counts = STATE_ORDER.reduce(
    (acc, key) => ({ ...acc, [key]: scopedByExam.filter((c) => c.state === key).length }),
    {} as Record<StateKey, number>,
  );
  const visible = stateFilter === "all" ? scopedByExam : scopedByExam.filter((c) => c.state === stateFilter);
  const visibleExams = exams.filter((e) => visible.some((c) => c.exam.id === e.id));

  const stateLabel = (key: StateKey) => (key === "partial" ? t.partialShort : t[key]);

  return (
    <div className="space-y-5">
      {/* KPI strip — doubles as the status filter */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => setStateFilter("all")}
          aria-pressed={stateFilter === "all"}
          className={`col-span-2 flex items-center gap-3 rounded-2xl border bg-white p-4 text-start shadow-sm transition hover:shadow-md lg:col-span-1 dark:bg-slate-900 ${
            stateFilter === "all"
              ? "border-indigo-400 ring-2 ring-indigo-100 dark:border-indigo-600 dark:ring-indigo-950"
              : "border-slate-200 dark:border-slate-800"
          }`}
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
            <Layers size={20} />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">{t.totalClasses}</span>
            <span className="block text-2xl font-bold leading-tight text-slate-800 dark:text-slate-100">
              {num(scopedByExam.length)}
            </span>
          </span>
        </button>
        {STATE_ORDER.map((key) => {
          const st = STATE_STYLE[key];
          const Icon = st.icon;
          const active = stateFilter === key;
          return (
            <button
              type="button"
              key={key}
              onClick={() => setStateFilter(active ? "all" : key)}
              aria-pressed={active}
              className={`flex items-center gap-3 rounded-2xl border bg-white p-4 text-start shadow-sm transition hover:shadow-md dark:bg-slate-900 ${
                active
                  ? "border-indigo-400 ring-2 ring-indigo-100 dark:border-indigo-600 dark:ring-indigo-950"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${st.iconBox}`}>
                <Icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                  {stateLabel(key)}
                </span>
                <span className="block text-2xl font-bold leading-tight text-slate-800 dark:text-slate-100">
                  {num(counts[key])}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Exam tabs */}
      {exams.length > 1 && (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="inline-flex min-w-full gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm sm:min-w-0 dark:border-slate-800 dark:bg-slate-900">
            {[{ id: "all" as const, name: t.allExams }, ...exams].map((e) => {
              const active = examFilter === e.id;
              return (
                <button
                  type="button"
                  key={e.id}
                  onClick={() => setExamFilter(e.id)}
                  aria-pressed={active}
                  className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  {e.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {visibleExams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.noMatch}</p>
          <button
            type="button"
            onClick={() => {
              setStateFilter("all");
              setExamFilter("all");
            }}
            className="mt-3 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t.clearFilter}
          </button>
        </div>
      ) : (
        visibleExams.map((exam) => {
          const examAll = cells.filter((c) => c.exam.id === exam.id);
          const examVisible = visible.filter((c) => c.exam.id === exam.id);
          const publishedCount = examAll.filter((c) => c.state === "published").length;
          const examDivisions = divisions.filter((d) => examVisible.some((c) => c.div.division_id === d.division_id));
          // Stacked bar: share of each state across the exam's classes.
          const segments = STATE_ORDER.map((key) => ({
            key,
            pct: percent(examAll.filter((c) => c.state === key).length, examAll.length),
          })).filter((s) => s.pct > 0);

          return (
            <section
              key={exam.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 to-transparent px-5 py-4 dark:border-slate-800 dark:from-indigo-950/30">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
                    <ClipboardCheck size={19} />
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-slate-800 sm:text-lg dark:text-slate-100">{exam.name}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.publishedOf(num(publishedCount), num(examAll.length))}
                    </p>
                  </div>
                </div>
                <div className="w-full sm:w-56">
                  <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    {segments.map((s) => (
                      <span
                        key={s.key}
                        className={STATE_STYLE[s.key].bar}
                        style={{ width: `${s.pct}%` }}
                        title={`${stateLabel(s.key)}: ${num(s.pct)}%`}
                      />
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {STATE_ORDER.map((key) => {
                      const n = examAll.filter((c) => c.state === key).length;
                      if (!n) return null;
                      return (
                        <span key={key} className="inline-flex items-center gap-1">
                          <span className={`h-1.5 w-1.5 rounded-full ${STATE_STYLE[key].dot}`} />
                          {stateLabel(key)} {num(n)}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </header>

              <div className="space-y-5 p-5">
                {examDivisions.map((div) => {
                  const divCells = examVisible.filter((c) => c.div.division_id === div.division_id);
                  return (
                    <div key={div.division_id}>
                      <div className="mb-2.5 flex items-center gap-2">
                        <FolderOpen size={15} className="text-slate-400" />
                        <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                          {div.division_name_bn}
                        </h3>
                        <span className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
                        <span className="text-[11px] font-medium text-slate-400">{num(divCells.length)}</span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                        {divCells.map(({ cls, status, state }) => {
                          const st = STATE_STYLE[state];
                          const progress = status ? getEntryProgress(status) : null;
                          const pct =
                            state === "published" || state === "complete"
                              ? 100
                              : progress
                                ? percent(progress.done, progress.total)
                                : 0;
                          const opensPreview = state === "published" || state === "complete";
                          const label =
                            state === "partial" && progress
                              ? progress.unit === "subject"
                                ? t.partial(num(progress.done), num(progress.total))
                                : t.partialStudents(num(progress.done), num(progress.total))
                              : t[state === "partial" ? "partialShort" : state];

                          return (
                            <button
                              type="button"
                              key={cls.class_id}
                              onClick={() => onSelect(exam.id, cls.class_id)}
                              className={`group relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 ps-4 text-start transition before:absolute before:inset-y-0 before:start-0 before:w-1 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 ${st.accent}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold leading-snug text-slate-800 dark:text-slate-100">
                                  {cls.class_name_bn}
                                </span>
                                {status && status.total_students > 0 && (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                                    <Users size={12} />
                                    {num(status.total_students)}
                                  </span>
                                )}
                              </div>

                              <span
                                className={`mt-2.5 inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${st.pill}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                                {label}
                              </span>

                              <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${pct}%` }} />
                              </div>

                              <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 transition group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                                {opensPreview ? t.openPreview : t.goEntry}
                                <ArrowRight
                                  size={12}
                                  className="transition group-hover:translate-x-0.5 rtl:rotate-180"
                                />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
