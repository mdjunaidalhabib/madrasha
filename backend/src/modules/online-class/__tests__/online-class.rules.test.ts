import { describe, expect, it } from "vitest";
import {
  attendanceStatusForJoin,
  computeState,
  displayAttendanceStatus,
  findConflicts,
  isConflicting,
  isJoinable,
  joinOpensAt,
  meetingUrlError,
  overlaps,
  percent,
} from "../online-class.rules";

const at = (iso: string) => new Date(iso);
const cls = (overrides: Partial<{ status: "SCHEDULED" | "CANCELLED"; startsAt: Date; endsAt: Date }> = {}) => ({
  status: "SCHEDULED" as const,
  startsAt: at("2026-12-10T10:00:00.000Z"),
  endsAt: at("2026-12-10T11:00:00.000Z"),
  ...overrides,
});

describe("computeState", () => {
  it.each([
    ["2026-12-10T07:00:00.000Z", "SCHEDULED"], // 3h before
    ["2026-12-10T09:00:00.000Z", "SOON"], // exactly 60 min before
    ["2026-12-10T09:49:59.000Z", "SOON"],
    ["2026-12-10T09:50:00.000Z", "LIVE"], // join window opens (−10 min)
    ["2026-12-10T10:30:00.000Z", "LIVE"],
    ["2026-12-10T11:00:00.000Z", "LIVE"], // ends_at is inclusive
    ["2026-12-10T11:00:01.000Z", "ENDED"],
  ])("at %s → %s", (now, state) => {
    expect(computeState(cls(), at(now))).toBe(state);
  });

  it("CANCELLED wins over time", () => {
    expect(computeState(cls({ status: "CANCELLED" }), at("2026-12-10T10:30:00.000Z"))).toBe("CANCELLED");
  });

  it("joinable exactly inside the window and never when cancelled", () => {
    expect(joinOpensAt(cls().startsAt).toISOString()).toBe("2026-12-10T09:50:00.000Z");
    expect(isJoinable(cls(), at("2026-12-10T09:49:00.000Z"))).toBe(false);
    expect(isJoinable(cls(), at("2026-12-10T09:50:00.000Z"))).toBe(true);
    expect(isJoinable(cls({ status: "CANCELLED" }), at("2026-12-10T10:00:00.000Z"))).toBe(false);
  });
});

describe("join attendance", () => {
  const start = at("2026-12-10T10:00:00.000Z");
  it("PRESENT up to starts_at + 10 min, LATE after", () => {
    expect(attendanceStatusForJoin(start, at("2026-12-10T09:52:00.000Z"))).toBe("PRESENT");
    expect(attendanceStatusForJoin(start, at("2026-12-10T10:10:00.000Z"))).toBe("PRESENT");
    expect(attendanceStatusForJoin(start, at("2026-12-10T10:10:01.000Z"))).toBe("LATE");
  });

  it("row status: record, else ABSENT after the end, else PENDING", () => {
    expect(displayAttendanceStatus({ status: "LATE" }, "LIVE")).toBe("LATE");
    expect(displayAttendanceStatus(null, "ENDED")).toBe("ABSENT");
    expect(displayAttendanceStatus(undefined, "LIVE")).toBe("PENDING");
    expect(displayAttendanceStatus(null, "SCHEDULED")).toBe("PENDING");
  });
});

describe("conflict detection", () => {
  const existing = (o: Partial<Parameters<typeof isConflicting>[1]> = {}) => ({
    id: 1,
    classId: 5,
    sectionId: null,
    teacherId: 9,
    startsAt: at("2026-12-10T10:00:00.000Z"),
    endsAt: at("2026-12-10T11:00:00.000Z"),
    status: "SCHEDULED" as const,
    ...o,
  });

  it("half-open overlap - back-to-back classes do not clash", () => {
    expect(overlaps(at("2026-12-10T11:00:00Z"), at("2026-12-10T12:00:00Z"), at("2026-12-10T10:00:00Z"), at("2026-12-10T11:00:00Z"))).toBe(false);
    expect(overlaps(at("2026-12-10T10:59:00Z"), at("2026-12-10T12:00:00Z"), at("2026-12-10T10:00:00Z"), at("2026-12-10T11:00:00Z"))).toBe(true);
  });

  it("same teacher in another class conflicts; other teacher in other class does not", () => {
    expect(isConflicting({ classId: 6, sectionId: null, teacherId: 9 }, existing())).toBe(true);
    expect(isConflicting({ classId: 6, sectionId: null, teacherId: 10 }, existing())).toBe(false);
    expect(isConflicting({ classId: 6, sectionId: null, teacherId: null }, existing({ teacherId: null }))).toBe(false);
  });

  it("same class conflicts unless both name different sections", () => {
    expect(isConflicting({ classId: 5, sectionId: null, teacherId: 10 }, existing())).toBe(true);
    expect(isConflicting({ classId: 5, sectionId: 1, teacherId: 10 }, existing({ sectionId: 2 }))).toBe(false);
    expect(isConflicting({ classId: 5, sectionId: 1, teacherId: 10 }, existing({ sectionId: 1 }))).toBe(true);
  });

  it("ignores cancelled classes and the classes being edited", () => {
    expect(isConflicting({ classId: 5, sectionId: null, teacherId: 9 }, existing({ status: "CANCELLED" }))).toBe(false);
    expect(isConflicting({ classId: 5, sectionId: null, teacherId: 9, excludeIds: [1] }, existing())).toBe(false);
  });

  it("pairs every overlapping candidate with the clashing class", () => {
    const candidates = [
      { startsAt: at("2026-12-10T10:30:00Z"), endsAt: at("2026-12-10T11:30:00Z") },
      { startsAt: at("2026-12-11T10:30:00Z"), endsAt: at("2026-12-11T11:30:00Z") },
    ];
    const pairs = findConflicts({ classId: 5, sectionId: null, teacherId: null }, candidates, [existing(), existing({ id: 2, classId: 7, teacherId: 3 })]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].existing.id).toBe(1);
    expect(pairs[0].candidate).toBe(candidates[0]);
  });
});

describe("meeting url validation", () => {
  it("requires an absolute http(s) URL", () => {
    expect(meetingUrlError("OTHER", "meet.google.com/abc")).not.toBeNull();
    expect(meetingUrlError("OTHER", "javascript:alert(1)")).not.toBeNull();
    expect(meetingUrlError("OTHER", "https://teams.microsoft.com/l/x")).toBeNull();
  });

  it("checks the platform host", () => {
    expect(meetingUrlError("GOOGLE_MEET", "https://meet.google.com/abc-defg-hij")).toBeNull();
    expect(meetingUrlError("GOOGLE_MEET", "https://evil.com/meet.google.com")?.bn).toContain("meet.google.com");
    expect(meetingUrlError("ZOOM", "https://us02web.zoom.us/j/123")).toBeNull();
    expect(meetingUrlError("ZOOM", "https://zoom.us/j/123")).toBeNull();
    expect(meetingUrlError("ZOOM", "https://notzoom.us/j/123")).not.toBeNull();
  });
});

describe("percent", () => {
  it("one decimal, null when nothing to average", () => {
    expect(percent(2, 3)).toBe(66.7);
    expect(percent(0, 0)).toBeNull();
  });
});
