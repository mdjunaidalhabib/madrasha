import { describe, expect, it } from "vitest";
import {
  accruedPeriods,
  addMonths,
  amountInWordsBn,
  buildStatement,
  dhakaMonth,
  dhakaToday,
  isAccruedPeriod,
  isValidMonth,
  monthFromIndex,
  monthIndex,
  monthLabel,
  nextSerial,
  openPledgeOf,
  periodLabel,
  periodsCoveredByPayment,
  planPledgeChange,
  planStatusClose,
  pledgePeriods,
  PledgeLike,
} from "../donor-member.rules";

const monthly = (amount: number, startMonth: string, endMonth: string | null = null): PledgeLike => ({
  amount,
  frequency: "MONTHLY",
  startMonth,
  endMonth,
});

describe("months", () => {
  it("round-trips month indexes across year boundaries", () => {
    expect(monthFromIndex(monthIndex("2026-12"))).toBe("2026-12");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-03", 12)).toBe("2027-03");
  });

  it("validates YYYY-MM", () => {
    expect(isValidMonth("2026-01")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("2026-1")).toBe(false);
    expect(isValidMonth(202601)).toBe(false);
  });

  it("uses the Asia/Dhaka calendar day", () => {
    // 31 Dec 2026 19:00 UTC = 1 Jan 2027 01:00 in Dhaka.
    const now = new Date("2026-12-31T19:00:00.000Z");
    expect(dhakaToday(now)).toBe("2027-01-01");
    expect(dhakaMonth(now)).toBe("2027-01");
    expect(dhakaMonth(new Date("2026-12-31T17:59:00.000Z"))).toBe("2026-12");
  });
});

describe("labels", () => {
  it("labels months and periods in Bangla and English", () => {
    expect(monthLabel("2026-01")).toBe("জানুয়ারি ২০২৬");
    expect(monthLabel("2026-01", "en")).toBe("January 2026");
    expect(periodLabel("2026-01", "QUARTERLY")).toBe("জানুয়ারি–মার্চ ২০২৬");
    expect(periodLabel("2026-11", "QUARTERLY", "en")).toBe("November 2026–January 2027");
    expect(periodLabel("2026-01", "YEARLY")).toBe("২০২৬");
    expect(periodLabel("2026-07", "YEARLY", "en")).toBe("July 2026–June 2027");
    expect(periodLabel("2026-05", "ONE_TIME")).toBe("এককালীন (মে ২০২৬)");
  });

  it("writes amounts in Bangla words", () => {
    expect(amountInWordsBn(0)).toBe("শূন্য টাকা মাত্র");
    expect(amountInWordsBn(500)).toBe("পাঁচ শত টাকা মাত্র");
    expect(amountInWordsBn(1250)).toBe("এক হাজার দুই শত পঞ্চাশ টাকা মাত্র");
    expect(amountInWordsBn(150000)).toBe("এক লক্ষ পঞ্চাশ হাজার টাকা মাত্র");
    expect(amountInWordsBn(10.5)).toBe("দশ টাকা পঞ্চাশ পয়সা মাত্র");
  });
});

