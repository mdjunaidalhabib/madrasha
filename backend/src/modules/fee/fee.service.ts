import { Prisma } from "@prisma/client";
import { ApiError, BadRequestError, NotFoundError } from "../../shared/errors";
import { logger } from "../../shared/logger/logger";
import { feeRepository, FeeRepository } from "./fee.repository";
import { studentRepository } from "../students/student.repository";
import { notificationService } from "../notifications/notification.service";
import { accountService } from "../accounts/account.service";
import { logActivity } from "../../shared/utils/activity.util";
import { describeStudentsByClass } from "../../shared/utils/activityDetails";
import { autoRegisterOnInvoicePaid } from "../exam-candidate/exam-candidate.hooks";
import {
  BulkExamFeePaymentRequestDto,
  CreateFeeCategoryRequestDto,
  CopyClassFeesRequestDto,
  CreateFeeStructureRequestDto,
  CreatePaymentMethodSettingRequestDto,
  InvoiceQueryDto,
  OverdueFeesQueryDto,
  PendingInvoicesQueryDto,
  RecordPaymentRequestDto,
  SetStudentFeeDiscountRequestDto,
  UpdateFeeCategoryRequestDto,
  UpdateFeeStructureRequestDto,
  UpdatePaymentMethodSettingRequestDto,
  WaiveInvoiceRequestDto,
} from "./fee.dto";
import {
  DEFAULT_FEE_CATEGORY_NAME,
  EXAM_FEE_CATEGORY_NAME,
  FEE_FREQUENCIES,
  PAYMENT_METHODS,
  PAYMENT_METHOD_TYPES,
} from "./fee.constants";
import { t } from "../../shared/i18n";
import { feeScopeLevel, pickMostSpecificStructures, planInvoiceSync } from "./fee-override.util";
import { FeeCopyPlan, planSessionFeeCopy, sourceNames } from "./fee-copy-plan";
import { resolveInvoiceSessionId } from "./carry-forward.util";

const isEmpty = (value: unknown) =>
  value === undefined || value === null || String(value).trim() === "";

/** A "system" ফি ধরণ is one the billing logic itself depends on (ভর্তি-ধরণ,
 * সেশন চার্জ, পরীক্ষার ফি): it is locked - no rename, no delete, only
 * চালু/বন্ধ. Every other ফি ধরণ is a plain, fully editable label. */
export const isSystemFeeCategory = (cat: {
  name: string;
  isAdmissionType: boolean;
  isSessionCharge: boolean;
}): boolean => cat.isAdmissionType || cat.isSessionCharge || cat.name === EXAM_FEE_CATEGORY_NAME;

/** পরীক্ষার ফি is matched by its fixed name all over (exam fee sync, bulk
 * collect), so it is the one system ফি ধরণ whose name stays locked. */
export const canRenameFeeCategory = (cat: { name: string; systemKey?: string | null }) =>
  cat.systemKey !== "EXAM_FEE" && cat.name !== EXAM_FEE_CATEGORY_NAME;

const friendlyFailure = (logTag: string, err: unknown, friendlyMessage: string): never => {
  logger.error(logTag, err);
  throw new ApiError(friendlyMessage, 500);
};

/** allowZero: a class-specific fee may be ৳0 = "এই শ্রেণিতে প্রযোজ্য নয়" (it
 * replaces the general fee there and bills nothing - see
 * FeeRepository.findActiveStructuresForBilling). A general fee never may. */
const toAmount = (value: unknown, label: string, allowZero = false): number => {
  const amount = Number(value);
  if (Number.isNaN(amount) || amount < 0 || (!allowZero && amount === 0))
    throw new BadRequestError(t({ bn: `${label} অবশ্যই ধনাত্মক সংখ্যা হতে হবে`, en: `${label} must be a positive number` }));
  return amount;
};

const parseFromMonth = (value: unknown): string | undefined => {
  if (isEmpty(value)) return undefined;
  const month = String(value).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new BadRequestError(t({ bn: "মাস YYYY-MM আকারে দিন", en: "Month must be in YYYY-MM format" }));
  }
  return month;
};

const deriveStatus = (
  amount: number,
  paidAmount: number,
  waivedAmount = 0,
): "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED" => {
  const due = amount - paidAmount - waivedAmount;
  if (due <= 0.01) return waivedAmount > 0 ? "WAIVED" : "PAID";
  if (paidAmount > 0 || waivedAmount > 0) return "PARTIALLY_PAID";
  return "UNPAID";
};

/** Every {year, month} pair from startDate through endDate, inclusive,
 * walked in UTC (Session.startDate/endDate are DATE columns - no time
 * component - so UTC accessors avoid local-timezone drift). Naturally
 * yields an empty list when startDate is after endDate. */
const monthsInRange = (startDate: Date, endDate: Date): Array<{ year: number; month: number }> => {
  const months: Array<{ year: number; month: number }> = [];
  let year = startDate.getUTCFullYear();
  let month = startDate.getUTCMonth() + 1;
  const endYear = endDate.getUTCFullYear();
  const endMonth = endDate.getUTCMonth() + 1;

  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
};

/** How many MONTHLY invoices buildAutoInvoiceRows would create for one
 * structure right now: one per month from max(admissionDate, session start)
 * to min(session end, today); 0 when that window hasn't started yet. Mirrors
 * buildAutoInvoiceRows' clamping exactly (used by the pre-approval preview). */
export const countBillableMonthsNow = (
  session: { startDate: Date; endDate: Date },
  admissionDate: Date,
  today: Date = new Date(),
): number => {
  const effectiveStart = admissionDate > session.startDate ? admissionDate : session.startDate;
  const billableEnd = session.endDate < today ? session.endDate : today;
  if (effectiveStart > billableEnd) return 0;
  return monthsInRange(effectiveStart, billableEnd).length;
};

/** Builds the invoice rows for one student from every active fee structure
 * that applies to their class + session, for use at admission/transfer
 * time and by the daily current-month billing scheduler (see
 * generateCurrentMonthInvoices below). MONTHLY structures fan out into one
 * invoice per month, clamped on both ends:
 *  - never before the student's admission/transfer date, so a mid-session
 *    transfer never re-bills months the old session already covered;
 *  - PURE "BILL-AS-YOU-GO" (Option A): never past `today`, so approving an
 *    admission (or any other call site) can only ever create invoices for
 *    months that have actually started. "বকেয়া" (due) can therefore never
 *    include a month that hasn't arrived yet. Months after `today` are
 *    intentionally left ungenerated - they get created automatically, one
 *    at a time, by generateCurrentMonthInvoices() as each real month
 *    begins. This also makes re-running the same call later (e.g. the
 *    "বিদ্যমান সব ছাত্রের ফি সেট করুন" backfill) naturally top up any
 *    months that have since elapsed, since generateInvoicesOnTx skips
 *    whatever already exists. */
/** A standing discount (see StudentFeeDiscount) for one fee structure,
 * applied to every invoice buildAutoInvoiceRows generates for it - both at
 * admission approval and by the recurring monthly scheduler - so a
 * discount set once keeps applying for as long as the fee is billed. */
type FeeDiscount = { waivedAmount: number; reason: string; setById: number | null };

const applyDiscount = (
  row: { amount: any },
  discount: FeeDiscount | undefined,
): { waivedAmount: number; waiveReason: string | null; waivedById: number | null; waivedAt: Date | null; status: ReturnType<typeof deriveStatus> } => {
  if (!discount) {
    return { waivedAmount: 0, waiveReason: null, waivedById: null, waivedAt: null, status: "UNPAID" };
  }
  const waivedAmount = Math.min(discount.waivedAmount, Number(row.amount));
  return {
    waivedAmount,
    waiveReason: discount.reason,
    waivedById: discount.setById,
    waivedAt: new Date(),
    status: deriveStatus(Number(row.amount), 0, waivedAmount),
  };
};

const buildAutoInvoiceRows = (
  madrasaId: number,
  studentId: number,
  structures: Array<{ id: number; name: string; amount: any; frequency: string; examId?: number | null; siblingIds?: number[] }>,
  session: { startDate: Date; endDate: Date },
  admissionDate: Date,
  today: Date = new Date(),
  discountsByStructureId: Map<number, FeeDiscount> = new Map(),
) => {
  const rows: Array<{
    madrasaId: number;
    studentId: number;
    feeStructureId: number;
    title: string;
    amount: any;
    dueDate: Date;
    month: string | null;
    waivedAmount: number;
    waiveReason: string | null;
    waivedById: number | null;
    waivedAt: Date | null;
    status: ReturnType<typeof deriveStatus>;
    siblingIds?: number[];
    unlinkedWindow?: { from: Date; to: Date };
  }> = [];

  const effectiveStart = admissionDate > session.startDate ? admissionDate : session.startDate;
  const billableEnd = session.endDate < today ? session.endDate : today;
  // ONE_TIME/YEARLY due date. Admitted in advance into a session that hasn't
  // started yet (আগামী সেশনে ভর্তি): the admission fee is collected now, so
  // it's due on the billing day (never later than the session start) -
  // otherwise it'd hide from বকেয়া until the new year begins. Everyone else
  // keeps the old rule (admission date, or session start if earlier).
  const oneTimeDueDate =
    admissionDate < session.startDate && today < session.startDate ? today : effectiveStart;

  for (const structure of structures) {
    const discount = discountsByStructureId.get(structure.id);
    const unlinkedWindow = structure.examId == null ? { from: session.startDate, to: session.endDate } : undefined;

    if (structure.frequency !== "MONTHLY") {
      // ONE_TIME/YEARLY fees (admission fee, exam fee, etc.) are still
      // billed in full immediately - only recurring MONTHLY fees get the
      // bill-as-you-go treatment, since those are what compounded into a
      // full year's worth of premature "due" before this change.
      rows.push({
        madrasaId,
        studentId,
        feeStructureId: structure.id,
        title: structure.name,
        amount: structure.amount,
        dueDate: oneTimeDueDate,
        month: null,
        siblingIds: structure.siblingIds,
        unlinkedWindow,
        ...applyDiscount({ amount: structure.amount }, discount),
      });
      continue;
    }

    if (effectiveStart > billableEnd) continue; // nothing billable has started yet

    const months = monthsInRange(effectiveStart, billableEnd);
    for (const { year, month } of months) {
      const monthStr = `${year}-${String(month).padStart(2, "0")}`;
      const isFirstMonth =
        year === effectiveStart.getUTCFullYear() && month === effectiveStart.getUTCMonth() + 1;
      const dueDate = isFirstMonth ? effectiveStart : new Date(Date.UTC(year, month - 1, 10));
      rows.push({
        madrasaId,
        studentId,
        feeStructureId: structure.id,
        title: structure.name,
        amount: structure.amount,
        dueDate,
        month: monthStr,
        siblingIds: structure.siblingIds,
        unlinkedWindow,
        ...applyDiscount({ amount: structure.amount }, discount),
      });
    }
  }

  return rows;
};

export type AdmissionFeeStatusCode = "BILLED" | "SET" | "NOT_SET" | "NOT_APPLICABLE" | "EXEMPT" | "OFF";

export class FeeService {
  constructor(private readonly repository: FeeRepository = feeRepository) {}

  /** Resolves the Session a request refers to: session_id takes priority;
   * academic_year is accepted as a legacy fallback, matched against an
   * existing Session's name. Mirrors StudentService.resolveSession. */
  private async resolveSession(
    madrasaId: number,
    dto: { session_id?: number | string; academic_year?: string },
  ) {
    if (!isEmpty(dto.session_id)) {
      const session = await this.repository.findSessionForTenant(madrasaId, Number(dto.session_id));
      if (!session) throw new BadRequestError(t({ bn: "নির্বাচিত সেশন পাওয়া যায়নি", en: "Selected session not found" }));
      return session;
    }
    if (!isEmpty(dto.academic_year)) {
      const session = await this.repository.findSessionByNameForTenant(
        madrasaId,
        String(dto.academic_year),
      );
      if (session) return session;
    }
    throw new BadRequestError(t({ bn: "session_id আবশ্যক", en: "session_id is required" }));
  }

  /* ================= FEE STRUCTURE ================= */

  async listStructures(
    madrasaId: number,
    classId?: number,
    sessionId?: number,
    academicYear?: string,
  ) {
    try {
      const [structures, categories] = await Promise.all([
        this.repository.findStructures(madrasaId, classId, sessionId, academicYear),
        this.getCategories(madrasaId),
      ]);
      // Display order follows ফি ধরণ সেটিংস (FeeCategory.sortOrder), not
      // FeeStructure.id - feeType is a free-text label decoupled from
      // FeeCategory (see fee.constants.ts), so it's matched by name here.
      // Same-category rows (e.g. one পরীক্ষার ফি per exam) then fall back to
      // their linked Exam's sortOrder (মাসিক/প্রথম/দ্বিতীয়/বার্ষিক).
      const categoryOrder = new Map(categories.map((c) => [c.name, c.sortOrder]));
      return [...structures].sort((a, b) => {
        const orderA = categoryOrder.get(a.feeType) ?? Number.MAX_SAFE_INTEGER;
        const orderB = categoryOrder.get(b.feeType) ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        const examOrderA = a.exam?.sortOrder ?? 0;
        const examOrderB = b.exam?.sortOrder ?? 0;
        if (examOrderA !== examOrderB) return examOrderA - examOrderB;
        return a.id - b.id;
      });
    } catch (err) {
      return friendlyFailure("listFeeStructures error:", err, t({ bn: "ফি কাঠামো লোড করা যায়নি", en: "Failed to load fee structures" }));
    }
  }

