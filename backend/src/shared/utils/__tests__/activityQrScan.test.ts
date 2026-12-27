import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  student: { findMany: vi.fn() },
  teacher: { findMany: vi.fn() },
  staff: { findMany: vi.fn() },
}));
vi.mock("../../database/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../config/env", () => ({ env: { attendanceTimezone: "Asia/Dhaka" } }));

import { describeLoggedQrCodes, describeQrScan, isRecordedQrScan } from "../activityQrScan";

beforeEach(() => vi.clearAllMocks());

describe("QR scan activity details", () => {
  it("names the person and outcome", () => {
    const text = describeQrScan({
      result: "late",
      scanned_at: "2026-12-26T03:05:00.000Z",
      person: { type: "STUDENT", name: "আব্দুল্লাহ", class_name: "নাহবেমীর", roll: 4, registration_no: 175 },
    });
    expect(text?.replace(/\u202f/g, " ")).toBe(
      "শিক্ষার্থী: আব্দুল্লাহ\nশ্রেণি: নাহবেমীর, রোল: 4, রেজি. নং: 175\nঅবস্থা: দেরিতে উপস্থিত (9:05 AM)",
    );
  });

  it("only attendance changes count as recorded", () => {
    expect(["present", "late", "checkout"].every(isRecordedQrScan)).toBe(true);
    expect(["already", "invalid", "inactive", "not_enrolled"].some(isRecordedQrScan)).toBe(false);
  });

  it("resolves old raw codes inside the madrasa, leaves unknown ones", async () => {
    prismaMock.teacher.findMany.mockResolvedValue([{ id: 5, nameBn: "করিম", designation: "মুদাররিস", registrationNo: 2 }]);
    const out = await describeLoggedQrCodes(7, ["কোড: MQ1-T5-abcdefghijkl", "কোড: MQ1-T6-abcdefghijkl", null]);
    expect(out).toEqual(["শিক্ষক: করিম\nপদবি: মুদাররিস, রেজি. নং: 2", undefined, undefined]);
    expect(prismaMock.teacher.findMany.mock.calls[0][0].where).toEqual({ madrasaId: 7, id: { in: [5, 6] } });
    expect(prismaMock.student.findMany).not.toHaveBeenCalled();
  });
});
