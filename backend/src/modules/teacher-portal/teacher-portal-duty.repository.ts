import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { tenantClassNameSelect, tenantDivisionNameSelect } from "../../shared/utils/tenant-name.util";

const dutySelect = (madrasaId: number) =>
  ({
    id: true,
    role: true,
    status: true,
    notes: true,
    examRoutineId: true,
    examRoutine: {
      select: {
        id: true,
        examId: true,
        classId: true,
        divisionId: true,
        subject: true,
        examDate: true,
        startTime: true,
        endTime: true,
        roomNo: true,
        roomId: true,
        instructions: true,
        exam: { select: { id: true, name: true } },
        class: { select: { ...tenantClassNameSelect(madrasaId), division: { select: tenantDivisionNameSelect(madrasaId) } } },
        division: { select: tenantDivisionNameSelect(madrasaId) },
        room: { select: { name: true, code: true, floor: true, location: true } },
      },
    },
  }) satisfies Prisma.ExamInvigilatorAssignmentSelect;

export type DutyRow = Prisma.ExamInvigilatorAssignmentGetPayload<{ select: ReturnType<typeof dutySelect> }>;

/** Participating candidates (exam-candidate.policy canCandidateParticipate). */
const participating = {
  status: { notIn: ["CANCELLED", "WITHHELD", "INELIGIBLE"] },
  eligibilityStatus: { not: "INELIGIBLE" },
} satisfies Prisma.ExamCandidateWhereInput;

/**
 * গার্ড ডিউটি reads for the teacher portal: only this teacher's TEACHER rows,
 * never CANCELLED, only PUBLISHED routines of live exams.
 */
export class TeacherPortalDutyRepository {
  findDuties(madrasaId: number, teacherId: number, range: { from?: Date; before?: Date; id?: number }, take?: number) {
    const desc = !!range.before && !range.from;
    return prisma.examInvigilatorAssignment.findMany({
      where: {
        madrasaId,
        invigilatorType: "TEACHER",
        invigilatorId: teacherId,
        status: { not: "CANCELLED" },
        ...(range.id ? { id: range.id } : {}),
        examRoutine: {
          madrasaId,
          status: "PUBLISHED",
          exam: { deletedAt: null },
          ...(range.from || range.before
            ? { examDate: { ...(range.from ? { gte: range.from } : {}), ...(range.before ? { lt: range.before } : {}) } }
            : {}),
        },
      },
      select: dutySelect(madrasaId),
      orderBy: [
        { examRoutine: { examDate: desc ? "desc" : "asc" } },
        { examRoutine: { startTime: desc ? "desc" : "asc" } },
        { id: "asc" },
      ],
      ...(take ? { take } : {}),
    });
  }

  setConfirmed(madrasaId: number, id: number) {
    return prisma.examInvigilatorAssignment.updateMany({ where: { id, madrasaId, status: "ASSIGNED" }, data: { status: "CONFIRMED" } });
  }

  /** Everyone else (not cancelled) on these slots. */
  findSlotInvigilators(madrasaId: number, routineIds: number[]) {
    if (!routineIds.length) return Promise.resolve([]);
    return prisma.examInvigilatorAssignment.findMany({
      where: { madrasaId, examRoutineId: { in: routineIds }, status: { not: "CANCELLED" } },
      select: { id: true, examRoutineId: true, invigilatorType: true, invigilatorId: true, role: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
  }

  async teacherNames(madrasaId: number, ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    const rows = await prisma.teacher.findMany({ where: { madrasaId, id: { in: ids } }, select: { id: true, nameBn: true } });
    return new Map(rows.map((r) => [r.id, r.nameBn]));
  }

  async staffNames(madrasaId: number, ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    const rows = await prisma.staff.findMany({ where: { madrasaId, id: { in: ids } }, select: { id: true, nameBn: true } });
    return new Map(rows.map((r) => [r.id, r.nameBn]));
  }

  /** Seat rows per (routine, room) for these slots. */
  async seatCounts(madrasaId: number, routineIds: number[]) {
    if (!routineIds.length) return [];
    const rows = await prisma.seatAllocation.groupBy({
      by: ["examRoutineId", "roomId"],
      where: { madrasaId, examRoutineId: { in: routineIds } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ examRoutineId: r.examRoutineId, roomId: r.roomId, count: r._count._all }));
  }

  /** Participating candidates of an exam+class (+division) - used when no seat plan exists. */
  countCandidates(madrasaId: number, examId: number, classId: number, divisionId: number | null) {
    return prisma.examCandidate.count({
      where: { madrasaId, examId, classId, ...(divisionId ? { divisionId } : {}), ...participating },
    });
  }

  findSeats(madrasaId: number, examRoutineId: number, roomId: number | null) {
    return prisma.seatAllocation.findMany({
      where: { madrasaId, examRoutineId, ...(roomId ? { roomId } : {}) },
      select: {
        seatNo: true,
        rowNo: true,
        columnNo: true,
        examCandidate: {
          select: {
            registrationNo: true,
            class: { select: tenantClassNameSelect(madrasaId) },
            student: { select: { roll: true, registrationNo: true, nameBn: true } },
          },
        },
      },
      orderBy: [{ rowNo: { sort: "asc", nulls: "last" } }, { columnNo: { sort: "asc", nulls: "last" } }, { seatNo: "asc" }],
    });
  }
}

export const teacherPortalDutyRepository = new TeacherPortalDutyRepository();
