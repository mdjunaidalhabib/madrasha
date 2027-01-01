import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import {
  divisionIdsOf,
  findSessionByNameForDivision,
  sameBucketWhere,
  sessionDivisionIdsSelect,
  sharedSessionWhere,
} from "../../shared/session/session-scope";
import { TransactionClient } from "../../shared/database/transaction";
import { endOfTodayUTC } from "../../shared/utils/date.util";
import { EXAM_FEE_CATEGORY_NAME, feeCategoryDefaultsFor } from "./fee.constants";
import { feeOverrideKey, pickMostSpecificStructures } from "./fee-override.util";
import { tenantClassNameSelect, tenantDivisionNameSelect, withTenantClassName, withTenantDivisionName, tenantClassName } from "../../shared/utils/tenant-name.util";

export class FeeRepository {
  /* ================= FEE STRUCTURE ================= */

  async findStructures(madrasaId: number, classId?: number, sessionId?: number, academicYear?: string) {
    const rows = await prisma.feeStructure.findMany({
      where: {
        madrasaId,
        deletedAt: null,
        ...(classId ? { classId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(academicYear ? { academicYear } : {}),
      },
      orderBy: { id: "desc" },
      include: {
        class: {
          select: {
            ...tenantClassNameSelect(madrasaId),
            sortOrder: true,
            divisionId: true,
            division: { select: { id: true, ...tenantDivisionNameSelect(madrasaId) } },
          },
        },
        // বিভাগভিত্তিক ফি (classId null, divisionId set)
        division: { select: { id: true, ...tenantDivisionNameSelect(madrasaId) } },
        sessionRef: { select: { name: true, startDate: true, endDate: true } },
        exam: { select: { id: true, name: true, year: true, sortOrder: true } },
      },
    });
    return rows.map((r) => {
      const cls = withTenantClassName(r.class);
      return {
        ...r,
        class: cls && { ...cls, division: withTenantDivisionName(cls.division) },
        division: r.division && withTenantDivisionName(r.division),
      };
    });
  }

  /** Every non-deleted exam for this tenant, for the "যুক্ত পরীক্ষা" picker on
   * the ফি কাঠামো form - a dedicated fee-module lookup so setting up an
   * exam-linked fee never requires the exam.read permission (see
   * ACCOUNTANT_DEFAULT_PERMISSION_KEYS, which has no exam.* grant).
   *
   * Deliberately NOT filtered to isActive: true - a dormant exam (the
   * default for a freshly-created one, see createDefaultExamsOnTx) still
   * needs to be linkable here, since attaching its পরীক্ষার ফি structure
   * ahead of time is exactly what keeps it dormant until the exam is
   * switched on by ইহতেমাম (see ExamFeeService.setFeeActive). */
  findExamsForTenant(madrasaId: number) {
    return prisma.exam.findMany({
      where: { madrasaId, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, year: true },
    });
  }

  findStructureForTenant(id: number, madrasaId: number) {
    return prisma.feeStructure.findFirst({ where: { id, madrasaId, deletedAt: null } });
  }

  async findSessionForTenant(madrasaId: number, id: number) {
    const row = await prisma.session.findFirst({ where: { id, madrasaId }, include: sessionDivisionIdsSelect });
    return row && { ...row, divisionIds: divisionIdsOf(row) };
  }

  /** The running (isActive) session sharing a বিভাগ with `divisionIds` - the
   * one sharing the most wins - falling back to the সকল বিভাগ one; same
   * lookup order as everywhere else. */
  async findCurrentSessionForBucket(madrasaId: number, divisionIds: number[]) {
    if (divisionIds.length) {
      const rows = await prisma.session.findMany({
        where: { madrasaId, isActive: true, ...sameBucketWhere(divisionIds) },
        include: sessionDivisionIdsSelect,
        orderBy: [{ startDate: "desc" }, { id: "desc" }],
      });
      const overlap = (r: (typeof rows)[number]) => r.divisions.filter((d) => divisionIds.includes(d.divisionId)).length;
      const best = rows.sort((a, b) => overlap(b) - overlap(a))[0];
      if (best) return best;
    }
    return prisma.session.findFirst({ where: { madrasaId, isActive: true, ...sharedSessionWhere } });
  }

  /** Latest session before `before` in the same বিভাগ bucket that has fees to
   * carry over - the source for a session that is already current. */
  findPreviousSessionWithFees(madrasaId: number, divisionIds: number[], excludeId: number, before: Date) {
    return prisma.session.findFirst({
      where: {
        madrasaId,
        ...sameBucketWhere(divisionIds),
        id: { not: excludeId },
        startDate: { lt: before },
        feeStructures: { some: { isActive: true, examId: null } },
      },
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    });
  }

  /** Serializes "copy fee structures into this session" per tenant+session
   * (transaction-scoped advisory lock), so two approvals at once never
   * copy the same fees twice. */
  lockSessionStructureCopyOnTx(tx: TransactionClient, madrasaId: number, sessionId: number) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(${madrasaId}::int, ${sessionId}::int)`;
  }

  countStructuresForSessionOnTx(tx: TransactionClient, madrasaId: number, sessionId: number) {
    return tx.feeStructure.count({ where: { madrasaId, sessionId, deletedAt: null } });
  }

  /** Read-only twin of countStructuresForSessionOnTx (any class, active or
   * not) - used by FeeService.previewPromotionBilling to predict whether
   * ensureSessionFeeStructures would copy fees in. */
  countStructuresForSession(madrasaId: number, sessionId: number) {
    return prisma.feeStructure.count({ where: { madrasaId, sessionId, deletedAt: null } });
  }

  /** Total amount (and count) of these students' invoices billed from these
   * sessions' fee structures. The promotion page's "what billing actually
   * happened" = this sum after billing minus before (no clock comparison, so
   * app-server vs DB clock drift can't skew it). */
  async sumStudentInvoicesInSessions(madrasaId: number, studentIds: number[], sessionIds: number[]) {
    if (!studentIds.length || !sessionIds.length) return { count: 0, amount: 0 };
    const agg = await prisma.invoice.aggregate({
      where: { madrasaId, studentId: { in: studentIds }, feeStructure: { sessionId: { in: sessionIds } } },
      _sum: { amount: true },
      _count: { _all: true },
    });
    return { count: agg._count._all, amount: Number(agg._sum.amount ?? 0) };
  }

  /** Running sessions usable for any of these বিভাগ (covering one of them, or
   * shared), newest first - one query; see fee-copy-plan.ts for the per-বিভাগ
   * pick (own session before the shared one). */
  async findActiveSessionsForDivisions(madrasaId: number, divisionIds: number[]) {
    const rows = await prisma.session.findMany({
      where: {
        madrasaId,
        isActive: true,
        OR: [{ divisions: { some: { divisionId: { in: divisionIds } } } }, sharedSessionWhere],
      },
      include: sessionDivisionIdsSelect,
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    });
    return rows.map((r) => ({ id: r.id, name: r.name, startDate: r.startDate, divisionIds: divisionIdsOf(r) }));
  }

  /** Sessions before `before` (excluding `excludeId`) usable for any of these
   * বিভাগ (covering one, or shared) that have something to carry over,
   * newest first - the fallback fee-copy sources (one query for every বিভাগ). */
  async findEarlierSessionsWithFeesForDivisions(madrasaId: number, divisionIds: number[], excludeId: number, before: Date) {
    const rows = await prisma.session.findMany({
      where: {
        madrasaId,
        id: { not: excludeId },
        startDate: { lt: before },
        OR: [{ divisions: { some: { divisionId: { in: divisionIds } } } }, sharedSessionWhere],
        feeStructures: { some: { isActive: true, examId: null } },
      },
      include: sessionDivisionIdsSelect,
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    });
    return rows.map((r) => ({ id: r.id, name: r.name, startDate: r.startDate, divisionIds: divisionIdsOf(r) }));
  }

  /** This tenant's active বিভাগ ids (MadrasaDivision link rows). */
  async findTenantDivisionIds(madrasaId: number) {
    const rows = await prisma.madrasaDivision.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null },
      select: { divisionId: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return [...new Set(rows.map((r) => r.divisionId))];
  }

  /** This tenant's active classes of these বিভাগ (MadrasaClass link rows),
   * in serial order - used to turn a বিভাগ-only session's general fee into
   * per-class fees when it is copied next to other বিভাগ' fees. */
  async findTenantClassesForDivisions(madrasaId: number, divisionIds: number[]) {
    if (!divisionIds.length) return [];
    const rows = await prisma.madrasaClass.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null, class: { divisionId: { in: divisionIds } } },
      select: { classId: true, class: { select: { divisionId: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return rows.map((r) => ({ classId: r.classId, divisionId: r.class.divisionId as number }));
  }

  /** Active, non-exam-linked structures of a session - the ones that carry
   * over to the next session (an exam-linked fee belongs to that year's exam) -
   * with the বিভাগ they belong to: their class's বিভাগ, or for a বিভাগভিত্তিক
   * fee (classId null) its own `scopeDivisionId`; null for a general fee / a
   * class without বিভাগ. */
  async findCopyableStructures(madrasaId: number, sessionId: number) {
    const rows = await prisma.feeStructure.findMany({
      // A পরীক্ষার ফি without its exam never bills, so it isn't carried over.
      where: { madrasaId, sessionId, isActive: true, examId: null, feeType: { not: EXAM_FEE_CATEGORY_NAME } },
      select: {
        classId: true,
        divisionId: true,
        name: true,
        amount: true,
        frequency: true,
        feeType: true,
        class: { select: { divisionId: true } },
      },
      orderBy: { id: "asc" },
    });
    return rows.map(({ class: cls, divisionId: scopeDivisionId, ...r }) => ({
      ...r,
      scopeDivisionId: r.classId == null ? scopeDivisionId : null,
      divisionId: cls?.divisionId ?? (r.classId == null ? scopeDivisionId : null) ?? null,
    }));
  }

  /** The বিভাগ of one class (null when it has none). */
  async findClassDivisionId(classId: number) {
    const row = await prisma.class.findUnique({ where: { id: classId }, select: { divisionId: true } });
    return row?.divisionId ?? null;
  }

  createStructuresOnTx(tx: TransactionClient, rows: Prisma.FeeStructureCreateManyInput[]) {
    return tx.feeStructure.createMany({ data: rows });
  }

  findSessionByNameForTenant(madrasaId: number, name: string, divisionId?: number | null) {
    return findSessionByNameForDivision(prisma, madrasaId, name, divisionId);
  }

  createStructure(madrasaId: number, data: Record<string, unknown>) {
    return prisma.feeStructure.create({ data: { ...data, madrasaId } as any });
  }

  updateStructure(id: number, madrasaId: number, data: Record<string, unknown>) {
    return prisma.feeStructure.updateMany({ where: { id, madrasaId }, data });
  }

  /** Cascades a ফি ধরণ (FeeCategory) isActive toggle onto every FeeStructure
   * currently tagged with that category's name (see
   * FeeService.updateCategory) - so turning a category off actually stops
   * it from being billed, not just hides it from the picklist. Matches by
   * feeType text since FeeStructure.feeType is a decoupled plain string. */
  updateStructuresActiveByFeeType(madrasaId: number, feeType: string, isActive: boolean) {
    // Switching on never starts a পরীক্ষার ফি: each exam's fee is started
    // only by ইহতেমাম, and only while its exam is on
    // (ExamFeeService.setFeeActive). Switching off stops them all.
    if (isActive && feeType === EXAM_FEE_CATEGORY_NAME) return Promise.resolve({ count: 0 });
    return prisma.feeStructure.updateMany({
      where: { madrasaId, feeType, deletedAt: null, ...(isActive ? { examId: null } : {}) },
      data: { isActive },
    });
  }

  /** Removes a fee. One that was never billed is really deleted; one with
   * invoices is hidden and switched off instead (deletedAt), so its invoices
   * keep pointing at it. Losing that link (feeStructureId → NULL) made the
   * billing forget who was already billed, and adding the same fee again
   * billed everyone twice. Standing discounts on it go either way. */
  deleteStructure(id: number, madrasaId: number) {
    return prisma.$transaction(async (tx) => {
      const hidden = await tx.feeStructure.updateMany({
        where: { id, madrasaId, deletedAt: null, invoices: { some: {} } },
        data: { isActive: false, deletedAt: new Date() },
      });
      if (!hidden.count) return tx.feeStructure.deleteMany({ where: { id, madrasaId, deletedAt: null } });
      await tx.studentFeeDiscount.deleteMany({ where: { madrasaId, feeStructureId: id } });
      return hidden;
    });
  }

  /** ফি ধরণ বন্ধ করলে: removes the not-yet-touched invoices of every fee of
   * this ধরণ. Anything with a payment or মওকুফ is kept. */
  withdrawUntouchedInvoicesByFeeType(madrasaId: number, feeType: string) {
    return prisma.invoice.deleteMany({
      where: {
        madrasaId,
        feeStructure: { madrasaId, feeType },
        status: { in: ["UNPAID", "OVERDUE"] },
        paidAmount: 0,
        waivedAmount: 0,
        payments: { none: {} },
      },
    });
  }

  /* ---------- সাধারণ বনাম নির্দিষ্ট: invoice sync & copy helpers ---------- */

  /** Every row of one override key (ফি ধরণ + exam) in a session - general
   * and class-specific, active or not, deleted-but-billed ones included
   * (their unpaid invoices must follow the fee that replaced them). */
  findStructuresForKey(
    madrasaId: number,
    sessionId: number,
    key: { name: string; feeType: string; examId: number | null },
  ) {
    return prisma.feeStructure.findMany({
      where: { madrasaId, sessionId, name: key.name, feeType: key.feeType, examId: key.examId },
      select: {
        id: true,
        classId: true,
        divisionId: true,
        isActive: true,
        amount: true,
        name: true,
        frequency: true,
      },
    });
  }

  /** Fully unpaid invoices (no money in, not carried forward) of the given
   * structures - the only ones safe to re-price or remove. */
  findSyncableInvoices(
    madrasaId: number,
    structureIds: number[],
    opts: {
      classId?: number;
      excludeClassIds?: number[];
      /** Only students whose class belongs to this বিভাগ. */
      divisionId?: number;
      /** Skip students whose class belongs to one of these বিভাগ. */
      excludeDivisionIds?: number[];
      fromMonth?: string;
    },
  ) {
    const studentWhere: Prisma.StudentWhereInput = {};
    if (opts.classId != null) studentWhere.classId = opts.classId;
    else if (opts.excludeClassIds?.length) studentWhere.classId = { notIn: opts.excludeClassIds };
    if (opts.classId == null) {
      if (opts.divisionId != null) studentWhere.classRef = { divisionId: opts.divisionId };
      else if (opts.excludeDivisionIds?.length) {
        studentWhere.classRef = {
          OR: [{ divisionId: null }, { divisionId: { notIn: opts.excludeDivisionIds } }],
        };
      }
    }
    return prisma.invoice.findMany({
      where: {
        madrasaId,
        feeStructureId: { in: structureIds },
        // UNPAID only: a fully মওকুফ (WAIVED) invoice is a decision someone
        // made and must not reappear as due after a re-price.
        status: "UNPAID",
        paidAmount: 0,
        carryForwardId: null,
        payments: { none: {} },
        ...(opts.fromMonth ? { OR: [{ month: null }, { month: { gte: opts.fromMonth } }] } : {}),
        ...(Object.keys(studentWhere).length ? { student: studentWhere } : {}),
      },
      select: { id: true, studentId: true, feeStructureId: true, month: true, waivedAmount: true },
    });
  }

  /** Applies one syncUnpaidInvoices plan atomically. Re-checks "still
   * untouched" in each write's where, so a payment landing in between is
   * never overwritten. */
  async applyInvoiceSyncOnTx(
    tx: TransactionClient,
    updates: Array<{ id: number; data: Prisma.InvoiceUncheckedUpdateInput }>,
    deleteIds: number[],
  ) {
    const untouched = { status: "UNPAID" as const, paidAmount: 0, payments: { none: {} } };
    let updated = 0;
    for (const u of updates) {
      updated += (await tx.invoice.updateMany({ where: { id: u.id, ...untouched }, data: u.data as any })).count;
    }
    const removed = deleteIds.length
      ? (await tx.invoice.deleteMany({ where: { id: { in: deleteIds }, ...untouched } })).count
      : 0;
    return { updated, removed };
  }

  findClassIdsForTenant(madrasaId: number, classIds: number[]) {
    return prisma.madrasaClass
      .findMany({ where: { madrasaId, classId: { in: classIds } }, select: { classId: true } })
      .then((rows) => rows.map((r) => r.classId));
  }

  /** Own (class-specific, non-exam) fee rows of one class in a session. */
  findOwnStructures(madrasaId: number, classId: number, sessionId: number) {
    return prisma.feeStructure.findMany({
      where: { madrasaId, classId, sessionId, examId: null, deletedAt: null },
    });
  }

  /** Every FeeStructure linked to one specific Exam - drives
   * ExamFeeService.setFeeActive (which classes/
   * sessions to backfill invoices for). */
  findStructuresByExam(madrasaId: number, examId: number) {
    return prisma.feeStructure.findMany({
      // Active rows only: after activation, a row still off belongs to a
      // class outside the exam's বিভাগ scope (see ExamFeeService.syncExam).
      where: { madrasaId, examId, isActive: true },
      select: { id: true, classId: true, sessionId: true, amount: true, name: true },
    });
  }

  /* ================= INVOICES ================= */

  /** Every currently-enrolled student, for the "বিদ্যমান সব ছাত্রের ফি সেট
   * করুন" backfill action - covers students admitted before auto-billing
   * existed, or transferred/promoted into a new session without a fresh
   * admission record. */
  findAllActiveStudents(madrasaId: number, classId?: number, sessionId?: number) {
    return prisma.student.findMany({
      where: {
        madrasaId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...(classId ? { classId } : {}),
        ...(sessionId ? { sessionId } : {}),
      },
      select: { id: true, classId: true, sessionId: true, admissionDate: true },
    });
  }

  /** Every currently-enrolled student across every tenant whose session is
   * active on `today` - feeds the daily current-month billing scheduler
   * (see FeeService.generateCurrentMonthInvoices). Deliberately not scoped
   * to one madrasaId, same cross-tenant-query shape as
   * TrashRepository.purgeExpired: the scheduler runs once for the whole
   * platform, not once per tenant. */
  findActiveStudentsForCurrentMonthBilling(today: Date) {
    return prisma.student.findMany({
      where: {
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        sessionRef: { startDate: { lte: today }, endDate: { gte: today } },
      },
      select: { id: true, madrasaId: true, classId: true, sessionId: true, admissionDate: true },
    });
  }

  /** Every active fee structure that applies to a student in this class +
   * session (classId null on the structure means "every class"), used to
   * auto-bill a single student right at admission/transfer time. Pass
   * `feeTypes` to bill only specific fee categories (e.g. the tenant's
   * admission-flagged category names at submission time, before a Muhtamim
   * has approved the admission - see FeeService.getAdmissionCategoryNames).
   *
   * পরীক্ষার ফি (FeeStructure.examId set) is included like any other fee
   * here - isActive already separates a dormant exam fee (not yet linked
   * to a scheduled exam) from an activated one, so a student admitted
   * after activation is billed for it automatically, same as any other
   * active fee.
   *
   * সাধারণ বনাম নির্দিষ্ট: a class-specific row replaces the general row of
   * the same fee for this class (see pickMostSpecificStructures) - every
   * billing path goes through here, so none of them bills both. Inactive
   * rows are fetched too, only so they count as siblings for the
   * already-billed guard; they never bill. */
  async findActiveStructuresForBilling(
    madrasaId: number,
    classId: number,
    sessionId: number,
    feeTypes?: string[],
    /** Also return the ৳0 ("প্রযোজ্য নয়") rows - for explaining, never for billing. */
    includeExempt = false,
  ) {
    // বিভাগভিত্তিক ফি: a row with only a divisionId applies to the classes of
    // that বিভাগ - so this class's own বিভাগ is looked up first.
    const cls = await prisma.class.findUnique({ where: { id: classId }, select: { divisionId: true } });
    const classDivisionId = cls?.divisionId ?? null;
    // A switched-off ফি ধরণ never bills, whatever state its fee rows are in.
    const offTypes = (
      await prisma.feeCategory.findMany({ where: { madrasaId, isActive: false }, select: { name: true } })
    ).map((c) => c.name);
    const rows = await prisma.feeStructure.findMany({
      where: {
        madrasaId,
        sessionId,
        AND: [
          {
            OR: [
              { classId },
              { classId: null, divisionId: null },
              ...(classDivisionId != null ? [{ classId: null, divisionId: classDivisionId }] : []),
            ],
          },
          // বিভাগভিত্তিক পরীক্ষা: an exam-linked fee bills only students whose
          // class belongs to a division the (live) exam is held for - no
          // ExamDivision rows = সকল বিভাগ. The exam itself must be on, and a
          // পরীক্ষার ফি that lost its exam (the exam was deleted) never bills.
          {
            OR: [
              { examId: null, feeType: { not: EXAM_FEE_CATEGORY_NAME } },
              { exam: { deletedAt: null, isActive: true, divisions: { none: {} } } },
              { exam: { deletedAt: null, isActive: true, divisions: { some: { division: { classes: { some: { id: classId } } } } } } },
            ],
          },
          ...(offTypes.length ? [{ feeType: { notIn: offTypes } }] : []),
        ],
        ...(feeTypes && feeTypes.length ? { feeType: { in: feeTypes as any } } : {}),
      },
    });
    // "প্রযোজ্য নয়" = a class-specific row with amount 0: it still replaces
    // the general row above, then bills nothing itself.
    const billing = pickMostSpecificStructures(rows).filter((row) => includeExempt || Number(row.amount) > 0);
    return this.withSessionSiblings(madrasaId, sessionId, billing);
  }

  /** Widens siblingIds to every row of the same fee in the session: other
   * classes' rows (the student may have changed class after being billed)
   * and deleted-but-billed ones. One fee = one bill per slot per session. */
  private async withSessionSiblings<T extends { id: number; name: string; feeType: string; examId: number | null }>(
    madrasaId: number,
    sessionId: number,
    rows: T[],
  ): Promise<Array<T & { siblingIds: number[] }>> {
    if (!rows.length) return [];
    const all = await prisma.feeStructure.findMany({
      where: { madrasaId, sessionId, feeType: { in: [...new Set(rows.map((r) => r.feeType))] } },
      select: { id: true, name: true, feeType: true, examId: true },
    });
    const idsByKey = new Map<string, number[]>();
    for (const row of all) {
      const key = feeOverrideKey(row);
      idsByKey.set(key, [...(idsByKey.get(key) ?? []), row.id]);
    }
    return rows.map((row) => ({
      ...row,
      siblingIds: (idsByKey.get(feeOverrideKey(row)) ?? []).filter((id) => id !== row.id),
    }));
  }

  /** ভর্তি ফরম / নতুন ভর্তি ফি / সেশন চার্জ ফি ধরণ, switched-off ones included
   * (see FeeService.admissionFeeStatus). */
  findAdmissionRelatedCategories(madrasaId: number) {
    return prisma.feeCategory.findMany({
      where: { madrasaId, OR: [{ isAdmissionType: true }, { isSessionCharge: true }] },
      select: { name: true, isAdmissionType: true, isSessionCharge: true, systemKey: true, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  /** What one student was already billed in one session, per ফি ধরণ. */
  async findBilledAmountsByFeeType(madrasaId: number, studentId: number, sessionId: number) {
    const invoices = await prisma.invoice.findMany({
      where: { madrasaId, studentId, feeStructure: { sessionId } },
      select: { amount: true, feeStructure: { select: { feeType: true } } },
    });
    const byType = new Map<string, number>();
    for (const inv of invoices) {
      const type = inv.feeStructure?.feeType;
      if (type) byType.set(type, (byType.get(type) ?? 0) + Number(inv.amount));
    }
    return byType;
  }

  /** Guardian phone/name for every currently-enrolled student in one
   * session, optionally narrowed to a set of classes (undefined/empty means
   * every class - a null-classId FeeStructure applies to all of them) - used
   * to notify guardians right when an exam-linked fee is activated (see
   * FeeService.notifyGuardiansOfExamFee). Same active/approved filter as
   * findAllActiveStudents. */
  findGuardianContactsForClasses(madrasaId: number, sessionId: number, classIds?: number[]) {
    return prisma.student.findMany({
      where: {
        madrasaId,
        sessionId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...(classIds && classIds.length ? { classId: { in: classIds } } : {}),
      },
      select: { id: true, nameBn: true, guardianPhone: true, classId: true },
    });
  }

  /* ================= ফি ধরণ (FeeCategory) ================= */

  countCategories(madrasaId: number) {
    return prisma.feeCategory.count({ where: { madrasaId } });
  }

  /** Next serial for a new ফি ধরণ = after the current last one (the row count
   * would repeat a serial once any category has been deleted). */
  async nextCategorySortOrder(madrasaId: number) {
    const agg = await prisma.feeCategory.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  /** Makes sure the tenant has its "সেশন চার্জ" ফি ধরণ (the one flagged
   * isSessionCharge - billed to promoted students only). Tenants seeded before
   * it existed get it now: an existing row with the default name is flagged,
   * otherwise the default row is appended. No-op once one is flagged. */
  async ensureSessionChargeCategory(madrasaId: number) {
    if (await prisma.feeCategory.count({ where: { madrasaId, isSessionCharge: true } })) return;
    const name = feeCategoryDefaultsFor(await this.findInstitutionType(madrasaId)).find((c) => c.isSessionCharge)?.name;
    if (!name) return;
    const keyFree = !(await prisma.feeCategory.count({ where: { madrasaId, systemKey: "SESSION_CHARGE" } }));
    const existing = await prisma.feeCategory.findFirst({ where: { madrasaId, name }, select: { id: true } });
    if (existing) {
      await prisma.feeCategory.update({
        where: { id: existing.id },
        data: { isSessionCharge: true, isAdmissionType: false, ...(keyFree ? { systemKey: "SESSION_CHARGE" } : {}) },
      });
      return;
    }
    await prisma.feeCategory.create({
      data: {
        madrasaId,
        name,
        isAdmissionType: false,
        isSessionCharge: true,
        ...(keyFree ? { systemKey: "SESSION_CHARGE" } : {}),
        sortOrder: await this.nextCategorySortOrder(madrasaId),
      },
    });
  }

  async findInstitutionType(madrasaId: number) {
    const row = await prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { institutionType: true } });
    return row?.institutionType ?? null;
  }

  /** Another ফি ধরণ of this tenant with the same name (trimmed) - names must stay unique. */
  findCategoryByName(madrasaId: number, name: string, excludeId?: number) {
    return prisma.feeCategory.findFirst({
      where: { madrasaId, name: { equals: name, mode: "insensitive" }, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
  }

  /** নাম বদল: FeeStructure.feeType (and FeeStructure.name / unpaid
   * Invoice.title where they still read the old name) are plain copies of
   * the ফি ধরণ name, so they are renamed in the same transaction - billing,
   * flags, on/off cascade and the fee lists keep matching. Paid / partly paid
   * invoices keep the name their receipt was issued under. */
  renameCategoryCascade(madrasaId: number, id: number, oldName: string, newName: string) {
    return prisma.$transaction(async (tx) => {
      await tx.feeCategory.update({ where: { id }, data: { name: newName } });
      const renamedRows = await tx.feeStructure.findMany({
        where: { madrasaId, feeType: oldName },
        select: { id: true },
      });
      const ids = renamedRows.map((r) => r.id);
      if (!ids.length) return { structures: 0, invoices: 0 };
      await tx.feeStructure.updateMany({ where: { id: { in: ids }, name: oldName }, data: { name: newName } });
      const structures = await tx.feeStructure.updateMany({ where: { id: { in: ids } }, data: { feeType: newName } });
      const invoices = await tx.invoice.updateMany({
        where: {
          madrasaId,
          feeStructureId: { in: ids },
          title: oldName,
          status: { in: ["UNPAID", "OVERDUE"] },
          paidAmount: 0,
          payments: { none: {} },
        },
        data: { title: newName },
      });
      return { structures: structures.count, invoices: invoices.count };
    });
  }

  /** Whether this ফি ধরণ is switched off (false when it has no row at all). */
  async isCategoryOff(madrasaId: number, name: string) {
    return (await prisma.feeCategory.count({ where: { madrasaId, name, isActive: false } })) > 0;
  }

  findCategories(madrasaId: number, activeOnly = false) {
    return prisma.feeCategory.findMany({
      where: { madrasaId, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findCategoryForTenant(id: number, madrasaId: number) {
    return prisma.feeCategory.findFirst({ where: { id, madrasaId } });
  }

  createCategory(data: Prisma.FeeCategoryUncheckedCreateInput) {
    return prisma.feeCategory.create({ data });
  }

  updateCategory(id: number, data: Prisma.FeeCategoryUpdateInput) {
    return prisma.feeCategory.update({ where: { id }, data });
  }

  deleteCategory(id: number) {
    return prisma.feeCategory.delete({ where: { id } });
  }

  /** Lazily backfills the starter ফি ধরণ picklist for a tenant that has none
   * yet (existing installs from before this feature, and brand-new madrasas
   * alike) - called once from FeeService.getCategories(). Same pattern as
   * AccountRepository.seedDefaultFunds. */
  async seedDefaultCategories(madrasaId: number) {
    // প্রতিষ্ঠানের ধরন অনুযায়ী নাম (মাদ্রাসা: নতুন / পুরাতন ভর্তি ফি)। The
    // system key is unique per tenant, so two concurrent seeds never give
    // two system rows of one kind.
    const defaults = feeCategoryDefaultsFor(await this.findInstitutionType(madrasaId));
    return prisma.feeCategory.createMany({
      data: defaults.map((c, i) => ({
        madrasaId,
        name: c.name,
        isAdmissionType: c.isAdmissionType,
        isSessionCharge: Boolean(c.isSessionCharge),
        systemKey: c.systemKey ?? null,
        sortOrder: i,
      })),
      skipDuplicates: true,
    });
  }

  /** Active FeeCategory names flagged isAdmissionType for this tenant -
   * replaces the old hardcoded `feeType: "ADMISSION"` filter (see
   * FeeCategory in fee.prisma). Callers should go through
   * FeeService.getAdmissionCategoryNames, which lazily seeds the starter
   * picklist first so this is never empty for a real tenant. */
  /** How the student is a পুরাতন (continuing) student in this session -
   * "promoted": reached it through প্রমোশন (promoted or retained);
   * "readmitted": re-admitted into it from the ভর্তি page ("পুরাতন শিক্ষার্থী"
   * → admissionType RE_ADMISSION on this session); null: a new student.
   * See FeeService.applyBillingRules for what each one pays.
   * PromotionBatch.toYear holds the destination session name, the same
   * string mirrored on Student.academicYear. */
  async findContinuingKind(
    madrasaId: number,
    studentId: number,
    sessionName: string,
  ): Promise<"promoted" | "readmitted" | null> {
    const [promoted, readmitted] = await Promise.all([
      prisma.promotionRecord.count({
        where: { studentId, status: { in: ["PROMOTED", "RETAINED"] }, batch: { madrasaId, toYear: sessionName } },
      }),
      prisma.student.count({
        where: { id: studentId, madrasaId, admissionType: "RE_ADMISSION", academicYear: sessionName },
      }),
    ]);
    return promoted > 0 ? "promoted" : readmitted > 0 ? "readmitted" : null;
  }

  /** Active ভর্তি ফরম ফি ধরণ (system key ADMISSION_FORM) - the one admission-type fee a পুনঃভর্তি student still pays. */
  async findAdmissionFormCategoryNames(madrasaId: number) {
    const rows = await prisma.feeCategory.findMany({
      where: { madrasaId, systemKey: "ADMISSION_FORM", isAdmissionType: true, isActive: true },
      select: { name: true },
    });
    return rows.map((r) => r.name);
  }

  /** Active ফি ধরণ names marked সেশন চার্জ (FeeCategory.isSessionCharge). */
  async findSessionChargeCategoryNames(madrasaId: number) {
    const rows = await prisma.feeCategory.findMany({
      where: { madrasaId, isSessionCharge: true, isActive: true },
      select: { name: true },
    });
    return rows.map((r) => r.name);
  }

  async findAdmissionCategoryNames(madrasaId: number) {
    const rows = await prisma.feeCategory.findMany({
      where: { madrasaId, isAdmissionType: true, isActive: true },
      select: { name: true },
    });
    return rows.map((r) => r.name);
  }

  /* ================= STUDENT FEE DISCOUNTS ================= */

  /** Every standing per-fee-structure discount set for one student (see
   * FeeService.previewStudentFees/setStudentFeeDiscount) - merged onto the
   * fee-structure preview shown before admission approval, and re-applied
   * every time a new invoice is generated for that student+structure. */
  findDiscountsForStudent(madrasaId: number, studentId: number) {
    return prisma.studentFeeDiscount.findMany({ where: { madrasaId, studentId } });
  }

  /** Sets (or, when `waivedAmount` is zero, removes) the standing discount
   * for one student+fee-structure pair. Keyed on the uniq_student_fee_discount
   * constraint so re-setting a discount replaces the previous one outright. */
  async upsertStudentFeeDiscount(
    madrasaId: number,
    studentId: number,
    feeStructureId: number,
    waivedAmount: number,
    reason: string,
    setById: number | undefined,
  ) {
    if (waivedAmount <= 0) {
      await prisma.studentFeeDiscount.deleteMany({ where: { madrasaId, studentId, feeStructureId } });
      return null;
    }

    return prisma.studentFeeDiscount.upsert({
      where: { studentId_feeStructureId: { studentId, feeStructureId } },
      create: { madrasaId, studentId, feeStructureId, waivedAmount, reason, setById },
      update: { waivedAmount, reason, setById, setAt: new Date() },
    });
  }

  /** Creates one invoice per student, silently skipping any student who
   * already has an invoice for this fee-structure+month. Checked explicitly
   * rather than relying on the DB's uniq_invoice_student_fee_month
   * constraint, because Postgres treats every NULL as distinct - ONE_TIME/
   * YEARLY fees (e.g. ভর্তি ফি) always store month: null, so that constraint
   * silently lets duplicates through for them (caused real double-billing:
   * admission fee billed once at submission, then again unfiltered at
   * approval).
   *
   * `siblingIds`: the other rows of the same fee (general + class-specific,
   * see withSessionSiblings). A student already billed by one of
   * those for the same month/one-time slot is skipped too, so changing which
   * row applies never double-bills a period already billed.
   *
   * `unlinkedWindow` (session dates): also counts an old invoice that lost
   * its fee row before deleted fees were kept (feeStructureId NULL), matched
   * by title + slot. Left out for exam fees - every exam's has one title.
   *
   * One billing run per student at a time (advisory lock), so a double click
   * or an overlapping scheduler run can't both pass the check. */
  async generateInvoicesOnTx(
    tx: TransactionClient,
    rows: Array<{
      madrasaId: number;
      studentId: number;
      feeStructureId: number;
      title: string;
      amount: Prisma.Decimal | number;
      dueDate: Date;
      month: string | null;
      siblingIds?: number[];
      unlinkedWindow?: { from: Date; to: Date };
    }>,
  ) {
    for (const studentId of [...new Set(rows.map((r) => r.studentId))].sort((a, b) => a - b)) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`student-billing:${studentId}`}, 0))`;
    }
    let created = 0;
    for (const { siblingIds, unlinkedWindow, ...row } of rows) {
      const existing = await tx.invoice.findFirst({
        where: {
          studentId: row.studentId,
          month: row.month,
          OR: [
            { feeStructureId: { in: [row.feeStructureId, ...(siblingIds ?? [])] } },
            ...(unlinkedWindow
              ? [
                  {
                    feeStructureId: null,
                    title: row.title,
                    ...(row.month == null ? { dueDate: { gte: unlinkedWindow.from, lte: unlinkedWindow.to } } : {}),
                  },
                ]
              : []),
          ],
        },
        select: { id: true },
      });
      if (existing) continue;

      try {
        await tx.invoice.create({ data: row as any });
        created += 1;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          continue; // already billed for this month - skip
        }
        throw err;
      }
    }
    return created;
  }

  /** Every UNPAID/PARTIALLY_PAID invoice due today-or-earlier, across every
   * student - same "overdue" definition as the dashboard's বকেয়া ফি widget
   * (see endOfTodayUTC), for the dedicated "বকেয়া ফী" management page.
   * Unlike findPendingInvoices (admission fees only), this covers every fee
   * type. Grouped per student in FeeService.listOverdueFees. */
  async findOverdueInvoices(madrasaId: number, classId?: number, search?: string) {
    const trimmedSearch = search?.trim();
    const numericSearch =
      trimmedSearch && /^\d+$/.test(trimmedSearch) ? Number(trimmedSearch) : undefined;

    const rows = await prisma.invoice.findMany({
      where: {
        madrasaId,
        dueDate: { lte: endOfTodayUTC() },
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        student: {
          admissionStatus: { not: "REJECTED" },
          ...(classId ? { classId } : {}),
          ...(trimmedSearch
            ? {
                OR: [
                  { nameBn: { contains: trimmedSearch, mode: "insensitive" } },
                  ...(numericSearch !== undefined
                    ? [{ roll: numericSearch }, { registrationNo: numericSearch }]
                    : []),
                ],
              }
            : {}),
        },
      },
      orderBy: { dueDate: "asc" },
      include: {
        student: {
          select: {
            id: true,
            nameBn: true,
            roll: true,
            registrationNo: true,
            guardianPhone: true,
            classRef: { select: tenantClassNameSelect(madrasaId) },
          },
        },
      },
    });
    return rows.map((r) => ({ ...r, student: { ...r.student, classRef: withTenantClassName(r.student.classRef) } }));
  }

  findInvoices(madrasaId: number, where: Prisma.InvoiceWhereInput) {
    return prisma.invoice.findMany({
      where: { madrasaId, ...where },
      orderBy: [{ dueDate: "desc" }, { id: "desc" }],
      include: {
        student: { select: { nameBn: true, roll: true } },
        payments: true,
        feeStructure: { select: { sessionId: true } },
        carryForward: { select: { fromSessionId: true, toSessionId: true } },
      },
    });
  }

  /** Every unpaid/partially-paid admission-fee invoice across all students,
   * oldest due date first - backs the dedicated "ভর্তি ফি পেন্ডিং" sidebar
   * page (separate from ফি গ্রহণ, which stays purely search-by-student).
   * Deliberately scoped to admission fees only (`admissionFeeTypes` - see
   * FeeService.getAdmissionCategoryNames), not every due invoice - routine
   * monthly tuition/exam/boarding dues are handled through normal fee
   * collection, not this "needs office follow-up" list. Only APPROVED
   * students - হিসাব বিভাগ can't collect an admission fee until a Muhtamim
   * has approved that application (PENDING isn't ready yet, REJECTED never
   * becomes a student - see StudentService.approveAdmission/rejectAdmission).
   * Fee collection is decoupled from approval itself (Muhtamim doesn't
   * collect payment, only optionally waives), so this list is what actually
   * gates when হিসাব বিভাগ's queue picks a student up. */
  async findPendingInvoices(madrasaId: number, limit: number, offset: number, admissionFeeTypes: string[]) {
    const rows = await prisma.invoice.findMany({
      where: {
        madrasaId,
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        feeStructure: { feeType: { in: admissionFeeTypes } },
        student: { admissionStatus: "APPROVED" },
        queueClearedAt: null,
      },
      // Newest admission first - this is a "needs office follow-up" queue,
      // not a due-date worklist, so a just-approved student should surface
      // immediately instead of waiting behind older due dates.
      orderBy: [{ id: "desc" }],
      include: {
        student: {
          select: { nameBn: true, roll: true, registrationNo: true, classRef: { select: tenantClassNameSelect(madrasaId) } },
        },
      },
      take: limit,
      skip: offset,
    });
    return rows.map((r) => ({ ...r, student: { ...r.student, classRef: withTenantClassName(r.student.classRef) } }));
  }

  /** "সব ক্লিয়ার করুন" - hides every invoice currently on the pending queue
   * from that queue only (queueClearedAt), for every office user. The
   * invoice itself is untouched and stays fully payable from ছাত্র ফি গ্রহণ. */
  clearPendingInvoices(madrasaId: number, admissionFeeTypes: string[]) {
    return prisma.invoice.updateMany({
      where: {
        madrasaId,
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        feeStructure: { feeType: { in: admissionFeeTypes } },
        student: { admissionStatus: "APPROVED" },
        queueClearedAt: null,
      },
      data: { queueClearedAt: new Date() },
    });
  }

  /** Row-locks the invoice (FOR UPDATE) before reading it, so two payments/
   * waivers on the same invoice at once (e.g. a carry-forward allocation and
   * a hand payment) serialize instead of both passing the "remaining" check. */
  async findInvoiceForTenantOnTx(tx: TransactionClient, id: number, madrasaId: number) {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id} AND madrasa_id = ${madrasaId} FOR UPDATE`;
    return tx.invoice.findFirst({ where: { id, madrasaId } });
  }

  /** Whether an invoice's fee structure is linked to an exam - drives the
   * fee-linked exam-candidate auto-registration trigger in fee.service.ts's
   * recordPayment(). Returns null when the fee structure has no exam link
   * (or doesn't exist/belong to this tenant), in which case the caller
   * skips the hook entirely. */
  findFeeStructureExamLink(madrasaId: number, feeStructureId: number) {
    return prisma.feeStructure.findFirst({ where: { id: feeStructureId, madrasaId }, select: { examId: true } });
  }

  /* ---------- পরীক্ষার ফি একসাথে গ্রহণ (class-wide exam-fee collection) ---------- */

  /** The exam a collect-sheet/bulk-pay targets - tenant-scoped, and (like
   * findExamsForTenant) not filtered to isActive so a dormant exam's
   * already-billed fee can still be collected. */
  findExamForTenant(madrasaId: number, examId: number) {
    return prisma.exam.findFirst({
      where: { id: examId, madrasaId, deletedAt: null },
      select: { id: true, name: true, year: true },
    });
  }

  /** Classes are platform-wide rows (tenants opt in via MadrasaClass), so
   * this is only a display-name lookup (this madrasa's own name) - every
   * invoice query below is what actually carries the tenant scope. */
  async findClassName(madrasaId: number, classId: number) {
    const row = await prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, ...tenantClassNameSelect(madrasaId) },
    });
    return row && { id: row.id, nameBn: tenantClassName(row) };
  }

  /** Every পরীক্ষার ফি invoice of one exam × class (same "fee structure
   * linked to the exam" rule as ResultPanelRepository.findExamFeeInvoices),
   * limited to active students still in that class. */
  findExamFeeInvoicesForClass(madrasaId: number, examId: number, classId: number) {
    return prisma.invoice.findMany({
      where: {
        madrasaId,
        feeStructure: { examId, classId },
        student: { madrasaId, classId, isActive: 1, deletedAt: null },
      },
      select: {
        id: true,
        amount: true,
        paidAmount: true,
        waivedAmount: true,
        status: true,
        // registrationNo + guardian phones: the admin search box matches name / reg no / phone
        student: {
          select: {
            id: true,
            nameBn: true,
            roll: true,
            registrationNo: true,
            guardianPhone: true,
            guardianPhone2: true,
            altGuardianPhone: true,
          },
        },
      },
    });
  }

  /** Bulk-pay pre-check: the requested invoices (tenant-scoped) with the
   * exam/class their fee structure is linked to, so each one can be
   * verified as belonging to the chosen exam × class before any payment. */
  findInvoicesWithExamLink(madrasaId: number, ids: number[]) {
    return prisma.invoice.findMany({
      where: { id: { in: ids }, madrasaId },
      select: {
        id: true,
        studentId: true,
        amount: true,
        paidAmount: true,
        waivedAmount: true,
        status: true,
        feeStructure: { select: { examId: true, classId: true } },
        student: { select: { nameBn: true } },
      },
    });
  }

  updateInvoiceOnTx(tx: TransactionClient, id: number, data: Record<string, unknown>) {
    return tx.invoice.update({ where: { id }, data });
  }

  createPaymentOnTx(tx: TransactionClient, data: Record<string, unknown>) {
    return tx.payment.create({ data: data as any });
  }

  /** Statement data for one student: every invoice + every payment,
   * newest first, used by the Student Account Statement feature. */
  findStatementForStudent(madrasaId: number, studentId: number) {
    return prisma.invoice.findMany({
      where: { madrasaId, studentId },
      orderBy: { dueDate: "desc" },
      include: { payments: { orderBy: { paidAt: "desc" } } },
    });
  }

  findSessionsLite(madrasaId: number) {
    return prisma.session.findMany({
      where: { madrasaId },
      select: { id: true, name: true, startDate: true, endDate: true },
    });
  }

  runTransaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /* ================= DASHBOARD SUMMARY ================= */

  aggregateInvoiceTotals(madrasaId: number) {
    return prisma.invoice.aggregate({
      where: { madrasaId },
      _sum: { amount: true, paidAmount: true, waivedAmount: true },
      _count: { _all: true },
    });
  }

  groupInvoicesByStatus(madrasaId: number) {
    return prisma.invoice.groupBy({
      by: ["status"],
      where: { madrasaId },
      _count: { _all: true },
    });
  }

  aggregateOverdueInvoices(madrasaId: number) {
    return prisma.invoice.aggregate({
      where: { madrasaId, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, dueDate: { lt: new Date() } },
      _sum: { amount: true, paidAmount: true },
      _count: { _all: true },
    });
  }

  /** Monthly collected-payment totals for the last `limit` months with at
   * least one payment, newest first - feeds the ফি ব্যবস্থাপনা dashboard's
   * collection trend chart. Raw SQL since GROUP BY on a formatted date has
   * no clean Prisma equivalent (same reasoning as
   * dashboard.repository.ts's period-based queries). */
  findMonthlyCollectionTrend(madrasaId: number, limit: number) {
    return prisma.$queryRaw<{ period: string; total: Prisma.Decimal | number }[]>`
      SELECT to_char(paid_at, 'YYYY-MM') AS period, SUM(amount) AS total
      FROM payments
      WHERE madrasa_id = ${madrasaId}
      GROUP BY 1
      ORDER BY 1 DESC
      LIMIT ${limit}
    `;
  }

  /* ================= MANUAL PAYMENT METHOD SETUP ================= */

  findPaymentMethodSettings(madrasaId: number, activeOnly = false) {
    return prisma.paymentMethodSetting.findMany({
      where: { madrasaId, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: { id: "asc" },
    });
  }

  findPaymentMethodSettingForTenant(id: number, madrasaId: number) {
    return prisma.paymentMethodSetting.findFirst({ where: { id, madrasaId } });
  }

  createPaymentMethodSetting(madrasaId: number, data: Record<string, unknown>) {
    return prisma.paymentMethodSetting.create({ data: { ...data, madrasaId } as any });
  }

  updatePaymentMethodSetting(id: number, madrasaId: number, data: Record<string, unknown>) {
    return prisma.paymentMethodSetting.updateMany({ where: { id, madrasaId }, data });
  }

  deletePaymentMethodSetting(id: number, madrasaId: number) {
    return prisma.paymentMethodSetting.deleteMany({ where: { id, madrasaId } });
  }
}

export const feeRepository = new FeeRepository();
