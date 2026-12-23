import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));

import { logActivity } from "../../../shared/utils/activity.util";
import { OnlineClassService } from "../../online-class/online-class.service";
import { TeacherPortalOnlineClassService } from "../teacher-portal-online-class.service";
import { DEFAULT_TEACHER_PORTAL_SETTINGS } from "../../teacher-messages/teacher-portal-setting.service";

const NOW = new Date("2026-12-10T04:00:00.000Z"); // 10:00 Dhaka
const actor = { teacherId: 9, madrasaId: 2, name: "উস্তাদ" };

const row = (o: Record<string, unknown> = {}) => ({
  id: 1,
  madrasaId: 2,
  sessionId: 7,
  seriesId: null,
  classId: 5,
  sectionId: null,
  bookId: 40,
  teacherId: 9,
  createdByTeacherId: 9,
  title: "Topic",
  platform: "GOOGLE_MEET",
  meetingUrl: "https://meet.google.com/abc-defg-hij",
  meetingPassword: null,
  startsAt: new Date("2026-12-11T14:00:00.000Z"),
  endsAt: new Date("2026-12-11T15:00:00.000Z"),
  durationMinutes: 60,
  status: "SCHEDULED",
  recordingUrl: null,
  smsReminder: false,
  pushReminder: false,
  autoAttendance: true,
  purdahNotice: false,
  cancelledAt: null,
  class: { nameBn: "মিজান", name: null, madrasaClasses: [] },
  book: { nameBn: "নাহু", name: null },
  teacher: { nameBn: "উস্তাদ" },
  _count: { materials: 0 },
  ...o,
});

const makeRepo = () => ({
  isFeatureEnabled: vi.fn(async () => true),
  findClassLink: vi.fn(async () => ({ classId: 5, nameBn: null, class: { divisionId: 3, nameBn: "মিজান", name: null } })),
  findBookLink: vi.fn(async () => ({ bookId: 40, book: { classId: 5 } })),
  findTeacher: vi.fn(async () => ({ id: 9 })),
  findCurrentSessionId: vi.fn(async () => 7),
  findPotentialConflicts: vi.fn(async () => [] as any[]),
  createMany: vi.fn(async (rows: unknown[]) => rows.map((_, i) => ({ id: 100 + i }))),
  findById: vi.fn(async () => row() as any),
  findMany: vi.fn(async () => [row()] as any[]),
  count: vi.fn(async () => 0),
  countRosters: vi.fn(async () => [{ classId: 5, sessionId: 7, count: 10 }]),
  countAttendance: vi.fn(async () => [] as any[]),
  findTeacherNames: vi.fn(async () => new Map([[9, "উস্তাদ"]])),
  updateEach: vi.fn(async () => []),
  updateMany: vi.fn(async () => ({ count: 1 })),
  update: vi.fn(async () => ({})),
  findSeriesTargets: vi.fn(async () => [] as any[]),
  findRoster: vi.fn(async () => [] as any[]),
  findAttendanceRecords: vi.fn(async () => [] as any[]),
  findStudentsInClass: vi.fn(async () => [] as any[]),
  upsertManualAttendance: vi.fn(async () => []),
  findMaterialsFor: vi.fn(async () => [] as any[]),
});

const myClass = (o: Record<string, unknown> = {}) => ({
  classId: 5,
  className: "মিজান",
  divisionId: 3,
  divisionName: null,
  isClassTeacher: false,
  assignedBookIds: [40],
  ...o,
});

function setup(over: { onlineClassCreate?: boolean; classes?: any[] } = {}) {
  const repo = makeRepo();
  const core = new OnlineClassService(repo as any, { notify: vi.fn(), hasSmsCredit: vi.fn() } as any, () => NOW);
  const classes = {
    myClasses: vi.fn(async () => over.classes ?? [myClass()]),
    findMyClass: vi.fn(async (_a: unknown, classId: number) => (over.classes ?? [myClass()]).find((c: any) => c.classId === classId) ?? null),
    withBooks: vi.fn(async (_a: unknown, list: any[]) => list.map((c) => ({ ...c, books: [{ bookId: 40, bookName: "নাহু" }] }))),
  };
  const settings = { get: vi.fn(async () => ({ ...DEFAULT_TEACHER_PORTAL_SETTINGS, onlineClassCreate: over.onlineClassCreate ?? true })) };
  const service = new TeacherPortalOnlineClassService(classes as any, core, repo as any, settings as any, () => NOW);
  return { service, repo, core, classes, settings };
}

