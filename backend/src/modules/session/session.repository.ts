import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { tenantDivisionNameSelect, withTenantDivisionName } from "../../shared/utils/tenant-name.util";

export class SessionRepository {
  /** activeOnly -> only current sessions; forAdmission -> current sessions
   *  plus any session with admissions open (the set the admission form and
   *  fee-structure pickers offer). forAdmission wins when both are passed. */
  async findSessions(madrasaId: number, activeOnly = false, divisionId?: number | null, forAdmission = false) {
    const rows = await prisma.session.findMany({
      where: {
        madrasaId,
        ...(forAdmission
          ? { OR: [{ isActive: true }, { isAdmissionOpen: true }] }
          : activeOnly
            ? { isActive: true }
            : {}),
        ...(divisionId !== undefined ? { divisionId } : {}),
      },
      include: { division: { select: { id: true, ...tenantDivisionNameSelect(madrasaId) } } },
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    });
    const pending = await this.countStudentsLeftInEndedSessions(madrasaId, rows);
    return rows.map((r) => ({
      ...r,
      division: withTenantDivisionName(r.division),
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
    const row = await prisma.session.findFirst({
      where: { id, madrasaId },
      include: { division: { select: { id: true, ...tenantDivisionNameSelect(madrasaId) } } },
    });
    return row && { ...row, division: withTenantDivisionName(row.division) };
  }

  /** divisionId omitted/undefined -> only the legacy shared (divisionId: null) current session.
   *  divisionId given -> that division's own current session, falling back to the shared
   *  (divisionId: null) current session if the division has none of its own yet. */
  findCurrentSession(madrasaId: number, divisionId?: number | null) {
    if (divisionId != null) {
      return prisma.session.findFirst({ where: { madrasaId, divisionId, isActive: true } }).then((scoped) =>
        scoped ?? prisma.session.findFirst({ where: { madrasaId, divisionId: null, isActive: true } }),
      );
    }
    return prisma.session.findFirst({ where: { madrasaId, divisionId: null, isActive: true } });
  }

  /** divisionId omitted -> search across all divisions for this name (name is no longer
   *  globally unique per madrasa, only per madrasa+division, so prefer passing divisionId
   *  when the caller knows it). */
  findByNameForTenant(madrasaId: number, name: string, divisionId?: number | null) {
    return prisma.session.findFirst({ where: { madrasaId, name, ...(divisionId !== undefined ? { divisionId } : {}) } });
  }

  createSession(madrasaId: number, data: Record<string, unknown>) {
    return prisma.session.create({ data: { ...data, madrasaId } as any });
  }

  updateSession(id: number, madrasaId: number, data: Record<string, unknown>) {
    return prisma.session.updateMany({ where: { id, madrasaId }, data });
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

  unsetCurrentOnTx(tx: TransactionClient, madrasaId: number, divisionId: number | null) {
    return tx.session.updateMany({ where: { madrasaId, divisionId, isActive: true }, data: { isActive: false } });
  }

  /** A session that becomes current stops being the "upcoming admission"
   *  session - admissions into it simply continue as current-session ones. */
  setCurrentOnTx(tx: TransactionClient, id: number) {
    return tx.session.update({ where: { id }, data: { isActive: true, isAdmissionOpen: false } });
  }

  closeAdmissionOnTx(tx: TransactionClient, madrasaId: number, divisionId: number | null) {
    return tx.session.updateMany({
      where: { madrasaId, divisionId, isAdmissionOpen: true },
      data: { isAdmissionOpen: false },
    });
  }

  setAdmissionOpenOnTx(tx: TransactionClient, id: number, open: boolean) {
    return tx.session.update({ where: { id }, data: { isAdmissionOpen: open } });
  }
}

export const sessionRepository = new SessionRepository();
