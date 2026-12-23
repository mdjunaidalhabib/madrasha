import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
vi.mock("../teacher-portal-marks.service", () => ({ teacherPortalMarksService: {}, TeacherPortalMarksService: class {} }));

import { TeacherPortalAdminExtrasService } from "../teacher-portal-admin-extras.service";
import { logActivity } from "../../../shared/utils/activity.util";

const task = (over: Record<string, unknown> = {}) => ({
  examId: 1,
  classId: 5,
  className: "নাহবেমীর",
  bookId: 3,
  bookName: "আরবি",
  submissionStatus: "DRAFT",
  editable: true,
  enteredCount: 4,
  studentCount: 20,
  ...over,
});

const makeDb = () => ({
  exam: { findFirst: vi.fn(async () => ({ id: 1, name: "বার্ষিক" })) },
  teacher: {
    findMany: vi.fn(async () => [
      { id: 9, nameBn: "আব্দুল্লাহ", phone: "01711000001" },
      { id: 10, nameBn: "উমর", phone: null },
      { id: 11, nameBn: "আলী", phone: "01711000003" },
    ]),
  },
  teacherPortalAccount: {
    findMany: vi.fn(async () => [
      { teacherId: 9, isActive: true, mustChangePassword: false, lastLoginAt: new Date("2026-12-20"), lockedUntil: null },
      { teacherId: 11, isActive: false, mustChangePassword: true, lastLoginAt: null, lockedUntil: new Date(Date.now() + 60_000) },
    ]),
  },
});

const tasksByTeacher: Record<number, ReturnType<typeof task>[]> = {
  // pending draft + a submitted one (not pending) + another exam (ignored)
  9: [task(), task({ bookId: 4, submissionStatus: "SUBMITTED" }), task({ examId: 2 })],
  // pending but no phone
  10: [task({ submissionStatus: "NOT_STARTED", enteredCount: 0 })],
  // sent back by the verifier = pending; a locked (published) one is not
  11: [task({ submissionStatus: "REJECTED" }), task({ bookId: 6, submissionStatus: "DRAFT", editable: false })],
};

describe("TeacherPortalAdminExtrasService", () => {
  let db: ReturnType<typeof makeDb>;
  let sendSms: ReturnType<typeof vi.fn>;
  let service: TeacherPortalAdminExtrasService;

  beforeEach(() => {
    vi.mocked(logActivity).mockClear();
    db = makeDb();
    sendSms = vi.fn(async () => true);
    const marks = { tasks: vi.fn(async (actor: { teacherId: number }) => tasksByTeacher[actor.teacherId] ?? []) };
    service = new TeacherPortalAdminExtrasService(marks as never, sendSms as never, db as never);
  });

  it("maps portal account status per teacher (locked only while the lock runs)", async () => {
    const out = await service.accountStatuses(2);
    expect(db.teacherPortalAccount.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { madrasaId: 2 } }));
    expect(out[9]).toMatchObject({ hasAccount: true, isActive: true, mustChangePassword: false, locked: false });
    expect(out[11]).toMatchObject({ isActive: false, mustChangePassword: true, locked: true });
    expect(out[10]).toBeUndefined();
  });

  it("lists only editable NOT_STARTED / DRAFT / REJECTED books of the chosen exam", async () => {
    const { teachers } = await service.marksPending(2, 1);
    expect(teachers.map((x) => x.teacherId)).toEqual([9, 10, 11]);
    expect(teachers[0].pending.map((p) => p.bookId)).toEqual([3]);
    expect(teachers[2].pending.map((p) => p.status)).toEqual(["REJECTED"]);
  });

  it("404s an exam of another madrasa", async () => {
    db.exam.findFirst.mockResolvedValueOnce(null as never);
    await expect(service.marksPending(2, 99)).rejects.toThrow();
  });

  it("sends one SMS per pending teacher with a phone and counts the rest", async () => {
    const out = await service.remindMarks(2, 7, 1);
    expect(out).toEqual({ teachers: 3, sent: 2, failed: 0, skipped: 1 });
    expect(sendSms).toHaveBeenCalledTimes(2);
    expect(sendSms).toHaveBeenCalledWith(2, 7, "01711000001", expect.stringContaining("১টি বিষয়ের নম্বর"));
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ entity: "teacher-portal-admin/marks-reminder", user_id: 7 }));
  });

  it("limits the reminder to the selected teachers and counts failures", async () => {
    sendSms.mockResolvedValueOnce(false);
    const out = await service.remindMarks(2, 7, 1, [11]);
    expect(out).toEqual({ teachers: 1, sent: 0, failed: 1, skipped: 0 });
    expect(sendSms).toHaveBeenCalledWith(2, 7, "01711000003", expect.any(String));
  });
});