const createBody = (o: Record<string, unknown> = {}) =>
  ({
    class_id: 5,
    book_id: 40,
    title: "নাহু ক্লাস",
    platform: "GOOGLE_MEET",
    meeting_url: "https://meet.google.com/abc-defg-hij",
    meeting_password: null,
    starts_at: "2026-12-11T14:00:00.000Z", // 20:00 Dhaka
    duration_minutes: 60,
    ...o,
  }) as any;

beforeEach(() => vi.clearAllMocks());

describe("teacher portal online class - create", () => {
  it("creates with teacherId = me, createdByTeacherId = me, createdById null; portal activity row", async () => {
    const { service, repo } = setup();
    const res = await service.create(actor, createBody());
    expect(res.created).toBe(1);
    const rows = repo.createMany.mock.calls[0][0] as any[];
    expect(rows[0]).toMatchObject({ teacherId: 9, createdByTeacherId: 9, createdById: null, classId: 5, bookId: 40 });
    expect(rows[0].startsAt.toISOString()).toBe("2026-12-11T14:00:00.000Z");
    expect(logActivity).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: null, entity: "teacher-portal/online-class/create", action: "CREATE" }),
    );
    const details = JSON.parse((logActivity as any).mock.calls[0][0].details);
    expect(details).toMatchObject({ teacherId: 9, teacherName: "উস্তাদ" });
    expect(res.classes[0]).toMatchObject({ id: 1, createdByMe: true, className: "মিজান", bookName: "নাহু" });
  });

  it("accepts date + start_time instead of starts_at, and weekly repeat", async () => {
    const { service, repo } = setup();
    await service.create(actor, createBody({ starts_at: undefined, date: "2026-12-11", start_time: "20:00", repeat: { weekly: true, until: "2026-12-25" } }));
    const rows = repo.createMany.mock.calls[0][0] as any[];
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.seriesId)).size).toBe(1);
  });

  it("403 ONLINE_CLASS_CREATE_DISABLED when the setting is off", async () => {
    const { service, repo } = setup({ onlineClassCreate: false });
    await expect(service.create(actor, createBody())).rejects.toMatchObject({ statusCode: 403, details: { code: "ONLINE_CLASS_CREATE_DISABLED" } });
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it("403 TEACHER_NOT_ASSIGNED for a class/book not assigned to me", async () => {
    const { service, repo } = setup();
    await expect(service.create(actor, createBody({ class_id: 6 }))).rejects.toMatchObject({ statusCode: 403, details: { code: "TEACHER_NOT_ASSIGNED" } });
    await expect(service.create(actor, createBody({ book_id: 41 }))).rejects.toMatchObject({ statusCode: 403, details: { code: "TEACHER_NOT_ASSIGNED" } });
    await expect(service.create(actor, createBody({ book_id: null }))).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it("class teacher may schedule any (or no) book of their class", async () => {
    const { service, repo } = setup({ classes: [myClass({ isClassTeacher: true, assignedBookIds: [] })] });
    repo.findBookLink.mockResolvedValue({ bookId: 41, book: { classId: 5 } });
    await service.create(actor, createBody({ book_id: 41 }));
    await service.create(actor, createBody({ book_id: null }));
    expect(repo.createMany).toHaveBeenCalledTimes(2);
  });

  it("keeps the admin rules (meeting URL host, past time) and refuses overlaps with 409", async () => {
    const { service, repo } = setup();
    await expect(service.create(actor, createBody({ meeting_url: "https://zoom.us/j/1" }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.create(actor, createBody({ starts_at: "2026-12-09T14:00:00.000Z" }))).rejects.toMatchObject({ statusCode: 400 });
    repo.findPotentialConflicts.mockResolvedValue([
      {
        id: 50, classId: 5, sectionId: null, teacherId: 12, status: "SCHEDULED",
        startsAt: new Date("2026-12-11T14:30:00.000Z"), endsAt: new Date("2026-12-11T15:30:00.000Z"),
        title: "x", class: { nameBn: "মিজান", name: null, madrasaClasses: [] }, teacher: { nameBn: "অন্য" },
      },
    ]);
    await expect(service.create(actor, createBody())).rejects.toMatchObject({ statusCode: 409, details: { code: "ONLINE_CLASS_CONFLICT" } });
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it("403 ONLINE_CLASS_DISABLED when the module is off; list is empty", async () => {
    const { service, repo } = setup();
    repo.isFeatureEnabled.mockResolvedValue(false);
    await expect(service.create(actor, createBody())).rejects.toMatchObject({ statusCode: 403, details: { code: "ONLINE_CLASS_DISABLED" } });
    expect(await service.list(actor, "upcoming")).toEqual({ enabled: false, canCreate: false, classes: [] });
  });
});

describe("teacher portal online class - own classes only", () => {
  it("cannot edit, cancel, set recording or mark attendance of another teacher's class", async () => {
    const { service, repo } = setup();
    repo.findById.mockResolvedValue(row({ teacherId: 12, createdByTeacherId: null }));
    await expect(service.update(actor, 1, { title: "x" })).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.cancel(actor, 1, {})).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.setRecording(actor, 1, "https://youtu.be/x")).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.saveAttendance(actor, 1, [{ student_id: 1, status: "PRESENT" }])).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.updateEach).not.toHaveBeenCalled();
    expect(repo.updateMany).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.upsertManualAttendance).not.toHaveBeenCalled();
  });

  it("may edit a class it created after it was reassigned (createdByTeacherId = me)", async () => {
    const { service, repo } = setup();
    repo.findById.mockResolvedValue(row({ teacherId: 12, createdByTeacherId: 9 }));
    await service.update(actor, 1, { title: "নতুন" });
    expect(repo.updateEach).toHaveBeenCalledWith([{ id: 1, data: { title: "নতুন" } }]);
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ user_id: null, entity: "teacher-portal/online-class/update" }));
  });

  it("refuses edits of an ended class", async () => {
    const { service, repo } = setup();
    repo.findById.mockResolvedValue(row({ startsAt: new Date("2026-12-09T14:00:00.000Z"), endsAt: new Date("2026-12-09T15:00:00.000Z") }));
    await expect(service.update(actor, 1, { title: "x" })).rejects.toMatchObject({ statusCode: 400, details: { code: "ONLINE_CLASS_ENDED" } });
  });

  it("cancel records the reason in a portal activity row (cancelledById null)", async () => {
    const { service, repo } = setup();
    await service.cancel(actor, 1, { reason: "অসুস্থতা" });
    expect(repo.updateMany).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "CANCELLED", cancelledById: null }));
    const call = (logActivity as any).mock.calls.find((c: any[]) => c[0].entity === "teacher-portal/online-class/cancel");
    expect(JSON.parse(call[0].details)).toMatchObject({ teacherId: 9, reason: "অসুস্থতা" });
  });

  it("manual attendance saves with markedById null and logs the teacher", async () => {
    const { service, repo } = setup();
    repo.findById.mockResolvedValue(row({ startsAt: new Date("2026-12-10T03:30:00.000Z"), endsAt: new Date("2026-12-10T04:30:00.000Z") }));
    repo.findStudentsInClass.mockResolvedValue([{ id: 1 }]);
    await service.saveAttendance(actor, 1, [{ student_id: 1, status: "PRESENT" }]);
    expect(repo.upsertManualAttendance).toHaveBeenCalledWith(2, 1, null, [{ studentId: 1, status: "PRESENT" }]);
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ user_id: null, entity: "teacher-portal/online-class/attendance" }));
  });
});

describe("admin path unchanged", () => {
  it("admin create keeps createdById = user, no createdByTeacherId, plain-text activity", async () => {
    const { core, repo } = setup();
    await core.create(2, 11, {
      ...createBody(),
      section_id: null,
      teacher_id: 12,
      start_time: "20:00",
      date: "2026-12-11",
      mode: "ONCE",
      sms_reminder: false,
      push_reminder: false,
      auto_attendance: true,
      purdah_notice: false,
    } as any);
    const rows = repo.createMany.mock.calls[0][0] as any[];
    expect(rows[0].createdById).toBe(11);
    expect(rows[0].teacherId).toBe(12);
    expect("createdByTeacherId" in rows[0]).toBe(false);
    expect(repo.findPotentialConflicts).not.toHaveBeenCalled();
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ user_id: 11, entity: "online-classes" }));
  });

  it("admin DTOs expose the portal creator", async () => {
    const { core } = setup();
    const dto = await core.detail(2, { userId: 11, teacherId: null }, 1);
    expect(dto).toMatchObject({ created_by_teacher_id: 9, created_by_teacher_name: "উস্তাদ", createdByTeacherId: 9, createdByTeacherName: "উস্তাদ" });
  });
});
