import { useReportText } from "../useReportText";
import { useEffect, useState, type CSSProperties } from "react";
import type { ReportColumn } from "../../../features/reports/types";
import { cachedGet } from "../../../services/api";
import { pickGradeScale, type ScaleGrade } from "../../ResultPanel/useClassGrading";
import { withoutFailGrades } from "../../ExamPanel/failGrade";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { printCell, printMeritRank, printValue } from "../printFormat";
import { useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import { reportText, type ReportText } from "../report.text";
import { getSubjectResult } from "@madrasha/shared-ui/src/utils/subjectResult";
import SignatureImage from "../SignatureImage";

type GradeItem = {
  id: string | number;
  name: string;
  minMark?: number;
  maxMark?: number;
  min_mark?: number;
  max_mark?: number;
};

const getGradeRange = (grade: GradeItem) => ({
  min: grade.minMark ?? grade.min_mark,
  max: grade.maxMark ?? grade.max_mark });

const sortByMinDesc = (grades: GradeItem[]) =>
  [...grades].sort((a, b) => Number(getGradeRange(b).min ?? 0) - Number(getGradeRange(a).min ?? 0));

const pickScale = (rows: any[], divisionId: number | null) =>
  pickGradeScale(rows as ScaleGrade[], divisionId) as GradeItem[];

const extractGradeArray = (res: any) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  return [];
};

// Every column a user can pick from the "কলাম" menu, in the order they start
// out in - the default-visible subset is buildAcademicResultColumns below.
// eslint-disable-next-line react-refresh/only-export-components
// Headers come from the given dictionary (print or UI language) - see report.text.ts.
export const buildAcademicResultColumnOptions = (t: Pick<ReportText, "col">): ReportColumn[] => [
  { header: t.col.rollNo, key: "roll", className: "min-w-24 text-center" },
  { header: t.col.regNo, key: "registration_no", className: "min-w-28 text-center" },
  { header: t.col.studentName, key: "student_name", className: "min-w-48" },
  { header: t.col.fatherName, key: "father_name", className: "min-w-40" },
  { header: t.col.class, key: "class_name", className: "min-w-24 text-center" },
  { header: t.col.division, key: "division_name", className: "min-w-24 text-center" },
  { header: t.col.session, key: "academic_year", className: "min-w-24 text-center" },
  { header: t.col.total, key: "total", className: "min-w-20 text-center" },
  { header: t.col.average, key: "average", className: "min-w-20 text-center" },
  { header: t.col.grade, key: "madrasa_grade", className: "min-w-28 text-center" },
  { header: t.col.status, key: "status", className: "min-w-24 text-center" },
  // Zero-width space between মেধা and ক্রম gives the browser a clean wrap
  // point (matching রোল/নম্বর's natural space-driven wrap) instead of
  // letting overflow-wrap: anywhere pick an arbitrary mid-syllable break
  // when the column is too narrow for one line.
  // মেধাস্থান (tie-aware: equal marks share a place) is what prints by default;
  // মেধাক্রম (unique running number) stays available from the "কলাম" menu.
  { header: t.col.placeWrap, key: "place_no", className: "min-w-24 text-center" },
  { header: t.col.rankWrap, key: "rank_no", className: "min-w-24 text-center" },
];

const DEFAULT_RESULT_COLUMN_KEYS = new Set([
  "roll",
  "student_name",
  "total",
  "average",
  "madrasa_grade",
  "place_no",
]);

// What the report shows until the user changes it from the "কলাম" menu.
// eslint-disable-next-line react-refresh/only-export-components
export const buildAcademicResultColumns = (t: Pick<ReportText, "col">): ReportColumn[] =>
  buildAcademicResultColumnOptions(t).filter((column) => DEFAULT_RESULT_COLUMN_KEYS.has(column.key));

type ResultStats = { total: number; pass: number; fail: number; absent: number };

