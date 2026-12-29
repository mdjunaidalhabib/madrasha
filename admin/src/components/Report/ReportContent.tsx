import { useReportText } from "./useReportText";
import { Inbox } from "lucide-react";
import { ReportMenuItem } from "../../../src/features/reports/types";
import { SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import AcademicResultPrint from "./academic/AcademicResultPrint";
import ClassRoutinePrint from "./academic/ClassRoutinePrint";
import DailyAttendancePrint from "./academic/DailyAttendancePrint";
import DigitalAttendancePrint from "./academic/DigitalAttendancePrint";
import ResidentialAttendancePrint from "./academic/ResidentialAttendancePrint";
import ResultNoticeList from "./academic/ResultNoticeList";
import AdmissionFormList from "./documents/AdmissionFormList";
import AdmitCardGrid from "./documents/AdmitCardGrid";
import AdmitCardRulesPage from "./documents/AdmitCardRulesPage";
import NoticeBoardReportView from "./documents/NoticeBoardReportView";
import BookLabelGrid from "./documents/BookLabelGrid";
import IdCardGrid from "./documents/IdCardGrid";
import SanadList from "./documents/SanadList";
import TestimonialList from "./documents/TestimonialList";
import TransferLetterList from "./documents/TransferLetterList";
import ExamNumberSheet from "./exam/ExamNumberSheet";
import ExamSignatureNumberSheet from "./exam/ExamSignatureNumberSheet";
import ExamSignatureSheet from "./exam/ExamSignatureSheet";
import ExamFeeCollectionSheet from "./exam/ExamFeeCollectionSheet";
import GuardianPhoneListPrint from "./student/GuardianPhoneListPrint";
import MarksheetList from "./student/MarksheetList";
import StudentAdmissionListPrint from "./student/StudentAdmissionListPrint";
import StudentListPrint from "./student/StudentListPrint";
import TeacherListPrint from "./teacher/TeacherListPrint";
import TeacherPhoneListPrint from "./teacher/TeacherPhoneListPrint";
import ReportTable from "./ReportTable";
import AccountRegisterPrint from "./accounts/AccountRegisterPrint";
import { useSelectedTemplateOverrideStore } from "../../store/selectedTemplateOverrideStore";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { getPrintableConfig } from "./pagination/printableConfig";
import "./report-signature.css";
import { reportUiText } from "./reportUi.text";
import SignatureImage from "./SignatureImage";

type ReportContentProps = {
  loading: boolean;
  report: ReportMenuItem;
  rows: Record<string, any>[];
  selectedDivisionName?: string;
  /** Id of the single selected division (null/omitted = all divisions); lets the result legend pick that division's own grade scale. */
  selectedDivisionId?: number | null;
  selectedClassName?: string;
  startIndex?: number;
  isLastPage?: boolean;
  isFirstPage?: boolean;
  bodyTextOverride?: string;
  // academic-result only: repeat the column heading on every page (see AcademicResultPrint.repeatHeader).
  repeatTableHeader?: boolean;
  // two-column layout only: drop the bottom signature line (user toggle).
  hideSignature?: boolean;
  // academic-result only: the whole class's rows, so every page shares one subject-column set.
  subjectSourceRows?: Record<string, any>[];
  // academic-result only: pass/fail/absent counts for the whole class/exam
  // group this page belongs to (see PaginatedReportPreview.getResultStats).
  resultStats?: { total: number; pass: number; fail: number; absent: number };
  // Context-aware replacement for the generic "কোনো ডাটা পাওয়া যায়নি" text -
  // set by ReportShell when the reason rows are empty is a filter the user
  // still needs to pick (exam/division), so the preview guides them instead
  // of just looking broken.
  emptyMessage?: string;
  // Explicitly-selected (non-default) document template id from
  // ReportFilterBar's template <select>, for the id-card/admit-card/
  // certificate/testimonial/transfer-letter reports. This component's only
  // caller (PaginatedReportPreview) doesn't pass it through - it's read from
  // selectedTemplateOverrideStore below instead - so this prop is here for
  // direct callers/explicitness and defaults to that store's value.
  selectedTemplateId?: number | null;
  // id-card / admit-card only: cards per page in "sheet" mode (1 = one
  // centered card per page, 2 = two per page); null/omitted = the ordinary
  // flow grid. Decided once for the whole report by PaginatedReportPreview
  // (see resolveCardsPerSheet) so every page renders consistently.
  cardsPerSheet?: number | null;
};

const ReportBody = ({
  loading,
  report,
  rows,
  selectedDivisionName = "",
  selectedDivisionId = null,
  selectedClassName = "",
  repeatTableHeader = false,
  hideSignature = false,
  subjectSourceRows,
  startIndex = 0,
  isLastPage = true,
  isFirstPage = true,
  bodyTextOverride,
  resultStats,
  selectedTemplateId,
  cardsPerSheet,
  emptyMessage }: ReportContentProps) => {
  const ui = useText(reportUiText);
  const overrideTemplateId = useSelectedTemplateOverrideStore((s) => s.templateId);
  const templateId = selectedTemplateId ?? overrideTemplateId;

  if (loading) {
    return (
      <div className="bg-white p-4">
        <SkeletonTable rows={8} columns={6} bordered={false} shadowed={false} />
      </div>
    );
  }

  if (!rows.length && isFirstPage) {
    // A non-first page can legitimately have zero rows - it's a dedicated
    // page for a footer/signature that had no room left on the last page
    // of actual content, not a "this report has no data" state.
    return (
      <div className="flex h-56 flex-col items-center justify-center gap-2 bg-white px-6 text-center">
        <Inbox className="h-8 w-8 text-slate-300" />
        <p className="text-sm font-semibold text-slate-600">{emptyMessage || ui.noData}</p>
      </div>
    );
  }

  if (report.printable === "marksheet") {
    return (
      <MarksheetList rows={rows} isFirstPage={isFirstPage} isLastPage={isLastPage} templateId={templateId} />
    );
  }
  if (report.printable === "result-notice") {
    return (
      <ResultNoticeList
        rows={rows}
        startIndex={startIndex}
        columns={report.columns}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
      />
    );
  }
  if (report.printable === "id-card") {
    return <IdCardGrid rows={rows} templateId={templateId} cardsPerSheet={cardsPerSheet} backOnly={report.backOnly} />;
  }
  if (report.printable === "admit-card") {
    return <AdmitCardGrid rows={rows} templateId={templateId} cardsPerSheet={cardsPerSheet} />;
  }
  if (report.printable === "admission-form") return <AdmissionFormList rows={rows} designId={templateId} />;
  if (report.printable === "admission-form-blank") return <AdmissionFormList rows={rows} blank designId={templateId} />;
  if (report.printable === "admit-card-with-rules") return <AdmitCardRulesPage rows={rows} templateId={templateId} />;
  if (report.printable === "notice-board") return <NoticeBoardReportView rows={rows} />;
  if (report.printable === "book-label") {
    return <BookLabelGrid rows={rows} templateId={templateId} cardsPerSheet={cardsPerSheet} />;
  }
  if (report.printable === "certificate") {
    return (
      <SanadList
        rows={rows}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
        bodyTextOverride={bodyTextOverride}
        templateId={templateId}
      />
    );
  }
  if (report.printable === "testimonial") {
    return (
      <TestimonialList
        rows={rows}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
        bodyTextOverride={bodyTextOverride}
        templateId={templateId}
      />
    );
  }
  if (report.printable === "transfer-letter") {
    return (
      <TransferLetterList
        rows={rows}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
        bodyTextOverride={bodyTextOverride}
        templateId={templateId}
      />
    );
  }

  if (report.printable === "attendance-register") {
    return (
      <ResidentialAttendancePrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "daily-attendance-register") {
    return (
      <DailyAttendancePrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "digital-attendance") {
    return (
      <DigitalAttendancePrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "academic-result") {
    return (
      <AcademicResultPrint
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedDivisionId={selectedDivisionId}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        columns={report.columns}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
        repeatHeader={repeatTableHeader}
        subjectSourceRows={subjectSourceRows}
        resultStats={resultStats}
      />
    );
  }

  if (report.printable === "class-routine") {
    return (
      <ClassRoutinePrint
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "student-list") {
    return (
      <StudentListPrint
        report={report}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "student-admission-list") {
    return (
      <StudentAdmissionListPrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "guardian-phone-list") {
    return (
      <GuardianPhoneListPrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "teacher-list") {
    return (
      <TeacherListPrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "teacher-phone-list") {
    return (
      <TeacherPhoneListPrint
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "account-register") {
    return (
      <AccountRegisterPrint
        report={report}
        rows={rows}
        groupRows={subjectSourceRows ?? rows}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
      />
    );
  }

  if (report.printable === "exam-signature-sheet") {
    return (
      <ExamSignatureSheet
        compact={report.pageColumns === 2}
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
      />
    );
  }

  if (report.printable === "exam-fee-collection-sheet") {
    return (
      <ExamFeeCollectionSheet
        report={report}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
      />
    );
  }

  if (report.printable === "exam-number-sheet") {
    return (
      <ExamNumberSheet
        compact={report.pageColumns === 2}
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        columns={report.columns}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
      />
    );
  }

  if (report.printable === "exam-signature-number-sheet") {
    return (
      <ExamSignatureNumberSheet
        rows={rows}
        selectedDivisionName={selectedDivisionName}
        selectedClassName={selectedClassName}
        startIndex={startIndex}
        isFirstPage={isFirstPage}
        isLastPage={isLastPage}
        hideRegistrationColumn={!report.columns.some((column) => column.key === "registration_no")}
        hideSignature={hideSignature}
      />
    );
  }

  return (
    <div className="bg-white">
      {/* overflow মোড়ক শিরোনামের উপরের মাত্রা/রেফ কেটে দিত - জায়গা না বদলে ৬px ফাঁক। */}
      <div className="-mt-1.5 overflow-x-auto pt-1.5">
        <ReportTable report={report} rows={rows} startIndex={startIndex} isFirstPage={isFirstPage} />
      </div>
    </div>
  );
};

const ReportContent = (props: ReportContentProps) => {
  const t = useReportText();
  const config = getPrintableConfig(props.report);
  const showFooter = !props.loading && !props.hideSignature && props.isLastPage !== false &&
    config.kind === "table" && !config.hasFooter &&
    (props.rows.length > 0 || props.isFirstPage === false);

  return (
    <div className={props.hideSignature ? "report-signature-hidden" : undefined}>
      <ReportBody {...props} />
      {showFooter && (
        <div className="report-block-signature flex justify-end pt-8 text-black">
          <div className="flex flex-col items-center">
            <SignatureImage source="head" />
            <div className="w-fit border-t border-black px-2 pt-1 text-center text-base font-semibold">
              {t.sign.head}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReportContent;
