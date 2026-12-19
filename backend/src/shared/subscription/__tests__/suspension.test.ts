import { describe, expect, it } from "vitest";
import { parseSuspendInput, publicInstitutionContact } from "../suspension";
import {
  dueReminderStage,
  expiryReminderMessage,
} from "../../../modules/super-admin/subscription-expiry-reminder.job";

describe("parseSuspendInput", () => {
  it("accepts a known reason and trims the note", () => {
    expect(parseSuspendInput({ reason: "payment_due", note: "  বকেয়া  " })).toEqual({ reason: "PAYMENT_DUE", note: "বকেয়া" });
  });
  it("falls back to OTHER for an old client that sends nothing", () => {
    expect(parseSuspendInput(undefined)).toEqual({ reason: "OTHER", note: null });
  });
  it("rejects an unknown reason and an over-long note", () => {
    expect(() => parseSuspendInput({ reason: "NOPE" })).toThrow();
    expect(() => parseSuspendInput({ reason: "OTHER", note: "x".repeat(501) })).toThrow();
  });
});

describe("publicInstitutionContact", () => {
  it("never exposes the private phone/email columns", () => {
    const out = publicInstitutionContact({
      name: "Jamia",
      address: "Dhaka",
      reportLogo: "https://x/logo.png",
      brandingPhones: ["01700000000", ""],
      brandingEmails: [],
      ...({ phone: "01999999999", email: "owner@x.com" } as object),
    });
    expect(out).toEqual({ name: "Jamia", address: "Dhaka", logo_url: "https://x/logo.png", phones: ["01700000000"], emails: [] });
  });
});

describe("dueReminderStage", () => {
  const end = new Date("2026-12-20T00:00:00Z");
  const other = new Date("2025-12-20T00:00:00Z");
  const base = { endDate: end, sentForEndDate: null, sentStage: null };

  // Stages: 30 / 7 / 3 / 1 days before the end date (EXPIRY_REMINDER_STAGES).
  it("sends the nearest stage: 30, 7, 3, then 1 on the last day", () => {
    expect(dueReminderStage({ ...base, daysLeft: 30 })).toBe(30);
    expect(dueReminderStage({ ...base, daysLeft: 8 })).toBe(30);
    expect(dueReminderStage({ ...base, daysLeft: 7 })).toBe(7);
    expect(dueReminderStage({ ...base, daysLeft: 5 })).toBe(7);
    expect(dueReminderStage({ ...base, daysLeft: 3 })).toBe(3);
    expect(dueReminderStage({ ...base, daysLeft: 2 })).toBe(3);
    expect(dueReminderStage({ ...base, daysLeft: 1 })).toBe(1);
    expect(dueReminderStage({ ...base, daysLeft: 0 })).toBe(1);
  });
  it("sends nothing outside the window", () => {
    expect(dueReminderStage({ ...base, daysLeft: 31 })).toBeNull();
    expect(dueReminderStage({ ...base, daysLeft: -1 })).toBeNull();
    expect(dueReminderStage({ ...base, daysLeft: null })).toBeNull();
  });
  it("never repeats a stage for the same end date", () => {
    expect(dueReminderStage({ endDate: end, sentForEndDate: end, sentStage: 7, daysLeft: 6 })).toBeNull();
    expect(dueReminderStage({ endDate: end, sentForEndDate: end, sentStage: 7, daysLeft: 3 })).toBe(3);
    expect(dueReminderStage({ endDate: end, sentForEndDate: end, sentStage: 3, daysLeft: 2 })).toBeNull();
    expect(dueReminderStage({ endDate: end, sentForEndDate: end, sentStage: 3, daysLeft: 1 })).toBe(1);
    expect(dueReminderStage({ endDate: end, sentForEndDate: end, sentStage: 1, daysLeft: 0 })).toBeNull();
  });
  it("re-arms after a renewal moves the end date", () => {
    expect(dueReminderStage({ endDate: end, sentForEndDate: other, sentStage: 3, daysLeft: 6 })).toBe(7);
  });
});

describe("expiryReminderMessage", () => {
  it("writes Bangla digits and the support contact", () => {
    const msg = expiryReminderMessage({
      institutionName: "জামিয়া", daysLeft: 3, endDate: new Date("2026-12-18T00:00:00Z"),
      supportPhone: "01700-000000", companyName: "Hikmah IT", lang: "bn",
    });
    expect(msg).toContain("আর ৩ দিন বাকি (১৮/১২/২০২৬ পর্যন্ত)");
    expect(msg).toContain("০১৭০০-০০০০০০");
  });
});
