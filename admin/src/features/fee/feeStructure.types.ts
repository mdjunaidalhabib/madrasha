import type { FeeFrequency, FeeType } from "../../services/phase2Api";

export type Division = { division_id: number; division_name_bn: string };
export type ClassItem = { class_id: number; class_name_bn: string };

export type FeeStructureRow = {
  id: number;
  name: string;
  amount: string | number;
  frequency: FeeFrequency;
  feeType?: FeeType;
  academicYear: string;
  sessionId?: number | null;
  isActive: boolean;
  classId?: number | null;
  /** বিভাগভিত্তিক ফি: classId null + divisionId = every class of that বিভাগ. */
  divisionId?: number | null;
  division?: { id?: number; nameBn?: string } | null;
  class?: {
    nameBn?: string;
    sortOrder?: number;
    divisionId?: number | null;
    division?: { id?: number; nameBn?: string } | null;
  } | null;
  examId?: number | null;
  exam?: { id: number; name: string; year: string } | null;
};

/* ফ্রিকোয়েন্সি: বিলিং-এ ONE_TIME আর YEARLY হুবহু এক (প্রতি সেশনে একবার, পুরো
 * টাকা - দেখুন backend buildAutoInvoiceRows), তাই UI-তে দুটো অপশনই দেখানো হয়:
 * "মাসিক" আর "সেশনে একবার"। পুরোনো YEARLY সারি এডিটে ONE_TIME হিসেবে বসে। */
export const FREQUENCIES: FeeFrequency[] = ["MONTHLY", "ONE_TIME"];
export const normalizeFrequency = (f: FeeFrequency): FeeFrequency => (f === "YEARLY" ? "ONE_TIME" : f);

// Matches backend EXAM_FEE_CATEGORY_NAME (fee.constants.ts). পরীক্ষার ফি is
// not created from the generic form/matrix - every exam gets one row per
// class of its বিভাগ automatically, edited in <ExamFeeTable />.
export const EXAM_FEE_TYPE_NAME = "পরীক্ষার ফি";

export const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

/** Same key the backend uses to decide which row replaces which (see
 * backend fee-override.util.ts feeOverrideKey) - name + ফি ধরণ. Exam rows
 * never reach this page. */
export const feeKey = (row: { name: string; feeType?: string | null }) => `${row.name}|${row.feeType ?? ""}`;

/** A row for every class of one বিভাগ (not one class, not every বিভাগ). */
export const isDivisionRow = (row: Pick<FeeStructureRow, "classId" | "divisionId">) =>
  row.classId == null && row.divisionId != null;
/** A সাধারণ row: every বিভাগ, every class. */
export const isGeneralRow = (row: Pick<FeeStructureRow, "classId" | "divisionId">) =>
  row.classId == null && row.divisionId == null;

// Modal field styles shared by the create/edit/cell modals.
export const SECTION_TITLE =
  "mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400";
export const FIELD_LABEL = "mb-1.5 block text-xs font-medium text-gray-600 dark:text-slate-400";
export const FIELD_INPUT =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-blue-500 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500";
export const BTN_PRIMARY =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
export const BTN_SECONDARY =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800";
