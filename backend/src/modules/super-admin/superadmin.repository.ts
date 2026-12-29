import { Prisma } from "@prisma/client";
import { invalidateSubscriptionCache } from "../../shared/subscription/subscription-state";
import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { activityContext } from "../../shared/utils/activityContext";
import { listPlatformActivities } from "./platform-activity.repository";
import { feeCategoryDefaultsFor, systemKeyOfGenericName } from "../fee/fee.constants";

export class SuperAdminRepository {
  // createMadrasa/updateMadrasa/permanentDeleteMadrasa run many sequential
  // queries inside one transaction (roles, users, division/module/class/book
  // seeding, default templates, session, fee structures...). Prisma's
  // default interactive-transaction timeout is only 5s, which a cold DB
  // connection can blow through on the very first call of a session -
  // failing with a red error toast even though a retry (warm connection)
  // succeeds. Give these transactions real headroom instead.
  runTransaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, { timeout: 30000, maxWait: 10000 });
  }

  /* ================= SLUG ================= */

  /** Every madrasa's slug, trashed ones included (for the next automatic code). */
  findAllMadrasaSlugs() {
    return prisma.madrasa.findMany({ select: { slug: true } });
  }

  /* ================= LIST / STATS ================= */

  countMadrasas(where: Prisma.MadrasaWhereInput) {
    return prisma.madrasa.count({ where });
  }

  /**
   * Head counts for a page of institutions, one grouped query per table so
   * the list stays fast however many rows it shows. "Students" = enrolled
   * (APPROVED, active, not trashed) - the same rule as the dashboard/plan usage.
   */
  async countPeopleByMadrasa(ids: number[]) {
    type Counts = { students: number; expelled: number; teachers: number; staff: number; users: number };
    if (!ids.length) return new Map<number, Counts>();
    const madrasaId = { in: ids };
    const [students, teachers, staff, users] = await Promise.all([
      // is_active 1 = enrolled, 0 = বহিষ্কৃত (expelled) - one query for both.
      prisma.student.groupBy({
        by: ["madrasaId", "isActive"],
        where: { madrasaId, isActive: { in: [0, 1] }, deletedAt: null, admissionStatus: "APPROVED" },
        _count: { _all: true },
      }),
      prisma.teacher.groupBy({ by: ["madrasaId"], where: { madrasaId, isActive: 1, deletedAt: null }, _count: { _all: true } }),
      prisma.staff.groupBy({ by: ["madrasaId"], where: { madrasaId, isActive: 1, deletedAt: null }, _count: { _all: true } }),
      prisma.user.groupBy({ by: ["madrasaId"], where: { madrasaId, isActive: 1 }, _count: { _all: true } }),
    ]);
    const out = new Map<number, Counts>(ids.map((id) => [id, { students: 0, expelled: 0, teachers: 0, staff: 0, users: 0 }]));
    for (const r of students) {
      const row = out.get(r.madrasaId)!;
      if (r.isActive === 1) row.students = r._count._all;
      else row.expelled = r._count._all;
    }
    for (const r of teachers) out.get(r.madrasaId)!.teachers = r._count._all;
    for (const r of staff) out.get(r.madrasaId)!.staff = r._count._all;
    for (const r of users) out.get(r.madrasaId)!.users = r._count._all;
    return out;
  }

  /** Fuller breakdown for one institution's detail page. */
  async countPeopleDetail(madrasaId: number) {
    const [studentRows, teacherRows, staffRows, userRows] = await Promise.all([
      prisma.student.groupBy({
        by: ["isActive", "admissionStatus"],
        where: { madrasaId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.teacher.groupBy({ by: ["isActive"], where: { madrasaId, deletedAt: null }, _count: { _all: true } }),
      prisma.staff.groupBy({ by: ["isActive"], where: { madrasaId, deletedAt: null }, _count: { _all: true } }),
      prisma.user.groupBy({ by: ["isActive"], where: { madrasaId }, _count: { _all: true } }),
    ]);
    // is_active: 1 = সক্রিয়, 2 = নিষ্ক্রিয়, 0 = বহিষ্কৃত (expelled).
    const students = { active: 0, inactive: 0, expelled: 0, pending: 0, total: 0 };
    for (const r of studentRows) {
      const n = r._count._all;
      if (r.admissionStatus === "APPROVED") {
        students.total += n;
        if (r.isActive === 1) students.active += n;
        else if (r.isActive === 0) students.expelled += n;
        else students.inactive += n;
      } else if (r.admissionStatus === "PENDING") {
        students.pending += n;
      }
    }
    const split = (rows: { isActive: number | null; _count: { _all: number } }[]) => {
      const res = { active: 0, inactive: 0, total: 0 };
      for (const r of rows) {
        res.total += r._count._all;
        if (r.isActive === 1) res.active += r._count._all;
        else res.inactive += r._count._all;
      }
      return res;
    };
    return { students, teachers: split(teacherRows), staff: split(staffRows), users: split(userRows) };
  }

  /** Every institution, names only, in the same order as the list page. */
  findMadrasaNav() {
    return prisma.madrasa.findMany({
      where: { deletedAt: null },
      select: { id: true, madrasaNo: true, name: true, slug: true, phone: true, isActive: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  findMadrasas(where: Prisma.MadrasaWhereInput, offset: number, limit: number) {
    return prisma.madrasa.findMany({
      where,
      select: {
        id: true,
        madrasaNo: true,
        name: true,
        slug: true,
        institutionType: true,
        defaultLanguage: true,
        servicePackage: true,
        address: true,
        phone: true,
        studentLimit: true,
        userLimit: true,
        isActive: true,
        suspendedAt: true,
        suspensionReason: true,
        suspensionNote: true,
        websiteStatus: true,
        customDomain: true,
        adminDomain: true,
        subscriptions: {
          where: { isActive: 1 },
          take: 1,
          select: { planId: true, startDate: true, endDate: true, plan: { select: { name: true } } },
        },
      },
      // Newest first; use the ID to keep pagination stable for equal timestamps.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: limit,
    });
  }

  findActivePlans() {
    return prisma.plan.findMany({
      where: { isActive: 1, deletedAt: null },
      select: {
        id: true,
        name: true,
        nameBn: true,
        studentLimit: true,
        userLimit: true,
        durationDays: true,
        price: true,
        isActive: true,
        servicePackage: true,
        groupId: true,
        group: { select: { id: true, name: true, nameBn: true, sortOrder: true } },
        regBlocks: { select: { divisionId: true, blockSize: true } },
      },
      // Catalogue order (by student count), not creation order: the 50-student
      // step plans were inserted after the tiers.
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findTrash() {
    return prisma.madrasa.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, madrasaNo: true, name: true, slug: true, deletedAt: true, createdAt: true, isActive: true },
      orderBy: { deletedAt: "desc" },
    });
  }

  countDeleteStats(id: number) {
    return Promise.all([
      prisma.student.count({ where: { madrasaId: id } }),
      prisma.user.count({ where: { madrasaId: id } }),
      prisma.account.count({ where: { madrasaId: id } }),
    ]);
  }

  countDashboardStats() {
    return Promise.all([
      prisma.madrasa.count({ where: { deletedAt: null, isActive: 1 } }),
      prisma.madrasa.count({ where: { deletedAt: null, isActive: 0 } }),
      prisma.madrasa.count({ where: { deletedAt: { not: null } } }),
      prisma.madrasa.count(),
      prisma.student.count(),
    ]);
  }

  findRecentActivities() {
    return listPlatformActivities({ page: 1, limit: 15 }).then((result) => result.rows);
  }

  findExpiringPlans() {
    return prisma.$queryRaw`
      SELECT
        m.name AS madrasa_name,
        m.slug,
        p.name AS plan_name,
        s.end_date,
        (s.end_date - CURRENT_DATE) AS days_left
      FROM madrasa_subscriptions s
      JOIN madrasas m ON m.id = s.madrasa_id
      JOIN plans p ON p.id = s.plan_id
      WHERE s.is_active = 1
        AND m.deleted_at IS NULL
        AND s.end_date IS NOT NULL
        AND s.end_date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '7 days')
      ORDER BY s.end_date ASC
      LIMIT 30
    `;
  }

  findExpiredPlans() {
    return prisma.$queryRaw`
      SELECT
        m.name AS madrasa_name,
        m.slug,
        p.name AS plan_name,
        s.end_date,
        (CURRENT_DATE - s.end_date) AS days_overdue
      FROM madrasa_subscriptions s
      JOIN madrasas m ON m.id = s.madrasa_id
      JOIN plans p ON p.id = s.plan_id
      WHERE s.is_active = 1
        AND m.deleted_at IS NULL
        AND s.end_date IS NOT NULL
        AND s.end_date < CURRENT_DATE
      ORDER BY s.end_date ASC
      LIMIT 50
    `;
  }

  // `periodExpr` is server-built (buildPeriodExpr, a fixed 3-branch
  // ternary), never user input, so it is safe to interpolate directly.
  // Platform-wide aggregates (no madrasa_id filter), so no query params
  // are needed.
  findMadrasaGrowthTrend(periodExpr: string, limit: number) {
    return prisma.$queryRawUnsafe<{ period: string; count: number }[]>(
      `SELECT ${periodExpr} AS period, COUNT(*) AS count
       FROM madrasas WHERE deleted_at IS NULL
       GROUP BY ${periodExpr} ORDER BY period DESC LIMIT ${limit}`,
    );
  }

  findRevenueTrend(periodExpr: string, limit: number) {
    return prisma.$queryRawUnsafe<{ period: string; total: number }[]>(
      `SELECT ${periodExpr} AS period, SUM(amount) AS total
       FROM subscription_payments WHERE status = 'paid'
       GROUP BY ${periodExpr} ORDER BY period DESC LIMIT ${limit}`,
    );
  }

  /* ================= SINGLE MADRASA (non-tx) ================= */

  findMadrasaDeletedAt(id: number) {
    return prisma.madrasa.findUnique({ where: { id }, select: { deletedAt: true } });
  }

  findTrashedMadrasaSlug(id: number) {
    return prisma.madrasa.findFirst({ where: { id, deletedAt: { not: null } }, select: { slug: true } });
  }

  findActiveSlugConflict(slug: string, excludeId: number) {
    return prisma.madrasa.findFirst({
      where: { slug, deletedAt: null, id: { not: excludeId } },
      select: { id: true },
    });
  }

  /** Any other madrasa, trashed ones included (they keep their slug for restore). */
  findSlugConflict(slug: string, excludeId: number) {
    return prisma.madrasa.findFirst({ where: { slug, id: { not: excludeId } }, select: { id: true } });
  }

  findActiveCustomDomainConflict(customDomain: string, excludeId: number) {
    return prisma.madrasa.findFirst({
      where: { OR: [
        { customDomain, deletedAt: null, id: { not: excludeId } },
        { adminDomain: customDomain },
      ] },
      select: { id: true },
    });
  }

  findAdminDomainConflict(adminDomain: string, excludeId: number) {
    return prisma.madrasa.findFirst({
      where: { OR: [
        { adminDomain, id: { not: excludeId } },
        { customDomain: adminDomain },
      ] }, select: { id: true },
    });
  }

  activateMadrasa(id: number) {
    return prisma.madrasa.updateMany({
      where: { id, deletedAt: null },
      data: { isActive: 1, suspendedAt: null, suspensionReason: null, suspensionNote: null },
    });
  }

  suspendMadrasa(id: number, input: { reason: string; note: string | null }) {
    return prisma.madrasa.updateMany({
      where: { id, deletedAt: null },
      data: { isActive: 0, suspendedAt: new Date(), suspensionReason: input.reason, suspensionNote: input.note },
    });
  }

  trashMadrasa(id: number) {
    return prisma.madrasa.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isActive: 0 },
    });
  }

  restoreMadrasa(id: number) {
    return prisma.madrasa.update({
      where: { id },
      data: { deletedAt: null, isActive: 1, suspendedAt: null, suspensionReason: null, suspensionNote: null },
    });
  }

  /* ================= TRANSACTION-SCOPED (used by createMadrasa / updateMadrasa / assignPlan / permanentDelete) ================= */

  findMadrasaOnTx(tx: TransactionClient, id: number) {
    return tx.madrasa.findUnique({ where: { id }, select: { id: true, deletedAt: true } });
  }

  findActivePlanOnTx(tx: TransactionClient, planId: number) {
    return tx.plan.findFirst({ where: { id: planId, isActive: 1, deletedAt: null } });
  }

  findActivePlan(planId: number) {
    return prisma.plan.findFirst({
      where: { id: planId, isActive: 1, deletedAt: null },
      select: { id: true, name: true, servicePackage: true },
    });
  }

  deactivateSubscriptionsOnTx(tx: TransactionClient, madrasaId: number) {
    invalidateSubscriptionCache(madrasaId);
    return tx.madrasaSubscription.updateMany({ where: { madrasaId }, data: { isActive: 0 } });
  }

  createSubscriptionOnTx(
    tx: TransactionClient,
    madrasaId: number,
    planId: number,
    startDate: Date,
    endDate: Date,
  ) {
    invalidateSubscriptionCache(madrasaId);
    return tx.madrasaSubscription.create({ data: { madrasaId, planId, startDate, endDate, isActive: 1 } });
  }

  updateMadrasaLimitsOnTx(tx: TransactionClient, madrasaId: number, studentLimit: number, userLimit: number | null) {
    return tx.madrasa.update({ where: { id: madrasaId }, data: { studentLimit, userLimit } });
  }

  setStudentLimitExemption(madrasaId: number, until: Date | null) {
    return prisma.madrasa.updateMany({ where: { id: madrasaId, deletedAt: null }, data: { studentLimitExemptUntil: until } });
  }

  createMadrasaOnTx(tx: TransactionClient, data: Prisma.MadrasaUncheckedCreateInput) {
    return tx.madrasa.create({ data });
  }

  createRoleOnTx(tx: TransactionClient, madrasaId: number, keyName: string, nameBn: string) {
    return tx.role.create({ data: { madrasaId, keyName, nameBn } });
  }

  findPermissionIdsByKeysOnTx(tx: TransactionClient, keys: string[]) {
    return tx.permission.findMany({
      where: { keyName: { in: keys } },
      select: { id: true },
    });
  }

  /** MUHTAMIM gets every permission that exists in the catalog, seeded as
   * real rows (not just derived from a fixed key list) so the count never
   * goes stale as new permission keys are added later - see
   * DEFAULT_ROLE_PERMISSION_KEYS's docblock for why this is deliberately
   * separate from TALIMAT/ACCOUNTANT's fixed default sets. */
  findAllPermissionIdsOnTx(tx: TransactionClient) {
    return tx.permission.findMany({ select: { id: true } });
  }

  setRolePermissionsOnTx(tx: TransactionClient, roleId: number, permissionIds: number[]) {
    if (!permissionIds.length) return Promise.resolve();
    return tx.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
      skipDuplicates: true,
    });
  }

  createUserOnTx(tx: TransactionClient, data: Prisma.UserUncheckedCreateInput) {
    return tx.user.create({ data });
  }

  /** Catalogue order (Division.sortOrder) so a new madrasa's divisions start
   * out numbered the way the Super Admin catalogue lists them. */
  findAllDivisionIdsOnTx(tx: TransactionClient) {
    return tx.division.findMany({ where: { ownerMadrasaId: null }, select: { id: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  }

  findMadrasaDivisionSerialsOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaDivision.findMany({ where: { madrasaId }, select: { divisionId: true, sortOrder: true } });
  }

  seedMadrasaDivisionsOnTx(tx: TransactionClient, rows: Prisma.MadrasaDivisionCreateManyInput[]) {
    return tx.madrasaDivision.createMany({ data: rows, skipDuplicates: true });
  }

  deactivateAllMadrasaDivisionsOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaDivision.updateMany({ where: { madrasaId }, data: { isActive: 0 } });
  }

  activateMadrasaDivisionsOnTx(tx: TransactionClient, madrasaId: number, divisionIds: number[]) {
    return tx.madrasaDivision.updateMany({
      where: divisionIds.length ? { madrasaId, divisionId: { in: divisionIds } } : { madrasaId },
      data: { isActive: 1 },
    });
  }

  findModuleIdsByKeysOnTx(tx: TransactionClient, keys: readonly string[]) {
    return tx.moduleDef.findMany({ where: { keyName: { in: [...keys] } }, select: { id: true } });
  }

  findAllModuleIdsOnTx(tx: TransactionClient) {
    return tx.moduleDef.findMany({ select: { id: true } });
  }

  seedMadrasaModulesOnTx(tx: TransactionClient, rows: Prisma.MadrasaModuleCreateManyInput[]) {
    return tx.madrasaModule.createMany({ data: rows, skipDuplicates: true });
  }

  deactivateAllMadrasaModulesOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaModule.updateMany({ where: { madrasaId }, data: { isActive: 0 } });
  }

  activateMadrasaModulesOnTx(tx: TransactionClient, madrasaId: number, moduleIds: number[]) {
    return tx.madrasaModule.updateMany({
      where: moduleIds.length ? { madrasaId, moduleId: { in: moduleIds } } : { madrasaId },
      data: { isActive: 1 },
    });
  }

  /** Catalogue classes only - a madrasa's own (ownerMadrasaId) classes are
   * never linked into another madrasa. */
  findAllClassIdsOnTx(tx: TransactionClient) {
    return tx.class.findMany({
      where: { ownerMadrasaId: null },
      select: { id: true, divisionId: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findMadrasaClassSerialsOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaClass.findMany({
      where: { madrasaId },
      select: { classId: true, sortOrder: true, class: { select: { divisionId: true } } },
    });
  }

  seedMadrasaClassesOnTx(tx: TransactionClient, rows: Prisma.MadrasaClassCreateManyInput[]) {
    return tx.madrasaClass.createMany({ data: rows, skipDuplicates: true });
  }

  /** Catalogue links only: the madrasa's own classes are its own business,
   * and a private class of another madrasa must never be switched on here. */
  deactivateAllMadrasaClassesOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaClass.updateMany({
      where: { madrasaId, class: { ownerMadrasaId: null } },
      data: { isActive: 0 },
    });
  }

  activateMadrasaClassesOnTx(tx: TransactionClient, madrasaId: number, classIds: number[]) {
    return tx.madrasaClass.updateMany({
      where: {
        madrasaId,
        class: { ownerMadrasaId: null },
        ...(classIds.length ? { classId: { in: classIds } } : {}),
      },
      data: { isActive: 1 },
    });
  }

  /** Catalogue books only - see findAllClassIdsOnTx. */
  findAllBookIdsOnTx(tx: TransactionClient) {
    return tx.book.findMany({
      where: { ownerMadrasaId: null, class: { ownerMadrasaId: null } },
      select: {
        id: true,
        classId: true,
        name: true,
        class: { select: { name: true, division: { select: { keyName: true } } } },
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findMadrasaBookSerialsOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaBook.findMany({
      where: { madrasaId },
      select: { bookId: true, sortOrder: true, book: { select: { classId: true } } },
    });
  }

  seedMadrasaBooksOnTx(tx: TransactionClient, rows: Prisma.MadrasaBookCreateManyInput[]) {
    return tx.madrasaBook.createMany({ data: rows, skipDuplicates: true });
  }

  /** Catalogue links only - see deactivateAllMadrasaClassesOnTx. */
  deactivateAllMadrasaBooksOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaBook.updateMany({
      where: { madrasaId, book: { ownerMadrasaId: null } },
      data: { isActive: 0 },
    });
  }

  activateMadrasaBooksOnTx(tx: TransactionClient, madrasaId: number, bookIds: number[]) {
    return tx.madrasaBook.updateMany({
      where: {
        madrasaId,
        book: { ownerMadrasaId: null },
        ...(bookIds.length ? { bookId: { in: bookIds } } : {}),
      },
      data: { isActive: 1 },
    });
  }

  /** Books being activated for this madrasa, grouped by class - the raw
   * material for the demo exam-routine seed below (one routine row per
   * class/book). Ordered by the global catalog's own sortOrder so the demo
   * schedule follows the same order admins see in তালিমাত সেটিংস. */
  findBooksForRoutineSeedOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.book.findMany({
      where: {
        OR: [{ ownerMadrasaId: null }, { ownerMadrasaId: madrasaId }],
        madrasaBooks: { some: { madrasaId, isActive: 1, deletedAt: null } },
        class: { madrasaClasses: { some: { madrasaId, isActive: 1, deletedAt: null } } },
      },
      select: { id: true, classId: true, name: true, nameBn: true, class: { select: { divisionId: true } } },
      orderBy: [{ classId: "asc" }, { sortOrder: "asc" }],
    });
  }

  createClassRoutinesOnTx(tx: TransactionClient, rows: Prisma.ClassRoutineCreateManyInput[]) {
    if (!rows.length) return Promise.resolve({ count: 0 });
    return tx.classRoutine.createMany({ data: rows });
  }

  createExamRoutinesOnTx(tx: TransactionClient, rows: Prisma.ExamRoutineCreateManyInput[]) {
    if (!rows.length) return Promise.resolve({ count: 0 });
    return tx.examRoutine.createMany({ data: rows });
  }

  findDefaultExamsOnTx(tx: TransactionClient) {
    return tx.defaultExam.findMany({
      where: { isActive: true },
      select: { name: true, keyName: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findDefaultGeneralGradesOnTx(tx: TransactionClient) {
    return tx.defaultGeneralGrade.findMany({
      where: { isActive: true },
      select: { name: true, minMark: true, maxMark: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findDefaultMadrasaGradesOnTx(tx: TransactionClient) {
    return tx.defaultMadrasaGrade.findMany({
      where: { isActive: true },
      select: { name: true, minMark: true, maxMark: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findDefaultSettingsOnTx(tx: TransactionClient) {
    return tx.defaultSetting.findMany({
      where: { isActive: true },
      select: { name: true, value: true },
      orderBy: { id: "asc" },
    });
  }

  // isActive: false - a brand-new madrasa's exams start as dormant
  // placeholders (no schedule, no fee) until an admin manually activates
  // one or its first ExamRoutine is created (see ExamService.activateExamForRoutine
  // and exam.hooks.ts). Their fee stays off until ইহতেমাম switches it on.
  createDefaultExamsOnTx(tx: TransactionClient, madrasaId: number, names: string[], year: string) {
    return tx.exam.createMany({
      // `names` arrive in DefaultExam order - that order becomes the exams'
      // serial (প্রথম সাময়িক = 1, দ্বিতীয় সাময়িক = 2, ...).
      data: names.map((name, index) => ({ madrasaId, name, year, isActive: false, sortOrder: index })),
      skipDuplicates: true,
    });
  }

  /** Re-fetches the just-created default exams by name so the caller can
   * link the exam-fee FeeStructure to a specific Exam.id - createMany
   * doesn't return the created rows' ids. Scoped to `names` + madrasaId
   * (fresh madrasa, so this is exactly the batch just inserted). */
  findExamsByNamesOnTx(tx: TransactionClient, madrasaId: number, names: string[]) {
    return tx.exam.findMany({
      where: { madrasaId, name: { in: names } },
      select: { id: true, name: true },
    });
  }

  createDefaultGeneralGradesOnTx(
    tx: TransactionClient,
    madrasaId: number,
    grades: { name: string; minMark: number; maxMark: number; point?: number | null }[],
  ) {
    return tx.generalGrade.createMany({
      data: grades.map((g) => ({ madrasaId, name: g.name, minMark: g.minMark, maxMark: g.maxMark, point: g.point ?? null })),
      skipDuplicates: true,
    });
  }

  createDefaultMadrasaGradesOnTx(
    tx: TransactionClient,
    madrasaId: number,
    grades: { name: string; minMark: number; maxMark: number }[],
  ) {
    return tx.madrasaGrade.createMany({
      data: grades.map((g) => ({ madrasaId, name: g.name, minMark: g.minMark, maxMark: g.maxMark })),
      skipDuplicates: true,
    });
  }

  createDefaultSettingsOnTx(
    tx: TransactionClient,
    madrasaId: number,
    settings: { name: string; value: string | null }[],
  ) {
    return tx.setting.createMany({
      data: settings.map((setting) => ({
        madrasaId,
        name: setting.name,
        value: setting.value,
      })),
      skipDuplicates: true,
    });
  }

  /** Every new madrasa needs at least one Session to admit students /
   * attach fee structures into - creates "the current calendar year"
   * (Jan 1 - Dec 31), marked current, exactly mirroring what
   * prisma/backfill-sessions.ts does for pre-existing madrasas. */
  /** startMonth 0 = January (calendar year), 6 = July (July-June year, named
   * "2026-2027"; before July the running year is the previous one). */
  createDefaultSessionOnTx(tx: TransactionClient, madrasaId: number, year: string, startMonth = 0) {
    let yearNum = Number(year);
    if (startMonth > 0 && new Date().getUTCMonth() < startMonth) yearNum -= 1;
    return tx.session.create({
      data: {
        madrasaId,
        name: startMonth > 0 ? `${yearNum}-${yearNum + 1}` : String(yearNum),
        startDate: new Date(Date.UTC(yearNum, startMonth, 1)),
        endDate: new Date(Date.UTC(startMonth > 0 ? yearNum + 1 : yearNum, startMonth > 0 ? startMonth : 12, 0)),
        isActive: true,
      },
    });
  }

  findDefaultFeeStructuresOnTx(tx: TransactionClient) {
    return tx.defaultFeeStructure.findMany({
      where: { isActive: true },
      select: { classId: true, name: true, amount: true, frequency: true, feeType: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  async createDefaultFeeStructuresOnTx(
    tx: TransactionClient,
    madrasaId: number,
    structures: {
      classId: number | null;
      name: string;
      amount: Prisma.Decimal;
      frequency: string;
      feeType: string;
      // Set only for the পরীক্ষার ফি structures, linking them to one of the
      // exams just created by createDefaultExamsOnTx - see
      // superadmin.service.ts. Every other structure omits both and keeps
      // the schema defaults (examId null, isActive true).
      examId?: number | null;
      isActive?: boolean;
    }[],
    academicYear: string,
    sessionId: number,
  ) {
    // Templates use the generic system names ("ভর্তি ফি", "সেশন চার্জ"...);
    // this tenant may call them differently (a madrasa's default নতুন /
    // পুরাতন ভর্তি ফি, or its own rename) - map by system key so the copied
    // fees stay linked to the tenant's own ফি ধরণ (billing rules match names).
    const [madrasa, keyed] = await Promise.all([
      tx.madrasa.findUnique({ where: { id: madrasaId }, select: { institutionType: true } }),
      tx.feeCategory.findMany({ where: { madrasaId, systemKey: { not: null } }, select: { systemKey: true, name: true } }),
    ]);
    const defaults = feeCategoryDefaultsFor(madrasa?.institutionType);
    const tenantName = (generic: string) => {
      const key = systemKeyOfGenericName(generic);
      if (!key) return generic;
      return keyed.find((c) => c.systemKey === key)?.name ?? defaults.find((c) => c.systemKey === key)?.name ?? generic;
    };
    return tx.feeStructure.createMany({
      data: structures.map((s) => ({
        madrasaId,
        classId: s.classId,
        name: s.name === s.feeType ? tenantName(s.name) : s.name,
        amount: s.amount,
        frequency: s.frequency as any,
        feeType: tenantName(s.feeType) as any,
        academicYear,
        sessionId,
        ...(s.examId !== undefined ? { examId: s.examId } : {}),
        ...(s.isActive !== undefined ? { isActive: s.isActive } : {}),
      })),
    });
  }

  /* ================= MADRASA DETAIL (for edit prefill) ================= */

  findMadrasaDetail(id: number) {
    return prisma.madrasa.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        createdAt: true,
        madrasaNo: true,
        name: true,
        slug: true,
        institutionType: true,
        defaultLanguage: true,
        servicePackage: true,
        address: true,
        phone: true,
        studentLimit: true,
        userLimit: true,
        isActive: true,
        suspendedAt: true,
        suspensionReason: true,
        suspensionNote: true,
        websiteStatus: true,
        customDomain: true,
        adminDomain: true,
        subscriptions: {
          where: { isActive: 1 },
          take: 1,
          select: { planId: true, startDate: true, endDate: true },
        },
        madrasaDivisions: {
          where: { isActive: 1 },
          select: { divisionId: true, division: { select: { sourceTemplateId: true, ownerMadrasaId: true } } },
        },
        madrasaModules: {
          where: { isActive: 1 },
          select: { moduleId: true },
        },
      },
    });
  }

  async createActivityLogOnTx(tx: TransactionClient, data: Prisma.ActivityLogUncheckedCreateInput) {
    const row = await tx.activityLog.create({ data });
    activityContext.getStore()?.logged.push({ id: row.id, madrasaId: row.madrasaId, userId: row.userId, entity: row.entity ?? "" });
    return row;
  }

  findMadrasaNameSlug(id: number) {
    return prisma.madrasa.findUnique({
      where: { id },
      select: {
        name: true,
        slug: true,
        websiteStatus: true,
        institutionType: true,
        servicePackage: true,
        defaultLanguage: true,
        subscriptions: { where: { isActive: 1 }, take: 1, select: { planId: true, plan: { select: { name: true } } } },
      },
    });
  }

  updateMadrasaFieldsOnTx(tx: TransactionClient, id: number, data: Prisma.MadrasaUpdateInput) {
    return tx.madrasa.updateMany({ where: { id, deletedAt: null }, data });
  }

  /* ================= MADRASA USERS (Super Admin setup) ================= */

  findMadrasaRoles(madrasaId: number) {
    return prisma.role.findMany({
      where: { madrasaId },
      select: { id: true, keyName: true, nameBn: true },
      orderBy: { id: "asc" },
    });
  }

  findMadrasaRoleById(madrasaId: number, roleId: number) {
    return prisma.role.findFirst({ where: { id: roleId, madrasaId } });
  }

  findMadrasaUsers(madrasaId: number) {
    return prisma.user.findMany({
      where: { madrasaId },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        roleId: true,
        createdAt: true,
        role: { select: { keyName: true, nameBn: true } },
      },
      orderBy: { id: "desc" },
    });
  }

  findMadrasaForUserLimit(id: number) {
    return prisma.madrasa.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, userLimit: true },
    });
  }

  countActiveUsersForMadrasa(madrasaId: number) {
    return prisma.user.count({ where: { madrasaId, isActive: 1 } });
  }

  findMadrasaUserByEmail(madrasaId: number, email: string) {
    return prisma.user.findFirst({ where: { madrasaId, email } });
  }

  findMadrasaUserById(id: number, madrasaId: number) {
    return prisma.user.findFirst({
      where: { id, madrasaId },
      select: {
        id: true,
        name: true,
        email: true,
        roleId: true,
        role: { select: { keyName: true, nameBn: true } },
      },
    });
  }

  createMadrasaUser(data: Prisma.UserUncheckedCreateInput) {
    return prisma.user.create({ data });
  }

  deleteMadrasaUser(id: number, madrasaId: number) {
    return prisma.user.deleteMany({ where: { id, madrasaId } });
  }

  // Ownership (id belongs to madrasaId) must already be verified by the
  // caller via findMadrasaUserById before calling this - same trust pattern
  // as updateMadrasaLimitsOnTx above.
  updateMadrasaUserCredentials(id: number, data: Prisma.UserUncheckedUpdateInput) {
    return prisma.user.update({ where: { id }, data });
  }

  async createActivityLog(data: Prisma.ActivityLogUncheckedCreateInput) {
    const row = await prisma.activityLog.create({ data });
    activityContext.getStore()?.logged.push({ id: row.id, madrasaId: row.madrasaId, userId: row.userId, entity: row.entity ?? "" });
    return row;
  }

  /* ================= PERMANENT DELETE (tx) ================= */

  permanentDeleteCascadeOnTx(tx: TransactionClient, id: number) {
    return (async () => {
      await tx.rolePermission.deleteMany({ where: { role: { madrasaId: id } } });
      await tx.user.deleteMany({ where: { madrasaId: id } });
      await tx.role.deleteMany({ where: { madrasaId: id } });

      await tx.student.deleteMany({ where: { madrasaId: id } });
      await tx.account.deleteMany({ where: { madrasaId: id } });
      await tx.activityLog.deleteMany({ where: { madrasaId: id } });
      invalidateSubscriptionCache(id);
      await tx.madrasaSubscription.deleteMany({ where: { madrasaId: id } });
      await tx.madrasaModule.deleteMany({ where: { madrasaId: id } });
      await tx.madrasaDivision.deleteMany({ where: { madrasaId: id } });

      // classes / subjects / results have no madrasa_id column, so only the
      // mapping tables (madrasa_classes / madrasa_books) are deleted here.
      await tx.madrasaClass.deleteMany({ where: { madrasaId: id } });
      await tx.madrasaBook.deleteMany({ where: { madrasaId: id } });

      await tx.payment.deleteMany({ where: { madrasaId: id } });

      await tx.madrasa.delete({ where: { id } });
      await tx.book.deleteMany({ where: { ownerMadrasaId: id } });
      await tx.class.deleteMany({ where: { ownerMadrasaId: id } });
      await tx.division.deleteMany({ where: { ownerMadrasaId: id } });
    })();
  }

}

export const superAdminRepository = new SuperAdminRepository();
