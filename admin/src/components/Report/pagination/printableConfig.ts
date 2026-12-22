import { ReportMenuItem } from "../../../features/reports/types";
import { cellValue } from "@madrasha/shared-ui/src/utils/reportUtils";

export type PrintableKind = "table" | "grid" | "blocks" | "single";

export type PrintableConfig = {
  kind: PrintableKind;
  // Whether the group's heading/thead repeat-on-page-1-only block exists at
  // all - types with no heading (e.g. the default ReportTable) skip the
  // isFirstPage/heading-height measurement entirely.
  hasHeading: boolean;
  // Whether a footer/signature block should render on the last page only.
  hasFooter: boolean;
  // Group key builder: rows sharing the same key paginate together and
  // start a fresh first page. Returning a constant means "one flat group".
  getGroupKey: (row: Record<string, any>) => string;
  // two-column layout only: physical pages render this many
  // logical column-pages side by side. Each column is still paginated
  // exactly like a normal single page with its own height budget, so a new
  // group (class/subject) always starts a fresh column - it never shares a
  // column with the previous group's leftover space.
  columnsPerPage?: 2;
};

const noGrouping = () => "__all__";

const examContextGroupKey = (extraExamName: boolean) => (row: Record<string, any>) => {
  const division = cellValue(row, "division_name") || cellValue(row, "division_name_bn") || "*";
  const className = cellValue(row, "class_name") || cellValue(row, "class_name_bn") || "*";
  const academicYear = cellValue(row, "academic_year") || cellValue(row, "exam_year") || "*";
  const examName = extraExamName ? cellValue(row, "exam_name") || "*" : "";
  return `${division}|${className}|${academicYear}|${examName}`;
};

/** স্বাক্ষরপত্র / নম্বরপত্র / স্বাক্ষর-নম্বরপত্র: rows are expanded one-per-subject
 * so "সকল কিতাব" prints every কিতাব on its own heading + table + pages. */
export const isPerSubjectExamSheet = (printable?: string) =>
  printable === "exam-signature-sheet" ||
  printable === "exam-number-sheet" ||
  printable === "exam-signature-number-sheet";

export const getPrintableConfig = (report: ReportMenuItem): PrintableConfig => {
  const printable = report.printable || "table";

  if (printable === "student-list") {
    return {
      kind: "table",
      hasHeading: true,
      hasFooter: false,
      getGroupKey: examContextGroupKey(false),
      columnsPerPage: report.pageColumns === 1 ? undefined : 2,
    };
  }

  if (printable === "exam-fee-collection-sheet") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: examContextGroupKey(true), columnsPerPage: report.pageColumns === 1 ? undefined : 2 };
  }

  if (printable === "result-notice") {
    return {
      kind: "table",
      hasHeading: true,
      hasFooter: true,
      getGroupKey: (row) =>
        [cellValue(row, "exam_name"), cellValue(row, "class_name"), cellValue(row, "exam_year")].join("|"),
    };
  }

  if (printable === "attendance-register" || printable === "daily-attendance-register") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: examContextGroupKey(false) };
  }

  if (printable === "student-admission-list" || printable === "guardian-phone-list") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: examContextGroupKey(false) };
  }

  if (printable === "academic-result") {
    return { kind: "table", hasHeading: true, hasFooter: true, getGroupKey: examContextGroupKey(true) };
  }

  if (printable === "class-routine") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: examContextGroupKey(false) };
  }

  if (isPerSubjectExamSheet(printable)) {
    // One extra grouping level on top of the usual exam context: rows are
    // pre-expanded to one-row-per-student-per-subject (see
    // expandRowsBySubject in PaginatedReportPreview), so folding the subject
    // name into the group key gives each subject its own heading + table +
    // pagination, exactly like a fresh exam context would.
    return {
      kind: "table",
      hasHeading: true,
      hasFooter: true,
      getGroupKey: (row) => `${examContextGroupKey(true)(row)}|${row.__subject_name || ""}`,
      columnsPerPage: report.pageColumns === 1 ? undefined : 2,
    };
  }

  if (printable === "digital-attendance") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: noGrouping };
  }

  if (printable === "account-register") {
    // Own footer (totals row + summary + signatures) on the last page only.
    return { kind: "table", hasHeading: true, hasFooter: true, getGroupKey: noGrouping };
  }

  if (printable === "teacher-list" || printable === "teacher-phone-list") {
    return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: noGrouping };
  }

  if (printable === "id-card" || printable === "admit-card" || printable === "book-label") {
    return { kind: "grid", hasHeading: false, hasFooter: false, getGroupKey: noGrouping };
  }

  if (printable === "admit-card-with-rules") {
    // Always exactly one page - the exam rules/নিয়মাবলী notice - regardless
    // of how many students matched the filters, unlike every other
    // printable type here which renders once per row/group.
    return { kind: "single", hasHeading: false, hasFooter: false, getGroupKey: noGrouping };
  }

  if (printable === "admission-form-blank") {
    // A blank, photocopy-ready form: always exactly one page no matter
    // which rows the endpoint returned (same trick as admit-card-with-rules).
    return { kind: "single", hasHeading: false, hasFooter: false, getGroupKey: noGrouping };
  }

  if (printable === "notice-board") {
    // Same idea as admit-card-with-rules: exactly one page, ignoring
    // whatever rows the endpoint happened to return - NoticeBoardReportView
    // manages its own list of saved notices and which one is on display.
    return { kind: "single", hasHeading: false, hasFooter: false, getGroupKey: noGrouping };
  }

  if (
    printable === "marksheet" ||
    printable === "certificate" ||
    printable === "testimonial" ||
    printable === "transfer-letter" ||
    printable === "admission-form"
  ) {
    return { kind: "blocks", hasHeading: true, hasFooter: true, getGroupKey: noGrouping };
  }

  // Default fallback ("table" / anything unrecognized): plain flat table
  // with a title/subtitle heading (see ReportTable) so a printed page is
  // still identifiable on its own; no footer/signature block.
  return { kind: "table", hasHeading: true, hasFooter: false, getGroupKey: noGrouping };
};
