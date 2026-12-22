export interface CreateFeeStructureRequestDto {
  class_id?: number | string;
  /** বিভাগভিত্তিক ফি: with no class_id, the fee applies to every class of
   * this বিভাগ only (empty = সাধারণ, every বিভাগ). Ignored when class_id is set. */
  division_id?: number | string | null;
  name: string;
  amount: number | string;
  frequency: string;
  /** Free-text ফি ধরণ name, from the tenant's own FeeCategory picklist (see
   * fee-categories.* below) - defaults to "অন্যান্য" when omitted. */
  fee_type?: string;
  session_id?: number | string;
  /** @deprecated legacy fallback - resolved to a Session by matching name when session_id is absent. */
  academic_year?: string;
  /** Links this structure to one specific Exam (পরীক্ষার ফি only) - see
   * FeeStructure.examId. Pass "" or 0 on update to clear it. */
  exam_id?: number | string | null;
  /** মাঝ-সেশনে পরিবর্তন: also bring already-created, still fully unpaid
   * invoices in line with this structure (new amount, or removed when the
   * fee became "প্রযোজ্য নয়") - see FeeService.syncUnpaidInvoices. */
  apply_to_unpaid?: boolean;
  /** "YYYY-MM": with apply_to_unpaid, only MONTHLY invoices of this month
   * or later are touched (ignored for ONE_TIME/YEARLY). */
  from_month?: string;
}

export type UpdateFeeStructureRequestDto = Partial<CreateFeeStructureRequestDto> & {
  is_active?: boolean;
};

/** এক শ্রেণির নিজস্ব ফি অন্য শ্রেণিতে কপি - see FeeService.copyClassStructures. */
export interface CopyClassFeesRequestDto {
  source_class_id: number | string;
  target_class_ids: Array<number | string>;
  session_id: number | string;
  /** true = a target's existing own fee of the same ফি ধরণ is overwritten;
   * false = it is kept and that fee is skipped for that target. */
  overwrite?: boolean;
}

export interface InvoiceQueryDto {
  student_id?: string;
  status?: string;
  month?: string;
}

export interface PendingInvoicesQueryDto {
  limit?: number | string;
  offset?: number | string;
}

export interface OverdueFeesQueryDto {
  /// Matches student name (contains) or roll/registration no (exact).
  search?: string;
  class_id?: number | string;
}

export interface WaiveInvoiceRequestDto {
  amount: number | string;
  reason: string;
  /** "add" (default) tops up the existing waived amount by `amount`, for
   * incremental waiving. "set" replaces it outright with `amount` - used to
   * edit an already-recorded waiver (e.g. এহতেমাম correcting a mistake
   * after fully waiving an admission fee). */
  mode?: "add" | "set";
}

export interface SetStudentFeeDiscountRequestDto {
  /** 0 removes the standing discount for this fee structure. */
  amount: number | string;
  /** Required when amount > 0. */
  reason?: string;
}

export interface RecordPaymentRequestDto {
  amount: number | string;
  method: string;
  transaction_ref?: string;
  /// Which admin-configured manual payment method was used (optional).
  payment_method_setting_id?: number | string;
  note?: string;
  /// Backdate the payment (e.g. cash collected yesterday, entered today).
  /// Defaults to now when omitted.
  paid_at?: string;
  /// Receipt number shared by every payment of one collection (the first
  /// payment's "FR-000123"), so all their ledger entries carry the same
  /// number as the printed receipt. Omitted = FR-<this payment's own id>.
  receipt_no?: string;
}

/// পরীক্ষার ফি একসাথে গ্রহণ - pays the full remaining due of every listed
/// exam-fee invoice of one exam × class, one invoice at a time.
export interface BulkExamFeePaymentRequestDto {
  exam_id: number | string;
  class_id: number | string;
  invoice_ids: Array<number | string>;
  method: string;
  payment_method_setting_id?: number | string;
  transaction_ref?: string;
  note?: string;
  paid_at?: string;
  /// Guardian FEE_PAYMENT SMS per student - off unless explicitly asked for,
  /// since a whole class at once can mean a lot of SMS credit.
  notify_guardian?: boolean;
  /// Per-invoice amount when the collector edited it (less than the due);
  /// keyed by invoice id. Missing = the full due.
  amounts?: Record<string, number | string>;
}

/* ================= ফি ধরণ ব্যবস্থাপনা (settings CRUD) ================= */

export interface CreateFeeCategoryRequestDto {
  name: string;
  is_admission_type?: boolean;
  is_session_charge?: boolean;
}

export interface UpdateFeeCategoryRequestDto {
  name?: string;
  is_admission_type?: boolean;
  is_session_charge?: boolean;
  sort_order?: number;
  is_active?: boolean;
}

/* ================= MANUAL PAYMENT METHOD SETUP ================= */

export interface CreatePaymentMethodSettingRequestDto {
  method_type: string; // CASH / BKASH / NAGAD / BANK / OTHER
  label: string;
  account_name?: string;
  account_number?: string;
  bank_name?: string;
  branch?: string;
  instructions?: string;
}

export type UpdatePaymentMethodSettingRequestDto = Partial<CreatePaymentMethodSettingRequestDto> & {
  is_active?: boolean;
};