  /** Backs the "যুক্ত পরীক্ষা" picker on the ফি কাঠামো form - see
   * FeeRepository.findExamsForTenant for why this is its own fee-scoped
   * lookup rather than reusing GET /exams. */
  async listExamsForFeeLinking(madrasaId: number) {
    try {
      return await this.repository.findExamsForTenant(madrasaId);
    } catch (err) {
      return friendlyFailure("listExamsForFeeLinking error:", err, t({ bn: "পরীক্ষার তালিকা লোড করা যায়নি", en: "Failed to load exams" }));
    }
  }

  /** Validates that `examId` (if given) belongs to this tenant, resolving it
   * to a plain number (or null when omitted/cleared). Shared by
   * createStructure/updateStructure - see FeeStructure.examId. */
  private async resolveExamId(
    madrasaId: number,
    examId: CreateFeeStructureRequestDto["exam_id"],
  ): Promise<number | null> {
    if (isEmpty(examId)) return null;
    const id = Number(examId);
    const exams = await this.repository.findExamsForTenant(madrasaId);
    if (!exams.some((e) => e.id === id)) {
      throw new BadRequestError(t({ bn: "নির্বাচিত পরীক্ষা খুঁজে পাওয়া যায়নি", en: "The selected exam was not found" }));
    }
    return id;
  }

  /** Where a fee row applies: one class, one বিভাগ (every class of it), or
   * general (both null). A class row never carries a divisionId. */
  private async resolveScope(
    madrasaId: number,
    classValue: unknown,
    divisionValue: unknown,
  ): Promise<{ classId: number | null; divisionId: number | null }> {
    const classId = !isEmpty(classValue) && Number(classValue) > 0 ? Number(classValue) : null;
    if (classId != null) return { classId, divisionId: null };
    const divisionId = !isEmpty(divisionValue) && Number(divisionValue) > 0 ? Number(divisionValue) : null;
    if (divisionId != null && !(await this.repository.findTenantDivisionIds(madrasaId)).includes(divisionId)) {
      throw new BadRequestError(t({ bn: "নির্বাচিত বিভাগ খুঁজে পাওয়া যায়নি", en: "The selected division was not found" }));
    }
    return { classId: null, divisionId };
  }

  async createStructure(madrasaId: number, dto: CreateFeeStructureRequestDto) {
    if (isEmpty(dto.name) || isEmpty(dto.amount) || isEmpty(dto.frequency)) {
      throw new BadRequestError(t({ bn: "নাম, পরিমাণ ও ফ্রিকোয়েন্সি আবশ্যক", en: "name, amount and frequency are required" }));
    }
    if (!FEE_FREQUENCIES.includes(dto.frequency as any)) {
      throw new BadRequestError(t({ bn: "frequency অবশ্যই ONE_TIME, MONTHLY অথবা YEARLY হতে হবে", en: "frequency must be ONE_TIME, MONTHLY or YEARLY" }));
    }
    const scope = await this.resolveScope(madrasaId, dto.class_id, dto.division_id);
    // ৳0 = "প্রযোজ্য নয়" - only on a class or বিভাগ row (it replaces a wider fee).
    const amount = toAmount(dto.amount, "amount", scope.classId != null || scope.divisionId != null);
    const fromMonth = parseFromMonth(dto.from_month);
    const session = await this.resolveSession(madrasaId, dto);
    const examId = await this.resolveExamId(madrasaId, dto.exam_id);
    const feeType = isEmpty(dto.fee_type) ? DEFAULT_FEE_CATEGORY_NAME : String(dto.fee_type).trim();
    await this.assertCategoryOn(madrasaId, feeType);

    let created: { id: number };
    try {
      created = await this.repository.createStructure(madrasaId, {
        classId: scope.classId,
        divisionId: scope.divisionId,
        name: String(dto.name).trim(),
        amount,
        frequency: dto.frequency,
        feeType,
        sessionId: session.id,
        academicYear: session.name,
        examId,
      });
    } catch (err) {
      return friendlyFailure("createFeeStructure error:", err, t({ bn: "ফি কাঠামো তৈরি করা যায়নি", en: "Failed to create fee structure" }));
    }
    const sync = dto.apply_to_unpaid ? await this.syncUnpaidInvoices(madrasaId, created.id, fromMonth) : null;
    return { id: created.id, sync };
  }

