import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { getReservedPersonnelNumbers } from "../../shared/utils/personnel-number.util";
import { linkName, tenantDivisionNameSelect, withTenantDivisionName } from "../../shared/utils/tenant-name.util";

/** Teacher display order everywhere (admin list, website): ক্রম, then reg no. */
export const TEACHER_DISPLAY_ORDER: Prisma.TeacherOrderByWithRelationInput[] = [
  { sortOrder: { sort: "asc", nulls: "last" } },
  { registrationNo: "asc" },
  { id: "asc" },
];

export class TeacherRepository {
  async findMany(madrasaId: number) {
    const rows = await prisma.teacher.findMany({
      where: { madrasaId, deletedAt: null },
      include: { divisionRef: { select: tenantDivisionNameSelect(madrasaId) } },
      orderBy: TEACHER_DISPLAY_ORDER,
    });
    return rows.map((r) => ({ ...r, divisionRef: withTenantDivisionName(r.divisionRef) }));
  }

  /** Highest ক্রম in a madrasa (trash included, so a restore never collides). */
  async getMaxSortOrderOnTx(tx: TransactionClient, madrasaId: number): Promise<number> {
    const result = await tx.teacher.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return result._max.sortOrder ?? 0;
  }

  /** Live teacher ids of a madrasa in current display order. */
  findIdsInDisplayOrderOnTx(tx: TransactionClient, madrasaId: number) {
    return tx.teacher.findMany({ where: { madrasaId, deletedAt: null }, select: { id: true }, orderBy: TEACHER_DISPLAY_ORDER });
  }

  setSortOrderOnTx(tx: TransactionClient, id: number, madrasaId: number, sortOrder: number) {
    return tx.teacher.updateMany({ where: { id, madrasaId }, data: { sortOrder } });
  }

  async findFirstForTenant(id: number, madrasaId: number) {
    const row = await prisma.teacher.findFirst({
      where: { id, madrasaId, deletedAt: null },
      include: { divisionRef: { select: tenantDivisionNameSelect(madrasaId) } },
    });
    return row && { ...row, divisionRef: withTenantDivisionName(row.divisionRef) };
  }

