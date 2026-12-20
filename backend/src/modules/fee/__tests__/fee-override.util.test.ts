import { describe, expect, it } from "vitest";
import { pickMostSpecificStructures, planInvoiceSync } from "../fee-override.util";

const row = (
  id: number,
  classId: number | null,
  feeType: string,
  opts: { examId?: number | null; isActive?: boolean; name?: string; divisionId?: number | null } = {},
) => ({
  id,
  classId,
  divisionId: opts.divisionId ?? null,
  feeType,
  name: opts.name ?? feeType,
  examId: opts.examId ?? null,
  isActive: opts.isActive ?? true,
});

describe("pickMostSpecificStructures (সাধারণ বনাম নির্দিষ্ট শ্রেণির ফি)", () => {
  it("বিভাগ fee replaces the general fee, class fee replaces both", () => {
    const general = row(1, null, "ভর্তি ফি");
    const division = row(2, null, "ভর্তি ফি", { divisionId: 3 });
    const own = row(3, 7, "ভর্তি ফি");
    expect(pickMostSpecificStructures([general, division]).map((r) => r.id)).toEqual([2]);
    const out = pickMostSpecificStructures([general, division, own]);
    expect(out.map((r) => r.id)).toEqual([3]);
    expect(out[0].siblingIds.sort()).toEqual([1, 2]);
  });

  it("a switched-off বিভাগ fee falls back to the general fee", () => {
    const out = pickMostSpecificStructures([
      row(1, null, "ভর্তি ফি"),
      row(2, null, "ভর্তি ফি", { divisionId: 3, isActive: false }),
    ]);
    expect(out.map((r) => r.id)).toEqual([1]);
  });

  it("class-specific fee replaces the general fee of the same fee", () => {
    const out = pickMostSpecificStructures([row(1, null, "ভর্তি ফি"), row(2, 7, "ভর্তি ফি")]);
    expect(out.map((r) => r.id)).toEqual([2]);
    expect(out[0].siblingIds).toEqual([1]);
  });

  it("keeps the general fee when the class has no own fee of that type", () => {
    const out = pickMostSpecificStructures([row(1, null, "ভর্তি ফি"), row(2, 7, "মাসিক বেতন")]);
    expect(out.map((r) => r.id).sort()).toEqual([1, 2]);
    expect(out.every((r) => r.siblingIds.length === 0)).toBe(true);
  });

  it("a switched-off class fee falls back to the general fee, still counted as sibling", () => {
    const out = pickMostSpecificStructures([row(1, null, "ভর্তি ফি"), row(2, 7, "ভর্তি ফি", { isActive: false })]);
    expect(out.map((r) => r.id)).toEqual([1]);
    expect(out[0].siblingIds).toEqual([2]);
  });

  it("same ফি ধরণ but different names stay separate fees", () => {
    const out = pickMostSpecificStructures([
      row(1, null, "অন্যান্য", { name: "লাইব্রেরি ফি" }),
      row(2, 7, "অন্যান্য", { name: "কম্পিউটার ফি" }),
    ]);
    expect(out.map((r) => r.id).sort()).toEqual([1, 2]);
  });

  it("exam fees only replace the same exam's general fee", () => {
    const out = pickMostSpecificStructures([
      row(1, null, "পরীক্ষার ফি", { examId: 10 }),
      row(2, 7, "পরীক্ষার ফি", { examId: 10 }),
      row(3, null, "পরীক্ষার ফি", { examId: 11 }),
    ]);
    expect(out.map((r) => r.id).sort()).toEqual([2, 3]);
  });
});

describe("planInvoiceSync (মাঝ-সেশনে পরিবর্তন)", () => {
  const inv = (id: number, studentId: number, feeStructureId: number, month: string | null = null, waivedAmount = 0) => ({
    id,
    studentId,
    feeStructureId,
    month,
    waivedAmount,
  });

  it("re-prices and re-points unpaid invoices to the target", () => {
    const plan = planInvoiceSync([inv(1, 100, 9)], { id: 5, name: "ভর্তি ফি", amount: 1500 });
    expect(plan.deleteIds).toEqual([]);
    expect(plan.updates).toEqual([
      { id: 1, data: { feeStructureId: 5, title: "ভর্তি ফি", amount: 1500, waivedAmount: 0 } },
    ]);
  });

  it("keeps the target's own invoice and removes the duplicate for the same slot", () => {
    const plan = planInvoiceSync([inv(1, 100, 9, "2026-03"), inv(2, 100, 5, "2026-03")], {
      id: 5,
      name: "বেতন",
      amount: 800,
    });
    expect(plan.deleteIds).toEqual([1]);
    expect(plan.updates.map((u) => u.id)).toEqual([2]);
  });

  it("caps a standing discount at the new amount", () => {
    const plan = planInvoiceSync([inv(1, 100, 5, null, 700)], { id: 5, name: "ফি", amount: 500 });
    expect(plan.updates[0].data.waivedAmount).toBe(500);
  });

  it("removes the invoices when no fee applies any more (প্রযোজ্য নয়)", () => {
    expect(planInvoiceSync([inv(1, 100, 5), inv(2, 101, 5)], { id: 5, name: "ফি", amount: 0 }).deleteIds).toEqual([1, 2]);
    expect(planInvoiceSync([inv(1, 100, 5)], null).deleteIds).toEqual([1]);
  });
});
