import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { tenantDivisionNameSelect, withTenantDivisionName } from "../../shared/utils/tenant-name.util";
import {
  findCurrentSessionForDivision,
  findSessionByNameForDivision,
  sameBucketWhere,
  sessionUsableForDivisionWhere,
  studentOutsideDivisionsWhere,
} from "../../shared/session/session-scope";

const divisionsInclude = (madrasaId: number) => ({
  divisions: {
    select: { divisionId: true, division: { select: { id: true, ...tenantDivisionNameSelect(madrasaId) } } },
  },
});

type RawSession = {
  divisions: Array<{ divisionId: number; division: Parameters<typeof withTenantDivisionName>[0] & { id: number } }>;
};

/** API shape: `divisionIds` (empty = সকল বিভাগ) + their names, in the
 *  tenant's own বিভাগ order. */
const withDivisions = <T extends RawSession>(row: T, order: Map<number, number>) => {
  const divisions = row.divisions
    .map((d) => withTenantDivisionName(d.division)!)
    .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9) || a.id - b.id);
  return { ...row, divisionIds: divisions.map((d) => d.id), divisions };
};

export class SessionRepository {
  private async divisionOrder(madrasaId: number) {
    const rows = await prisma.madrasaDivision.findMany({ where: { madrasaId }, select: { divisionId: true, sortOrder: true } });
    return new Map(rows.map((r) => [r.divisionId, r.sortOrder]));
  }

  /** activeOnly -> only current sessions; forAdmission -> current sessions
   *  plus any session with admissions open (the set the admission form and
   *  fee-structure pickers offer). forAdmission wins when both are passed.
   *  divisionId: null -> only সকল বিভাগ sessions; a number -> sessions usable
   *  for that বিভাগ (its own + সকল বিভাগ). */
  async findSessions(madrasaId: number, activeOnly = false, divisionId?: number | null, forAdmission = false) {
    const [rows, order] = await Promise.all([
      prisma.session.findMany({
        where: {
          madrasaId,
          ...(forAdmission
            ? { OR: [{ isActive: true }, { isAdmissionOpen: true }] }
            : activeOnly
              ? { isActive: true }
              : {}),
          ...(divisionId !== undefined ? { AND: [sessionUsableForDivisionWhere(divisionId)] } : {}),
        },
        include: divisionsInclude(madrasaId),
        orderBy: [{ startDate: "desc" }, { id: "desc" }],
      }),
      this.divisionOrder(madrasaId),
    ]);
    const pending = await this.countStudentsLeftInEndedSessions(madrasaId, rows);
    return rows.map((r) => ({
      ...withDivisions(r, order),
      ...(pending.has(r.id) ? { studentsLeftAfterEnd: pending.get(r.id) } : {}),
    }));
  }

  /** Sessions whose end date has passed but still hold enrolled students:
   *  monthly billing has stopped for those students (it follows the
   *  session's dates), so the session page warns until they're promoted.
   *  endDate is a DATE column, so compare against today's UTC midnight. */
  private async countStudentsLeftInEndedSessions(madrasaId: number, rows: Array<{ id: number; endDate: Date }>) {
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const endedIds = rows.filter((r) => r.endDate < today).map((r) => r.id);
    const counts = new Map<number, number>();
    if (!endedIds.length) return counts;
    const groups = await prisma.student.groupBy({
      by: ["sessionId"],
      where: { madrasaId, sessionId: { in: endedIds }, isActive: 1, deletedAt: null, admissionStatus: "APPROVED" },
      _count: { _all: true },
    });
    for (const g of groups) if (g.sessionId != null && g._count._all > 0) counts.set(g.sessionId, g._count._all);
    return counts;
  }

  async findSessionForTenant(id: number, madrasaId: number) {
    const [row, order] = await Promise.all([
      prisma.session.findFirst({ where: { id, madrasaId }, include: divisionsInclude(madrasaId) }),
      this.divisionOrder(madrasaId),
    ]);
    return row && withDivisions(row, order);
  }

  /** The current session of a বিভাগ - its own, else the সকল বিভাগ one.
   *  divisionId omitted -> only the সকল বিভাগ current session. */
  findCurrentSession(madrasaId: number, divisionId?: number | null) {
    return findCurrentSessionForDivision(prisma, madrasaId, divisionId);
  }

