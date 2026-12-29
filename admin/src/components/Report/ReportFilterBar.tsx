import type { ReactNode } from "react";
import { X } from "lucide-react";
import DataExportPrintActions, {
  Orientation,
  PaperSize,
  PageMargins,
  ServerPdfExportConfig,
} from "../common/DataExportPrintActions";
import FilterSelect from "../common/FilterSelect";
import {
  ClassItem,
  Division,
  ExamItem,
  ReportMenuItem,
} from "../../../src/features/reports/types";
import {
  DEFAULT_ID_CARD_BACK_ID,
  getDefaultBuiltinBackDesign,
  getDefaultBuiltinDesign,
  listBuiltinBackDesigns,
  listBuiltinDesigns,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import {
  ADMISSION_FORM_BLUE_ID,
  ADMISSION_FORM_DESIGNS,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admissionFormDesigns";
import { useBrandingStore } from "../../store/brandingStore";
import type { CardsPerPage } from "../../store/selectedTemplateOverrideStore";
import { MarksheetSettingsToggleButton } from "./student/MarksheetSignatureControls";
import { AdmitCardSettingsToggleButton } from "./documents/AdmitCardFieldControls";
import { IdCardSettingsToggleButton } from "./documents/IdCardBackControls";
import NoticeBoardPicker from "./documents/NoticeBoardPicker";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { reportUiText } from "./reportUi.text";
import SearchInput from "../common/SearchInput";

const fieldClass =
  "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:ring-blue-900/40 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500";
// Selects use FilterSelect (custom animated chevron) instead of the native
// arrow - appearance-none hides that, pe-5 keeps text clear of the icon.
const selectFieldClass = `${fieldClass} appearance-none pe-5`;
const selectIconClass =
  "pointer-events-none absolute end-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 transition-transform duration-200 dark:text-slate-500";

type ReportFilterBarProps = {
  showSearch?: boolean;
  serverPdfExport?: ServerPdfExportConfig;
  /** true হলে Excel বাটন দেখায় না (শুধু প্রিন্ট ও PDF)। */
  search: string;
  selectedDivision: string;
  selectedClass: string;
  selectedExam: string;
  selectedSubject: string;
  subjectOptions: { key: string; name: string }[];
  divisions: Division[];
  classes: ClassItem[];
  exams: ExamItem[];
  activeReport: ReportMenuItem;
  divisionRequired?: boolean;
  onSearchChange: (value: string) => void;
  onDivisionChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onExamChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onClear: () => void;
  paperSize: PaperSize;
  orientation: Orientation;
  onPaperSizeChange: (value: PaperSize) => void;
  onOrientationChange: (value: Orientation) => void;
  margins: PageMargins;
  onMarginsChange: (value: PageMargins) => void;
  /** "ডিফল্ট সেট" চাপলে যে মার্জিন বসে। */
  defaultMargins: PageMargins;
  marginBottomLabel?: string;
  selectedTemplateId: number | null;
  onTemplateChange: (value: number | null) => void;
  cardsPerPage: CardsPerPage;
  onCardsPerPageChange: (value: CardsPerPage) => void;
  /** আইডি কার্ড: পিছনের পাতার ডিজাইন (null = পিছন ছাড়া)। */
  idCardBackId: number | null;
  onIdCardBackChange: (id: number | null) => void;
  /** আইডি কার্ড ("একক শিক্ষার্থী" মোড): সামনের সাথে একই পাতায় ছাপার পিছনের ডিজাইন (null = শুধু সামনে) */
  idCardPairBackId: number | null;
  /** আইডি কার্ড: কোন পাশ ছাপা হবে। */
  idCardSide: "both" | "front" | "back";
  onIdCardSideChange: (side: "both" | "front" | "back") => void;
  /** আইডি কার্ড "একক শিক্ষার্থী" মোডে দুই পাশ বাছা থাকলে পিছনের ডিজাইন বদল। */
  onIdCardPairBackChange: (id: number) => void;
  /** Marksheet report only: whether the docked settings panel is open, and how to toggle it. */
  marksheetPanelOpen?: boolean;
  onMarksheetPanelToggle?: () => void;
  /** Admit-card report only: whether the docked field-settings panel is open, and how to toggle it. */
  admitCardPanelOpen?: boolean;
  onAdmitCardPanelToggle?: () => void;
  /** ID-card report only: docked "কার্ড সেটিং" panel (back-side details) open state + toggle. */
  idCardPanelOpen?: boolean;
  onIdCardPanelToggle?: () => void;
  /** টুলবারের ২য় লাইনে পেজ সেটআপের পাশে বসে (যেমন কলাম মেনু, প্রতি পেজে হেডার টগল)। */
  setupExtras?: ReactNode;
  beforeMargins?: ReactNode;
  /** টুলবারের ২য় লাইনে এক্সপোর্ট বাটনের আগে বসে (যেমন পেজিনেশন)। */
  summary?: ReactNode;
  /** activeReport.selectFilters-এর মান (param → value), যেমন দাতা সদস্যের ধরণ/এলাকা। */
  extraFilters?: Record<string, string>;
  onExtraFilterChange?: (param: string, value: string) => void;
};

// আইডি কার্ড / বই-লেবেলের পাতা-বিন্যাস অপশন - অন্য রিপোর্টে এই ড্রপডাউন দেখায় না।
// প্রবেশপত্র সবসময় স্বয়ংক্রিয় বিন্যাসে ছাপা হয় (দেখুন resolveCardsPerSheet) - আলাদা
// পছন্দের দরকার নেই, তাই ওই রিপোর্টে এই ড্রপডাউন নেই।
const CARD_LAYOUT_OPTIONS: Record<string, { value: CardsPerPage; label: "idCardSingle" | "idCardGrid" | "labelsAll" | "onePerPage" }[]> = {
  // "1" = একক শিক্ষার্থী (প্রতি পাতায় ১টি) - ডিফল্ট; "grid" = সকল শিক্ষার্থী (কাগজ ভাগ হয়ে একপাতায় অনেকগুলো)।
  "id-card": [
    { value: "1", label: "idCardSingle" },
    { value: "grid", label: "idCardGrid" },
  ],
  // পুরস্কার বই-লেবেল: ডিফল্ট = পুরো কাগজে সব লেবেল, কাটার-রেখাসহ।
  "book-label": [
    { value: "auto", label: "labelsAll" },
    { value: "1", label: "onePerPage" },
  ],
};

const ReportFilterBar = ({
  showSearch = false,
  serverPdfExport,
  search,
  selectedDivision,
  selectedClass,
  selectedExam,
  selectedSubject,
  subjectOptions,
  divisions,
  classes,
  exams,
  activeReport,
  divisionRequired = false,
  onSearchChange,
  onDivisionChange,
  onClassChange,
  onExamChange,
  onSubjectChange,
  onClear,
  paperSize,
  orientation,
  onPaperSizeChange,
  onOrientationChange,
  margins,
  onMarginsChange,
  defaultMargins,
  marginBottomLabel,
  selectedTemplateId,
  onTemplateChange,
  cardsPerPage,
  onCardsPerPageChange,
  idCardBackId,
  onIdCardBackChange,
  idCardPairBackId,
  idCardSide,
  onIdCardSideChange,
  onIdCardPairBackChange,
  marksheetPanelOpen = false,
  onMarksheetPanelToggle,
  admitCardPanelOpen = false,
  onAdmitCardPanelToggle,
  idCardPanelOpen = false,
  onIdCardPanelToggle,
  setupExtras,
  beforeMargins,
  summary,
  extraFilters = {},
  onExtraFilterChange,
}: ReportFilterBarProps) => {
  const ui = useText(reportUiText);
  // ভর্তি ফরমের ডিফল্ট প্রতিষ্ঠান নিজে বাছে (সেটিংস → রিপোর্ট ডিজাইন); বাকি সব ডিজাইন তালিকায় থাকে।
  const isAdmissionForm = activeReport.documentType === "ADMISSION_FORM";
  const admissionDefaultId =
    useBrandingStore((s) => s.branding?.report_brand_layout?.admission_form_design) ?? ADMISSION_FORM_BLUE_ID;
  const builtinDesigns = isAdmissionForm
    ? ADMISSION_FORM_DESIGNS.filter((design) => design.id !== admissionDefaultId)
    : activeReport.documentType
      ? listBuiltinDesigns(activeReport.documentType)
      : [];
  // ID_CARD/ADMIT_CARD/MARKSHEET-এ ডিফল্টটা কোন ডিজাইন তা ড্রপডাউনেই দেখায় (যেমন "ডিফল্ট ডিজাইন (ডিপ ব্লু ক্লাসিক)")।
  const defaultDesignName = isAdmissionForm
    ? ADMISSION_FORM_DESIGNS.find((design) => design.id === admissionDefaultId)?.name
    : activeReport.documentType
    ? getDefaultBuiltinDesign(activeReport.documentType)?.name
    : undefined;
  const cardLayoutOptions = activeReport.printable ? CARD_LAYOUT_OPTIONS[activeReport.printable] : undefined;

  // ডিজাইন বাছাই ও ডিজাইন-সেটিং (মার্কশিট/প্রবেশপত্র/আইডি কার্ড) - ২য় লাইনে পেজ সেটআপের পাশে;
  // ১ম লাইনে শুধু ডেটা ফিল্টার (পরীক্ষা/বিভাগ/শ্রেণি...)।
  const designControls = (
    <>
        {/* সামনের ডিজাইন: আইডি কার্ড রিপোর্টে সবসময়; ব্যাক রিপোর্টে শুধু "দুই পাশ" বাছা থাকলে (একক শিক্ষার্থী মোড)। */}
        {activeReport.documentType && !activeReport.backOnly && (
          <FilterSelect
            value={selectedTemplateId ?? ""}
            onChange={(value) => onTemplateChange(value ? Number(value) : null)}
            wrapperClassName="min-w-[130px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">
              {defaultDesignName ? `${ui.defaultDesign} (${defaultDesignName})` : ui.defaultDesign}
            </option>
            {builtinDesigns.length > 0 && (
              <optgroup label={ui.readyDesigns}>
                {builtinDesigns.map((design) => (
                  <option key={design.id} value={design.id}>
                    {design.name}
                  </option>
                ))}
              </optgroup>
            )}
          </FilterSelect>
        )}

        {/* পিছনের ডিজাইন শুধু "আইডি কার্ড ব্যাক" রিপোর্টে বাছা যায় - আইডি কার্ড রিপোর্টে শুধু সামনের পাতা। */}
        {activeReport.printable === "id-card" && activeReport.backOnly && (
          <FilterSelect
            value={String(idCardBackId ?? DEFAULT_ID_CARD_BACK_ID)}
            onChange={(value) => onIdCardBackChange(Number(value))}
            wrapperClassName="min-w-[130px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value={DEFAULT_ID_CARD_BACK_ID}>{getDefaultBuiltinBackDesign().name}</option>
            <optgroup label={ui.readyDesigns}>
              {listBuiltinBackDesigns().map((design) => (
                <option key={design.id} value={design.id}>
                  {design.name}
                </option>
              ))}
            </optgroup>
          </FilterSelect>
        )}

        {cardLayoutOptions && (
          <FilterSelect
            value={cardsPerPage}
            onChange={(value) => onCardsPerPageChange(value as CardsPerPage)}
            wrapperClassName="min-w-[130px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            {cardLayoutOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {ui[option.label]}
              </option>
            ))}
          </FilterSelect>
        )}

        {/* আইডি কার্ড: কোন পাশ ছাপব - "দুই পাশ" শুধু একক শিক্ষার্থী মোডে (উপরে সামনে, নিচে পিছনে);
            "শুধু পিছন" সব মোডেই (একসাথে অনেকের পিছনের পাতা)। */}
        {activeReport.printable === "id-card" && (
          <FilterSelect
            value={idCardSide}
            onChange={(value) => onIdCardSideChange(value as "both" | "front" | "back")}
            wrapperClassName="min-w-[130px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            {cardsPerPage === "1" && <option value="both">{ui.bothSides}</option>}
            <option value="front">{ui.frontOnly}</option>
            <option value="back">{ui.backOnly}</option>
          </FilterSelect>
        )}

        {activeReport.printable === "marksheet" && onMarksheetPanelToggle && (
          <MarksheetSettingsToggleButton open={marksheetPanelOpen} onToggle={onMarksheetPanelToggle} />
        )}

        {activeReport.printable === "admit-card" && onAdmitCardPanelToggle && (
          <AdmitCardSettingsToggleButton open={admitCardPanelOpen} onToggle={onAdmitCardPanelToggle} />
        )}

        {activeReport.printable === "id-card" && onIdCardPanelToggle && (
          <IdCardSettingsToggleButton open={idCardPanelOpen} onToggle={onIdCardPanelToggle} />
        )}
    </>
  );

  return (
    <div className="no-print flex flex-col gap-2">
      {/* লাইন ১: কী দেখব - ডেটা ফিল্টার */}
      <div className="flex flex-wrap items-center gap-1.5">
        {showSearch && (
          <SearchInput
            size="sm"
            value={search}
            onChange={onSearchChange}
            className="w-full min-w-[150px] flex-1 sm:w-auto sm:flex-none sm:basis-[170px]"
          />
        )}

        {activeReport.printable === "notice-board" && (
          <NoticeBoardPicker selectClassName={selectFieldClass} iconClassName={selectIconClass} />
        )}

        {activeReport.requiresExam && (
          <FilterSelect
            value={selectedExam}
            onChange={onExamChange}
            wrapperClassName="min-w-[130px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">{ui.selectExam}</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.name}
                {exam.year ? ` (${exam.year})` : ""}
              </option>
            ))}
          </FilterSelect>
        )}

        {/* রিপোর্টের নিজস্ব ড্রপডাউন ফিল্টার (যেমন দাতা সদস্যের ধরণ / এলাকা)। */}
        {activeReport.selectFilters?.map((filter) => (
          <FilterSelect
            key={filter.param}
            value={extraFilters[filter.param] ?? ""}
            onChange={(value) => onExtraFilterChange?.(filter.param, value)}
            wrapperClassName="min-w-[110px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">{filter.allLabel}</option>
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FilterSelect>
        ))}

        {/* স্টাফ কোনো বিভাগের নয় - বিভাগ বাছলে সব row বাদ পড়ত, তাই স্টাফের আইডি কার্ডে লুকানো।
            দাতা সদস্যেরও বিভাগ নেই। */}
        {activeReport.idCardPerson !== "STAFF" && activeReport.idCardPerson !== "DONOR" && (
          <FilterSelect
            value={selectedDivision}
            onChange={onDivisionChange}
            wrapperClassName="min-w-[100px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">{divisionRequired ? ui.selectDivision : ui.allDivisions}</option>
            {divisions.map((division) => (
              <option key={division.division_id} value={division.division_id}>
                {division.division_name_bn}
              </option>
            ))}
            {divisionRequired && <option value="all">{ui.allDivisions}</option>}
          </FilterSelect>
        )}

        {/* Teacher rows carry no class_id (teachers belong to a division, not
            a single class) - selecting a class would silently filter every
            row out, so this control just never shows for those two report
            types. */}
        {activeReport.printable !== "teacher-list" && activeReport.printable !== "teacher-phone-list" && !activeReport.idCardPerson && (
          <FilterSelect
            value={selectedClass}
            onChange={onClassChange}
            disabled={!selectedDivision || selectedDivision === "all"}
            wrapperClassName="min-w-[100px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">
              {selectedDivision && selectedDivision !== "all"
                ? divisionRequired
                  ? ui.selectClass
                  : ui.allClasses
                : ui.pickDivisionFirst}
            </option>
            {classes.map((cls) => (
              <option key={cls.class_id} value={cls.class_id}>
                {cls.class_name_bn}
              </option>
            ))}
            {divisionRequired && selectedDivision && selectedDivision !== "all" && (
              <option value="all">{ui.allClasses}</option>
            )}
          </FilterSelect>
        )}

        {activeReport.hasSubjectFilter && (
          <FilterSelect
            value={selectedSubject}
            onChange={onSubjectChange}
            disabled={!selectedClass || selectedClass === "all"}
            wrapperClassName="min-w-[100px] flex-1 sm:w-auto sm:flex-none"
            selectClassName={selectFieldClass}
            iconClassName={selectIconClass}
          >
            <option value="">{selectedClass && selectedClass !== "all" ? ui.allSubjects : ui.pickClassFirst}</option>
            {subjectOptions.map((subject) => (
              <option key={subject.key} value={subject.key}>
                {subject.name}
              </option>
            ))}
          </FilterSelect>
        )}

        {(search || selectedDivision || selectedClass || selectedSubject || Object.values(extraFilters).some(Boolean)) && (
          <button
            type="button"
            onClick={onClear}
            className="flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2 text-[13px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-3 w-3" />
            {ui.clear}
          </button>
        )}
      </div>

      {/* লাইন ২: কীভাবে দেখব ও কী করব - পেজ সেটআপ, ডিজাইন ও তার সেটিং, এক্সপোর্ট/প্রিন্ট */}
      <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
        <DataExportPrintActions
          layout="split"
          setupExtras={
            <>
              {designControls}
              {setupExtras}
            </>
          }
          beforeMargins={beforeMargins}
          summary={summary}
          title={activeReport.title}
          // রিপোর্ট মডিউল শুধু প্রিন্ট ও PDF - Excel নেই।
          columns={[]}
          data={[]}
          fileName={activeReport.key}
          paperSize={paperSize}
          orientation={orientation}
          onPaperSizeChange={onPaperSizeChange}
          onOrientationChange={onOrientationChange}
          margins={margins}
          onMarginsChange={onMarginsChange}
          defaultMargins={defaultMargins}
          marginBottomLabel={marginBottomLabel}
          serverPdfExport={serverPdfExport}
          hideExcel
        />
      </div>
    </div>
  );
};

export default ReportFilterBar;
