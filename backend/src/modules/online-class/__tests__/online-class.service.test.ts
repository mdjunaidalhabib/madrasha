import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));

import { OnlineClassService, rosterSizeFor } from "../online-class.service";
import type { CreateBody } from "../online-class.dto";

const NOW = new Date("2026-12-10T04:00:00.000Z"); // Thu 10 Dec 2026, 10:00 Dhaka

const baseBody = (o: Partial<CreateBody> = {}): CreateBody => ({
  class_id: 5,
  section_id: null,
  book_id: null,
  teacher_id: 9,
  title: "বাব-এ নাসারা",
  platform: "GOOGLE_MEET",
  meeting_url: "https://meet.google.com/abc-defg-hij",
  meeting_password: null,
  duration_minutes: 60,
  start_time: "20:00",
  sms_reminder: true,
  push_reminder: false,
  auto_attendance: true,
  purdah_notice: false,
  mode: "ONCE",
  date: "2026-12-11",
  ...o,
});

const row = (o: Record<string, unknown> = {}) => ({
  id: 1,
  madrasaId: 2,
  sessionId: 7,
  seriesId: null,
  classId: 5,
  sectionId: null,
  bookId: null,
  teacherId: 9,
  title: "Topic",
  platform: "GOOGLE_MEET",
  meetingUrl: "https://meet.google.com/x",
  meetingPassword: null,
  startsAt: new Date("2026-12-10T03:00:00.000Z"),
  endsAt: new Date("2026-12-10T03:45:00.000Z"),
  durationMinutes: 45,
  status: "SCHEDULED",
  recordingUrl: null,
  smsReminder: false,
  pushReminder: false,
  autoAttendance: true,
  purdahNotice: false,
  cancelledAt: null,
  class: { nameBn: "মিজান", name: "Mizan", madrasaClasses: [] },
  book: null,
  teacher: { nameBn: "উস্তাদ" },
  _count: { materials: 0 },
  ...o,
});

const makeRepo = () => ({
  findTeacherIdForUser: vi.fn(async () => null as number | null),
  findClassLink: vi.fn(async () => ({ classId: 5, nameBn: null, class: { divisionId: 3, nameBn: "মিজান", name: null } })),
  findBookLink: vi.fn(async () => null as any),
  findTeacher: vi.fn(async () => ({ id: 9 })),
  findCurrentSessionId: vi.fn(async () => 7),
  findPotentialConflicts: vi.fn(async () => [] as any[]),
  createMany: vi.fn(async (rows: unknown[]) => rows.map((_, i) => ({ id: 100 + i }))),
  findById: vi.fn(async () => row() as any),
  findMany: vi.fn(async () => [] as any[]),
  count: vi.fn(async () => 0),
  countRosters: vi.fn(async () => [] as any[]),
  countAttendance: vi.fn(async () => [] as any[]),
  findRoster: vi.fn(async () => [] as any[]),
  findAttendanceRecords: vi.fn(async () => [] as any[]),
  findStudentsInClass: vi.fn(async () => [] as any[]),
  upsertManualAttendance: vi.fn(async () => []),
  findStudentsByIds: vi.fn(async () => [] as any[]),
  findActiveSessionIds: vi.fn(async () => [7]),
});

const makeNotifier = () => ({ hasSmsCredit: vi.fn(async () => true), notify: vi.fn(async () => ({ sent: 1, skipped: 0 })) });

let repo: ReturnType<typeof makeRepo>;
let notifier: ReturnType<typeof makeNotifier>;
let service: OnlineClassService;
const scope = { userId: 11, teacherId: null };

beforeEach(() => {
  repo = makeRepo();
  notifier = makeNotifier();
  service = new OnlineClassService(repo as any, notifier as any, () => NOW);
});