  /** Latest current session of any kind - for madrasa-wide callers that just
   *  need "this year" when there is no সকল বিভাগ session. */
  findLatestCurrentSession(madrasaId: number) {
    return prisma.session.findFirst({ where: { madrasaId, isActive: true }, orderBy: [{ startDate: "desc" }, { id: "desc" }] });
  }

  /** divisionId omitted -> any session of this name; given -> that বিভাগ's
   *  own session of this name, else a সকল বিভাগ one. */
  findByNameForTenant(madrasaId: number, name: string, divisionId?: number | null) {
    return findSessionByNameForDivision(prisma, madrasaId, name, divisionId);
  }

  /** madrasa's own (active-link) বিভাগ ids among `ids`. */
  async findTenantDivisionIds(madrasaId: number, ids: number[]) {
    if (!ids.length) return [];
    const rows = await prisma.madrasaDivision.findMany({
      where: { madrasaId, divisionId: { in: ids } },
      select: { divisionId: true },
    });
    return rows.map((r) => r.divisionId);
  }

  /** Other sessions with this name whose বিভাগ overlap `divisionIds` (or,
   *  for a সকল বিভাগ session, any session of that name - a shared session
   *  overlaps everything). */
  findNameClash(madrasaId: number, name: string, divisionIds: number[], excludeId?: number) {
    return prisma.session.findFirst({
      where: {
        madrasaId,
        name,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        ...(divisionIds.length ? { OR: [sameBucketWhere(divisionIds), { divisions: { none: {} } }] } : {}),
      },
      select: { id: true },
    });
  }

