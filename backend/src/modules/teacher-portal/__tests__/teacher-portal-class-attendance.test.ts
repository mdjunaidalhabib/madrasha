import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/config/env", () => ({ env: { attendanceTimezone: "Asia/Dhaka" } }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { TeacherPortalAttendanceService } from "../teacher-portal-attendance.service";
import { DEFAULT_POLICY } from "../../attendance/core/attendance-policy";

const TODAY = "2026-10-06";
const actor = { teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" };
const link = { classId: 5, sortOrder: 1, nameBn: "নাহবেমীর", class: { nameBn: "x", name: null, divisionId: 1, division: null } };

function deps(over: { classTeacher?: boolean; marking?: boolean; rows?: any[]; off?: any } = {}) {
  const repository = {
    findClassTeacherClasses: vi.fn(async () => (over.classTeacher === false ? [] : [link])),
    divisionSerials: vi.fn(async () => new Map()),
    findCurrentSession: vi.fn(async () => ({ id: 3 })),
    findClassRoster: vi.fn(async () => [
      { id: 100, roll: 1, registrationNo: 11, nameBn: "ছাত্র ১", image: null },
      { id: 101, roll: 2, registrationNo: 12, nameBn: "ছাত্র ২", image: null },
      { id: 102, roll: 3, registrationNo: 13, nameBn: "ছাত্র ৩", image: null },
    ]),
    findStudentAttendanceOn: vi.fn(async () => over.rows ?? []),
    userNames: vi.fn(async () => new Map([[4, "অ্যাডমিন"]])),
    teacherNames: vi.fn(async () => new Map([[9, "আব্দুল্লাহ"]])),
    logPortalActivity: vi.fn(async () => undefined),
  };
  const attendance = {
    bulkMark: vi.fn(async () => ({ savedCount: 1, created: 1, updated: 0, unchanged: 0, skipped: [] })),
  };
  const d = {
    getPolicy: vi.fn(async () => ({ ...DEFAULT_POLICY, editWindowDays: 3, classTeacherMarking: over.marking ?? true })),
    offDay: vi.fn(async () => over.off ?? null),
    today: () => TODAY,
    workingDays: vi.fn(async () => ["2026-10-01", "2026-10-02"]),
    stats: vi.fn(async () => new Map()),
  };
  const service = new TeacherPortalAttendanceService(repository as any, attendance as any, d as any);
  return { service, repository, attendance, d };
}

beforeEach(() => vi.clearAllMocks());

const save = { class_id: 5, date: TODAY, entries: [{ student_id: 100, status: "PRESENT" as const }] };

describe("teacher portal class attendance - access", () => {
  it("403 NOT_CLASS_TEACHER on sheet / save / report for someone else's class", async () => {
    const { service, attendance, repository } = deps({ classTeacher: false });
    const err = { statusCode: 403, details: { code: "NOT_CLASS_TEACHER" } };
    await expect(service.sheet(actor, 5, TODAY)).rejects.toMatchObject(err);
    await expect(service.save(actor, save)).rejects.toMatchObject(err);
    await expect(service.report(actor, 5, "2026-10")).rejects.toMatchObject(err);
    expect(attendance.bulkMark).not.toHaveBeenCalled();
    expect(repository.findClassTeacherClasses).toHaveBeenCalledWith(2, 9, 5);
  });

  it("403 CLASS_TEACHER_MARKING_DISABLED on save when the policy switch is off; sheet is read-only", async () => {
    const { service, attendance } = deps({ marking: false });
    await expect(service.save(actor, save)).rejects.toMatchObject({ statusCode: 403, details: { code: "CLASS_TEACHER_MARKING_DISABLED" } });
    expect(attendance.bulkMark).not.toHaveBeenCalled();
    const sheet = await service.sheet(actor, 5, TODAY);
    expect(sheet.editable).toBe(false);
    expect(sheet.lockReason).toBeTruthy();
  });

  it("400 when a student is not in the class", async () => {
    const { service, attendance } = deps();
    await expect(service.save(actor, { ...save, entries: [{ student_id: 999, status: "PRESENT" }] })).rejects.toMatchObject({ statusCode: 400 });
    expect(attendance.bulkMark).not.toHaveBeenCalled();
  });
});

describe("teacher portal class attendance - sheet", () => {
  it("is not editable outside the edit window, in the future or on an off day", async () => {
    expect((await deps().service.sheet(actor, 5, "2026-09-01")).editable).toBe(false);
    expect((await deps().service.sheet(actor, 5, "2026-10-07")).editable).toBe(false);
    const off = await deps({ off: { date: TODAY, reason: "holiday", title: "বিজয় দিবস" } }).service.sheet(actor, 5, TODAY);
    expect(off.editable).toBe(false);
    expect(off.offDay).toEqual({ reason: "holiday", title: "বিজয় দিবস" });
    expect((await deps().service.sheet(actor, 5, "2026-10-04")).editable).toBe(true);
  });

  it("locks device and leave rows and names who marked", async () => {
    const { service } = deps({
      rows: [
        { attendeeId: 100, status: "PRESENT", remarks: null, source: "k40", markedById: null, markedByTeacherId: null },
        { attendeeId: 101, status: "LEAVE", remarks: null, source: "leave", markedById: 4, markedByTeacherId: null },
        { attendeeId: 102, status: "ABSENT", remarks: "অসুস্থ", source: "manual", markedById: null, markedByTeacherId: 9 },
      ],
    });
    const sheet = await service.sheet(actor, 5, TODAY);
    expect(sheet.students.map((s) => s.locked)).toEqual([true, true, false]);
    expect(sheet.students[0].lockedReason).toBeTruthy();
    expect(sheet.students[1].markedByName).toBe("অ্যাডমিন");
    expect(sheet.students[2].markedByName).toBe("আব্দুল্লাহ");
    expect(sheet.summary).toEqual({ total: 3, present: 1, absent: 1, late: 0, leave: 1, unmarked: 0 });
  });
});

describe("teacher portal class attendance - save", () => {
  it("goes through bulkMark with a teacher actor that has no edit right and no override", async () => {
    const { service, attendance, repository } = deps();
    const res = await service.save(actor, { ...save, entries: [{ student_id: 100, status: "ABSENT", remarks: "জ্বর" }] });
    expect(attendance.bulkMark).toHaveBeenCalledTimes(1);
    const [madrasaId, teacherActor, dto] = attendance.bulkMark.mock.calls[0] as unknown as [number, any, any];
    expect(madrasaId).toBe(2);
    expect(teacherActor.userId).toBeNull();
    expect(teacherActor.teacherId).toBe(9);
    expect(await teacherActor.canEdit()).toBe(false);
    expect(dto).toMatchObject({
      attendee_type: "STUDENT",
      class_id: 5,
      date: TODAY,
      override_protected: false,
      entries: [{ attendee_id: 100, status: "ABSENT", remarks: "জ্বর" }],
    });
    expect(repository.logPortalActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "teacher-portal/attendance/mark",
        details: expect.objectContaining({ teacherId: 9, teacherName: "আব্দুল্লাহ", className: "নাহবেমীর", date: TODAY }),
      }),
    );
    expect(res.classId).toBe(5);
    expect(res.students).toHaveLength(3);
  });
});
