import { useReportText } from "../useReportText";
import { FittedCanvas } from "../documents/engine/CardSheet";
import { useBrandedRows, useDocumentLayout } from "../documents/engine/useDocumentLayout";
import { useBrandingStore } from "../../../store/brandingStore";
import { DEFAULT_MARKSHEET_FIELDS } from "../../../services/brandingApi";
import { getSignatureSettings, isMarksheetWatermarkVisible, signatureLabel } from "./marksheetSignatures";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { printCell, printMeritRank, printValue } from "../printFormat";
import { useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import { reportText, type ReportText } from "../report.text";
import { getSubjectResult } from "@madrasha/shared-ui/src/utils/subjectResult";
import {
  PLAIN_MARKSHEET_ID,
  TRANSCRIPT_MARKSHEET_ID,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import TranscriptMarksheet from "./TranscriptMarksheet";

type SubjectMark = {
  book_id?: number | string;
  subject_name?: string;
  full_marks?: number | string;
  pass_mark?: number | string | null;
  mark?: number | string | null;
  is_absent?: boolean;
};

type MarksheetListProps = {
  rows: Record<string, any>[];
  isFirstPage?: boolean;
  isLastPage?: boolean;
  // Design chosen in ReportFilterBar. Null/undefined = "মডার্ন" transcript; PLAIN_MARKSHEET_ID = the plain marksheet below.
  templateId?: number | null;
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

// DOB is stored as a DATE column (no time-of-day meaning), so the UTC
// getters are used deliberately - a local-timezone read (toLocaleDateString)
// can roll the calendar day backward/forward depending on the viewer's
// timezone offset from the midnight-UTC timestamp the API returns.
const formatDob = (value: unknown) => {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const year = date.getUTCFullYear();
  return toBanglaDigits(`${day}/${month}/${year}`);
};

// Every field the marksheet's info grid can show, keyed the same way as
// backend/src/modules/settings/settings.constants.ts's MARKSHEET_FIELD_KEYS
// (BrandingSettingsPage's "মার্কশিট তথ্য ফিল্ড" section lets a madrasa toggle/
// reorder these). Original hardcoded order (roll, registration number, DOB,
// name, father, grade, general grade, status, then merit rank last) is
// DEFAULT_MARKSHEET_FIELDS's order - an untouched madrasa renders
// pixel-identical to before.
const INFO_FIELD_DEFS: Record<string, { label: keyof ReportText["col"]; value: (row: Record<string, any>) => string }> = {
  roll: { label: "rollNo", value: (row) => printCell(row, "roll") },
  registration_no: { label: "regNoFull", value: (row) => printCell(row, "registration_no") },
  date_of_birth: { label: "dob", value: (row) => formatDob(row?.date_of_birth) },
  student_name: { label: "studentName", value: (row) => printCell(row, "student_name") },
  father_name: { label: "fatherName", value: (row) => printCell(row, "father_name") },
  madrasa_grade: { label: "resultDivision", value: (row) => printCell(row, "madrasa_grade") },
  general_grade: { label: "grade", value: (row) => printCell(row, "general_grade") },
  status: { label: "status", value: (row) => printCell(row, "status") },
  rank_no: { label: "meritPosition", value: (row) => printMeritRank(row?.place_no ?? row?.rank_no) } };

// Applies the tenant's saved visibility + order on top of INFO_FIELD_DEFS -
// hidden fields are dropped, everything else renders in the saved order.
// Labels come from the print dictionary; the madrasa-only "ফলাফল বিভাগ" (madrasa_grade)
// field is hidden (display only) for other institution types.
const getInfoFields = (
  row: Record<string, any>,
  fieldSettings: { key: string; visible: boolean }[],
  t: ReportText,
  isMadrasa: boolean,
) =>
  fieldSettings
    .filter((field) => field.visible && INFO_FIELD_DEFS[field.key] && (isMadrasa || field.key !== "madrasa_grade"))
    .map((field) => ({ key: field.key, label: t.col[INFO_FIELD_DEFS[field.key].label], value: INFO_FIELD_DEFS[field.key].value(row) }));

const SIGNATURE_CELL_CLASS = {
  left: "col-start-1 row-start-1 justify-self-start",
  center: "col-start-2 row-start-1 justify-self-center",
  right: "col-start-3 row-start-1 justify-self-end" } as const;

const formatMark = (subject: SubjectMark, absentLabel: string) => {
  if (subject.is_absent) return absentLabel;
  const mark = subject.mark;
  return mark === null || mark === undefined || mark === "" ? "—" : printValue(mark);
};

// A subject row is highlighted red when the student was absent in it or scored
// below its pass mark (the backend resolves pass_mark = subject override ->
// division fail mark -> madrasa fail mark, same rule as the marks-entry grid).
const isSubjectFailed = (subject: SubjectMark) => {
  const result = getSubjectResult(subject);
  return result === "fail" || result === "absent";
};

const MarksheetList = ({ rows, isFirstPage = true, isLastPage = true, templateId }: MarksheetListProps) => {
  const row = rows[0] || {};
  const subjects = getSubjects(row);
  const t = useReportText();
  const isMadrasa = useIsMadrasa();

  // ডিফল্ট = নিচের সাধারণ মার্কশিট; ব্যবহারকারী ডিজাইন বেছে নিলে তবেই টেমপ্লেট।
  const { layout, loaded: layoutLoaded } = useDocumentLayout("MARKSHEET", templateId);
  const [brandedRow] = useBrandedRows([row]);
  const marksheetFields = useBrandingStore((s) => s.branding?.marksheet_fields) || DEFAULT_MARKSHEET_FIELDS;
  // Signature toggles + sides share the marksheet_fields list; missing = shown at the default side.
  const visibleSignatures = getSignatureSettings(marksheetFields).filter((signature) => signature.visible);

  // রেডিমেড "একাডেমিক ট্রান্সক্রিপ্ট" ডিজাইন - বিষয়-সংখ্যা বদলায় বলে স্থির লেয়ার নয়, নিজস্ব কম্পোনেন্ট।
  if (templateId == null || templateId === TRANSCRIPT_MARKSHEET_ID) {
    return (
      <TranscriptMarksheet
        row={row}
        subjects={subjects}
        infoFields={getInfoFields(row, marksheetFields, t, isMadrasa)}
        signatures={visibleSignatures.map((signature) => ({
          key: signature.key,
          label: signatureLabel(t, signature.key),
          position: signature.position,
        }))}
        t={t}
        isMadrasa={isMadrasa}
        showWatermark={isMarksheetWatermarkVisible(marksheetFields)}
      />
    );
  }

  // "সাধারণ" রেডিমেড ডিজাইন = নিচের সাদামাটা মার্কশিট (registry এন্ট্রিতে লেয়ার নেই, তাই ক্যানভাস নয়)।
  const isPlainDesign = templateId === PLAIN_MARKSHEET_ID;

  if (!isPlainDesign && layout) return <FittedCanvas layout={layout} row={brandedRow} />;

  // Selected DB template still loading - render nothing this pass rather than
  // flashing the fallback layout, PaginatedReportPreview re-measures once
  // it arrives.
  if (!isPlainDesign && !layoutLoaded) return null;

  // Total/average have no per-subject serial or full-marks concept of their
  // own, so their row merges the (ক্রম + বিষয়ের নাম) and (প্রাপ্ত নম্বর +
  // পূর্ণমান) column pairs into two wide cells instead of leaving two of the
  // four columns empty.
  // `average` is already stored as a percentage (total earned / total full
  // marks * 100, see result-panel.service.ts) - this row is labelled and
  // shown as গড় নম্বর (plain average) rather than a "শতকরা (%)" figure,
  // per this madrasa's preference, so no "%" suffix here.
  const isAbsent = String(row.status || "").toUpperCase() === "ABSENT";
  const percentageValue = isAbsent ? "-" : printCell(row, "average");
  const summaryRows = [
    { label: t.col.totalMarks, value: isAbsent ? "-" : printCell(row, "total") },
    { label: t.col.averageMark, value: percentageValue },
  ];

  return (
    <section className="marksheet-card bg-white p-6 sm:p-8">
      {isFirstPage && (
        <div className="report-block-heading">
          <div className="border-b-2 border-black pb-3 text-center text-black">
            <h2 className="marksheet-title font-bold text-black">{t.title.marksheet}</h2>
            <p className="mt-0.5 text-lg font-semibold leading-snug text-black">{t.classTerm}{t.colon} {printCell(row, "class_name")}</p>
            <p className="mt-0.5 text-lg font-semibold leading-snug text-black">
              {printCell(row, "exam_name")} - {printCell(row, "exam_year")}{t.yearSuffix}
            </p>
          </div>

          <div className="marksheet-info mt-4 grid grid-cols-3 gap-x-6 gap-y-2 px-6 py-3 text-start text-lg text-black">
            {getInfoFields(row, marksheetFields, t, isMadrasa).map((field) => (
              <p key={field.label}>
                <b>{field.label}:</b> {field.value}
              </p>
            ))}
          </div>

          {subjects.length > 0 && (
            <table className="marksheet-table mt-4 w-full border-collapse text-black">
              <thead>
                <tr className="bg-emerald-100 text-emerald-950">
                  <th className="w-12 border border-emerald-400 px-2 py-2 text-center font-bold">{t.col.serialShort}</th>
                  <th className="border border-emerald-400 px-3 py-2 text-start font-bold">{t.col.subjectName}</th>
                  <th className="w-24 border border-emerald-400 px-3 py-2 text-center font-bold">{t.col.obtainedMarks}</th>
                  <th className="w-24 border border-emerald-400 px-3 py-2 text-center font-bold">{t.col.fullMarks}</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((subject, index) => (
                  <tr
                    key={subject.book_id ?? index}
                    className={isSubjectFailed(subject) ? "bg-red-200" : index % 2 === 0 ? "bg-white" : "bg-emerald-50"}
                  >
                    <td className="border border-emerald-700 px-2 py-2 text-center font-semibold text-black">
                      {toBanglaDigits(index + 1)}
                    </td>
                    <td className="border border-emerald-700 px-3 py-2 font-medium">{subject.subject_name || "—"}</td>
                    <td className="border border-emerald-700 px-3 py-2 text-center font-bold text-black">
                      {formatMark(subject, t.absentShort)}
                    </td>
                    <td className="border border-emerald-700 px-3 py-2 text-center">
                      {subject.full_marks === undefined || subject.full_marks === null
                        ? "—"
                        : printValue(subject.full_marks)}
                    </td>
                  </tr>
                ))}
                {summaryRows.map((summary, index) => (
                  <tr key={summary.label} className={index === 0 ? "bg-amber-100" : "bg-amber-50"}>
                    <td colSpan={2} className="border border-emerald-700 px-3 py-2 text-base font-bold text-black">
                      {summary.label}
                    </td>
                    <td colSpan={2} className="border border-emerald-700 px-3 py-2 text-center text-base font-bold text-black">
                      {summary.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {isLastPage && visibleSignatures.length > 0 && (
        <div className="report-block-signature mt-20 marksheet-signatures grid grid-cols-3 gap-x-4 px-12 text-black">
          {/* Each signature sits in the column of its chosen side (বাম/মাঝ/ডান); the side
              padding keeps it off the page edge. The line above each label is exactly as
              wide as the text. */}
          {visibleSignatures.map((signature) => (
            <div key={signature.key} className={SIGNATURE_CELL_CLASS[signature.position]}>
              <div className="whitespace-nowrap border-t border-black px-1 pt-0.5 text-center text-base font-semibold">
                {signatureLabel(t, signature.key)}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default MarksheetList;
