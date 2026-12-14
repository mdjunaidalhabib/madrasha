import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { printCell, printValue } from "../printFormat";
import { useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import { ReportColumn } from "../../../features/reports/types";
import SignatureImage from "../SignatureImage";
import { useReportText } from "../useReportText";

type ExamNumberSheetProps = {
  compact?: boolean;
  rows: Record<string, any>[];
  hideRegistrationColumn?: boolean;
  selectedDivisionName?: string;
  selectedClassName?: string;
  startIndex?: number;
  /** Column config from the report's menu definition (ExamReportPage.tsx),
   * so a header rename there is reflected in this print preview too. */
  columns?: ReportColumn[];
  isFirstPage?: boolean;
  isLastPage?: boolean;
};

type SubjectMark = {
  book_id?: number;
  subject_name?: string;
  mark?: number | string | null;
};

const value = (row: Record<string, any>, keys: string[], fallback = "") => {
  for (const key of keys) {
    const current = row?.[key];
    if (current !== null && current !== undefined && current !== "")
      return printValue(current, key);
  }
  return fallback;
};

const parseSubjects = (row: Record<string, any>): SubjectMark[] => {
  const subjects = row?.subjects;
  if (Array.isArray(subjects)) return subjects;
  if (typeof subjects === "string") {
    try {
      const parsed = JSON.parse(subjects);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const ExamNumberSheet = ({
  compact = false,
  hideRegistrationColumn = true,
  rows,
  selectedClassName = "",
  startIndex = 0,
  columns = [],
  isFirstPage = true,
  isLastPage = true,
}: ExamNumberSheetProps) => {
  const t = useReportText();
  const isMadrasa = useIsMadrasa();
  const classCaption = `${isMadrasa ? t.jamat : t.classTerm}${t.colon}`;
  const headerMap = new Map(columns.map((c) => [c.key, c.header]));
  const label = (key: string, fallback: string) => headerMap.get(key) || fallback;

  const firstRow = rows[0] || {};
  const examName = value(firstRow, ["exam_name"], "........................");
  const examYear = value(firstRow, ["exam_year", "academic_year"], "........................");
  const className =
    selectedClassName || value(firstRow, ["class_name", "class_name_bn"], t.allClasses);

  const subjectMap = new Map<string, string>();
  rows.forEach((row) => {
    parseSubjects(row).forEach((subject, index) => {
      const key = String(subject.book_id ?? subject.subject_name ?? index);
      if (!subjectMap.has(key))
        subjectMap.set(key, subject.subject_name || t.subjectN(toBanglaDigits(index + 1)));
    });
  });
  const subjects = Array.from(subjectMap.entries());

  return (
    <div className="mx-auto w-full bg-white text-black">
      {isFirstPage && (
        <div className="student-report-heading report-block-heading mb-3 text-center">
          <h1 className="student-report-title text-xl font-bold">{t.title.examNumberSheet}</h1>
          <p className="student-report-subtitle mt-1 text-base font-bold text-black">
            {examName} - {examYear}
          </p>
          <p className="student-report-subtitle mt-1 text-base font-bold text-black">
            {classCaption} {className}
          </p>
          {subjects.length === 1 && (
            <p className="student-report-subtitle mt-1 text-base font-bold text-black">
              {t.subjectLabel} {subjects[0][1]}
            </p>
          )}
        </div>
      )}

      <table
        className={`exam-report-table w-full table-fixed border-collapse border border-black text-center ${isFirstPage ? "" : "mt-6"}`}
      >
        {isFirstPage && (
          <thead>
            <tr>
              <th
                className={`${compact ? "w-[12%]" : "w-10"} border border-black px-0.5 py-2 text-base`}
              >
                {label("roll", t.col.roll)}
              </th>
              {!hideRegistrationColumn && (
                <th
                  className={`${compact ? "w-[18%]" : "w-24"} border border-black px-0.5 py-2 text-base`}
                >
                  {label("registration_no", t.col.regAbbr)}
                </th>
              )}
              <th
                className={`${compact ? "w-[40%]" : "w-28"} border border-black px-1 py-2 text-base`}
              >
                {label("student_name", t.col.studentName)}
              </th>
              {subjects.map(([key, subjectLabel]) => (
                <th key={key} className="border border-black px-0.5 py-2 text-base leading-tight">
                  {subjectLabel}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, index) => (
            <tr key={`exam-number-${startIndex + index}-${row.id || row.student_id || index}`}>
              <td className="h-8 border border-black px-0.5 text-base">{printCell(row, "roll")}</td>
              {!hideRegistrationColumn && (
                <td className="h-8 border border-black px-0.5 text-base">
                  {printCell(row, "registration_no")}
                </td>
              )}
              <td className="h-8 border border-black px-1 pl-2 text-start text-base font-semibold">
                {printCell(row, "student_name")}
              </td>
              {subjects.map(([key]) => (
                // Blank on purpose - the examiner writes the mark by hand
                // during grading, this sheet never pre-fills a stored mark.
                <td key={`${row.id || index}-${key}`} className="h-8 border border-black px-0.5" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {isLastPage && (
        <div className="exam-report-signature report-block-signature flex justify-end">
          <div className="flex flex-col items-center">
            <SignatureImage source="exam_controller" />
            <div className="w-fit border-t border-black px-4 pt-0.5 text-center text-base font-medium text-black">
              {t.sign.examController}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExamNumberSheet;
