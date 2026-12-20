import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));

import { computeLeadAnalytics, csvCell, leadsCsvFilename, leadsToCsv, mondayOf, resolveAnalyticsRange, type AnalyticsLead } from "../lead.analytics";
import type { LeadJson } from "../lead.service";

describe("CSV", () => {
  it("escapes quotes, commas and newlines", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12)).toBe("12");
  });
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+88017")).toBe("'+88017");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });
  it("writes BOM, Bangla headers and Dhaka times", () => {
    const csv = leadsToCsv([{ id: 1, name: "A, B", phone: "01712345678", status: "NEW", source: "WEBSITE", hot: true, createdAt: "2026-12-19T20:30:00.000Z" } as unknown as LeadJson]);
    expect(csv.startsWith("\uFEFFআইডি,নাম,মোবাইল")).toBe(true);
    const row = csv.split("\r\n")[1];
    expect(row).toContain('1,"A, B",01712345678');
    expect(row).toContain("নতুন");
    expect(row).toContain("2026-12-20 02:30");
  });
  it("names the file by the Dhaka date", () => {
    expect(leadsCsvFilename(new Date("2026-12-19T19:00:00Z"))).toBe("leads-2026-12-20.csv");
  });
});

describe("analytics", () => {
  it("resolves Dhaka-day ranges and defaults to 90 days", () => {
    const range = resolveAnalyticsRange("2026-12-01", "2026-12-07");
    expect(range.gte.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    expect(range.lt.toISOString()).toBe("2026-12-07T18:00:00.000Z");
    const def = resolveAnalyticsRange(undefined, undefined, new Date("2026-12-20T05:00:00Z"));
    expect(def).toMatchObject({ from: "2026-09-22", to: "2026-12-20" });
    expect(() => resolveAnalyticsRange("2026-12-08", "2026-12-07")).toThrow();
  });

  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(mondayOf("2026-12-14")).toBe("2026-12-14");
  });

  it("aggregates funnel, sources, speed, assignees and trend", () => {
    const created = new Date("2026-12-15T04:00:00Z");
    const base = { utmSource: null, utmCampaign: null, fbclid: null, lostReason: null, firstContactedAt: null, convertedAt: null, createdAt: created, assignedToId: null, assignedTo: null, source: "WEBSITE" };
    const leads: AnalyticsLead[] = [
      { ...base, id: 1, status: "NEW", utmSource: "Facebook", utmCampaign: "winter" },
      { ...base, id: 2, status: "CONVERTED", fbclid: "x", firstContactedAt: new Date(created.getTime() + 3 * 60000), convertedAt: new Date(created.getTime() + 2 * 86400000), assignedToId: 3, assignedTo: { id: 3, name: "Karim" } },
      { ...base, id: 3, status: "LOST", lostReason: "PRICE", source: "PHONE", firstContactedAt: new Date(created.getTime() + 60 * 60000) },
      { ...base, id: 4, status: "CONTACTED", firstContactedAt: new Date(created.getTime() + 10 * 60000) },
    ];
    const result = computeLeadAnalytics(leads, new Set([4]), { from: "2026-12-14", to: "2026-12-20" });
    expect(result.funnel).toEqual({ total: 4, contacted: 3, demo: 2, converted: 1, lost: 1 });
    const facebook = result.bySource.find((s) => s.key === "facebook")!;
    expect(facebook).toMatchObject({ leads: 2, converted: 1, conversionRate: 0.5 });
    expect(result.bySource.find((s) => s.key === "phone")).toMatchObject({ leads: 1, contacted: 1 });
    expect(result.byCampaign.find((c) => c.key === "winter")).toMatchObject({ source: "facebook", leads: 1 });
    expect(result.lostReasons).toEqual([{ reason: "PRICE", count: 1 }]);
    expect(result.speed).toEqual({ avgFirstResponseMinutes: 24.3, medianFirstResponseMinutes: 10, within5Min: 0.3333, avgDaysToConvert: 2 });
    expect(result.byAssignee[0]).toEqual({ id: null, name: null, leads: 3, contacted: 2, converted: 0 });
    expect(result.byAssignee[1]).toEqual({ id: 3, name: "Karim", leads: 1, contacted: 1, converted: 1 });
    expect(result.trend).toEqual([{ weekStart: "2026-12-14", leads: 4, converted: 1 }]);
  });

  it("returns empty-safe speed numbers", () => {
    const result = computeLeadAnalytics([], new Set(), { from: "2026-12-01", to: "2026-12-20" });
    expect(result.speed).toEqual({ avgFirstResponseMinutes: null, medianFirstResponseMinutes: null, within5Min: 0, avgDaysToConvert: null });
    expect(result.trend.map((w) => w.weekStart)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
  });
});