  /** Other sessions whose dates overlap [startDate, endDate) - same-time
   *  শিক্ষাবর্ষ, which may not share a বিভাগ. */
  findDateOverlapping(madrasaId: number, startDate: Date, endDate: Date, excludeId?: number) {
    return prisma.session.findMany({
      where: {
        madrasaId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        // End dates are inclusive (2026-01-01..2026-12-31): touching = overlap.
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      select: { id: true, name: true, divisions: { select: { divisionId: true } } },
    });
  }

  /** Other sessions in the same state (current / admission-open) whose বিভাগ
   *  overlap - the candidates a switch would replace. */
  findOverlappingOnTx(
    tx: TransactionClient,
    madrasaId: number,
    divisionIds: number[],
    state: "isActive" | "isAdmissionOpen",
    excludeId: number,
  ) {
    return tx.session.findMany({
      where: { madrasaId, [state]: true, id: { not: excludeId }, ...sameBucketWhere(divisionIds) },
      include: divisionsInclude(madrasaId),
    });
  }

  /** Students of this session in a বিভাগ outside `divisionIds` - they would be
   *  orphaned if the session stopped covering their বিভাগ. */
  countStudentsOutsideDivisions(id: number, madrasaId: number, divisionIds: number[]) {
    return prisma.student.groupBy({
      by: ["divisionId"],
      where: { madrasaId, sessionId: id, ...studentOutsideDivisionsWhere(divisionIds) },
      _count: { _all: true },
    });
  }

  findDivisionNames(madrasaId: number, ids: number[]) {
    return prisma.division
      .findMany({ where: { id: { in: ids } }, select: { id: true, ...tenantDivisionNameSelect(madrasaId) } })
      .then((rows) => new Map(rows.map((r) => [r.id, withTenantDivisionName(r)?.nameBn ?? String(r.id)])));
  }

  replaceDivisionsOnTx(tx: TransactionClient, sessionId: number, divisionIds: number[]) {
    return tx.sessionDivision
      .deleteMany({ where: { sessionId } })
      .then(() =>
        divisionIds.length
          ? tx.sessionDivision.createMany({ data: divisionIds.map((divisionId) => ({ sessionId, divisionId })) })
          : null,
      );
  }

  updateSessionOnTx(tx: TransactionClient, id: number, madrasaId: number, data: Record<string, unknown>) {
    return tx.session.updateMany({ where: { id, madrasaId }, data });
  }

  deleteSession(id: number, madrasaId: number) {
    return prisma.session.deleteMany({ where: { id, madrasaId } });
  }

  /** Every Student row referencing sessionId blocks the actual DB delete
   * (onDelete: Restrict on Student.sessionRef), but three kinds of rows are
   * invisible in the normal ছাত্র তালিকা (which only shows
   * admissionStatus=APPROVED, deletedAt=null) and would otherwise leave
   * office staff staring at "N students" with no idea where those students
   * are or how to act:
   *  - trashed (deletedAt set) - only visible in Trash.
   *  - rejected (admissionStatus=REJECTED, not trashed) - a dead-end
   *    admission application with no listing page anywhere in the UI today.
   * The caller reports each bucket with its own specific fix. */
  async countReferencingRows(id: number, madrasaId: number) {
    const [activeStudentCount, rejectedStudentCount, trashedStudentCount, feeStructureCount, invoicedFeeStructureCount] =
      await Promise.all([
        prisma.student.count({
          where: { sessionId: id, madrasaId, deletedAt: null, admissionStatus: { not: "REJECTED" } },
        }),
        prisma.student.count({ where: { sessionId: id, madrasaId, deletedAt: null, admissionStatus: "REJECTED" } }),
        prisma.student.count({ where: { sessionId: id, madrasaId, deletedAt: { not: null } } }),
        prisma.feeStructure.count({ where: { sessionId: id, madrasaId } }),
        // Fee structures with at least one real Invoice - those carry actual
        // billing/collection history and must never be silently deleted.
        prisma.feeStructure.count({ where: { sessionId: id, madrasaId, invoices: { some: {} } } }),
      ]);
    return { activeStudentCount, rejectedStudentCount, trashedStudentCount, feeStructureCount, invoicedFeeStructureCount };
  }

  /** What an edit of this session's name/dates must not disconnect from it
   * (see SessionService.update): whether it holds any real data at all, and
   * the earliest/latest due date of its invoices that fall inside its
   * current date range (advance-admission invoices due before the start are
   * ignored - they were never inside the range). */
  async findUsageForEdit(id: number, madrasaId: number, range: { startDate: Date; endDate: Date }) {
    // A fee structure with no invoice is only a price list (it is copied in
    // automatically from the previous session), so it is not "history" and
    // never blocks an edit. Students are counted in every state - trashed
    // and rejected ones still point at this session and would be relabelled.
    const [refs, examCandidateCount, invoiceCount, dueRange] = await Promise.all([
      this.countReferencingRows(id, madrasaId),
      prisma.examCandidate.count({ where: { sessionId: id, madrasaId } }),
      prisma.invoice.count({ where: { madrasaId, feeStructure: { sessionId: id } } }),
      prisma.invoice.aggregate({
        where: {
          madrasaId,
          feeStructure: { sessionId: id },
          dueDate: { gte: range.startDate, lte: range.endDate },
        },
        _min: { dueDate: true },
        _max: { dueDate: true },
      }),
    ]);
    const counts = {
      activeStudents: refs.activeStudentCount,
      rejectedStudents: refs.rejectedStudentCount,
      trashedStudents: refs.trashedStudentCount,
      invoices: invoiceCount,
      examCandidates: examCandidateCount,
    };
    return {
      hasData: Object.values(counts).some((n) => n > 0),
      counts,
      firstDue: dueRange._min.dueDate,
      lastDue: dueRange._max.dueDate,
    };
  }

  /** Only ever called after the service confirms invoicedFeeStructureCount
   * is 0, but the `invoices: { none: {} }` guard is kept here too so this
   * method stays safe to call in isolation even if that check is ever
   * skipped or a new invoice sneaks in between the check and this call. */
  deleteUnusedFeeStructuresForSession(id: number, madrasaId: number) {
    return prisma.feeStructure.deleteMany({
      where: { sessionId: id, madrasaId, invoices: { none: {} } },
    });
  }

  runTransaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /** Turns off a state (current / admission-open) on the given sessions. */
  clearStateOnTx(tx: TransactionClient, ids: number[], state: "isActive" | "isAdmissionOpen") {
    if (!ids.length) return Promise.resolve({ count: 0 });
    return tx.session.updateMany({ where: { id: { in: ids } }, data: { [state]: false } });
  }

  /** A session that becomes current stops being the "upcoming admission"
   *  session - admissions into it simply continue as current-session ones. */
  setCurrentOnTx(tx: TransactionClient, id: number) {
    return tx.session.update({ where: { id }, data: { isActive: true, isAdmissionOpen: false } });
  }

  setAdmissionOpenOnTx(tx: TransactionClient, id: number, open: boolean) {
    return tx.session.update({ where: { id }, data: { isAdmissionOpen: open } });
  }
}

export const sessionRepository = new SessionRepository();