describe("buildOccurrences", () => {
  it("ONCE in the past is rejected", () => {
    expect(() => service.buildOccurrences(baseBody({ date: "2026-12-10", start_time: "08:00" }))).toThrow(/অতীত|past/);
  });

  it("ONCE class running right now is still allowed", () => {
    const [occ] = service.buildOccurrences(baseBody({ date: "2026-12-10", start_time: "09:30", duration_minutes: 60 }));
    expect(occ.startsAt.toISOString()).toBe("2026-12-10T03:30:00.000Z");
  });

  it("WEEKLY skips occurrences that are already over", () => {
    const occ = service.buildOccurrences(
      baseBody({ mode: "WEEKLY", date: undefined, weekdays: [4, 5], start_date: "2026-12-10", end_date: "2026-12-18", start_time: "08:00" }),
    );
    // Thu 10th 08:00 is over; Fri 11, Thu 17, Fri 18 remain.
    expect(occ.map((o) => o.date)).toEqual(["2026-12-11", "2026-12-17", "2026-12-18"]);
  });

  it("WEEKLY range is capped at 180 days and must not be reversed", () => {
    expect(() =>
      service.buildOccurrences(baseBody({ mode: "WEEKLY", weekdays: [1], start_date: "2026-12-11", end_date: "2027-06-30" })),
    ).toThrow(/180/);
    expect(() =>
      service.buildOccurrences(baseBody({ mode: "WEEKLY", weekdays: [1], start_date: "2026-12-20", end_date: "2026-12-11" })),
    ).toThrow();
  });
});

describe("preview / create", () => {
  it("rejects a Google Meet link on another host", async () => {
    await expect(service.preview(2, baseBody({ meeting_url: "https://zoom.us/j/1" }))).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects a book from another class", async () => {
    repo.findBookLink.mockResolvedValue({ bookId: 4, book: { classId: 99 } });
    await expect(service.preview(2, baseBody({ book_id: 4 }))).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reports teacher/class conflicts once per clashing class", async () => {
    repo.findPotentialConflicts.mockResolvedValue([
      {
        id: 50,
        classId: 8,
        sectionId: null,
        teacherId: 9,
        status: "SCHEDULED",
        startsAt: new Date("2026-12-11T14:30:00.000Z"),
        endsAt: new Date("2026-12-11T15:30:00.000Z"),
        title: "Other",
        class: { nameBn: "নাহবেমীর", name: null, madrasaClasses: [] },
        teacher: { nameBn: "উস্তাদ" },
      },
    ]);
    const res = await service.preview(2, baseBody());
    expect(res.count).toBe(1);
    expect(res.dates).toEqual(["2026-12-11T14:00:00.000Z"]);
    expect(res.conflicts).toEqual([{ starts_at: "2026-12-11T14:30:00.000Z", title: "Other", class_name: "নাহবেমীর", teacher_name: "উস্তাদ" }]);
  });

  it("WEEKLY create shares one series id and the class's current session", async () => {
    const res = await service.create(2, 11, baseBody({ mode: "WEEKLY", weekdays: [5], start_date: "2026-12-11", end_date: "2026-12-25" }));
    expect(res.created).toBe(3);
    expect(res.series_id).toMatch(/^[0-9a-f-]{36}$/);
    const rows = repo.createMany.mock.calls[0][0] as any[];
    expect(new Set(rows.map((r) => r.seriesId)).size).toBe(1);
    expect(rows.every((r) => r.sessionId === 7 && r.madrasaId === 2 && r.createdById === 11)).toBe(true);
    expect(repo.findCurrentSessionId).toHaveBeenCalledWith(2, 3);
  });

  it("ONCE create has no series", async () => {
    const res = await service.create(2, 11, baseBody());
    expect(res).toMatchObject({ created: 1, series_id: null, ids: [100] });
  });
});