type AcademicResultPrintProps = {
  rows: Record<string, any>[];
  selectedDivisionName?: string;
  /** Single selected division (null = all divisions) - picks that division's grade scale for the legend. */
  selectedDivisionId?: number | null;
  selectedClassName?: string;
  startIndex?: number;
  columns?: ReportColumn[];
  isFirstPage?: boolean;
  isLastPage?: boolean;
  /**
   * When true, the column heading rows (serial numbers + subject names) are
   * repeated at the top of every continuation page instead of appearing only
   * on the first one. Off by default so existing printouts are unchanged.
   */
  repeatHeader?: boolean;
  /**
   * Every row of the class this page belongs to. The subject columns are built
   * from these (not just this page's slice) so each page of a class shows the
   * same subjects in the same order, even when a page carries only a few
   * students. Falls back to `rows` when omitted.
   */
  subjectSourceRows?: Record<string, any>[];
  resultStats?: ResultStats;
};

type SubjectMark = {
  book_id?: number | string;
  subject_name?: string;
  is_miyari?: boolean;
  full_marks?: number | string;
  pass_mark?: number | string | null;
  mark?: number | string | null;
  is_absent?: boolean;
};

type PrintableColumn = ReportColumn & {
  subjectKey?: string;
};

const formatAverage = (row: Record<string, any>) => {
  const value = row?.average;
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  return Number.isFinite(num) ? toBanglaDigits(num.toFixed(2)) : printValue(value);
};

const rawValue = (row: Record<string, any>, keys: string[]) => {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== null && value !== undefined && value !== "") return printValue(value, key);
  }
  return "";
};

const getSubjects = (row: Record<string, any>): SubjectMark[] => {
  const value = row?.subjects;

  if (Array.isArray(value)) return value;

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
};

const getSubjectKey = (subject: SubjectMark, index: number) =>
  String(subject.book_id ?? subject.subject_name ?? index);

// Per-subject mark columns are slotted in right before মোট; if the user has
// hidden that, before the next result column (গড়/গ্রেড/স্ট্যাটাস/মেধাক্রম),
// and after everything else if none of those are shown either. Shared with
// ReportShell's Excel export so both place them identically.
const RESULT_SUMMARY_COLUMN_KEYS = new Set([
  "total",
  "average",
  "general_grade",
  "madrasa_grade",
  "status",
  "place_no",
  "rank_no",
]);

// eslint-disable-next-line react-refresh/only-export-components
export const withSubjectColumns = <T extends ReportColumn>(columns: T[], subjectColumns: T[]): T[] => {
  const totalIndex = columns.findIndex((column) => column.key === "total");
  const anchorIndex =
    totalIndex >= 0
      ? totalIndex
      : columns.findIndex((column) => RESULT_SUMMARY_COLUMN_KEYS.has(column.key));

  return anchorIndex >= 0
    ? [...columns.slice(0, anchorIndex), ...subjectColumns, ...columns.slice(anchorIndex)]
    : [...columns, ...subjectColumns];
};

const COLUMN_WEIGHTS: Record<string, number> = {
  roll: 0.9,
  registration_no: 1.35,
  student_name: 2.1,
  father_name: 1.9,
  class_name: 1.05,
  division_name: 1.2,
  academic_year: 1.2,
  total: 1.05,
  average: 1.12,
  madrasa_grade: 1.55,
  status: 1.05,
  rank_no: 1.35,
  place_no: 1.35 };

const LONG_GRADE_WEIGHT = 1.85;

const NUMERIC_COLUMN_KEYS = new Set(["roll", "registration_no", "total", "average", "rank_no", "place_no"]);

const getColumnWeight = (column: PrintableColumn) =>
  column.subjectKey ? 0.66 : COLUMN_WEIGHTS[column.key] || 1;

const isNumericColumn = (column: PrintableColumn) =>
  Boolean(column.subjectKey) || NUMERIC_COLUMN_KEYS.has(column.key);

const formatPercent = (count: number, total: number) =>
  total > 0 ? toBanglaDigits(((count / total) * 100).toFixed(1)) : toBanglaDigits("0");

