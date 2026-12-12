import { describe, expect, it } from "vitest";
import {
  planGroupSeedFor,
  PLAN_GROUP_SEEDS,
  PLAN_SEEDS,
  PLAN_STEP,
  STEP_PLAN_SEEDS,
} from "../plan-defaults";
import { pickPlanForStudents } from "../subscription-pricing";

const all = [...PLAN_SEEDS, ...STEP_PLAN_SEEDS].sort((a, b) => a.studentLimit - b.studentLimit);

describe("50-student plan steps", () => {
  it("covers every 50 students from 50 to 2000 exactly once", () => {
    expect(all.map((p) => p.studentLimit)).toEqual(
      Array.from({ length: 2000 / PLAN_STEP }, (_, i) => (i + 1) * PLAN_STEP),
    );
    expect(new Set(all.map((p) => p.name)).size).toBe(all.length);
  });

  it("prices each step linearly between its two tiers, rounded to 100", () => {
    const step = (limit: number) => STEP_PLAN_SEEDS.find((p) => p.studentLimit === limit)!;
    // Basic 100 (6000/3000) -> Standard 200 (9000/4000)
    expect(step(150)).toMatchObject({ price: 7500, renewalPrice: 3500, tierName: "Standard" });
    // Pro 500 (14000/5500) -> Large 700 (17000/7000)
    expect(step(600)).toMatchObject({ price: 15500, renewalPrice: 6300, tierName: "Large" });
    expect(step(150).nameBn).toBe("স্ট্যান্ডার্ড ১৫০");
  });

  it("never makes a step cheaper than a smaller one, nor renewal above first-year", () => {
    for (let i = 1; i < all.length; i++) {
      expect(all[i].price).toBeGreaterThanOrEqual(all[i - 1].price);
      expect(all[i].renewalPrice).toBeLessThanOrEqual(all[i].price);
    }
  });

  it("copies the rates of the tier above each step", () => {
    for (const step of STEP_PLAN_SEEDS) {
      const tier = PLAN_SEEDS.find((p) => p.name === step.tierName)!;
      expect(tier.studentLimit).toBeGreaterThan(step.studentLimit);
      expect(step.extraStudentPriceFirst).toBe(tier.extraStudentPriceFirst);
      expect(step.isFeatured).toBe(0);
    }
  });

  it("groups plans by 500 students, 10 plans per group", () => {
    expect(PLAN_GROUP_SEEDS.map((g) => g.name)).toEqual(["1-500", "501-1000", "1001-1500", "1501-2000"]);
    expect([50, 500, 550, 1000, 1050, 1500, 1550, 2000].map((l) => planGroupSeedFor(l).name)).toEqual([
      "1-500", "1-500", "501-1000", "501-1000", "1001-1500", "1001-1500", "1501-2000", "1501-2000",
    ]);
    for (const group of PLAN_GROUP_SEEDS)
      expect(all.filter((p) => planGroupSeedFor(p.studentLimit) === group)).toHaveLength(10);
  });

  it("auto-picks the nearest 50-step plan for a student count", () => {
    expect(pickPlanForStudents(all, 120)).toMatchObject({ studentLimit: 150 });
    expect(pickPlanForStudents(all, 1001)).toMatchObject({ studentLimit: 1050 });
  });
});
