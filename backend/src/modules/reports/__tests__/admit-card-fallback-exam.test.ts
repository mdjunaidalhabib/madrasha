import { describe, expect, it, vi } from "vitest";

const queryRawUnsafe = vi.hoisted(() => vi.fn());
vi.mock("../../../shared/database/prisma", () => ({ prisma: { $queryRawUnsafe: queryRawUnsafe } }));

import { ReportsRepository } from "../reports.repository";

function setup(exam: { id: number; name: string; year: string } | null) {
  queryRawUnsafe.mockReset();
  queryRawUnsafe.mockImplementation(async (sql: string) => {
    if (sql.includes("SELECT EXISTS")) return [{ exists: false }];
    if (sql.includes("candidate_seat")) return [];
    if (/^\s*SELECT e\.id, e\.name, e\.year\s+FROM exams/.test(sql)) return exam ? [exam] : [];
    return [{ id: 1, student_name: "আব্দুল্লাহ", academic_year: "2026" }];
  });
  return new ReportsRepository();
}

describe("admit cards when no exam candidates are registered", () => {
  it("still carries the selected exam's name and year", async () => {
    const { rows, warning } = await setup({ id: 9, name: "বার্ষিক পরীক্ষা", year: "2026" }).findStudentAdmitCards(7, 9);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ exam_id: 9, exam_name: "বার্ষিক পরীক্ষা", exam_year: "2026", seat_no: null });
    expect(warning).toBeTruthy();
    const examCall = queryRawUnsafe.mock.calls.find(([sql]) => /^\s*SELECT e\.id, e\.name/.test(sql));
    expect(examCall?.slice(1)).toEqual([7, 9]);
  });

  it("has no exam name when the madrasa has no exam at all", async () => {
    const { rows } = await setup(null).findStudentAdmitCards(7);
    expect(rows[0]).toMatchObject({ exam_id: null, exam_name: "—", exam_year: "2026" });
  });
});