describe("period generation", () => {
  it("MONTHLY accrues every month up to the current month", () => {
    expect(pledgePeriods(monthly(100, "2026-10"), "2026-12").map((p) => p.periodStart)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });

  it("QUARTERLY accrues every 3 months and YEARLY every 12", () => {
    const q: PledgeLike = { amount: 300, frequency: "QUARTERLY", startMonth: "2026-01", endMonth: null };
    expect(pledgePeriods(q, "2026-12").map((p) => p.periodStart)).toEqual(["2026-01", "2026-04", "2026-07", "2026-10"]);
    const y: PledgeLike = { amount: 1200, frequency: "YEARLY", startMonth: "2025-03", endMonth: null };
    expect(pledgePeriods(y, "2027-02").map((p) => p.periodStart)).toEqual(["2025-03", "2026-03"]);
  });

  it("ONE_TIME is one period, due once its month arrives", () => {
    const once: PledgeLike = { amount: 5000, frequency: "ONE_TIME", startMonth: "2026-06", endMonth: null };
    expect(pledgePeriods(once, "2026-05")).toEqual([]);
    expect(pledgePeriods(once, "2030-01").map((p) => p.periodStart)).toEqual(["2026-06"]);
  });

  it("stops at endMonth inclusive and never before startMonth", () => {
    expect(pledgePeriods(monthly(100, "2026-01", "2026-03"), "2026-12")).toHaveLength(3);
    expect(pledgePeriods(monthly(100, "2027-01"), "2026-12")).toEqual([]);
  });

  it("skips zero-amount pledges", () => {
    expect(pledgePeriods(monthly(0, "2026-01"), "2026-12")).toEqual([]);
  });

  it("merges pledge history oldest first", () => {
    const periods = accruedPeriods([monthly(200, "2026-04"), monthly(100, "2026-01", "2026-03")], "2026-05");
    expect(periods.map((p) => [p.periodStart, p.amountCents])).toEqual([
      ["2026-01", 10000],
      ["2026-02", 10000],
      ["2026-03", 10000],
      ["2026-04", 20000],
      ["2026-05", 20000],
    ]);
  });

  it("knows which months are accrued (waivable)", () => {
    const q: PledgeLike = { amount: 300, frequency: "QUARTERLY", startMonth: "2026-01", endMonth: null };
    expect(isAccruedPeriod([q], "2026-04", "2026-12")).toBe(true);
    expect(isAccruedPeriod([q], "2026-05", "2026-12")).toBe(false);
    expect(isAccruedPeriod([q], "2027-01", "2026-12")).toBe(false);
  });
});

describe("buildStatement (FIFO allocation)", () => {
  const base = { waivedPeriods: [] as string[], currentMonth: "2026-06" };

  it("allocates payments oldest first and reports the due", () => {
    const s = buildStatement({ ...base, pledges: [monthly(100, "2026-01")], totalPaid: 250 });
    expect(s.periods.map((p) => [p.periodStart, p.paid, p.status])).toEqual([
      ["2026-01", 100, "PAID"],
      ["2026-02", 100, "PAID"],
      ["2026-03", 50, "PARTIAL"],
      ["2026-04", 0, "DUE"],
      ["2026-05", 0, "DUE"],
      ["2026-06", 0, "DUE"],
    ]);
    expect(s.totals).toEqual({ pledged: 600, paid: 250, waived: 0, totalDue: 350, advanceBalance: 0, legacyPaid: 0 });
    expect(s.dueCount).toBe(4);
  });

  it("excludes waived periods from dues and from allocation", () => {
    const s = buildStatement({ ...base, pledges: [monthly(100, "2026-01")], waivedPeriods: ["2026-01", "2026-02"], totalPaid: 100 });
    expect(s.periods.slice(0, 3).map((p) => p.status)).toEqual(["WAIVED", "WAIVED", "PAID"]);
    expect(s.totals.waived).toBe(200);
    expect(s.totals.totalDue).toBe(300);
  });

  it("turns overpayment into an advance shown on future periods", () => {
    const s = buildStatement({ ...base, pledges: [monthly(100, "2026-05")], totalPaid: 450 });
    expect(s.totals.totalDue).toBe(0);
    expect(s.totals.advanceBalance).toBe(250);
    const advance = s.periods.filter((p) => p.status === "ADVANCE");
    expect(advance.map((p) => [p.periodStart, p.paid])).toEqual([
      ["2026-07", 100],
      ["2026-08", 100],
      ["2026-09", 50],
    ]);
  });

  it("keeps the advance balance when there is no open pledge", () => {
    const s = buildStatement({ ...base, pledges: [monthly(100, "2026-01", "2026-02")], totalPaid: 300 });
    expect(s.totals.advanceBalance).toBe(100);
    expect(s.periods.some((p) => p.status === "ADVANCE")).toBe(false);
  });

  it("covers a not-yet-started pledge with advance", () => {
    const s = buildStatement({ ...base, pledges: [monthly(100, "2026-08")], totalPaid: 100 });
    expect(s.totals.totalDue).toBe(0);
    expect(s.periods).toEqual([expect.objectContaining({ periodStart: "2026-08", status: "ADVANCE", paid: 100 })]);
  });

  it("never reports a negative due and handles paisa exactly", () => {
    const s = buildStatement({ ...base, pledges: [monthly(33.33, "2026-04")], totalPaid: 99.99 });
    expect(s.totals.totalDue).toBe(0);
    expect(s.totals.advanceBalance).toBe(0);
    expect(s.periods.every((p) => p.status === "PAID")).toBe(true);
  });

  it("lists which periods a payment covered", () => {
    const pledges = [monthly(100, "2026-01")];
    const before = buildStatement({ ...base, pledges, totalPaid: 150 });
    const after = buildStatement({ ...base, pledges, totalPaid: 350 });
    expect(periodsCoveredByPayment(before, after)).toEqual(["2026-02", "2026-03", "2026-04"]);
    const overpaid = buildStatement({ ...base, pledges, totalPaid: 750 });
    // 750 = Jan–Jun (600) + 150 advance → Jul full, Aug half.
    expect(periodsCoveredByPayment(after, overpaid)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
  });
});

describe("pledge change", () => {
  const open = { id: 7, amount: 100, frequency: "MONTHLY" as const, startMonth: "2026-01", endMonth: null };

  it("closes the open pledge the month before the new one starts", () => {
    expect(planPledgeChange([open], "2026-06")).toEqual({ kind: "close_and_insert", closeId: 7, endMonth: "2026-05" });
    expect(planPledgeChange([open], "2027-01")).toEqual({ kind: "close_and_insert", closeId: 7, endMonth: "2026-12" });
  });

  it("replaces the open pledge when the new one starts on/before it", () => {
    expect(planPledgeChange([open], "2026-01")).toEqual({ kind: "replace", replaceId: 7 });
    expect(planPledgeChange([open], "2025-11")).toEqual({ kind: "replace", replaceId: 7 });
  });

  it("just inserts when nothing is open", () => {
    expect(planPledgeChange([{ ...open, endMonth: "2026-03" }], "2026-06")).toEqual({ kind: "insert" });
    expect(planPledgeChange([], "2026-06")).toEqual({ kind: "insert" });
  });

  it("finds the open pledge", () => {
    expect(openPledgeOf([{ ...open, endMonth: "2026-03" }, { ...open, id: 9, startMonth: "2026-04" }])?.id).toBe(9);
    expect(openPledgeOf([{ ...open, endMonth: "2026-03" }])).toBeNull();
  });
});

describe("status change", () => {
  const open = { id: 3, amount: 100, frequency: "MONTHLY" as const, startMonth: "2026-01", endMonth: null };

  it("closes the open pledge at the current month when leaving ACTIVE", () => {
    expect(planStatusClose([open], "ACTIVE", "DECEASED", "2026-06")).toEqual({ closeId: 3, endMonth: "2026-06" });
    expect(planStatusClose([open], "ACTIVE", "INACTIVE", "2026-06")).toEqual({ closeId: 3, endMonth: "2026-06" });
  });

  it("does nothing for ACTIVE, unchanged status or no open pledge", () => {
    expect(planStatusClose([open], "INACTIVE", "ACTIVE", "2026-06")).toBeNull();
    expect(planStatusClose([open], "CANCELLED", "CANCELLED", "2026-06")).toBeNull();
    expect(planStatusClose([{ ...open, endMonth: "2026-02" }], "ACTIVE", "CANCELLED", "2026-06")).toBeNull();
  });

  it("a future pledge ends before it starts (never accrues)", () => {
    const res = planStatusClose([{ ...open, startMonth: "2026-09" }], "ACTIVE", "CANCELLED", "2026-06");
    expect(res).toEqual({ closeId: 3, endMonth: "2026-08" });
    expect(pledgePeriods({ ...open, startMonth: "2026-09", endMonth: res!.endMonth }, "2030-01")).toEqual([]);
  });
});

describe("serials", () => {
  it("starts at the given number and continues from max", () => {
    expect(nextSerial(null, 101)).toBe(101);
    expect(nextSerial(150, 101)).toBe(151);
    expect(nextSerial(5, 101)).toBe(101);
    expect(nextSerial(0, 1)).toBe(1);
    expect(nextSerial(9, 1)).toBe(10);
  });
});
