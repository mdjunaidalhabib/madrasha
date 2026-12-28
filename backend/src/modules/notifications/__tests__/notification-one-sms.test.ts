import { describe, expect, it } from "vitest";
import { analyzeSmsContent, firstOneSmsText } from "../../../shared/utils/sms-segment.util";
import { DEFAULT_NOTIFICATION_TEMPLATES, effectiveTemplate, NOTIFICATION_EVENTS } from "../notification.constants";
import { renderTemplate } from "../notification.utils";

// Deliberately long, realistic values.
const vars = {
  name: "মোহাম্মদ আব্দুল্লাহ আল মামুন",
  class: "হিফজুল কুরআন",
  exam: "দ্বিতীয় সাময়িক পরীক্ষা ২০২৬",
  roll: 125,
  amount: 12500,
  due: 10500,
  month: "2026-12",
  time: "08:15 AM",
  date: "29/12/2026",
  from: "20/12/2026",
  days: 12,
  status: "দেরিতে উপস্থিত",
};

describe("auto SMS defaults cost one SMS", () => {
  it.each([...NOTIFICATION_EVENTS])("%s", (key) => {
    const text = renderTemplate(DEFAULT_NOTIFICATION_TEMPLATES[key], vars);
    expect(text).not.toMatch(/[{}]/);
    expect(analyzeSmsContent(text), `${text} (${text.length})`).toMatchObject({ segmentCount: 1 });
  });
});

describe("effectiveTemplate", () => {
  it("replaces an old stored default, keeps the madrasa's own text", () => {
    const old = "{name}-এর পক্ষ থেকে {amount} টাকা ফি জমা নেওয়া হয়েছে। বকেয়া: {due} টাকা। ধন্যবাদ।";
    expect(effectiveTemplate("FEE_PAYMENT", old)).toBe(DEFAULT_NOTIFICATION_TEMPLATES.FEE_PAYMENT);
    expect(effectiveTemplate("FEE_PAYMENT", null)).toBe(DEFAULT_NOTIFICATION_TEMPLATES.FEE_PAYMENT);
    expect(effectiveTemplate("FEE_PAYMENT", `${old} নিজের লেখা`)).toBe(`${old} নিজের লেখা`);
  });
});

describe("firstOneSmsText", () => {
  it("prefers the most detailed text that is one SMS, else the shortest", () => {
    expect(firstOneSmsText("ক".repeat(71), "ক".repeat(70), "ক")).toBe("ক".repeat(70));
    expect(firstOneSmsText("ক".repeat(90), "ক".repeat(80))).toBe("ক".repeat(80));
  });
});