  async updateStructure(id: number, madrasaId: number, dto: UpdateFeeStructureRequestDto) {
    const current = await this.repository.findStructureForTenant(id, madrasaId);
    if (!current) throw new NotFoundError(t({ bn: "ফি কাঠামো পাওয়া যায়নি", en: "Fee structure not found" }));
    const fromMonth = parseFromMonth(dto.from_month);

    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = String(dto.name).trim();
    if (dto.class_id !== undefined || dto.division_id !== undefined) {
      const scope = await this.resolveScope(
        madrasaId,
        dto.class_id !== undefined ? dto.class_id : current.classId,
        dto.division_id !== undefined ? dto.division_id : current.divisionId,
      );
      data.classId = scope.classId;
      data.divisionId = scope.divisionId;
    }
    if (dto.amount !== undefined) {
      const classId = data.classId !== undefined ? data.classId : current.classId;
      const divisionId = data.divisionId !== undefined ? data.divisionId : current.divisionId;
      data.amount = toAmount(dto.amount, "amount", classId != null || divisionId != null);
    }
    if (dto.is_active !== undefined) data.isActive = Boolean(dto.is_active);
    if (dto.frequency !== undefined) {
      if (!FEE_FREQUENCIES.includes(dto.frequency as any)) {
        throw new BadRequestError(t({ bn: "frequency অবশ্যই ONE_TIME, MONTHLY অথবা YEARLY হতে হবে", en: "frequency must be ONE_TIME, MONTHLY or YEARLY" }));
      }
      data.frequency = dto.frequency;
    }
    if (dto.fee_type !== undefined) {
      data.feeType = isEmpty(dto.fee_type) ? DEFAULT_FEE_CATEGORY_NAME : String(dto.fee_type).trim();
    }
    if (dto.session_id !== undefined || dto.academic_year !== undefined) {
      const session = await this.resolveSession(madrasaId, dto);
      data.sessionId = session.id;
      data.academicYear = session.name;
    }
    if (dto.exam_id !== undefined) {
      data.examId = await this.resolveExamId(madrasaId, dto.exam_id);
    }
    if (!Object.keys(data).length) throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));

    // A পরীক্ষার ফি row is switched on only through ইহতেমাম's per-exam
    // switch (ExamFeeService.setFeeActive), which checks the exam is on.
    if (data.isActive === true) {
      const existing = current;
      if (existing?.examId) {
        throw new BadRequestError(t({ bn: "পরীক্ষার ফি 'পরীক্ষার ফি' টেবিলের চালু/বন্ধ সুইচ থেকে চালু করুন", en: "Enable exam fees from the on/off switch in the 'Exam fee' table" }));
      }
      await this.assertCategoryOn(madrasaId, String(data.feeType ?? existing.feeType));
    }

    try {
      const result = await this.repository.updateStructure(id, madrasaId, data);
      if (!result.count) throw new NotFoundError(t({ bn: "ফি কাঠামো পাওয়া যায়নি", en: "Fee structure not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      return friendlyFailure("updateFeeStructure error:", err, t({ bn: "ফি কাঠামো আপডেট করা যায়নি", en: "Failed to update fee structure" }));
    }
    const sync = dto.apply_to_unpaid ? await this.syncUnpaidInvoices(madrasaId, id, fromMonth) : null;
    return { id, sync };
  }

  /** মাঝ-সেশনে পরিবর্তন: brings already-created, still fully unpaid invoices
   * (no payment, not মওকুফ, not carried forward) of one fee in line with
   * what now applies. Every row of the same fee (name + ফি ধরণ + exam, same
   * session) is a source, so an invoice billed under the general row is
   * moved to the class row and vice versa.
   *
   *  - Class-specific row, active: that class's unpaid invoices take its
   *    amount (৳0 = "প্রযোজ্য নয়" removes them).
   *  - Class-specific row, switched off (= back to the general fee): that
   *    class's unpaid invoices take the active general row's amount, or are
   *    removed when there is no general fee.
   *  - General row, active: its unpaid invoices are re-priced, except in
   *    classes that have their own active fee. A general row switched off
   *    touches nothing.
   *
   * fromMonth limits MONTHLY invoices to that month onward; one-time/yearly
   * invoices are always included. Paid/partly-paid invoices are never
   * touched - collected money and receipts stay exactly as they were. */
  /** Which students' invoices one row of a fee key speaks for:
   *  - class row: that class;
   *  - বিভাগ row: the classes of that বিভাগ, minus classes with their own
   *    active row;
   *  - general row: every class, minus classes with their own active row and
   *    বিভাগ with an active বিভাগ row. */
  private syncScope(
    keyRows: Array<{ classId: number | null; divisionId: number | null; isActive: boolean }>,
    scope: { classId: number | null; divisionId: number | null },
  ) {
    if (scope.classId != null) return { classId: scope.classId };
    const excludeClassIds = keyRows.filter((r) => r.classId != null && r.isActive).map((r) => r.classId as number);
    if (scope.divisionId != null) return { divisionId: scope.divisionId, excludeClassIds };
    const excludeDivisionIds = keyRows
      .filter((r) => r.classId == null && r.divisionId != null && r.isActive)
      .map((r) => r.divisionId as number);
    return { excludeClassIds, excludeDivisionIds };
  }

  /** How many invoices "অপরিশোধিত ইনভয়েসও আপডেট করুন" could touch for this
   * fee key in this scope - the admin shows that checkbox only when > 0.
   * Same scope rule as syncUnpaidInvoices (see syncScope). Read-only. */
  async countSyncableInvoices(
    madrasaId: number,
    query: {
      session_id?: unknown;
      name?: unknown;
      fee_type?: unknown;
      exam_id?: unknown;
      class_id?: unknown;
      division_id?: unknown;
    },
  ) {
    const sessionId = Number(query.session_id);
    const name = String(query.name ?? "").trim();
    const feeType = String(query.fee_type ?? "").trim();
    if (!Number.isInteger(sessionId) || sessionId <= 0 || !name || !feeType) return { count: 0 };
    const examId = query.exam_id != null && query.exam_id !== "" ? Number(query.exam_id) : null;
    const classId = query.class_id != null && query.class_id !== "" ? Number(query.class_id) : null;
    const divisionId =
      classId == null && query.division_id != null && query.division_id !== "" ? Number(query.division_id) : null;

    const keyRows = await this.repository.findStructuresForKey(madrasaId, sessionId, { name, feeType, examId });
    if (!keyRows.length) return { count: 0 };
    const invoices = await this.repository.findSyncableInvoices(
      madrasaId,
      keyRows.map((r) => r.id),
      this.syncScope(keyRows, { classId, divisionId }),
    );
    return { count: invoices.length };
  }

  async syncUnpaidInvoices(madrasaId: number, structureId: number, fromMonth?: string) {
    const none = { updated: 0, removed: 0 };
    const structure = await this.repository.findStructureForTenant(structureId, madrasaId);
    if (!structure) return none;
    const level = feeScopeLevel(structure);
    if (level === 0 && !structure.isActive) return none;

    const keyRows = await this.repository.findStructuresForKey(madrasaId, structure.sessionId, structure);
    // A class/বিভাগ row switched off falls back to the next wider active row:
    // class → its বিভাগ's row → general; বিভাগ → general.
    const general = keyRows.find((r) => r.classId == null && r.divisionId == null && r.isActive) ?? null;
    let target: { id: number; name: string; amount: unknown } | null = structure.isActive ? structure : general;
    if (!structure.isActive && level === 2) {
      const classDivisionId = await this.repository.findClassDivisionId(structure.classId as number);
      const ofDivision =
        classDivisionId != null
          ? keyRows.find((r) => r.classId == null && r.divisionId === classDivisionId && r.isActive)
          : undefined;
      target = ofDivision ?? general;
    }

    const invoices = await this.repository.findSyncableInvoices(
      madrasaId,
      keyRows.map((r) => r.id),
      {
        ...this.syncScope(keyRows, structure),
        fromMonth: structure.frequency === "MONTHLY" ? fromMonth : undefined,
      },
    );
    if (!invoices.length) return none;

    const plan = planInvoiceSync(
      invoices.map((i) => ({ ...i, waivedAmount: Number(i.waivedAmount) })),
      target ? { id: target.id, name: target.name, amount: Number(target.amount) } : null,
    );
    const updates = plan.updates.map((u) => ({
      id: u.id,
      data: { ...u.data, status: deriveStatus(u.data.amount, 0, u.data.waivedAmount) },
    }));
    return this.repository.runTransaction((tx) => this.repository.applyInvoiceSyncOnTx(tx, updates, plan.deleteIds));
  }

  /** এক শ্রেণির নিজস্ব ফি অন্য শ্রেণিতে কপি: every own (class-specific,
   * non-exam) fee of the source class in this session is created - or, with
   * overwrite, updated - on each target class, then each target is billed
   * the usual way (backfill). Fees the source only inherits from "সাধারণ"
   * need no copy: the targets inherit them too. */
  async copyClassStructures(madrasaId: number, dto: CopyClassFeesRequestDto) {
    const sourceClassId = Number(dto.source_class_id);
    const targetIds = [...new Set((dto.target_class_ids ?? []).map(Number))].filter(
      (id) => Number.isInteger(id) && id > 0 && id !== sourceClassId,
    );
    if (!sourceClassId || !targetIds.length) {
      throw new BadRequestError(t({ bn: "উৎস ও লক্ষ্য শ্রেণি বাছাই করুন", en: "Choose the source and target classes" }));
    }
    const session = await this.resolveSession(madrasaId, { session_id: dto.session_id });
    const validTargets = await this.repository.findClassIdsForTenant(madrasaId, targetIds);
    if (validTargets.length !== targetIds.length) {
      throw new BadRequestError(t({ bn: "নির্বাচিত শ্রেণি খুঁজে পাওয়া যায়নি", en: "A selected class was not found" }));
    }

    const sourceRows = await this.repository.findOwnStructures(madrasaId, sourceClassId, session.id);
    if (!sourceRows.length) {
      throw new BadRequestError(t({ bn: "উৎস শ্রেণির নিজস্ব কোনো ফি নেই", en: "The source class has no own fees" }));
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;
    try {
      for (const targetId of targetIds) {
        const existing = await this.repository.findOwnStructures(madrasaId, targetId, session.id);
        for (const src of sourceRows) {
          const match = existing.find((e) => e.name === src.name && e.feeType === src.feeType);
          if (match && !dto.overwrite) {
            skipped += 1;
            continue;
          }
          const data = {
            name: src.name,
            amount: src.amount,
            frequency: src.frequency,
            feeType: src.feeType,
            isActive: src.isActive,
          };
          if (match) {
            await this.repository.updateStructure(match.id, madrasaId, data);
            updated += 1;
          } else {
            await this.repository.createStructure(madrasaId, {
              ...data,
              classId: targetId,
              sessionId: session.id,
              academicYear: session.name,
              examId: null,
            });
            created += 1;
          }
        }
      }
    } catch (err) {
      return friendlyFailure("copyClassFees error:", err, t({ bn: "ফি কপি করা যায়নি", en: "Failed to copy fees" }));
    }

    let invoicesCreated = 0;
    for (const targetId of targetIds) {
      try {
        invoicesCreated += (await this.backfillInvoicesForAllStudents(madrasaId, targetId, session.id)).invoicesCreated;
      } catch (err) {
        logger.error("COPY CLASS FEES BACKFILL ERROR:", err);
      }
    }
    return { created, updated, skipped, invoicesCreated };
  }

  /** A fee of a switched-off ফি ধরণ would never bill (see
   * findActiveStructuresForBilling) - say so instead of saving it silently. */
  private async assertCategoryOn(madrasaId: number, feeType: string) {
    if (await this.repository.isCategoryOff(madrasaId, feeType)) {
      throw new BadRequestError(
        t({ bn: `"${feeType}" ফি ধরণটি বন্ধ আছে — আগে ফি ধরণ সেটিংস থেকে চালু করুন`, en: `The fee type "${feeType}" is off — switch it on from Fee type settings first` }),
      );
    }
  }

  async deleteStructure(id: number, madrasaId: number) {
    const current = await this.repository.findStructureForTenant(id, madrasaId);
    if (current?.examId) {
      throw new BadRequestError(t({ bn: "পরীক্ষার ফি 'পরীক্ষার ফি' টেবিল থেকে বন্ধ করুন", en: "Switch exam fees off from the 'Exam fee' table" }));
    }
    try {
      const result = await this.repository.deleteStructure(id, madrasaId);
      if (!result.count) throw new NotFoundError(t({ bn: "ফি কাঠামো পাওয়া যায়নি", en: "Fee structure not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      return friendlyFailure("deleteFeeStructure error:", err, t({ bn: "ফি কাঠামো মুছে ফেলা যায়নি", en: "Failed to delete fee structure" }));
    }
  }

  /* ================= ফি ধরণ (FeeCategory) ================= */

  /** Every ফি ধরণ for this tenant (active + inactive, for the settings
   * page) - lazily seeds the starter picklist (see fee.constants.ts
   * FEE_CATEGORY_DEFAULTS) the first time a tenant has none yet, same "seed
   * once, then let the admin freely edit" pattern as
   * AccountService.getOptions/seedDefaultFunds. Each row carries `isSystem`
   * (see isSystemFeeCategory) so the UI can lock rename/delete. */
  async getCategories(madrasaId: number) {
    try {
      const count = await this.repository.countCategories(madrasaId);
      if (count === 0) await this.repository.seedDefaultCategories(madrasaId);
      else await this.repository.ensureSessionChargeCategory(madrasaId);
      const rows = await this.repository.findCategories(madrasaId);
      return rows.map((row) => ({ ...row, isSystem: isSystemFeeCategory(row), canRename: canRenameFeeCategory(row) }));
    } catch (err) {
      return friendlyFailure("getFeeCategories error:", err, t({ bn: "ফি ধরণ লোড করা যায়নি", en: "Failed to load fee categories" }));
    }
  }

  /** Drops the fee structures this student must not be billed for (ফি ধরণ
   * flags are DB-driven, never hardcoded names):
   *  - ভর্তি-ধরণের ফি (নতুন ভর্তি ফি): only a NEW student admitted into this
   *    session pays it; a পুরাতন student never does.
   *  - সেশন চার্জ (পুরাতন ভর্তি ফি): billed only to a পুরাতন student - carried
   *    in by প্রমোশন, or re-admitted (পুনঃভর্তি) into this session, see
   *    FeeRepository.findContinuingKind.
   *  - ভর্তি ফরম (system key ADMISSION_FORM): a new student and a পুনঃভর্তি
   *    student pay it; a promoted student does not. Switching
   *    the "সেশন চার্জ" ফি ধরণ off also switches its fee structures off
   *    (see updateCategory), so students then move up with no charge at all.
   * Promotion history is only looked up when such a fee is present. */
  private async applyBillingRules<T extends { feeType: string }>(
    madrasaId: number,
    studentId: number,
    sessionName: string,
    structures: T[],
  ): Promise<T[]> {
    if (!structures.length) return structures;
    const [admissionNames, sessionChargeNames] = await Promise.all([
      this.repository.findAdmissionCategoryNames(madrasaId),
      this.repository.findSessionChargeCategoryNames(madrasaId),
    ]);
    const admission = new Set(admissionNames);
    const sessionCharge = new Set(sessionChargeNames);
    const hasAdmission = structures.some((s) => admission.has(s.feeType));
    const hasSessionCharge = structures.some((s) => sessionCharge.has(s.feeType));
    if (!hasAdmission && !hasSessionCharge) return structures;

    const kind = await this.repository.findContinuingKind(madrasaId, studentId, sessionName);
    if (kind == null) return structures.filter((s) => !sessionCharge.has(s.feeType));
    // পুনঃভর্তি ছাত্র নতুন করে ভর্তি ফরম পূরণ করে, তাই ভর্তি ফরম ফি দেয়;
    // প্রমোশনের ছাত্র দেয় না।
    const formNames = kind === "readmitted" ? new Set(await this.repository.findAdmissionFormCategoryNames(madrasaId)) : null;
    return structures.filter((s) => !admission.has(s.feeType) || (formNames?.has(s.feeType) ?? false));
  }

  /** Active category names flagged isAdmissionType - replaces the old
   * hardcoded feeType === "ADMISSION" checks (see FeeCategory in
   * fee.prisma). Goes through getCategories() first so a tenant that has
   * never opened ফি ধরণ সেটিংস still gets the starter picklist seeded (and
   * therefore still bills its ভর্তি ফি at admission submission)
   * automatically. */
  async getAdmissionCategoryNames(madrasaId: number) {
    await this.getCategories(madrasaId);
    return this.repository.findAdmissionCategoryNames(madrasaId);
  }

  /** A new ফি ধরণ is always a regular one - billing timing (ভর্তি / সেশন
   * চার্জ) belongs only to the seeded system ফি ধরণ, so dto.is_admission_type
   * / is_session_charge are ignored (kept in the DTO for old clients). */
  async createCategory(madrasaId: number, dto: CreateFeeCategoryRequestDto) {
    const name = String(dto.name || "").trim();
    if (!name) throw new BadRequestError(t({ bn: "নাম দিন", en: "Enter a name" }));
    await this.assertCategoryNameFree(madrasaId, name);

    try {
      const sortOrder = await this.repository.nextCategorySortOrder(madrasaId);
      await this.repository.createCategory({
        madrasaId,
        name,
        isAdmissionType: false,
        isSessionCharge: false,
        sortOrder,
      });
    } catch (err) {
      return friendlyFailure("createFeeCategory error:", err, t({ bn: "ফি ধরণ তৈরি করা যায়নি", en: "Failed to create fee category" }));
    }
  }

  /** Billing-timing flags (dto.is_admission_type / is_session_charge) are
   * never changed here. A system ফি ধরণ (isSystemFeeCategory) can't be
   * renamed - only switched on/off or reordered; resending its own name is
   * a no-op. */
  async updateCategory(id: number, madrasaId: number, dto: UpdateFeeCategoryRequestDto) {
    const existing = await this.repository.findCategoryForTenant(id, madrasaId);
    if (!existing) throw new NotFoundError(t({ bn: "ফি ধরণ পাওয়া যায়নি", en: "Fee category not found" }));
    const data: Record<string, unknown> = {};
    let newName: string | null = null;
    if (dto.name !== undefined) {
      const name = String(dto.name).trim();
      if (!name) throw new BadRequestError(t({ bn: "নাম দিন", en: "Enter a name" }));
      if (name !== existing.name) {
        if (!canRenameFeeCategory(existing)) {
          throw new BadRequestError(t({ bn: "পরীক্ষার ফি-র নাম বদলানো যায় না, শুধু চালু/বন্ধ করা যায়", en: "The exam fee type can't be renamed, only switched on/off" }));
        }
        await this.assertCategoryNameFree(madrasaId, name, id);
        newName = name;
      }
    }
    if (dto.sort_order !== undefined) data.sortOrder = Number(dto.sort_order);
    if (dto.is_active !== undefined) data.isActive = Boolean(dto.is_active);
    if (!Object.keys(data).length && newName == null) {
      throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));
    }

    try {
      // নাম বদল: ফি কাঠামো ও অপরিশোধিত ইনভয়েসও একসাথে (billing rules match by name).
      if (newName != null) await this.repository.renameCategoryCascade(madrasaId, id, existing.name, newName);
      if (Object.keys(data).length) await this.repository.updateCategory(id, data);
      // Turning a ফি ধরণ off/on should also stop/resume billing for every
      // FeeStructure already using it - not just hide it from the picklist
      // (see FeeRepository.updateStructuresActiveByFeeType).
      if (data.isActive !== undefined) {
        await this.repository.updateStructuresActiveByFeeType(
          madrasaId,
          newName ?? existing.name,
          data.isActive as boolean,
        );
        // পরীক্ষার ফি বন্ধ = কারো কাছে আর পাওনা নয়, same as switching one
        // exam's fee off (ExamFeeService.deactivateFee); ইহতেমাম switching an
        // exam's fee on again re-issues them.
        if (data.isActive === false && existing.name === EXAM_FEE_CATEGORY_NAME) {
          await this.repository.withdrawUntouchedInvoicesByFeeType(madrasaId, existing.name);
        }
      }
    } catch (err) {
      return friendlyFailure("updateFeeCategory error:", err, t({ bn: "ফি ধরণ আপডেট করা যায়নি", en: "Failed to update fee category" }));
    }
  }

  private async assertCategoryNameFree(madrasaId: number, name: string, excludeId?: number) {
    if (await this.repository.findCategoryByName(madrasaId, name, excludeId)) {
      throw new BadRequestError(t({ bn: "এই নামে আরেকটি ফি ধরণ আছে", en: "Another fee type already has this name" }));
    }
  }

  /** A system ফি ধরণ (isSystemFeeCategory) can't be deleted - switch it off. */
  async deleteCategory(id: number, madrasaId: number) {
    const existing = await this.repository.findCategoryForTenant(id, madrasaId);
    if (!existing) throw new NotFoundError(t({ bn: "ফি ধরণ পাওয়া যায়নি", en: "Fee category not found" }));
    if (isSystemFeeCategory(existing)) {
      throw new BadRequestError(t({ bn: "সিস্টেম ফি ধরণ ডিলিট করা যায় না — দরকার না হলে বন্ধ করে দিন", en: "System fee types can't be deleted — switch it off instead" }));
    }

    try {
      await this.repository.deleteCategory(id);
    } catch (err) {
      return friendlyFailure("deleteFeeCategory error:", err, t({ bn: "ফি ধরণ মুছে ফেলা যায়নি", en: "Failed to delete fee category" }));
    }
  }

  /* ================= INVOICE GENERATION ================= */

  /** Auto-bills a single student right at admission/transfer: every active
   * fee structure for their class + session is turned into invoice(s)
   * immediately, so office staff no longer has to run "generate" by hand.
   * Safe to call more than once for the same student (e.g. re-admission,
   * session transfer) - the same unique constraint that protects
   * generateInvoices() silently skips anything already billed. Never
   * throws: a billing hiccup must not block admission/transfer, so
   * failures are logged and swallowed by the caller-side convention
   * already used for guardian provisioning. */
  async autoGenerateInvoicesForStudent(
    madrasaId: number,
    studentId: number,
    classId: number,
    sessionId: number,
    admissionDate: Date,
    feeTypes?: string[],
  ) {
    const session = await this.repository.findSessionForTenant(madrasaId, sessionId);
    if (!session) return { created: 0 };

    let structures = await this.repository.findActiveStructuresForBilling(
      madrasaId,
      classId,
      sessionId,
      feeTypes,
    );
    if (structures.length === 0) return { created: 0 };

    structures = await this.applyBillingRules(madrasaId, studentId, session.name, structures);
    if (structures.length === 0) return { created: 0 };

    const discounts = await this.repository.findDiscountsForStudent(madrasaId, studentId);
    const discountsByStructureId = new Map(
      discounts.map((d) => [
        d.feeStructureId,
        { waivedAmount: Number(d.waivedAmount), reason: d.reason, setById: d.setById },
      ]),
    );

    const rows = buildAutoInvoiceRows(
      madrasaId,
      studentId,
      structures,
      session,
      admissionDate,
      undefined,
      discountsByStructureId,
    );
    if (rows.length === 0) return { created: 0 };

    const created = await this.repository.runTransaction((tx) =>
      this.repository.generateInvoicesOnTx(tx, rows as any),
    );
    return { created };
  }

  /* ================= PRE-APPROVAL FEE PREVIEW & DISCOUNTS ================= */

  /** The determined fee list for one student's class/session - every active
   * FeeStructure that would get billed by autoGenerateInvoicesForStudent,
   * merged with any standing StudentFeeDiscount already set for it. Used by
   * the "পেন্ডিং ভর্তি অনুমোদন" page so a Muhtamim can see (and waive/reduce)
   * what a pending applicant will owe before ever approving them - no
   * Invoice rows exist yet at that point (see StudentService.approveAdmission). */
  async previewStudentFees(madrasaId: number, studentId: number, today: Date = new Date()) {
    const student = await studentRepository.findByIdForTenant(studentId, madrasaId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));

    // An applicant for the upcoming session must preview the fees they'll
    // actually be billed - carry the current session's fees over if that
    // session has none yet (no-op otherwise; see ensureSessionFeeStructures).
    try {
      await this.ensureSessionFeeStructures(madrasaId, student.sessionId);
    } catch (err) {
      logger.error("ENSURE UPCOMING-SESSION FEES (preview) ERROR:", err);
    }

    const session = await this.repository.findSessionForTenant(madrasaId, student.sessionId);
    const structures = await this.applyBillingRules(
      madrasaId,
      studentId,
      session?.name ?? student.academicYear,
      await this.repository.findActiveStructuresForBilling(madrasaId, student.classId, student.sessionId),
    );
    const [discounts, admissionNames] = await Promise.all([
      this.repository.findDiscountsForStudent(madrasaId, studentId),
      this.repository.findAdmissionCategoryNames(madrasaId),
    ]);
    const discountByStructureId = new Map(discounts.map((d) => [d.feeStructureId, d]));
    const admissionTypes = new Set(admissionNames);

    // What approval (StudentService.approveAdmission ->
    // autoGenerateInvoicesForStudent -> buildAutoInvoiceRows) would bill if it
    // ran today: no session = nothing; non-MONTHLY = 1 invoice; MONTHLY = one
    // per month already started (see countBillableMonthsNow).
    const admissionDate = student.admissionDate ?? today;
    const monthsNow = session ? countBillableMonthsNow(session, admissionDate, today) : 0;

    return structures.map((structure) => {
      const discount = discountByStructureId.get(structure.id);
      const billedNowCount = !session ? 0 : structure.frequency === "MONTHLY" ? monthsNow : 1;
      return {
        feeStructureId: structure.id,
        name: structure.name,
        feeType: structure.feeType,
        frequency: structure.frequency,
        amount: Number(structure.amount),
        waivedAmount: discount ? Number(discount.waivedAmount) : 0,
        reason: discount?.reason ?? null,
        examLinked: structure.examId != null,
        admissionType: admissionTypes.has(structure.feeType),
        billedNowCount,
      };
    });
  }

  /** Why each ভর্তি-related fee does or doesn't bill for one student, in the
   * same terms applyBillingRules uses. Read-only.
   *  BILLED = an invoice exists · SET = applies, amount set, not billed yet ·
   *  NOT_SET = applies but no fee is set for the class/session ·
   *  NOT_APPLICABLE = not for this kind of student · EXEMPT = ৳0 on purpose ·
   *  OFF = the ফি ধরণ is switched off.
   * `warn` marks a missing main ভর্তি ফি (নতুন / পুরাতন). A missing ভর্তি ফরম
   * fee doesn't warn - many institutions simply don't charge one. */
  async admissionFeeStatus(madrasaId: number, studentId: number) {
    const student = await studentRepository.findByIdForTenant(studentId, madrasaId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));

    const session = await this.repository.findSessionForTenant(madrasaId, student.sessionId);
    const sessionName = session?.name ?? student.academicYear;
    const [categories, structures, kind, billed] = await Promise.all([
      this.repository.findAdmissionRelatedCategories(madrasaId),
      this.repository.findActiveStructuresForBilling(madrasaId, student.classId, student.sessionId, undefined, true),
      this.repository.findContinuingKind(madrasaId, studentId, sessionName),
      this.repository.findBilledAmountsByFeeType(madrasaId, studentId, student.sessionId),
    ]);

    const fees = categories.map((cat) => {
      const isForm = cat.systemKey === "ADMISSION_FORM";
      const applies = cat.isSessionCharge ? kind != null : kind == null || (kind === "readmitted" && isForm);
      const rows = structures.filter((s) => s.feeType === cat.name);
      const setAmount = rows.reduce((sum, s) => sum + Number(s.amount), 0);
      const billedAmount = billed.get(cat.name);

      let status: AdmissionFeeStatusCode;
      if (billedAmount !== undefined) status = "BILLED";
      else if (!applies) status = "NOT_APPLICABLE";
      else if (!cat.isActive) status = "OFF";
      else if (setAmount > 0) status = "SET";
      else status = rows.length ? "EXEMPT" : "NOT_SET";

      return {
        name: cat.name,
        status,
        amount: status === "BILLED" ? billedAmount! : status === "SET" ? setAmount : null,
        warn: status === "NOT_SET" && !isForm,
      };
    });

    return {
      student_kind: kind === "promoted" ? "PROMOTED" : kind === "readmitted" ? "READMITTED" : "NEW",
      approved: student.admissionStatus === "APPROVED",
      class_name: student.classRef?.nameBn ?? null,
      session_name: sessionName,
      fees,
    };
  }

  /** Combined total for a bulk approve on the "পেন্ডিং ভর্তি অনুমোদন" page:
   * per student, previewStudentFees' rows net of discount - now_total is what
   * approving them all today bills (net x billedNowCount), monthly_total the
   * recurring per-month amount. Ids not found in this tenant are skipped and
   * not counted. Same side effect as the single preview
   * (ensureSessionFeeStructures), nothing else is written. */
  async previewStudentFeesSummary(madrasaId: number, studentIds: unknown[], today: Date = new Date()) {
    const MAX_IDS = 500;
    const ids = [
      ...new Set(
        (Array.isArray(studentIds) ? studentIds : [])
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
    if (ids.length > MAX_IDS) {
      throw new BadRequestError(
        t({ bn: `একসাথে সর্বোচ্চ ${MAX_IDS} জন শিক্ষার্থী বাছাই করা যায়`, en: `At most ${MAX_IDS} students can be selected at once` }),
      );
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    let students = 0;
    let nowTotal = 0;
    let monthlyTotal = 0;
    // ভর্তি ফি that applies but isn't set, grouped by ফি + শ্রেণি.
    const missing = new Map<string, { fee_name: string; class_name: string | null; students: number }>();

    const CHUNK = 10;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const previews = await Promise.all(
        ids.slice(i, i + CHUNK).map((id) =>
          this.previewStudentFees(madrasaId, id, today).catch((err) => {
            if (err instanceof NotFoundError) return null;
            throw err;
          }),
        ),
      );
      // After the previews: they may have just copied the session's fees over.
      // Only a hint - a failure here must not hide the totals.
      const statuses = await Promise.all(
        ids.slice(i, i + CHUNK).map((id, n) =>
          previews[n]
            ? this.admissionFeeStatus(madrasaId, id).catch((err) => {
                logger.error("ADMISSION FEE STATUS (summary) ERROR:", err);
                return null;
              })
            : null,
        ),
      );
      for (const status of statuses) {
        for (const fee of status?.fees ?? []) {
          if (!fee.warn) continue;
          const key = `${fee.name}|${status!.class_name ?? ""}`;
          const entry = missing.get(key) ?? { fee_name: fee.name, class_name: status!.class_name, students: 0 };
          entry.students += 1;
          missing.set(key, entry);
        }
      }
      for (const rows of previews) {
        if (!rows) continue;
        students += 1;
        for (const row of rows) {
          const net = Math.max(0, row.amount - row.waivedAmount);
          nowTotal += net * row.billedNowCount;
          if (row.frequency === "MONTHLY") monthlyTotal += net;
        }
      }
    }

    return {
      students,
      now_total: round2(nowTotal),
      monthly_total: round2(monthlyTotal),
      missing_fees: [...missing.values()],
    };
  }

  /** ছাপার ভর্তি ফরমের অফিস অংশ: শিক্ষার্থীর নিজের ভর্তি ফরমের ফি (আলাদা),
   * ভর্তি ফি (ভর্তি-ধরণের বাকি সব ফি-র যোগফল) আর মাসিক ফিগুলো (ফি ধরণের নাম অনুযায়ী), দাঁড়ানো ছাড় বাদ দিয়ে।
   * বিলিং যে কাঠামো ও নিয়ম (applyBillingRules) মানে, এটাও তাই মানে - তবে
   * previewStudentFees-এর মতো কিছু লেখে না (ensureSessionFeeStructures নেই),
   * তাই শুধু students.read দিয়েই প্রিন্ট করা যায়। ফি না থাকলে admission_form / admission = null। */
  async admissionFormFees(madrasaId: number, studentId: number) {
    const student = await studentRepository.findByIdForTenant(studentId, madrasaId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));

    const session = await this.repository.findSessionForTenant(madrasaId, student.sessionId);
    const [structures, admissionNames, formNames, sessionChargeNames, discounts] = await Promise.all([
      this.repository
        .findActiveStructuresForBilling(madrasaId, student.classId, student.sessionId)
        .then((rows) => this.applyBillingRules(madrasaId, studentId, session?.name ?? student.academicYear, rows)),
      this.repository.findAdmissionCategoryNames(madrasaId),
      this.repository.findAdmissionFormCategoryNames(madrasaId),
      this.repository.findSessionChargeCategoryNames(madrasaId),
      this.repository.findDiscountsForStudent(madrasaId, studentId),
    ]);
    // ফরমের "ভর্তি ফি" ঘর: নতুন ছাত্রের নতুন ভর্তি ফি, পুনঃভর্তি ছাত্রের পুরাতন
    // ভর্তি ফি (সেশন চার্জ) - applyBillingRules আগেই অন্যটা বাদ দিয়েছে।
    const admissionTypes = new Set([...admissionNames, ...sessionChargeNames]);
    const waivedById = new Map(discounts.map((d) => [d.feeStructureId, Number(d.waivedAmount)]));
    const net = (s: { id: number; amount: unknown }) => Math.max(0, Number(s.amount) - (waivedById.get(s.id) ?? 0));

    const formTypes = new Set(formNames);
    const sumOrNull = (rows: typeof structures) => (rows.length ? rows.reduce((sum, s) => sum + net(s), 0) : null);
    const monthly = new Map<string, number>();
    for (const s of structures) {
      if (s.frequency !== "MONTHLY" || admissionTypes.has(s.feeType)) continue;
      monthly.set(s.feeType, (monthly.get(s.feeType) ?? 0) + net(s));
    }

    return {
      admission_form: sumOrNull(structures.filter((s) => formTypes.has(s.feeType))),
      admission: sumOrNull(structures.filter((s) => admissionTypes.has(s.feeType) && !formTypes.has(s.feeType))),
      monthly: [...monthly].map(([name, amount]) => ({ name, amount })),
    };
  }

  /** Sets (amount > 0) or removes (amount 0) a standing discount against one
   * fee structure for a pending applicant - see buildAutoInvoiceRows, which
   * applies it to every invoice generated for that student+structure from
   * here on, including future MONTHLY invoices from the daily scheduler.
   * Deliberately scoped to PENDING admissions only: an already-approved
   * student's existing invoices are waived one at a time via
   * FeeService.waiveInvoice instead, which this intentionally does not
   * touch. */
  async setStudentFeeDiscount(
    madrasaId: number,
    studentId: number,
    feeStructureId: number,
    dto: SetStudentFeeDiscountRequestDto,
    setById: number | undefined,
  ) {
    const student = await studentRepository.findByIdForTenant(studentId, madrasaId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));
    if (student.admissionStatus !== "PENDING") {
      throw new BadRequestError(t({ bn: "এই সুবিধা শুধুমাত্র পেন্ডিং ভর্তির জন্য প্রযোজ্য", en: "This option applies only to pending admissions" }));
    }

    const structures = await this.repository.findActiveStructuresForBilling(
      madrasaId,
      student.classId,
      student.sessionId,
    );
    if (!structures.some((s) => s.id === feeStructureId)) {
      throw new BadRequestError(t({ bn: "এই শিক্ষার্থীর জন্য এই ফি প্রযোজ্য নয়", en: "This fee does not apply to this student" }));
    }

    const amount = Number(dto.amount);
    if (Number.isNaN(amount) || amount < 0) throw new BadRequestError(t({ bn: "সঠিক পরিমাণ দিন", en: "Enter a valid amount" }));
    if (amount > 0 && !dto.reason?.trim()) throw new BadRequestError(t({ bn: "কারণ লিখুন", en: "Enter a reason" }));

    await this.repository.upsertStudentFeeDiscount(
      madrasaId,
      studentId,
      feeStructureId,
      amount,
      dto.reason?.trim() || "",
      setById,
    );

    return this.previewStudentFees(madrasaId, studentId);
  }

  /** "বিদ্যমান সব ছাত্রের ফি সেট করুন" - runs autoGenerateInvoicesForStudent
   * for every currently-enrolled student instead of just newly admitted
   * ones, so installations that already had students before auto-billing
   * existed (or transferred/promoted into a new session) can be backfilled
   * in one click. Per-student failures are counted, not thrown, so one bad
   * student record can't abort billing for the rest of the class.
   *
   * This is also what backfills a পরীক্ষার ফি tied to a specific exam (see
   * FeeStructure.examId) for already-enrolled students right after such a
   * structure is activated (see FeeStructurePage.tsx) - autoGenerateInvoicesForStudent
   * now bills any active fee structure regardless of exam link, so a fresh
   * admission after activation is covered automatically and this remains
   * the explicit trigger for backfilling students admitted before that. */
  /**
   * নতুন সেশন ডিফল্টভাবে আগের সেশনের ফি নিয়ে শুরু হয়। Fee structures are per
   * session, so a new session (e.g. 2027) starts with none and nobody in it
   * got billed - no বকেয়া at all. When the target session has NO fee
   * structures yet, this copies the source session's active, non-exam-linked
   * structures into it (same class scope, amount, frequency, ফি ধরণ) and bills
   * every already-approved student of that session. A session that already
   * has any structure (even inactive) is left alone - its fees were set up
   * deliberately, and can always be edited separately afterwards.
   *
   * Source(s): see planSessionFeeCopy (fee-copy-plan.ts) - a সকল বিভাগ session
   * copies from one session (upcoming → the current one, current → the latest
   * earlier one with fees); a বিভাগ-specific session gets each বিভাগ's class
   * fees from that বিভাগ's own source and the general fees from one source.
   *
   * Called on: admission open, admission approval, fee preview, set-current,
   * create-as-current, promotion, session transfer. Idempotent.
   */
  async ensureSessionFeeStructures(madrasaId: number, sessionId: number) {
    const target = await this.repository.findSessionForTenant(madrasaId, sessionId);
    if (!target) return { copied: 0, invoicesCreated: 0 };
    // Same plan the promotion preview shows (fee-copy-plan.ts).
    const plan = await planSessionFeeCopy(this.repository, madrasaId, target);
    if (!plan.rows.length) return { copied: 0, invoicesCreated: 0 };

    const copied = await this.repository.runTransaction(async (tx) => {
      await this.repository.lockSessionStructureCopyOnTx(tx, madrasaId, target.id);
      if ((await this.repository.countStructuresForSessionOnTx(tx, madrasaId, target.id)) > 0) return 0;
      const result = await this.repository.createStructuresOnTx(
        tx,
        plan.rows.map((s) => ({
          madrasaId,
          classId: s.classId,
          divisionId: s.classId == null ? s.scopeDivisionId : null,
          name: s.name,
          amount: s.amount,
          frequency: s.frequency,
          feeType: s.feeType,
          sessionId: target.id,
          academicYear: target.name,
          isActive: true,
        })),
      );
      return result.count;
    });
    if (!copied) return { copied: 0, invoicesCreated: 0 };

    const from = plan.sources.map((s) => s.id).join(", ");
    logger.info(`Copied ${copied} fee structure(s) from session(s) ${from} to session ${target.id} (madrasa ${madrasaId})`);
    const { invoicesCreated } = await this.backfillInvoicesForAllStudents(madrasaId, undefined, target.id);
    return { copied, invoicesCreated };
  }

  /** Total amount of these students' invoices from these sessions' fees
   * (প্রমোশনের পরে বিলিং ফলাফল = after - before). Read-only. */
  async sumStudentInvoicesInSessions(madrasaId: number, studentIds: number[], sessionIds: number[]) {
    return (await this.repository.sumStudentInvoicesInSessions(madrasaId, studentIds, sessionIds)).amount;
  }

  /** প্রমোশনের আগে: what each promoted group (target class + session) WILL
   * be billed - READ-ONLY (never calls ensureSessionFeeStructures). Mirrors
   * billing exactly: an empty target session shows the source session's
   * copyable fees (the same planSessionFeeCopy plan ensureSessionFeeStructures uses); a
   * carried-in student never pays ভর্তি-ধরণের ফি but does pay সেশন চার্জ
   * (applyBillingRules); MONTHLY fees count the months buildAutoInvoiceRows
   * would bill today for a student admitted before the session start.
   * Standing per-student discounts are ignored. */
  async previewPromotionBilling(
    madrasaId: number,
    groups: Array<{ classId: number; className: string; sessionId: number; studentCount: number; sessionName?: string }>,
    today: Date = new Date(),
  ) {
    const [admissionNames, sessionChargeNames, categories] = await Promise.all([
      this.repository.findAdmissionCategoryNames(madrasaId),
      this.repository.findSessionChargeCategoryNames(madrasaId),
      this.repository.findCategories(madrasaId),
    ]);
    const admission = new Set(admissionNames);
    const sessionCharge = new Set(sessionChargeNames);
    const sessionChargeOff =
      categories.some((c) => c.isSessionCharge && !c.isActive) &&
      !categories.some((c) => c.isSessionCharge && c.isActive);

    type SessionPlan = {
      session: Awaited<ReturnType<FeeRepository["findSessionForTenant"]>>;
      /** Set when the target is empty: what ensureSessionFeeStructures will copy in. */
      copy: FeeCopyPlan | null;
    };
    const plans = new Map<number, SessionPlan>();
    const planFor = async (sessionId: number): Promise<SessionPlan> => {
      const cached = plans.get(sessionId);
      if (cached) return cached;
      const target = await this.repository.findSessionForTenant(madrasaId, sessionId);
      const copy =
        target && (await this.repository.countStructuresForSession(madrasaId, target.id)) === 0
          ? await planSessionFeeCopy(this.repository, madrasaId, target)
          : null;
      const plan: SessionPlan = { session: target, copy };
      plans.set(sessionId, plan);
      return plan;
    };

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const result = [];
    for (const group of groups) {
      const { session, copy } = await planFor(group.sessionId);
      let structures: Array<{ name: string; feeType: string; frequency: string; amount: unknown; examId: number | null }> = [];
      let copiedFrom: string | null = null;
      if (copy) {
        // The rows that will be copied, resolved for this class exactly like
        // findActiveStructuresForBilling (class fee replaces the general one,
        // ৳0 = প্রযোজ্য নয়). Copied rows are never exam-linked.
        // বিভাগভিত্তিক rows apply only to classes of their বিভাগ.
        const classDivisionId = copy.rows.some((r) => r.classId == null && r.scopeDivisionId != null)
          ? await this.repository.findClassDivisionId(group.classId)
          : null;
        const forClass = copy.rows
          .filter(
            (r) =>
              r.classId === group.classId ||
              (r.classId == null && (r.scopeDivisionId == null || r.scopeDivisionId === classDivisionId)),
          )
          .map((r, i) => ({ ...r, divisionId: r.scopeDivisionId, id: i + 1, isActive: true, examId: null }));
        const billed = pickMostSpecificStructures(forClass).filter((r) => Number(r.amount) > 0);
        structures = billed;
        copiedFrom = sourceNames(billed) || null;
      } else if (session) {
        structures = await this.repository.findActiveStructuresForBilling(madrasaId, group.classId, session.id);
      }

      const excluded: string[] = [];
      const fees: Array<{ name: string; fee_type: string; frequency: string; amount: number; exam_linked: boolean; session_charge: boolean }> = [];
      for (const s of structures) {
        if (admission.has(s.feeType)) {
          excluded.push(s.name);
          continue;
        }
        fees.push({
          name: s.name,
          fee_type: s.feeType,
          frequency: s.frequency,
          amount: Number(s.amount),
          exam_linked: s.examId != null,
          session_charge: sessionCharge.has(s.feeType),
        });
      }

      let monthsNow = 0;
      if (session) {
        const billableEnd = session.endDate < today ? session.endDate : today;
        if (session.startDate <= billableEnd) monthsNow = monthsInRange(session.startDate, billableEnd).length;
      }
      const oneTime = fees.filter((f) => f.frequency !== "MONTHLY").reduce((sum, f) => sum + f.amount, 0);
      const monthly = fees.filter((f) => f.frequency === "MONTHLY").reduce((sum, f) => sum + f.amount, 0);
      const perStudentNow = round2(oneTime + monthly * monthsNow);

      result.push({
        class_id: group.classId,
        class_name: group.className,
        session_id: group.sessionId,
        session_name: group.sessionName ?? session?.name ?? "",
        student_count: group.studentCount,
        fees_copied_from: copiedFrom,
        fees,
        excluded_admission_fees: excluded,
        months_now: monthsNow,
        per_student_now: perStudentNow,
        total_now: round2(perStudentNow * group.studentCount),
        session_charge_off: sessionChargeOff,
      });
    }
    return result;
  }

  async backfillInvoicesForAllStudents(madrasaId: number, classId?: number, sessionId?: number) {
    const students = await this.repository.findAllActiveStudents(madrasaId, classId, sessionId);

    let studentsProcessed = 0;
    let invoicesCreated = 0;
    let failed = 0;

    for (const student of students) {
      try {
        const result = await this.autoGenerateInvoicesForStudent(
          madrasaId,
          student.id,
          student.classId,
          student.sessionId,
          student.admissionDate ?? new Date(),
        );
        invoicesCreated += result.created;
        studentsProcessed += 1;
      } catch (err) {
        failed += 1;
        logger.error("BACKFILL INVOICES ERROR:", err);
      }
    }

    return { totalStudents: students.length, studentsProcessed, invoicesCreated, failed };
  }

  /* ================= EXAM-LINKED FEE ACTIVATION (see ExamFeeService.setFeeActive) ================= */

  /** Once ইহতেমাম switches an exam's fee on - bills every currently-enrolled
   * student covered by this exam's FeeStructure row(s), reusing
   * backfillInvoicesForAllStudents (already idempotent - a re-run, e.g. from
   * a second routine on the same exam, never double-bills) once per distinct
   * class+session the structures cover. A null classId on a structure means
   * "every class", so that scope is run without a classId filter. */
  async backfillInvoicesForExam(madrasaId: number, examId: number) {
    const structures = await this.repository.findStructuresByExam(madrasaId, examId);

    const scopes = new Map<string, { classId?: number; sessionId: number }>();
    for (const s of structures) {
      const key = `${s.classId ?? "all"}:${s.sessionId}`;
      if (!scopes.has(key)) scopes.set(key, { classId: s.classId ?? undefined, sessionId: s.sessionId });
    }

    let invoicesCreated = 0;
    let studentsProcessed = 0;
    for (const scope of scopes.values()) {
      const result = await this.backfillInvoicesForAllStudents(madrasaId, scope.classId, scope.sessionId);
      invoicesCreated += result.invoicesCreated;
      studentsProcessed += result.studentsProcessed;
    }
    return { invoicesCreated, studentsProcessed };
  }

  /** Once ইহতেমাম switches an exam's fee on - fire-and-forget SMS to every
   * guardian in the classes/sessions this exam's fee now covers
   * (triggerEvent itself never throws, so a bad phone/template can't stop
   * the rest of the loop). Returns how many guardians were targeted. */
  async notifyGuardiansOfExamFee(madrasaId: number, examId: number, examName: string) {
    const structures = await this.repository.findStructuresByExam(madrasaId, examId);
    if (!structures.length) return 0;

    // Per-class amount lookup so a guardian is always texted the amount
    // that actually applies to *their* child's class, instead of a single
    // structure's amount being broadcast to every guardian regardless of
    // class (see notes above - different classes can carry different
    // exam-fee amounts, e.g. নাযেরা vs কিতাব). A structure with
    // classId: null means "every class" and acts as the fallback amount
    // for any class that doesn't have its own more specific structure.
    const amountByClassId = new Map<number, number>();
    let fallbackAmount: number | null = null;
    for (const s of structures) {
      if (s.classId == null) {
        fallbackAmount = Number(s.amount);
      } else {
        amountByClassId.set(s.classId, Number(s.amount));
      }
    }

    const classIds = [...amountByClassId.keys()];
    const coversEveryClass = fallbackAmount != null;
    const sessionIds = [...new Set(structures.map((s) => s.sessionId))];

    let notified = 0;
    for (const sessionId of sessionIds) {
      const students = await this.repository.findGuardianContactsForClasses(
        madrasaId,
        sessionId,
        coversEveryClass ? undefined : classIds,
      );
      for (const student of students) {
        if (!student.guardianPhone) continue;
        const amount = amountByClassId.get(student.classId) ?? fallbackAmount;
        if (amount == null) continue; // no structure actually covers this student's class

        await notificationService.triggerEvent(madrasaId, "EXAM_FEE_ACTIVATED", student.guardianPhone, {
          name: student.nameBn,
          exam: examName,
          amount,
        });
        notified += 1;
      }
    }
    return notified;
  }

  /** The other half of "pure Option A": runs once a day (see
   * startCurrentMonthInvoiceScheduler in core/bootstrap.ts) and bills every
   * currently-enrolled student, across every tenant, for whichever MONTHLY
   * fees have just become due for the calendar month `today` falls in.
   * ONE_TIME/YEARLY fees are untouched here - those are already billed in
   * full at admission time (see buildAutoInvoiceRows).
   *
   * Deliberately a single cross-tenant query up front (findActiveStudents
   * ForCurrentMonthBilling), same shape as TrashRepository.purgeExpired,
   * rather than looping madrasa-by-madrasa - there's no per-tenant
   * scheduling concern here, just a platform-wide "did the calendar roll
   * over" check.
   *
   * Idempotent and safe to run more than once for the same day/month:
   * generateInvoicesOnTx silently skips any (student, feeStructure, month)
   * that already exists, so a re-run (e.g. after a server restart) never
   * double-bills. Grouped by class+session so one session lookup and one
   * fee-structure lookup is shared across every student in that group
   * instead of querying per student - but each student still gets their
   * OWN transaction (see the inner loop below). Batching every student's
   * rows into one shared transaction was tried first and is wrong: Prisma
   * interactive transactions have a short default timeout (5s), and once
   * a group has more than a handful of students the sequential
   * findFirst-then-create per row blows past it, so the transaction gets
   * closed by Prisma mid-way and every row after that fails with
   * "Transaction not found / refers to an old closed transaction" - which
   * is the exact error this fixes. Per-student failures (including a
   * timeout on one unusually large student) are counted, not thrown, so
   * one bad student can't block billing for the rest of the group/platform. */
  async generateCurrentMonthInvoices(today: Date = new Date()) {
    const students = await this.repository.findActiveStudentsForCurrentMonthBilling(today);

    const groups = new Map<
      string,
      { madrasaId: number; classId: number; sessionId: number; students: typeof students }
    >();
    for (const student of students) {
      const key = `${student.madrasaId}:${student.classId}:${student.sessionId}`;
      const group = groups.get(key);
      if (group) group.students.push(student);
      else
        groups.set(key, {
          madrasaId: student.madrasaId,
          classId: student.classId,
          sessionId: student.sessionId,
          students: [student],
        });
    }

    let invoicesCreated = 0;
    let groupsFailed = 0;
    let studentsFailed = 0;

    for (const group of groups.values()) {
      let session: Awaited<ReturnType<FeeRepository["findSessionForTenant"]>>;
      let structures: Array<{ id: number; name: string; amount: any; frequency: string; examId?: number | null; siblingIds?: number[] }>;
      try {
        session = await this.repository.findSessionForTenant(group.madrasaId, group.sessionId);
        if (!session) continue;

        structures = (
          await this.repository.findActiveStructuresForBilling(
            group.madrasaId,
            group.classId,
            group.sessionId,
          )
        ).filter((s) => s.frequency === "MONTHLY");
        if (structures.length === 0) continue;
      } catch (err) {
        groupsFailed += 1;
        logger.error("CURRENT-MONTH INVOICE GENERATION ERROR (group lookup):", err);
        continue;
      }

      // One transaction PER STUDENT (a handful of rows, fast) - never one
      // transaction for the whole group (see the doc comment above for why).
      for (const student of group.students) {
        let discountsByStructureId: Map<number, FeeDiscount>;
        try {
          const discounts = await this.repository.findDiscountsForStudent(group.madrasaId, student.id);
          discountsByStructureId = new Map(
            discounts.map((d) => [
              d.feeStructureId,
              { waivedAmount: Number(d.waivedAmount), reason: d.reason, setById: d.setById },
            ]),
          );
        } catch (err) {
          studentsFailed += 1;
          logger.error("CURRENT-MONTH INVOICE GENERATION ERROR (discount lookup):", err);
          continue;
        }

        const rows = buildAutoInvoiceRows(
          group.madrasaId,
          student.id,
          structures,
          session,
          student.admissionDate ?? session.startDate,
          today,
          discountsByStructureId,
        );
        if (rows.length === 0) continue;

        try {
          invoicesCreated += await this.repository.runTransaction((tx) =>
            this.repository.generateInvoicesOnTx(tx, rows as any),
          );
        } catch (err) {
          studentsFailed += 1;
          logger.error("CURRENT-MONTH INVOICE GENERATION ERROR (student):", err);
        }
      }
    }

    return { studentsChecked: students.length, invoicesCreated, groupsFailed, studentsFailed };
  }

  async listInvoices(madrasaId: number, query: InvoiceQueryDto) {
    const where: Prisma.InvoiceWhereInput = {};
    if (query.student_id) where.studentId = Number(query.student_id);
    if (query.status) where.status = query.status as any;
    if (query.month) where.month = query.month;

    try {
      const [rows, sessions] = await Promise.all([
        this.repository.findInvoices(madrasaId, where),
        this.repository.findSessionsLite(madrasaId),
      ]);
      const sessionName = new Map(sessions.map((s) => [s.id, s.name]));
      // Which session each invoice belongs to + whether it was carried
      // forward (আগের সেশনের বকেয়া), so ফি গ্রহণ can keep the current
      // session's fees and older dues apart. Additive fields only.
      return rows.map(({ feeStructure, carryForward, ...row }) => {
        const sessionId = resolveInvoiceSessionId({ feeStructure, dueDate: row.dueDate }, sessions);
        return {
          ...row,
          sessionId,
          sessionName: sessionId != null ? sessionName.get(sessionId) ?? null : null,
          carriedToSessionId: carryForward?.toSessionId ?? null,
          carriedToSessionName: carryForward ? sessionName.get(carryForward.toSessionId) ?? null : null,
        };
      });
    } catch (err) {
      return friendlyFailure("listInvoices error:", err, t({ bn: "ইনভয়েস লোড করা যায়নি", en: "Failed to load invoices" }));
    }
  }

  /** Dedicated "বকেয়া ফী" management page - every student with at least one
   * overdue invoice (any fee type), grouped so office staff sees one row per
   * student with their total due instead of hunting through invoices one by
   * one. Sorted by total due, largest first. */
  async listOverdueFees(madrasaId: number, query: OverdueFeesQueryDto) {
    const classId = query.class_id ? Number(query.class_id) : undefined;

    try {
      const invoices = await this.repository.findOverdueInvoices(madrasaId, classId, query.search);

      const byStudent = new Map<
        number,
        {
          studentId: number;
          studentName: string;
          roll: number | null;
          registrationNo: number | null;
          className: string | null;
          guardianPhone: string | null;
          totalDue: number;
          invoiceCount: number;
          oldestDueDate: Date;
          invoices: Array<{
            id: number;
            title: string;
            dueDate: Date;
            month: string | null;
            remaining: number;
          }>;
        }
      >();

      for (const invoice of invoices) {
        const remaining =
          Number(invoice.amount) - Number(invoice.paidAmount) - Number(invoice.waivedAmount || 0);
        const row = {
          id: invoice.id,
          title: invoice.title,
          dueDate: invoice.dueDate,
          month: invoice.month,
          remaining,
        };

        const existing = byStudent.get(invoice.studentId);
        if (existing) {
          existing.totalDue += remaining;
          existing.invoiceCount += 1;
          existing.invoices.push(row);
          if (invoice.dueDate < existing.oldestDueDate) existing.oldestDueDate = invoice.dueDate;
        } else {
          byStudent.set(invoice.studentId, {
            studentId: invoice.studentId,
            studentName: invoice.student.nameBn,
            roll: invoice.student.roll,
            registrationNo: invoice.student.registrationNo,
            className: invoice.student.classRef?.nameBn || null,
            guardianPhone: invoice.student.guardianPhone,
            totalDue: remaining,
            invoiceCount: 1,
            oldestDueDate: invoice.dueDate,
            invoices: [row],
          });
        }
      }

      const students = Array.from(byStudent.values()).sort((a, b) => b.totalDue - a.totalDue);
      const totalDue = students.reduce((sum, s) => sum + s.totalDue, 0);

      return { students, studentCount: students.length, invoiceCount: invoices.length, totalDue };
    } catch (err) {
      return friendlyFailure("listOverdueFees error:", err, t({ bn: "বকেয়া ফি লোড করা যায়নি", en: "Failed to load overdue fees" }));
    }
  }

  /** Dedicated "ভর্তি ফি পেন্ডিং" page - every student with an unpaid/
   * partially paid admission-fee invoice (see findPendingInvoices for why
   * it's scoped to just that fee type). */
  async listPendingInvoices(madrasaId: number, query: PendingInvoicesQueryDto) {
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const offset = Math.max(Number(query.offset) || 0, 0);

    try {
      const admissionFeeTypes = await this.getAdmissionCategoryNames(madrasaId);
      return await this.repository.findPendingInvoices(madrasaId, limit, offset, admissionFeeTypes);
    } catch (err) {
      return friendlyFailure("listPendingInvoices error:", err, t({ bn: "পেন্ডিং ইনভয়েস লোড করা যায়নি", en: "Failed to load pending invoices" }));
    }
  }

  /** "সব ক্লিয়ার করুন" on the "ভর্তি ফি পেন্ডিং" page - dismisses every row
   * currently on the queue for every office user. Purely a queue-visibility
   * flag (see findPendingInvoices/clearPendingInvoices); the invoices stay
   * exactly as due/collectible as before through ছাত্র ফি গ্রহণ. */
  async clearPendingInvoices(madrasaId: number) {
    try {
      const admissionFeeTypes = await this.getAdmissionCategoryNames(madrasaId);
      const result = await this.repository.clearPendingInvoices(madrasaId, admissionFeeTypes);
      return { cleared: result.count };
    } catch (err) {
      return friendlyFailure(
        "clearPendingInvoices error:",
        err,
        t({ bn: "পেন্ডিং তালিকা ক্লিয়ার করা যায়নি", en: "Failed to clear the pending list" }),
      );
    }
  }

  /* ================= PAYMENTS ================= */

  /** Records a (possibly partial) payment against an invoice, keeps the
   * invoice's paidAmount/status in sync, and mirrors the payment into the
   * existing accounts/income ledger so it shows up in financial reports
   * without any separate manual entry. `options.notifyGuardian === false`
   * skips only the guardian SMS (bulk collection opts out by default) - the
   * activity log and exam auto-registration still run. */
  async recordPayment(
    invoiceId: number,
    madrasaId: number,
    receivedById: number | undefined,
    dto: RecordPaymentRequestDto,
    options: { notifyGuardian?: boolean; skipActivityLog?: boolean } = {},
  ) {
    if (isEmpty(dto.amount) || isEmpty(dto.method)) {
      throw new BadRequestError(t({ bn: "টাকার পরিমাণ ও পেমেন্ট পদ্ধতি দিন", en: "Enter the amount and payment method" }));
    }
    if (!PAYMENT_METHODS.includes(String(dto.method).toUpperCase() as any)) {
      throw new BadRequestError(t({ bn: "সঠিক পেমেন্ট পদ্ধতি নির্বাচন করুন", en: "Select a valid payment method" }));
    }
    const paymentAmount = toAmount(dto.amount, "amount");

    let paidAt = new Date();
    if (!isEmpty(dto.paid_at)) {
      const parsed = new Date(String(dto.paid_at));
      if (Number.isNaN(parsed.getTime())) throw new BadRequestError(t({ bn: "পরিশোধের তারিখ সঠিক নয়", en: "Invalid payment date" }));
      if (parsed.getTime() > Date.now() + 60_000)
        throw new BadRequestError(t({ bn: "পরিশোধের তারিখ ভবিষ্যতের হতে পারে না", en: "Payment date cannot be in the future" }));
      paidAt = parsed;
    }

    let methodLabel: string | null = null;
    if (dto.payment_method_setting_id) {
      const setting = await this.repository.findPaymentMethodSettingForTenant(
        Number(dto.payment_method_setting_id),
        madrasaId,
      );
      if (!setting) throw new NotFoundError(t({ bn: "নির্বাচিত পেমেন্ট মাধ্যমটি সেটআপ করা নেই", en: "The selected payment method is not set up" }));
      methodLabel = setting.label;
    }

    // ফান্ড ও খাত সেটিংসে বাস্তবে যা আছে তা থেকেই নেওয়া হয় (প্রথম আয় ফান্ড ও
    // তার প্রথম খাত) - হার্ডকোড করা কোনো ফান্ড/খাত নাম ব্যবহার হয় না, তাই
    // অ্যাডমিন সেটিংসে ফান্ড রিনেম/পুনর্বিন্যাস করলে এখানেও তা প্রতিফলিত হয়।
    const { incomeFunds } = await accountService.getOptions(madrasaId);
    const feeFund = incomeFunds[0]?.name;
    const feeCategory = incomeFunds[0]?.categories[0];
    if (!feeFund || !feeCategory) {
      throw new BadRequestError(
        t({ bn: "হিসাব বিভাগে কোনো আয় ফান্ড/খাত সেটআপ করা নেই - প্রথমে ফান্ড ও খাত সেটিংসে একটি যোগ করুন", en: "No income fund/category is set up in Accounts - add one in Fund & Category settings first" }),
      );
    }

    // একই আদায়ের বাকি পেমেন্টগুলো প্রথমটার রশিদ নং পায় (শুধু বৈধ FR- নম্বর গ্রহণযোগ্য)।
    const sharedReceiptNo = /^FR-\d{1,12}$/.test(String(dto.receipt_no || "").trim())
      ? String(dto.receipt_no).trim()
      : null;

    let result: {
      paymentId: number;
      receiptNo: string;
      invoiceStatus: string;
      paidAmount: number;
      studentId: number;
      dueAmount: number;
      invoiceTitle: string;
      feeStructureId: number | null;
      dueBefore: number;
    };
    try {
      result = await this.repository.runTransaction(async (tx) => {
        const invoice = await this.repository.findInvoiceForTenantOnTx(tx, invoiceId, madrasaId);
        if (!invoice) throw new NotFoundError(t({ bn: "ইনভয়েসটি পাওয়া যায়নি", en: "Invoice not found" }));
        if (invoice.status === "PAID")
          throw new BadRequestError(t({ bn: "এই ইনভয়েসটি ইতিমধ্যে সম্পূর্ণ পরিশোধিত", en: "This invoice is already fully paid" }));

        const invoiceAmount = Number(invoice.amount);
        const alreadyPaid = Number(invoice.paidAmount);
        const alreadyWaived = Number(invoice.waivedAmount);
        const remaining = invoiceAmount - alreadyPaid - alreadyWaived;
        if (paymentAmount > remaining + 0.01) {
          throw new BadRequestError(t({ bn: `পরিশোধের পরিমাণ বাকি টাকার (৳${remaining}) চেয়ে বেশি`, en: `The payment amount exceeds the remaining due (৳${remaining})` }));
        }

        const newPaidAmount = alreadyPaid + paymentAmount;
        const newStatus = deriveStatus(invoiceAmount, newPaidAmount, alreadyWaived);

        await this.repository.updateInvoiceOnTx(tx, invoiceId, {
          paidAmount: newPaidAmount,
          status: newStatus,
        });

        // Mirror into the general ledger so this payment appears in the
        // existing accounts/income reports too - with the student as the
        // donor, the guardian's phone and which fee it was, so the সকল লেনদেন
        // list and its receipt print are meaningful on their own.
        const student = await tx.student.findFirst({
          where: { id: invoice.studentId, madrasaId },
          select: { nameBn: true, guardianPhone: true },
        });
        const ledgerEntry = await tx.account.create({
          data: {
            madrasaId,
            type: "income",
            amount: paymentAmount,
            category: feeCategory,
            fund: feeFund,
            description: `Invoice #${invoiceId}: ${invoice.title}`,
            donorName: student?.nameBn || null,
            mobile: student?.guardianPhone || null,
            note: [invoice.title, invoice.month ? `(${invoice.month})` : null].filter(Boolean).join(" ").slice(0, 500) || null,
            paymentMethod: methodLabel || dto.method,
            entryDate: paidAt,
            createdBy: receivedById ?? null,
          },
        });

        const payment = await this.repository.createPaymentOnTx(tx, {
          madrasaId,
          invoiceId,
          amount: paymentAmount,
          method: String(dto.method).toUpperCase(),
          paidAt,
          receivedById: receivedById ?? null,
          transactionRef: dto.transaction_ref?.trim() || null,
          methodSettingId: dto.payment_method_setting_id
            ? Number(dto.payment_method_setting_id)
            : null,
          methodLabel,
          note: dto.note?.trim() || null,
          accountEntryId: ledgerEntry.id,
        });

        // রশিদ নং পেমেন্টের id থেকে (FR-000123) - ফি আদায় রশিদে ছাপা নম্বরের সাথে মেলে।
        const receiptNo = sharedReceiptNo || `FR-${String(payment.id).padStart(6, "0")}`;
        await tx.account.update({ where: { id: ledgerEntry.id }, data: { receiptNo } });

        return {
          paymentId: payment.id,
          receiptNo,
          invoiceStatus: newStatus,
          paidAmount: newPaidAmount,
          studentId: invoice.studentId,
          dueAmount: Math.max(invoiceAmount - newPaidAmount - alreadyWaived, 0),
          invoiceTitle: invoice.title,
          feeStructureId: invoice.feeStructureId,
          dueBefore: remaining,
        };
      });
    } catch (err) {
      if (err instanceof NotFoundError || err instanceof BadRequestError) throw err;
      return friendlyFailure("recordPayment error:", err, t({ bn: "পেমেন্ট রেকর্ড করা যায়নি", en: "Failed to record the payment" }));
    }

    // Fire-and-forget: notify the guardian and write the activity log entry.
    // Wrapped in its own try/catch, separate from the block above, so a
    // failure here (including the lookup) can never be mistaken for a
    // failed payment - the payment already committed by this point.
    try {
      const student = await studentRepository.findByIdForTenant(result.studentId, madrasaId);
      if (student?.guardianPhone && options.notifyGuardian !== false) {
        await notificationService.triggerEvent(madrasaId, "FEE_PAYMENT", student.guardianPhone, {
          name: student.nameBn,
          amount: paymentAmount,
          due: result.dueAmount,
        });
      }
      // A bulk collection writes one summary row itself (bulkPayExamFee).
      if (student && !options.skipActivityLog) {
        // Hand-logged (not the generic body-field auto-logger - see
        // SELF_LOGGED_ENTITY_PATHS in activityLogger.middleware.ts) so the
        // details column carries the paying student's id/name/class instead
        // of just the invoice id.
        await logActivity({
          madrasa_id: madrasaId,
          user_id: receivedById ?? null,
          action: "CREATE",
          entity: "invoices/pay",
          entity_id: invoiceId,
          // টাকার পরিমাণ এডিট করে প্রাপ্যের চেয়ে কম নেওয়া হলে "পরিমাণ: পুরাতন → নতুন"
          // লাইন যোগ হয় - activity page আগের মান কেটে দেখায়।
          details: [
            `নাম: ${student.nameBn}, শ্রেণি: ${student.classRef?.nameBn || "অজানা"} — ইনভয়েস #${invoiceId} (${result.invoiceTitle}) এর জন্য ${paymentAmount} টাকা পরিশোধ করা হয়েছে, পদ্ধতি: ${methodLabel || dto.method}`,
            ...(Math.abs(result.dueBefore - paymentAmount) > 0.01
              ? [`পরিমাণ: ${result.dueBefore} টাকা → ${paymentAmount} টাকা`, `বাকি রইল: ${result.dueAmount} টাকা`]
              : []),
          ].join("\n"),
        });
      }

      // Fee-linked exam auto-registration trigger (B): only fires once the
      // invoice reaches full PAID status - never on a partial payment, and
      // never from waiveInvoice (which can only ever land on WAIVED or
      // PARTIALLY_PAID). Reuses the same `student` lookup above instead of
      // querying twice. Own try/catch, separate from the notification/log
      // block above, so a registration hiccup here can never be mistaken
      // for (or mask) a notification failure.
      if (result.invoiceStatus === "PAID" && result.feeStructureId && student) {
        try {
          const link = await this.repository.findFeeStructureExamLink(madrasaId, result.feeStructureId);
          if (link?.examId) {
            await autoRegisterOnInvoicePaid(madrasaId, link.examId, {
              id: student.id,
              sessionId: student.sessionId,
              classId: student.classId,
              divisionId: student.divisionId ?? null,
            });
          }
        } catch (err) {
          logger.error("auto exam-candidate registration on payment failed:", err);
        }
      }
    } catch (err) {
      logger.error("FEE_PAYMENT notification/activity log failed:", err);
    }

    return result;
  }

  /* ================= পরীক্ষার ফি একসাথে গ্রহণ ================= */

  /** Remaining due of one invoice - a WAIVED invoice is never due, same rule
   * as ResultPanelService.getDashboardExamFee. Rounded to paisa so a
   * Decimal subtraction can't leave a 0.0000001 "due". */
  private invoiceDue(inv: { amount: unknown; paidAmount: unknown; waivedAmount: unknown; status: string }) {
    if (inv.status === "WAIVED" || inv.status === "PAID") return 0;
    const due = Number(inv.amount) - Number(inv.paidAmount) - Number(inv.waivedAmount);
    return due > 0.01 ? Math.round(due * 100) / 100 : 0;
  }

  private async requireExamAndClass(madrasaId: number, examId: number, classId: number) {
    if (!examId || !classId) throw new BadRequestError(t({ bn: "পরীক্ষা ও শ্রেণি নির্বাচন করুন", en: "Select an exam and a class" }));
    const [exam, cls] = await Promise.all([
      this.repository.findExamForTenant(madrasaId, examId),
      this.repository.findClassName(madrasaId, classId),
    ]);
    if (!exam) throw new NotFoundError(t({ bn: "পরীক্ষাটি পাওয়া যায়নি", en: "Exam not found" }));
    if (!cls) throw new NotFoundError(t({ bn: "শ্রেণিটি পাওয়া যায়নি", en: "Class not found" }));
    return { exam, cls };
  }

  /** One exam × class collection sheet: every student whose পরীক্ষার ফি
   * invoice still has something due (roll order), plus how many of the
   * class have already cleared it. */
  async getExamFeeCollectSheet(madrasaId: number, examId: number, classId: number) {
    const { exam, cls } = await this.requireExamAndClass(madrasaId, examId, classId);
    const invoices = await this.repository.findExamFeeInvoicesForClass(madrasaId, exam.id, cls.id);

    const DUE_STATUSES = ["UNPAID", "PARTIALLY_PAID", "OVERDUE"];
    const rows = invoices
      .map((inv) => ({
        invoice_id: inv.id,
        student_id: inv.student.id,
        name_bn: inv.student.nameBn,
        roll: inv.student.roll ?? null,
        registration_no: inv.student.registrationNo ?? null,
        guardian_phone: inv.student.guardianPhone ?? null,
        guardian_phone_2: inv.student.guardianPhone2 ?? null,
        alt_guardian_phone: inv.student.altGuardianPhone ?? null,
        amount: Number(inv.amount),
        paid: Number(inv.paidAmount),
        waived: Number(inv.waivedAmount),
        due: this.invoiceDue(inv),
        status: inv.status as string,
      }))
      .filter((r) => DUE_STATUSES.includes(r.status) && r.due > 0)
      .sort(
        (a, b) =>
          (a.roll ?? 1e9) - (b.roll ?? 1e9) ||
          a.name_bn.localeCompare(b.name_bn, "bn") ||
          a.invoice_id - b.invoice_id,
      );

    // A student counts as paid only once none of their exam-fee invoices
    // (normally just one) has anything left due.
    const owing = new Set(invoices.filter((inv) => this.invoiceDue(inv) > 0).map((inv) => inv.student.id));
    const cleared = new Set(
      invoices
        .filter((inv) => (inv.status === "PAID" || inv.status === "WAIVED") && !owing.has(inv.student.id))
        .map((inv) => inv.student.id),
    );

    return {
      exam: { id: exam.id, name: exam.name, year: exam.year },
      class: { id: cls.id, name_bn: cls.nameBn },
      rows,
      paid_count: cleared.size,
      totals: { due: Math.round(rows.reduce((sum, r) => sum + r.due, 0) * 100) / 100 },
    };
  }

  /** Pays the full remaining due of many exam-fee invoices of one exam ×
   * class. Every invoice goes through recordPayment() on its own (own
   * transaction + ledger mirror + auto exam registration), one after
   * another, so one bad invoice never rolls back or blocks the rest - it
   * just lands in `failed` with a reason. */
  async bulkPayExamFee(madrasaId: number, receivedById: number | undefined, dto: BulkExamFeePaymentRequestDto) {
    const examId = Number(dto?.exam_id);
    const classId = Number(dto?.class_id);
    if (!examId || !classId) throw new BadRequestError(t({ bn: "পরীক্ষা ও শ্রেণি নির্বাচন করুন", en: "Select an exam and a class" }));
    if (!Array.isArray(dto.invoice_ids) || dto.invoice_ids.length === 0) {
      throw new BadRequestError(t({ bn: "অন্তত একজন শিক্ষার্থী নির্বাচন করুন", en: "Select at least one student" }));
    }
    const invoiceIds = [
      ...new Set(dto.invoice_ids.map(Number).filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (invoiceIds.length === 0) throw new BadRequestError(t({ bn: "অন্তত একজন শিক্ষার্থী নির্বাচন করুন", en: "Select at least one student" }));
    if (invoiceIds.length > 500) throw new BadRequestError(t({ bn: "একবারে সর্বোচ্চ ৫০০টি ইনভয়েস গ্রহণ করা যাবে", en: "At most 500 invoices can be collected at once" }));
    // Request-level checks up front, so a bad method fails the whole request
    // once instead of every invoice separately.
    if (isEmpty(dto.method) || !PAYMENT_METHODS.includes(String(dto.method).toUpperCase() as any)) {
      throw new BadRequestError(t({ bn: "সঠিক পেমেন্ট পদ্ধতি নির্বাচন করুন", en: "Select a valid payment method" }));
    }

    const { exam, cls } = await this.requireExamAndClass(madrasaId, examId, classId);
    const found = await this.repository.findInvoicesWithExamLink(madrasaId, invoiceIds);
    const byId = new Map(found.map((inv) => [inv.id, inv]));

    const succeeded: Array<{ invoice_id: number; student_id: number; amount: number; payment_id: number }> = [];
    const failed: Array<{ invoice_id: number; student_id: number | null; name_bn: string | null; reason: string }> = [];
    // student → original due, only where the collector took less (log strikes it).
    const editedDue = new Map<number, number>();

    for (const invoiceId of invoiceIds) {
      const inv = byId.get(invoiceId);
      if (!inv) {
        failed.push({ invoice_id: invoiceId, student_id: null, name_bn: null, reason: t({ bn: "ইনভয়েসটি পাওয়া যায়নি", en: "Invoice not found" }) });
        continue;
      }
      const who = { invoice_id: invoiceId, student_id: inv.studentId, name_bn: inv.student?.nameBn ?? null };
      if (inv.feeStructure?.examId !== exam.id || inv.feeStructure?.classId !== cls.id) {
        failed.push({ ...who, reason: t({ bn: "এই ইনভয়েসটি নির্বাচিত পরীক্ষা/শ্রেণির পরীক্ষার ফি নয়", en: "This invoice is not the exam fee of the selected exam/class" }) });
        continue;
      }
      const due = this.invoiceDue(inv);
      if (due <= 0) {
        failed.push({ ...who, reason: t({ bn: "ইতিমধ্যে পরিশোধিত", en: "Already paid" }) });
        continue;
      }
      // সংগ্রাহক টাকা এডিট করলে সেটাই (০-এর বেশি, বাকির বেশি নয়), না হলে পুরো বাকি।
      const rawAmount = dto.amounts?.[String(invoiceId)];
      const amount = rawAmount === undefined || rawAmount === "" ? due : Math.round(Number(rawAmount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0 || amount > due + 0.01) {
        failed.push({ ...who, reason: t({ bn: `টাকার পরিমাণ সঠিক নয় (বাকি ৳${due})`, en: `Invalid amount (due ৳${due})` }) });
        continue;
      }

      try {
        const result = await this.recordPayment(
          invoiceId,
          madrasaId,
          receivedById,
          {
            amount,
            method: dto.method,
            payment_method_setting_id: dto.payment_method_setting_id,
            transaction_ref: dto.transaction_ref,
            note: dto.note,
            paid_at: dto.paid_at,
          },
          { notifyGuardian: dto.notify_guardian === true, skipActivityLog: true },
        );
        succeeded.push({ invoice_id: invoiceId, student_id: inv.studentId, amount, payment_id: result.paymentId });
        if (Math.abs(due - amount) > 0.01) editedDue.set(inv.studentId, due);
      } catch (err) {
        logger.error(`bulkPayExamFee: invoice #${invoiceId} failed:`, err);
        failed.push({
          ...who,
          // 4xx carries a specific reason (e.g. no fund set up); anything
          // else is an internal failure - shown generically.
          reason:
            err instanceof ApiError && err.statusCode < 500 && err.message
              ? err.message
              : "পেমেন্ট রেকর্ড করা যায়নি",
        });
      }
    }

    const totalCollected = Math.round(succeeded.reduce((sum, s) => sum + s.amount, 0) * 100) / 100;

    if (succeeded.length > 0) {
      try {
        await logActivity({
          madrasa_id: madrasaId,
          user_id: receivedById ?? null,
          action: "CREATE",
          entity: "invoices/exam-fee/bulk-pay",
          entity_id: exam.id,
          details: await describeStudentsByClass(
            madrasaId,
            succeeded.map((s) => s.student_id),
            `পরীক্ষার ফি একসাথে গ্রহণ: ${exam.name} — ${cls.nameBn || "অজানা"}, ${succeeded.length} জন, মোট ${totalCollected} টাকা` +
              (failed.length ? ` (ব্যর্থ: ${failed.length} জন)` : ""),
            new Map(succeeded.map((s) => [s.student_id, `${s.amount} টাকা`])),
            // এডিট করা টাকা: "পরিমাণ: পুরাতন → নতুন" - activity page আগেরটা কেটে দেখায়।
            new Map<number, string[]>(
              succeeded
                .filter((s) => editedDue.has(s.student_id))
                .map((s) => {
                  const due = editedDue.get(s.student_id)!;
                  return [s.student_id, [`পরিমাণ: ${due} টাকা → ${s.amount} টাকা`, `বাকি রইল: ${Math.round((due - s.amount) * 100) / 100} টাকা`]] as [number, string[]];
                }),
            ),
          ).then((text) =>
            [
              text,
              ...(failed.length ? [`• ব্যর্থ — ${failed.length} জন`] : []),
              ...failed.map((f, i) => `    ${i + 1}. ${f.name_bn ?? `ইনভয়েস #${f.invoice_id}`}: ${f.reason}`),
            ].join("\n"),
          ),
        });
      } catch (err) {
        logger.error("bulkPayExamFee activity log failed:", err);
      }
    }

    return { succeeded, failed, total_collected: totalCollected };
  }

  /** Forgives all or part of the remaining due on an invoice. Route-level
   * rbacMiddleware("fee.waive") with no fallback role already restricts
   * this to MUHTAMIM/SUPER_ADMIN, so no extra role check is needed here. */
  async waiveInvoice(
    invoiceId: number,
    madrasaId: number,
    waivedById: number | undefined,
    dto: WaiveInvoiceRequestDto,
  ) {
    if (isEmpty(dto.amount) || isEmpty(dto.reason)) {
      throw new BadRequestError(t({ bn: "পরিমাণ ও কারণ আবশ্যক", en: "amount and reason are required" }));
    }
    const waiveAmount = toAmount(dto.amount, "amount");

    let result: { invoiceStatus: string; waivedAmount: number; studentId: number; invoiceTitle: string };
    try {
      result = await this.repository.runTransaction(async (tx) => {
        const invoice = await this.repository.findInvoiceForTenantOnTx(tx, invoiceId, madrasaId);
        if (!invoice) throw new NotFoundError(t({ bn: "ইনভয়েস পাওয়া যায়নি", en: "Invoice not found" }));
        if (invoice.status === "PAID")
          throw new BadRequestError(t({ bn: "এই ইনভয়েসটি ইতিমধ্যে সম্পূর্ণ পরিশোধিত", en: "This invoice is already fully paid" }));

        const invoiceAmount = Number(invoice.amount);
        const alreadyPaid = Number(invoice.paidAmount);
        const alreadyWaived = Number(invoice.waivedAmount);

        let newWaivedAmount: number;
        if (dto.mode === "set") {
          // Editing an already-recorded waiver - `amount` is the new total,
          // not an increment on top of it.
          const maxWaivable = invoiceAmount - alreadyPaid;
          if (waiveAmount > maxWaivable + 0.01) {
            throw new BadRequestError(
              t({ bn: `মওকুফের পরিমাণ চালানের বাকি টাকার (${maxWaivable}) চেয়ে বেশি হতে পারবে না`, en: `The waiver cannot exceed the invoice's remaining due (${maxWaivable})` }),
            );
          }
          newWaivedAmount = waiveAmount;
        } else {
          const remaining = invoiceAmount - alreadyPaid - alreadyWaived;
          if (waiveAmount > remaining + 0.01) {
            throw new BadRequestError(t({ bn: `মওকুফের পরিমাণ বাকি টাকার (${remaining}) চেয়ে বেশি`, en: `Waiver exceeds the remaining due amount (${remaining})` }));
          }
          newWaivedAmount = alreadyWaived + waiveAmount;
        }

        const newStatus = deriveStatus(invoiceAmount, alreadyPaid, newWaivedAmount);

        await this.repository.updateInvoiceOnTx(tx, invoiceId, {
          waivedAmount: newWaivedAmount,
          waiveReason: dto.reason.trim(),
          waivedById: waivedById ?? null,
          waivedAt: new Date(),
          status: newStatus,
        });

        return {
          invoiceStatus: newStatus,
          waivedAmount: newWaivedAmount,
          studentId: invoice.studentId,
          invoiceTitle: invoice.title,
        };
      });
    } catch (err) {
      if (err instanceof NotFoundError || err instanceof BadRequestError) throw err;
      return friendlyFailure("waiveInvoice error:", err, t({ bn: "ইনভয়েস মওকুফ করা যায়নি", en: "Failed to waive invoice" }));
    }

    // Hand-logged (not the generic body-field auto-logger - see
    // SELF_LOGGED_ENTITY_PATHS in activityLogger.middleware.ts) so the
    // details column carries the student's id/name/class instead of just
    // the invoice id. Non-fatal - the waiver already committed above.
    try {
      const student = await studentRepository.findByIdForTenant(result.studentId, madrasaId);
      if (student) {
        await logActivity({
          madrasa_id: madrasaId,
          user_id: waivedById ?? null,
          action: "CREATE",
          entity: "invoices/waive",
          entity_id: invoiceId,
          details: `নাম: ${student.nameBn}, শ্রেণি: ${student.classRef?.nameBn || "অজানা"} — ইনভয়েস #${invoiceId} (${result.invoiceTitle}) থেকে ${waiveAmount} টাকা মওকুফ করা হয়েছে (মোট মওকুফ: ${result.waivedAmount} টাকা), কারণ: ${dto.reason.trim()}`,
        });
      }
    } catch (err) {
      logger.error("Activity log for invoice waiver failed:", err);
    }

    return result;
  }

  /* ================= DASHBOARD SUMMARY ================= */

  /** Aggregate stats for the ফি ব্যবস্থাপনা module's own dashboard - invoiced/
   * collected/due totals, a status breakdown, overdue exposure and a
   * 12-month collection trend. Separate from the tenant-wide GET /dashboard
   * summary, which only carries overdue invoices among every other module's
   * stats. */
  async getDashboardSummary(madrasaId: number) {
    try {
      const [totals, statusGroups, overdue, trend] = await Promise.all([
        this.repository.aggregateInvoiceTotals(madrasaId),
        this.repository.groupInvoicesByStatus(madrasaId),
        this.repository.aggregateOverdueInvoices(madrasaId),
        this.repository.findMonthlyCollectionTrend(madrasaId, 12),
      ]);

      const totalInvoiced = Number(totals._sum.amount || 0);
      const totalCollected = Number(totals._sum.paidAmount || 0);
      const totalWaived = Number(totals._sum.waivedAmount || 0);

      const statusBreakdown = {
        unpaid: statusGroups.find((g) => g.status === "UNPAID")?._count._all || 0,
        partiallyPaid: statusGroups.find((g) => g.status === "PARTIALLY_PAID")?._count._all || 0,
        paid: statusGroups.find((g) => g.status === "PAID")?._count._all || 0,
        waived: statusGroups.find((g) => g.status === "WAIVED")?._count._all || 0,
      };

      return {
        totalInvoiced,
        totalCollected,
        totalDue: totalInvoiced - totalCollected - totalWaived,
        totalWaived,
        invoiceCount: totals._count._all,
        statusBreakdown,
        overdue: {
          count: overdue._count._all,
          amount: Number(overdue._sum.amount || 0) - Number(overdue._sum.paidAmount || 0),
        },
        collectionTrend: trend
          .map((row) => ({ period: row.period, total: Number(row.total || 0) }))
          .reverse(),
      };
    } catch (err) {
      return friendlyFailure("getDashboardSummary error:", err, t({ bn: "ফি ড্যাশবোর্ডের সারাংশ লোড করা যায়নি", en: "Failed to load fee dashboard summary" }));
    }
  }

  /* ================= STUDENT ACCOUNT STATEMENT ================= */

  async getStudentStatement(madrasaId: number, studentId: number) {
    try {
      const invoices = await this.repository.findStatementForStudent(madrasaId, studentId);

      let totalBilled = 0;
      let totalPaid = 0;
      let totalWaived = 0;
      for (const invoice of invoices) {
        totalBilled += Number(invoice.amount);
        totalPaid += Number(invoice.paidAmount);
        totalWaived += Number(invoice.waivedAmount);
      }

      return {
        invoices,
        summary: {
          totalBilled,
          totalPaid,
          totalWaived,
          totalDue: totalBilled - totalPaid - totalWaived,
        },
      };
    } catch (err) {
      return friendlyFailure("getStudentStatement error:", err, t({ bn: "হিসাব বিবরণী লোড করা যায়নি", en: "Failed to load account statement" }));
    }
  }

  /* ================= MANUAL PAYMENT METHOD SETUP ================= */

  async listPaymentMethodSettings(madrasaId: number, activeOnly = false) {
    try {
      return await this.repository.findPaymentMethodSettings(madrasaId, activeOnly);
    } catch (err) {
      return friendlyFailure(
        "listPaymentMethodSettings error:",
        err,
        t({ bn: "পেমেন্ট পদ্ধতি লোড করা যায়নি", en: "Failed to load payment methods" }),
      );
    }
  }

  async createPaymentMethodSetting(madrasaId: number, dto: CreatePaymentMethodSettingRequestDto) {
    if (isEmpty(dto.method_type) || isEmpty(dto.label)) {
      throw new BadRequestError(t({ bn: "method_type ও label আবশ্যক", en: "method_type and label are required" }));
    }
    if (!PAYMENT_METHOD_TYPES.includes(dto.method_type.toUpperCase() as any)) {
      throw new BadRequestError(t({ bn: `method_type অবশ্যই এগুলোর একটি হতে হবে: ${PAYMENT_METHOD_TYPES.join(", ")}`, en: `method_type must be one of: ${PAYMENT_METHOD_TYPES.join(", ")}` }));
    }

    try {
      await this.repository.createPaymentMethodSetting(madrasaId, {
        methodType: dto.method_type.toUpperCase(),
        label: dto.label.trim(),
        accountName: dto.account_name?.trim() || null,
        accountNumber: dto.account_number?.trim() || null,
        bankName: dto.bank_name?.trim() || null,
        branch: dto.branch?.trim() || null,
        instructions: dto.instructions?.trim() || null,
      });
    } catch (err) {
      return friendlyFailure(
        "createPaymentMethodSetting error:",
        err,
        t({ bn: "পেমেন্ট পদ্ধতি তৈরি করা যায়নি", en: "Failed to create payment method" }),
      );
    }
  }

  async updatePaymentMethodSetting(
    id: number,
    madrasaId: number,
    dto: UpdatePaymentMethodSettingRequestDto,
  ) {
    const data: Record<string, unknown> = {};
    if (dto.method_type !== undefined) {
      if (!PAYMENT_METHOD_TYPES.includes(dto.method_type.toUpperCase() as any)) {
        throw new BadRequestError(t({ bn: `method_type অবশ্যই এগুলোর একটি হতে হবে: ${PAYMENT_METHOD_TYPES.join(", ")}`, en: `method_type must be one of: ${PAYMENT_METHOD_TYPES.join(", ")}` }));
      }
      data.methodType = dto.method_type.toUpperCase();
    }
    if (dto.label !== undefined) data.label = dto.label.trim();
    if (dto.account_name !== undefined) data.accountName = dto.account_name?.trim() || null;
    if (dto.account_number !== undefined) data.accountNumber = dto.account_number?.trim() || null;
    if (dto.bank_name !== undefined) data.bankName = dto.bank_name?.trim() || null;
    if (dto.branch !== undefined) data.branch = dto.branch?.trim() || null;
    if (dto.instructions !== undefined) data.instructions = dto.instructions?.trim() || null;
    if (dto.is_active !== undefined) data.isActive = Boolean(dto.is_active);

    if (!Object.keys(data).length) throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));

    try {
      const result = await this.repository.updatePaymentMethodSetting(id, madrasaId, data);
      if (!result.count) throw new NotFoundError(t({ bn: "পেমেন্ট পদ্ধতি পাওয়া যায়নি", en: "Payment method not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      return friendlyFailure(
        "updatePaymentMethodSetting error:",
        err,
        t({ bn: "পেমেন্ট পদ্ধতি আপডেট করা যায়নি", en: "Failed to update payment method" }),
      );
    }
  }

  async deletePaymentMethodSetting(id: number, madrasaId: number) {
    try {
      const result = await this.repository.deletePaymentMethodSetting(id, madrasaId);
      if (!result.count) throw new NotFoundError(t({ bn: "পেমেন্ট পদ্ধতি পাওয়া যায়নি", en: "Payment method not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      return friendlyFailure(
        "deletePaymentMethodSetting error:",
        err,
        t({ bn: "পেমেন্ট পদ্ধতি মুছে ফেলা যায়নি", en: "Failed to delete payment method" }),
      );
    }
  }
}

export const feeService = new FeeService();
