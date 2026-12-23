import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    examInvigilatorAssignment: { findMany: vi.fn(), updateMany: vi.fn() },
  },
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { TeacherPortalDutyRepository } from "../teacher-portal-duty.repository";
import { TeacherPortalDutyService } from "../teacher-portal-duty.service";

const actor = { teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" };

const routine = {
  id: 50,
  examId: 1,
  classId: 5,
  divisionId: null,
  subject: "আরবি",
  examDate: new Date("2026-12-24T00:00:00Z"),
  startTime: "10:00",
  endTime: "13:00",
  roomNo: "১০১",
  roomId: 3,
  instructions: null,
  exam: { id: 1, name: "বার্ষিক" },
  class: { nameBn: "নাহবেমীর", name: null, madrasaClasses: [], division: { nameBn: "কিতাব", name: null, madrasaDivisions: [] } },
  division: null,
  room: { name: "কক্ষ ১", code: "R1", floor: null, location: null },
};
const dutyRow = (over: Record<string, unknown> = {}) => ({ id: 7, role: "CHIEF", status: "ASSIGNED", notes: null, examRoutineId: 50, examRoutine: routine, ...over });

function deps(rows: any[] = [dutyRow()]) {
  const repository = {
    findDuties: vi.fn(async () => rows),
    setConfirmed: vi.fn(async () => ({ count: 1 })),
    findSlotInvigilators: vi.fn(async () => [
      { id: 7, examRoutineId: 50, invigilatorType: "TEACHER", invigilatorId: 9, role: "CHIEF" },
      { id: 8, examRoutineId: 50, invigilatorType: "STAFF", invigilatorId: 4, role: "ASSISTANT" },
    ]),
    teacherNames: vi.fn(async () => new Map([[9, "আব্দুল্লাহ"]])),
    staffNames: vi.fn(async () => new Map([[4, "করিম"]])),
    seatCounts: vi.fn(async () => [
      { examRoutineId: 50, roomId: 3, count: 30 },
      { examRoutineId: 50, roomId: 4, count: 12 },
    ]),
    countCandidates: vi.fn(async () => 99),
    findSeats: vi.fn(async () => []),
  };
  const portal = { logPortalActivity: vi.fn() };
  const service = new TeacherPortalDutyService(repository as any, portal as any, () => "2026-12-23");
  return { service, repository, portal };
}

beforeEach(() => vi.clearAllMocks());

describe("duty repository scope", () => {
  it("only reads this teacher's TEACHER rows, never cancelled, published routines of live exams", async () => {
    prismaMock.examInvigilatorAssignment.findMany.mockResolvedValue([]);
    await new TeacherPortalDutyRepository().findDuties(2, 9, { from: new Date("2026-12-23") });
    const where = prismaMock.examInvigilatorAssignment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      madrasaId: 2,
      invigilatorType: "TEACHER",
      invigilatorId: 9,
      status: { not: "CANCELLED" },
      examRoutine: { status: "PUBLISHED", exam: { deletedAt: null }, examDate: { gte: new Date("2026-12-23") } },
    });
  });

  it("confirm update is limited to ASSIGNED rows of the tenant", async () => {
    prismaMock.examInvigilatorAssignment.updateMany.mockResolvedValue({ count: 1 });
    await new TeacherPortalDutyRepository().setConfirmed(2, 7);
    expect(prismaMock.examInvigilatorAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: 7, madrasaId: 2, status: "ASSIGNED" },
      data: { status: "CONFIRMED" },
    });
  });
});

describe("duty list", () => {
  it("upcoming includes today and shapes the row (co-invigilators exclude me, seat count of my room)", async () => {
    const { service, repository } = deps();
    const [row] = await service.list(actor, "upcoming");
    expect(repository.findDuties).toHaveBeenCalledWith(2, 9, { from: new Date("2026-12-23T00:00:00.000Z") }, undefined);
    expect(row).toMatchObject({
      id: 7,
      examName: "বার্ষিক",
      date: "2026-12-24",
      className: "নাহবেমীর",
      divisionName: "কিতাব",
      role: "CHIEF",
      status: "ASSIGNED",
      room: { name: "কক্ষ ১", code: "R1" },
      coInvigilators: [{ name: "করিম", role: "ASSISTANT", type: "STAFF" }],
      candidateCount: 30,
    });
  });

  it("past scope reads before today", async () => {
    const { service, repository } = deps([]);
    await service.list(actor, "past");
    expect(repository.findDuties.mock.calls[0][2]).toEqual({ before: new Date("2026-12-23T00:00:00.000Z") });
  });
});

describe("duty confirm", () => {
  it("confirms an ASSIGNED duty and logs it with userId-less portal details", async () => {
    const { service, repository, portal } = deps();
    await service.confirm(actor, 7);
    expect(repository.setConfirmed).toHaveBeenCalledWith(2, 7);
    expect(portal.logPortalActivity).toHaveBeenCalledWith(
      expect.objectContaining({ entity: "teacher-portal/duty/confirm", details: expect.objectContaining({ teacherId: 9, examName: "বার্ষিক", date: "2026-12-24", subject: "আরবি" }) }),
    );
  });

  it("is idempotent for an already CONFIRMED duty", async () => {
    const { service, repository, portal } = deps([dutyRow({ status: "CONFIRMED" })]);
    const row = await service.confirm(actor, 7);
    expect(row.status).toBe("CONFIRMED");
    expect(repository.setConfirmed).not.toHaveBeenCalled();
    expect(portal.logPortalActivity).not.toHaveBeenCalled();
  });

  it("404s for a duty that is not mine", async () => {
    const { service, repository } = deps([]);
    await expect(service.confirm(actor, 77)).rejects.toMatchObject({ statusCode: 404 });
    expect(repository.setConfirmed).not.toHaveBeenCalled();
  });
});