  /** Active classes this teacher is ক্লাস শিক্ষক of, in শ্রেণি serial order. */
  async findClassTeacherOf(teacherId: number, madrasaId: number): Promise<Array<{ classId: number; className: string }>> {
    const rows = await prisma.madrasaClass.findMany({
      where: { madrasaId, classTeacherId: teacherId, isActive: 1, deletedAt: null },
      select: { classId: true, nameBn: true, class: { select: { nameBn: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { classId: "asc" }],
    });
    return rows.map((r) => ({ classId: r.classId, className: linkName(r, r.class) || `#${r.classId}` }));
  }

  create(data: Prisma.TeacherUncheckedCreateInput) {
    return prisma.teacher.create({ data });
  }

  updateManyForTenant(id: number, madrasaId: number, data: Record<string, unknown>) {
    return prisma.teacher.updateMany({ where: { id, madrasaId }, data });
  }

  // Soft delete — moves the teacher to Trash instead of hard-deleting.
  deleteManyForTenant(id: number, madrasaId: number) {
    return prisma.teacher.updateMany({
      where: { id, madrasaId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }

  /* ---- transaction-scoped helpers used by the bulk-upsert flow ---- */

  findByNidOnTx(tx: TransactionClient, madrasaId: number, nid: string) {
    return tx.teacher.findFirst({ where: { madrasaId, nid, deletedAt: null } });
  }

  /** Batched lookup for bulk-update: one query instead of N. */
  findManyByIdsForTenantOnTx(tx: TransactionClient, ids: number[], madrasaId: number) {
    return tx.teacher.findMany({ where: { id: { in: ids }, madrasaId, deletedAt: null } });
  }

  /** Valid division ids for a tenant (Division is a global catalog, activated
   * per tenant via MadrasaDivision), used to pre-validate an edited
   * division_id before it reaches an update() call - a bad FK value would
   * otherwise poison the rest of the surrounding $transaction on Postgres. */
  async findDivisionIdsForTenantOnTx(tx: TransactionClient, madrasaId: number): Promise<Set<number>> {
    const rows = await tx.madrasaDivision.findMany({ where: { madrasaId }, select: { divisionId: true } });
    return new Set(rows.map((r) => r.divisionId));
  }

  /** Teachers in this tenant whose email matches one of the given values,
   * used to pre-validate bulk-update email edits against the
   * @@unique([madrasaId, email]) constraint before any update() call - a
   * collision would otherwise poison the rest of the $transaction. */
  findTeachersByEmailsForTenantOnTx(tx: TransactionClient, emails: string[], madrasaId: number) {
    if (!emails.length) return Promise.resolve([]);
    return tx.teacher.findMany({
      where: { madrasaId, email: { in: emails }, deletedAt: null },
      select: { id: true, email: true },
    });
  }

  createOnTx(tx: TransactionClient, data: Prisma.TeacherUncheckedCreateInput) {
    return tx.teacher.create({ data });
  }

  /**
   * Acquires a transaction-scoped, namespaced PostgreSQL advisory lock.
   * Mirrors the student repository's lock helper so concurrent teacher
   * creations can't race each other onto the same registration number.
   */
  private async lockKeyOnTx(tx: TransactionClient, key: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  /** Serialises permanent registration-number allocation per madrasa. */
  lockRegistrationScopeOnTx(tx: TransactionClient, madrasaId: number) {
    return this.lockKeyOnTx(tx, `teacher-registration:${madrasaId}`);
  }

  /** Serialises changes to one teacher record across update flows. */
  lockTeacherRecordOnTx(tx: TransactionClient, madrasaId: number, teacherId: number) {
    return this.lockKeyOnTx(tx, `teacher-record:${madrasaId}:${teacherId}`);
  }

  /** Highest registration number currently assigned within a madrasa, used
   * to compute the next one for a brand-new teacher. */
  async getMaxRegistrationNoOnTx(tx: TransactionClient, madrasaId: number): Promise<number> {
    const result = await tx.teacher.aggregate({
      where: { madrasaId },
      _max: { registrationNo: true },
    });
    return result._max.registrationNo ?? 0;
  }

  async getRegistrationNumbersOnTx(tx: TransactionClient, madrasaId: number) {
    return getReservedPersonnelNumbers(tx, madrasaId, "teacher-registration");
  }

  updateOnTx(tx: TransactionClient, id: number, data: Record<string, unknown>) {
    return tx.teacher.update({ where: { id }, data });
  }

  updateManyForTenantOnTx(
    tx: TransactionClient,
    id: number,
    madrasaId: number,
    data: Record<string, unknown>,
  ) {
    return tx.teacher.updateMany({ where: { id, madrasaId }, data });
  }

  /** Which of `ids` are live teachers of this madrasa - tenant guard for the
   * নাম (৩ ভাষা) bulk save. */
  findIdsForTenant(madrasaId: number, ids: number[]) {
    return prisma.teacher.findMany({
      where: { madrasaId, id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
  }

  runTransaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /* ================= DASHBOARD SUMMARY ================= */

  countActive(madrasaId: number) {
    return prisma.teacher.count({ where: { madrasaId, isActive: 1, deletedAt: null } });
  }

  groupByGender(madrasaId: number) {
    return prisma.teacher.groupBy({
      by: ["gender"],
      where: { madrasaId, isActive: 1, deletedAt: null },
      _count: { _all: true },
    });
  }

  groupByDesignation(madrasaId: number) {
    return prisma.teacher.groupBy({
      by: ["designation"],
      where: { madrasaId, isActive: 1, deletedAt: null, designation: { not: null } },
      _count: { _all: true },
    });
  }

  /** Monthly joining counts for the last `limit` months with at least one
   * joining, newest first - feeds the শিক্ষক ও স্টাফ dashboard's joining
   * trend chart. Raw SQL since GROUP BY on a formatted date has no clean
   * Prisma equivalent (same reasoning as dashboard.repository.ts's
   * period-based queries). */
  findJoiningTrend(madrasaId: number, limit: number) {
    return prisma.$queryRaw<{ period: string; count: bigint }[]>`
      SELECT to_char(joining_date, 'YYYY-MM') AS period, COUNT(*) AS count
      FROM teachers
      WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL AND joining_date IS NOT NULL
      GROUP BY 1
      ORDER BY 1 DESC
      LIMIT ${limit}
    `;
  }
}

export const teacherRepository = new TeacherRepository();
