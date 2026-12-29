import { afterEach, describe, expect, it, vi } from "vitest";

const table = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn() }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: { platformSmsLimit: table } }));

import { analyzeSmsContent, DEFAULT_SMS_LIMITS, getSmsLimits, setSmsLimits } from "../../../shared/utils/sms-segment.util";
import { smsLimitsService } from "../sms-limits.service";

const custom = { unicodeSingle: 60, unicodeMulti: 50, gsmSingle: 140, gsmMulti: 130 };

afterEach(() => {
  setSmsLimits(DEFAULT_SMS_LIMITS);
  vi.resetAllMocks();
});

describe("sms limits", () => {
  it("a saved limit changes how many SMS a text costs", async () => {
    const text = "ক".repeat(70);
    expect(analyzeSmsContent(text).segmentCount).toBe(1);
    await smsLimitsService.save(custom);
    expect(analyzeSmsContent(text).segmentCount).toBe(2);
    expect(analyzeSmsContent("a".repeat(141)).segmentCount).toBe(2);
  });

  it("loads the saved row, and the standard limits when there is none", async () => {
    table.findUnique.mockResolvedValueOnce({ id: 1, ...custom });
    await smsLimitsService.refresh();
    expect(getSmsLimits()).toEqual(custom);
    table.findUnique.mockResolvedValueOnce(null);
    await smsLimitsService.refresh();
    expect(getSmsLimits()).toEqual(DEFAULT_SMS_LIMITS);
  });

  it("keeps the current limits when the database fails", async () => {
    setSmsLimits(custom);
    table.findUnique.mockRejectedValueOnce(new Error("down"));
    await smsLimitsService.refresh();
    expect(getSmsLimits()).toEqual(custom);
  });

  it.each([
    { ...custom, unicodeSingle: 0 },
    { ...custom, unicodeMulti: 61 },
    { ...custom, gsmSingle: "" },
    {},
  ])("refuses bad input %#", async (input) => {
    await expect(smsLimitsService.save(input)).rejects.toThrow();
    expect(table.upsert).not.toHaveBeenCalled();
  });
});