const AcademicResultPrint = ({
  rows,
  selectedDivisionName = "",
  selectedDivisionId = null,
  selectedClassName = "",
  columns = [],
  isFirstPage = true,
  isLastPage = true,
  repeatHeader = false,
  subjectSourceRows,
  resultStats }: AcademicResultPrintProps) => {
  const [madrasaGrades, setMadrasaGrades] = useState<GradeItem[]>([]);
  const t = useReportText();
  const isMadrasa = useIsMadrasa();

  const configuredColumns = columns.length ? columns : buildAcademicResultColumns(t);
  const firstRow = rows[0] || {};
  const divisionName =
    selectedDivisionName ||
    rawValue(firstRow, ["division_name", "division_name_bn"]) ||
    t.allDivisions;

  // Grade scales are per-division (a division without its own scale uses the
  // madrasa-wide default). `GET /madrasa-grades` returns only the default
  // scale and `?division_id=N` only that division's own rows (empty when it
  // follows the default), so fetch both and let pickScale choose - the legend
  // therefore never ends up empty. A report spanning several divisions (no
  // divisionId) shows the default scale.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      cachedGet("/madrasa-grades"),
      selectedDivisionId !== null
        ? cachedGet("/madrasa-grades", { params: { division_id: selectedDivisionId } })
        : null,
    ])
      .then(([defaultRes, ownRes]) => {
        if (cancelled) return;
        setMadrasaGrades(
          pickScale(
            [
              ...extractGradeArray(defaultRes.data),
              ...(ownRes ? extractGradeArray(ownRes.data) : []),
            ],
            selectedDivisionId,
          ),
        );
      })
      .catch(() => {
        // Non-critical: the report still prints fine without the grade-scale
        // reference box if this lookup fails.
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDivisionId]);
  const className =
    selectedClassName || rawValue(firstRow, ["class_name", "class_name_bn"]) || t.allClasses;
  const examName = rawValue(firstRow, ["exam_name"]) || t.allExams;
  const examYear = rawValue(firstRow, ["exam_year", "academic_year"]) || "................";
  const examNameWithYear = `${examName} - ${examYear}`;
  const contextLine = `${isMadrasa ? t.jamat : t.classTerm}${t.colon} ${className}`;
  const madrasaName = rawValue(firstRow, [
    "madrasa_name",
    "institute_name",
    "institution_name",
    "madrasah_name",
  ]);
  const madrasaAddress = rawValue(firstRow, [
    "madrasa_address",
    "institute_address",
    "institution_address",
    "madrasah_address",
    "address",
  ]);

  const subjectMap = new Map<
    string,
    { key: string; name: string; isMiyari: boolean; fullMark: number }
  >();
  (subjectSourceRows ?? rows).forEach((row) => {
    getSubjects(row).forEach((subject, index) => {
      const key = getSubjectKey(subject, index);
      if (!subjectMap.has(key)) {
        subjectMap.set(key, {
          key,
          name: subject.subject_name || t.subjectN(toBanglaDigits(index + 1)),
          isMiyari: Boolean(subject.is_miyari),
          fullMark: Number(subject.full_marks ?? 100) || 100 });
      }
    });
  });

  // Every subject defaults to 100 marks; a subject configured otherwise (e.g.
  // Hifz-division subjects run at 50) gets its full mark appended to the
  // header so readers know the scale without cluttering every mark cell.
  const subjectColumns: PrintableColumn[] = Array.from(subjectMap.values()).map((subject) => ({
    key: `subject_${subject.key}`,
    header:
      subject.fullMark !== 100
        ? `${subject.name} (${toBanglaDigits(subject.fullMark)})`
        : subject.name,
    subjectKey: subject.key }));

  const printableColumns = withSubjectColumns<PrintableColumn>(configuredColumns, subjectColumns);

  // দুই শব্দের বড় গ্রেড (জায়্যিদ জিদ্দান) থাকলে গ্রেডের কলাম একটু চওড়া - A4-এ এক লাইনেই
  // ধরে, সারি উঁচু হয়ে পাতা বাড়ে না। পুরো শ্রেণির সারি দেখে ঠিক হয়, তাই সব পাতায় একই মাপ।
  const hasLongGrade = (subjectSourceRows ?? rows).some(
    (row) => String(row?.madrasa_grade ?? "").trim().length > 10,
  );
  const columnWeight = (column: PrintableColumn) =>
    column.key === "madrasa_grade" && hasLongGrade ? LONG_GRADE_WEIGHT : getColumnWeight(column);
  const totalWeight = printableColumns.reduce((sum, column) => sum + columnWeight(column), 0);
  const subjectSerialMap = new Map(
    subjectColumns.map((column, index) => [column.key, toBanglaDigits(index + 1)]),
  );

  const getMark = (row: Record<string, any>, subjectKey: string) => {
    const subject = getSubjects(row).find(
      (item, index) => getSubjectKey(item, index) === subjectKey,
    );
    if (!subject) return "—";
    if (subject.is_absent) return t.absentShort;
    const mark = subject.mark;
    return mark === null || mark === undefined || mark === "" ? "—" : printValue(mark);
  };

  const getValue = (row: Record<string, any>, column: PrintableColumn) => {
    if (column.subjectKey) return getMark(row, column.subjectKey);
    if (
      (column.key === "total" || column.key === "average") &&
      String(row?.status || "").toUpperCase() === "ABSENT"
    ) return "-";
    if (column.key === "average") return formatAverage(row);
    if (column.key === "class_name") {
      return printCell(row, "class_name") || printCell(row, "class_name_bn");
    }
    if (column.key === "rank_no") return printMeritRank(row?.rank_no);
    // Results processed before মেধাস্থান existed have no place_no - fall back to the rank.
    if (column.key === "place_no") return printMeritRank(row?.place_no ?? row?.rank_no);
    // The স্ট্যাটাস column is narrow (matches মোট/গড়/গ্রেড's width), and
    // "অনুপস্থিত" alone doesn't fit on one line there, wrapping to a
    // second line and breaking the row height/alignment. Every other
    // subject cell in this same sheet already shortens absence to "অনু"
    // (see getMark above) - status just needed the same treatment, kept
    // local to this column instead of the shared REPORT_TEXT_MAP so
    // wider reports (attendance sheets, etc.) that use the same "ABSENT"
    // status still print the full word where they have room for it.
    if (column.key === "status" && String(row?.status || "").toUpperCase() === "ABSENT") {
      return t.absentShort;
    }
    return printCell(row, column.key);
  };

  // "রাসিব" is this madrasa's fail-grade name (min_mark 0) - a grade *scale*
  // reference is only useful for the passing grades a student can earn, so
  // it's dropped from the legend rather than listed alongside them.
  const visibleMadrasaGrades = withoutFailGrades("madrasa", madrasaGrades);
  const hasStats = Boolean(resultStats && resultStats.total > 0);
  const hasGrades = visibleMadrasaGrades.length > 0;

  return (
    <div className="academic-result-report mx-auto w-full bg-white text-black">
      <div>
        {isFirstPage && (
          <div
            className={`academic-result-heading report-block-heading my-6 text-center ${
              visibleMadrasaGrades.length > 4 ? "academic-result-heading--tall-info" : ""
            }`}
            style={{ "--result-info-rows": visibleMadrasaGrades.length } as CSSProperties}
          >
            {/* `position: absolute` on purpose - this group must never
                compete with the centered madrasa name/address for
                horizontal room (a flex layout stealing width from that text
                is exactly what clipped the address before). It overlays the
                empty top-right corner instead, taking no space in normal
                flow - so the table right below starts as soon as the text
                does, as long as the group ends up no taller than the text
                block. Both boxes sit side by side inside it (not stacked),
                so together they're wide but short. */}
            {(hasStats || hasGrades) && (
              <div className="academic-result-info-box-group flex items-stretch border border-black text-start text-black">
                {hasStats && (
                  <div
                    className={`academic-result-info-box ${hasGrades ? "academic-result-info-box-divider" : ""}`}
                  >
                    <p className="academic-result-info-box-title font-bold">{t.title.resultSummary}</p>
                    <div className="academic-result-info-box-row flex items-baseline justify-between gap-3">
                      <span className="whitespace-nowrap">{t.col.total}:</span>
                      <span className="shrink-0">{toBanglaDigits(resultStats!.total)}</span>
                    </div>
                    <div className="academic-result-info-box-row flex items-baseline justify-between gap-3">
                      <span className="whitespace-nowrap">{t.col.pass}:</span>
                      <span className="shrink-0">
                        {toBanglaDigits(resultStats!.pass)} (
                        {formatPercent(resultStats!.pass, resultStats!.total)}%)
                      </span>
                    </div>
                    <div className="academic-result-info-box-row flex items-baseline justify-between gap-3">
                      <span className="whitespace-nowrap">{t.col.fail}:</span>
                      <span className="shrink-0">
                        {toBanglaDigits(resultStats!.fail)} (
                        {formatPercent(resultStats!.fail, resultStats!.total)}%)
                      </span>
                    </div>
                    <div className="academic-result-info-box-row flex items-baseline justify-between gap-3">
                      <span className="whitespace-nowrap">{t.col.absent}:</span>
                      <span className="shrink-0">
                        {toBanglaDigits(resultStats!.absent)} (
                        {formatPercent(resultStats!.absent, resultStats!.total)}%)
                      </span>
                    </div>
                  </div>
                )}

                {hasGrades && (
                  <div className="academic-result-info-box">
                    <p className="academic-result-info-box-title font-bold">{t.title.gradeScale}</p>
                    {sortByMinDesc(visibleMadrasaGrades).map((g) => {
                      const { min } = getGradeRange(g);
                      return (
                        <div
                          key={`madrasa-${g.id}`}
                          className="academic-result-info-box-row flex items-baseline justify-between gap-3"
                        >
                          <span className="whitespace-nowrap">{g.name}:</span>
                          <span className="shrink-0">{toBanglaDigits(min ?? "-")}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {madrasaName && (
              <h1 className="academic-result-madrasa-name text-2xl font-extrabold tracking-tight text-black">
                {madrasaName}
              </h1>
            )}
            {madrasaAddress && (
              <p className="academic-result-madrasa-address mt-1 text-base font-medium text-black">
                {madrasaAddress}
              </p>
            )}
            <h2
              className={`academic-result-title font-extrabold tracking-tight text-black ${
                madrasaName ? "mt-2 text-xl" : "text-2xl"
              }`}
            >
              {t.title.resultSheet}
            </h2>
            <p className="academic-result-exam-name mt-1 text-base font-bold text-black">
              {examNameWithYear}
            </p>
            <p className="academic-result-subtitle text-base font-bold text-black">{contextLine}</p>
          </div>
        )}

        <table
          className={`academic-result-table report-responsive-table w-full table-fixed border-collapse border border-black text-center text-black ${
            isFirstPage ? "" : "mt-6"
          }`}
        >
          <colgroup>
            {printableColumns.map((column) => (
              <col
                key={`academic-col-${column.key}`}
                style={{ width: `${(columnWeight(column) / totalWeight) * 100}%` }}
              />
            ))}
          </colgroup>
          {(isFirstPage || repeatHeader) && (
            <thead>
              <tr className="academic-result-header-main-row">
                {printableColumns.map((column) =>
                  column.subjectKey ? (
                    <th
                      key={`academic-subject-serial-${column.key}`}
                      className="academic-result-subject-serial border border-black text-base text-black"
                      title={t.subjectN(subjectSerialMap.get(column.key) || "")}
                    >
                      {subjectSerialMap.get(column.key)}
                    </th>
                  ) : (
                    <th
                      key={`academic-header-${column.key}`}
                      rowSpan={subjectColumns.length ? 2 : 1}
                      className={`academic-result-standard-header border border-black px-0.5 py-1 text-base font-bold leading-tight text-center text-black ${
                        column.key === "rank_no" || column.key === "place_no" ? "academic-result-rank-header" : ""
                      } ${column.key === "student_name" ? "academic-result-student-name-header" : ""}`}
                    >
                      {column.header}
                    </th>
                  ),
                )}
              </tr>
              {subjectColumns.length > 0 && (
                <tr className="academic-result-subject-name-row">
                  {subjectColumns.map((column) => (
                    <th
                      key={`academic-subject-name-${column.key}`}
                      className="academic-result-subject-name-cell border border-black p-0 align-middle text-black"
                      title={column.header}
                    >
                      <span
                        aria-hidden="true"
                        className="academic-result-subject-name-sizer text-base"
                      >
                        {column.header}
                      </span>
                      <span className="academic-result-subject-name text-base text-black">
                        {column.header}
                      </span>
                    </th>
                  ))}
                </tr>
              )}
            </thead>
          )}
          <tbody>
            {rows.map((row, index) => {
              const rowStatus = String(row?.status || "").toUpperCase();
              const failed = rowStatus === "FAIL";
              const isAbsentRow = rowStatus === "ABSENT";
              const rankValue = Number(row?.place_no ?? row?.rank_no);
              const isTopRankRow = Number.isInteger(rankValue) && rankValue >= 1 && rankValue <= 3;
              const rowClass = [
                failed ? "academic-result-fail-row" : "",
                isAbsentRow ? "academic-result-absent-row" : "",
                isTopRankRow ? "academic-result-top-rank-row" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr
                  key={`academic-result-${row.result_master_id || "result"}-${row.student_id || row.id || index}`}
                  className={rowClass}
                >
                  {printableColumns.map((column) => {
                    const numericColumn = isNumericColumn(column);
                    const subject = column.subjectKey
                      ? getSubjects(row).find((item, index) => getSubjectKey(item, index) === column.subjectKey)
                      : undefined;
                    const subjectFailed = getSubjectResult(subject) === "fail";
                    const columnClass = [
                      subjectFailed ? "academic-result-fail-cell" : "",
                      column.key === "student_name" || column.key === "father_name"
                        ? "academic-result-student-name pl-2 text-start font-semibold"
                        : "",
                      column.key === "rank_no" || column.key === "place_no" ? "academic-result-rank-cell font-bold" : "",
                      column.key === "total"
                        ? "academic-result-total-cell text-base font-semibold"
                        : "",
                      column.key === "average"
                        ? "academic-result-average-cell text-base font-semibold"
                        : "",
                      numericColumn ? "academic-result-number-cell" : "",
                      column.subjectKey ? "font-semibold" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <td
                        key={`academic-value-${row.student_id || row.id || index}-${column.key}`}
                        className={`border border-black text-base text-center text-black ${columnClass}`}
                      >
                        {column.key === "rank_no" || column.key === "place_no" ? (
                          <span className="academic-result-rank-value text-base font-semibold text-black">
                            {getValue(row, column)}
                          </span>
                        ) : numericColumn ? (
                          <span className="academic-result-number-value text-base font-semibold text-black">
                            {getValue(row, column)}
                          </span>
                        ) : column.key === "madrasa_grade" || column.key === "status" ? (
                          <span
                            className={`academic-result-grade-value text-base font-semibold text-black ${
                              // "জায়্যিদ জিদ্দান" অনেক কিতাবের খাড়া পাতায় ঘরে ধরে না - nowrap থাকলে
                              // পাশের মেধাস্থানের ঘরে ঢুকে যেত; তাই শব্দের ফাঁকে ভেঙে দুই লাইনে বসে।
                              column.key === "madrasa_grade"
                                ? "![line-height:1.15] [overflow-wrap:break-word] [word-break:normal]"
                                : "whitespace-nowrap"
                            }`}
                          >
                            {getValue(row, column)}
                          </span>
                        ) : (
                          getValue(row, column)
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isLastPage && (
        <div className="academic-result-signature report-block-signature flex justify-end">
          <div className="flex flex-col items-center">
            <SignatureImage source="head" />
            <div className="w-fit border-t border-black px-4 pt-0.5 text-center text-base font-medium text-black">
              {t.sign.head}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AcademicResultPrint;
