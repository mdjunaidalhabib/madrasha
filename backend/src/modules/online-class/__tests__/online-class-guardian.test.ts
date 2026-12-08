import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnlineClassGuardianService } from "../online-class-guardian.service";

const row = (o: Record<string, unknown> = {}) => ({
  id: 1,
  madrasaId: 2,
  sessionId: 7,
  classId: 5,
  title: "Topic",
  platform: "ZOOM",
  meetingUrl: "https://zoom.us/j/1",
  meetingPassword: "123",
  startsAt: new Date("2026-12-10T10:00:00.000Z"),
  endsAt: new Date("2026-12-10T11:00:00.000Z"),
  durationMinutes: 60,
  status: "SCHEDULED",
  recordingUrl: "https://youtu.be/x",
  autoAttendance: true,
  purdahNotice: true,
  class: { nameBn: "মিজান", name: null, madrasaClasses: [] },
  book: { nameBn: "নাহু", name: null },
  teacher: { nameBn: "উস্তাদ" },
  _count: { materials: 0 },
  ...o,
});

let now: Date;
const repo = {
  isFeatureEnabled: vi.fn(),
  findStudentContext: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  findStudentAttendance: vi.fn(),
  recordAutoAttendance: vi.fn(),
  findMaterialsFor: vi.fn(),
};
let service: OnlineClassGuardianService;

beforeEach(() => {
  vi.clearAllMocks();
  repo.isFeatureEnabled.mockResolvedValue(true);
  repo.findStudentContext.mockResolvedValue({ id: 3, classId: 5, sessionId: 7 });
  repo.findStudentAttendance.mockResolvedValue([]);
  repo.findMaterialsFor.mockResolvedValue([]);
  repo.findMany.mockResolvedValue([row()]);
  service = new OnlineClassGuardianService(repo as any, () => now);
});

describe("guardian join", () => {
  it("refuses before the window with the opening time", async () => {
    now = new Date("2026-12-10T09:49:00.000Z");
    await expect(service.join(2, 3, 1)).rejects.toMatchObject({
      statusCode: 400,
      details: { code: "ONLINE_CLASS_NOT_OPEN", join_opens_at: "2026-12-10T09:50:00.000Z" },
    });
    expect(repo.recordAutoAttendance).not.toHaveBeenCalled();
  });

  it("refuses after the end and for cancelled classes", async () => {
    now = new Date("2026-12-10T11:00:01.000Z");
    await expect(service.join(2, 3, 1)).rejects.toMatchObject({ statusCode: 400 });
    now = new Date("2026-12-10T10:00:00.000Z");
    repo.findMany.mockResolvedValue([row({ status: "CANCELLED" })]);
    await expect(service.join(2, 3, 1)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reveals the link and records LATE after starts_at + 10 min", async () => {
    now = new Date("2026-12-10T10:20:00.000Z");
    const res = await service.join(2, 3, 1);
    expect(res).toEqual({ meeting_url: "https://zoom.us/j/1", meeting_password: "123", purdah_notice: true });
    expect(repo.recordAutoAttendance).toHaveBeenCalledWith(2, 1, 3, "LATE", now);
  });

  it("does not record attendance when auto attendance is off", async () => {
    now = new Date("2026-12-10T09:55:00.000Z");
    repo.findMany.mockResolvedValue([row({ autoAttendance: false })]);
    await service.join(2, 3, 1);
    expect(repo.recordAutoAttendance).not.toHaveBeenCalled();
  });

  it("only looks in the child's own class and session", async () => {
    now = new Date("2026-12-10T10:00:00.000Z");
    repo.findMany.mockResolvedValue([]);
    await expect(service.join(2, 3, 1)).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.findMany.mock.calls[0][1]).toMatchObject({ madrasaId: 2, classId: 5, deletedAt: null, id: 1, OR: [{ sessionId: 7 }, { sessionId: null }] });
  });
});

describe("guardian list", () => {
  it("splits live / rest of today / upcoming and never exposes the link", async () => {
    now = new Date("2026-12-10T10:05:00.000Z"); // 16:05 Dhaka
    repo.findMany.mockResolvedValue([
      row({ id: 1 }),
      row({ id: 2, startsAt: new Date("2026-12-10T14:00:00.000Z"), endsAt: new Date("2026-12-10T15:00:00.000Z") }), // 20:00 today
      row({ id: 3, startsAt: new Date("2026-12-11T04:00:00.000Z"), endsAt: new Date("2026-12-11T05:00:00.000Z") }), // tomorrow
    ]);
    repo.findStudentAttendance.mockResolvedValue([{ onlineClassId: 1, status: "PRESENT" }]);
    const res = await service.list(2, 3);
    expect(res.live.map((c) => c.id)).toEqual([1]);
    expect(res.today.map((c) => c.id)).toEqual([2]);
    expect(res.upcoming.map((c) => c.id)).toEqual([3]);
    expect(res.live[0]).toMatchObject({ can_join: true, my_attendance: "PRESENT", recording_url: null, materials: [] });
    expect(JSON.stringify(res)).not.toContain("zoom.us");
  });
});

describe("guardian feature gate", () => {
  it("answers 403 on every endpoint when the madrasa does not have online classes", async () => {
    repo.isFeatureEnabled.mockResolvedValue(false);
    await expect(service.list(2, 3)).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.join(2, 3, 1)).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.recordings(2, 3, 1, 10)).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.findMany).not.toHaveBeenCalled();
  });
});