describe("teacher scope", () => {
  it("resolves a teacher only for users without manage", async () => {
    repo.findTeacherIdForUser.mockResolvedValue(9);
    expect(await service.resolveScope(2, 11, true)).toEqual({ userId: 11, teacherId: null });
    expect(await service.resolveScope(2, 11, false)).toEqual({ userId: 11, teacherId: 9 });
  });

  it("hides another teacher's class as not found", async () => {
    repo.findById.mockResolvedValue(row({ teacherId: 10 }));
    await expect(service.detail(2, { userId: 11, teacherId: 9 }, 1)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("scopes list queries to the teacher", async () => {
    await service.list(2, { userId: 11, teacherId: 9 }, { tab: "today", page: 1, limit: 20 } as any);
    const where = repo.findMany.mock.calls[0][1] as any;
    expect(JSON.stringify(where)).toContain('"teacherId":9');
  });
});

describe("attendance", () => {
  it("builds rows: records first, ABSENT for missing once ended, totals", async () => {
    repo.findById.mockResolvedValue(row({ endsAt: new Date("2026-12-10T03:45:00.000Z") })); // ended at 09:45 Dhaka
    repo.findRoster.mockResolvedValue([
      { id: 1, nameBn: "ক", roll: 1, registrationNo: 101, image: null, guardianPhone: "017" },
      { id: 2, nameBn: "খ", roll: 2, registrationNo: 102, image: null, guardianPhone: "018" },
    ]);
    repo.findAttendanceRecords.mockResolvedValue([
      { studentId: 1, status: "LATE", source: "AUTO", joinedAt: new Date("2026-12-10T03:15:00.000Z"), student: {} },
    ]);
    const res = await service.attendance(2, scope, 1);
    expect(res.summary).toEqual({ total: 2, present: 0, late: 1, absent: 1, pending: 0 });
    expect(res.rows[0]).toMatchObject({ student_id: 1, roll: "1", registration_no: "101", status: "LATE", source: "AUTO" });
    expect(res.rows[1]).toMatchObject({ student_id: 2, status: "ABSENT", source: null, joined_at: null });
  });

  it("refuses students outside the class", async () => {
    repo.findStudentsInClass.mockResolvedValue([{ id: 1 }]);
    await expect(
      service.saveAttendance(2, scope, 1, { rows: [{ student_id: 1, status: "PRESENT" }, { student_id: 3, status: "ABSENT" }] }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.upsertManualAttendance).not.toHaveBeenCalled();
  });

  it("refuses attendance before the class opens", async () => {
    repo.findById.mockResolvedValue(row({ startsAt: new Date("2026-12-10T05:00:00.000Z"), endsAt: new Date("2026-12-10T06:00:00.000Z") }));
    await expect(service.saveAttendance(2, scope, 1, { rows: [{ student_id: 1, status: "PRESENT" }] })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("notify-absent needs SMS credit", async () => {
    repo.findRoster.mockResolvedValue([{ id: 2, nameBn: "খ", roll: 2, registrationNo: 102, image: null, guardianPhone: "018" }]);
    notifier.hasSmsCredit.mockResolvedValue(false);
    await expect(service.notifyAbsent(2, scope, 1)).rejects.toMatchObject({ statusCode: 400 });
    expect(notifier.notify).not.toHaveBeenCalled();
  });

  it("notify-absent messages only ABSENT students", async () => {
    repo.findRoster.mockResolvedValue([
      { id: 1, nameBn: "ক", roll: 1, registrationNo: 101, image: null, guardianPhone: "017" },
      { id: 2, nameBn: "খ", roll: 2, registrationNo: 102, image: null, guardianPhone: "018" },
    ]);
    repo.findAttendanceRecords.mockResolvedValue([{ studentId: 1, status: "PRESENT", source: "MANUAL", joinedAt: null, student: {} }]);
    repo.findStudentsByIds.mockResolvedValue([{ id: 2, nameBn: "খ", guardianPhone: "018" }]);
    expect(await service.notifyAbsent(2, scope, 1)).toEqual({ sent: 1, skipped: 0 });
    expect(repo.findStudentsByIds).toHaveBeenCalledWith(2, [2]);
  });
});

describe("cancel", () => {
  it("an ended class cannot be cancelled", async () => {
    await expect(service.cancel(2, scope, 1, { apply_to_series: false, notify: false })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("list DTOs", () => {
  it("counts joined (PRESENT+LATE) and total (roster, never below records)", async () => {
    repo.findMany.mockResolvedValue([row()]);
    repo.countRosters.mockResolvedValue([{ classId: 5, sessionId: 7, count: 1 }, { classId: 5, sessionId: 6, count: 30 }]);
    repo.countAttendance.mockResolvedValue([
      { onlineClassId: 1, status: "PRESENT", count: 1 },
      { onlineClassId: 1, status: "LATE", count: 1 },
      { onlineClassId: 1, status: "ABSENT", count: 1 },
    ]);
    repo.count.mockResolvedValue(4);
    const res = await service.list(2, scope, { tab: "past", page: 1, limit: 20 } as any);
    expect(res.items[0].attendance).toEqual({ joined: 2, total: 3 });
    expect(res.items[0]).toMatchObject({ state: "ENDED", class_name: "মিজান", teacher_name: "উস্তাদ", section_name: null });
    expect(res).toMatchObject({ total: 4, counts: { today: 4, upcoming: 4, past: 4, cancelled: 4 } });
  });

  it("roster size of a session-less class sums every session", () => {
    const rosters = [{ classId: 5, sessionId: 7, count: 10 }, { classId: 5, sessionId: 6, count: 3 }, { classId: 8, sessionId: 7, count: 99 }];
    expect(rosterSizeFor(rosters, 5, 7)).toBe(10);
    expect(rosterSizeFor(rosters, 5, null)).toBe(13);
  });
});
