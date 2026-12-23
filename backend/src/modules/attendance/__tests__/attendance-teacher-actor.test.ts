import { beforeEach, describe, expect, it, vi } from "vitest";

const TODAY = "2026-10-06";

vi.mock("../../../shared/config/env", () => ({ env: { attendanceTimezone: "Asia/Dhaka" } }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../attendance-device/attendance-manual-sms.service", () => ({
  attendanceManualSmsService: { notify: vi.fn(async () => undefined) },
}));
vi.mock("../core/attendance-policy", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../core/attendance-policy")>();
  return { ...orig, getPolicy: vi.fn(async () => ({ ...orig.DEFAULT_POLICY, editWindowDays: 3 })) };
});
vi.mock("../core/attendance-calendar", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../core/attendance-calendar")>();
  return { ...orig, todayLocal: () => TODAY, attendanceCalendar: { offDay: vi.fn(async () => null) } };
});

import { AttendanceService } from "../attendance.service";
import { attendanceManualSmsService } from "../../attendance-device/attendance-manual-sms.service";

const tx = { attendanceChange: { createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })) } };

function makeRepo(existing: Array<{ id: number; attendeeId: number; status: string; source: string; remarks: string | null }> = []) {
  let nextId = 500;
  return {
    transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    findForDate: vi.fn(async () => existing),
    create: vi.fn(async () => ({ id: nextId++ })),
    update: vi.fn(async () => ({})),
  };
}

const teacherActor = { userId: null, teacherId: 9, canEdit: vi.fn(async () => false) };
const adminActor = { userId: 4, canEdit: vi.fn(async () => true) };

beforeEach(() => vi.clearAllMocks());

describe("bulkMark with a ক্লাস শিক্ষক (teacher) actor", () => {
  it("attributes new rows and audit rows to the teacher, never to users.id", async () => {
    const repo = makeRepo([{ id: 70, attendeeId: 2, status: "ABSENT", source: "manual", remarks: null }]);
    const service = new AttendanceService(repo as any);
    const res = await service.bulkMark(1, teacherActor, {
      attendee_type: "STUDENT",
      class_id: 5,
      date: TODAY,
      entries: [
        { attendee_id: 1, status: "PRESENT" },
        { attendee_id: 2, status: "LATE" },
      ],
    });
    expect(res).toMatchObject({ created: 1, updated: 1 });
    expect(repo.create).toHaveBeenCalledWith(tx, expect.objectContaining({ markedById: null, markedByTeacherId: 9, source: "manual", classId: 5 }));
    expect(repo.update).toHaveBeenCalledWith(tx, 70, expect.objectContaining({ markedById: null, markedByTeacherId: 9 }));
    const audit = tx.attendanceChange.createMany.mock.calls[0][0].data as Array<Record<string, unknown>>;
    expect(audit).toHaveLength(2);
    for (const row of audit) expect(row).toMatchObject({ changedById: null, changedByTeacherId: 9 });
    expect(attendanceManualSmsService.notify).toHaveBeenCalled();
  });

  it("never overwrites device or leave rows, even when override_protected is sent", async () => {
    const repo = makeRepo([
      { id: 71, attendeeId: 1, status: "PRESENT", source: "k40", remarks: null },
      { id: 72, attendeeId: 2, status: "LEAVE", source: "leave", remarks: null },
    ]);
    const service = new AttendanceService(repo as any);
    const res = await service.bulkMark(1, teacherActor, {
      attendee_type: "STUDENT",
      date: TODAY,
      reason: "ভুল",
      override_protected: true,
      entries: [
        { attendee_id: 1, status: "ABSENT" },
        { attendee_id: 2, status: "PRESENT" },
      ],
    });
    expect(res.skipped).toEqual([
      { attendee_id: 1, source: "k40" },
      { attendee_id: 2, source: "leave" },
    ]);
    expect(repo.update).not.toHaveBeenCalled();
    expect(teacherActor.canEdit).not.toHaveBeenCalled();
  });

  it("rejects a date outside the edit window (no attendance.edit)", async () => {
    const repo = makeRepo();
    const service = new AttendanceService(repo as any);
    await expect(
      service.bulkMark(1, teacherActor, { attendee_type: "STUDENT", date: "2026-09-20", entries: [{ attendee_id: 1, status: "PRESENT" }] }),
    ).rejects.toMatchObject({ statusCode: 403, details: { code: "edit_permission_required" } });
    expect(repo.transaction).not.toHaveBeenCalled();
  });

  it("keeps the admin write path free of teacher keys", async () => {
    const repo = makeRepo();
    const service = new AttendanceService(repo as any);
    await service.bulkMark(1, adminActor, { attendee_type: "STUDENT", date: TODAY, entries: [{ attendee_id: 1, status: "PRESENT" }] });
    const data = (repo.create.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1];
    expect(data.markedById).toBe(4);
    expect("markedByTeacherId" in data).toBe(false);
    const audit = tx.attendanceChange.createMany.mock.calls[0][0].data as Array<Record<string, unknown>>;
    expect(audit[0].changedById).toBe(4);
    expect("changedByTeacherId" in audit[0]).toBe(false);
  });
});
