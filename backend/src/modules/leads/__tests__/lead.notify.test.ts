import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, envMock, sms, email } = vi.hoisted(() => {
  const db = {
    platformLeadAlertSetting: { findUnique: vi.fn(), upsert: vi.fn() },
    platformLeadAlertRecipient: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  };
  const envMock = { nodeEnv: "production" };
  const sms = vi.fn();
  const email = vi.fn();
  return { db, envMock, sms, email };
});
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));
vi.mock("../../../shared/notifications/sms.service", () => ({ smsService: { send: (...a: unknown[]) => sms(...a) } }));
vi.mock("../../../shared/notifications/email.service", () => ({ emailService: { send: (...a: unknown[]) => email(...a) } }));
vi.mock("../../super-admin/platform-settings.service", () => ({
  platformSettingsService: { resolveSmsConfig: vi.fn(async () => ({ sms: true })), resolveEmailConfig: vi.fn(async () => ({ smtp: true })) },
}));

import {
  createRecipientSchema, leadAlertEmail, sendNewLeadAlert, sendTestLeadAlert, updateRecipient, updateRecipientSchema,
} from "../lead.notify";

const lead = { institution: "দারুল <উলুম>", name: "করিম", phone: "01712345678", message: "ডেমো চাই" };
const recipients = [
  { id: 1, name: "A", phone: "01711111111", email: "a@x.com", isActive: true },
  { id: 2, name: "B", phone: "01822222222", email: null, isActive: true },
  { id: 3, name: "C", phone: null, email: "c@x.com", isActive: true },
];

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  db.platformLeadAlertRecipient.findMany.mockResolvedValue(recipients);
  sms.mockResolvedValue({ success: true });
  email.mockResolvedValue({ success: true });
});

describe("new lead alert delivery", () => {
  it("does nothing outside production", async () => {
    envMock.nodeEnv = "development";
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: true, channel: "BOTH" });
    expect(await sendNewLeadAlert(lead)).toBe(0);
    expect(sms).not.toHaveBeenCalled();
  });

  it("does nothing when alerts are switched off or never configured", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue(null);
    expect(await sendNewLeadAlert(lead)).toBe(0);
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: false, channel: "SMS" });
    expect(await sendNewLeadAlert(lead)).toBe(0);
    expect(sms).not.toHaveBeenCalled();
  });

  it("SMS channel texts only recipients with a phone", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: true, channel: "SMS" });
    expect(await sendNewLeadAlert(lead)).toBe(2);
    expect(sms.mock.calls.map((c) => c[0].to)).toEqual(["01711111111", "01822222222"]);
    expect(email).not.toHaveBeenCalled();
  });

  it("EMAIL channel emails only recipients with an email", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: true, channel: "EMAIL" });
    expect(await sendNewLeadAlert(lead)).toBe(2);
    expect(email.mock.calls.map((c) => c[0].to)).toEqual(["a@x.com", "c@x.com"]);
    expect(sms).not.toHaveBeenCalled();
  });

  it("BOTH sends each contact once and counts failures out", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: true, channel: "BOTH" });
    sms.mockResolvedValueOnce({ success: false, errorMessage: "no balance" });
    expect(await sendNewLeadAlert(lead)).toBe(3);
    expect(sms).toHaveBeenCalledTimes(2);
    expect(email).toHaveBeenCalledTimes(2);
  });

  it("an unconfigured gateway (console-dev-log) counts as not delivered", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: false, channel: "SMS" });
    sms.mockResolvedValue({ success: true, provider: "console-dev-log" });
    const out = await sendTestLeadAlert();
    expect(out.results.every((r) => !r.success && r.error === "SMS গেটওয়ে কনফিগার করা নেই")).toBe(true);
  });

  it("a thrown gateway error becomes a failed delivery, not a crash", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: true, channel: "SMS" });
    sms.mockRejectedValueOnce(new Error("timeout"));
    expect(await sendNewLeadAlert(lead)).toBe(1);
  });

  it("test alert works even when switched off and reports each delivery", async () => {
    db.platformLeadAlertSetting.findUnique.mockResolvedValue({ id: 1, enabled: false, channel: "SMS" });
    envMock.nodeEnv = "development";
    const out = await sendTestLeadAlert();
    expect(out.channel).toBe("SMS");
    expect(out.results).toHaveLength(2);
    expect(sms.mock.calls[0][0].message).toMatch(/^\[টেস্ট\]/);
  });
});

describe("alert email", () => {
  it("escapes HTML from visitor input", () => {
    const mail = leadAlertEmail(lead);
    expect(mail.html).toContain("দারুল &lt;উলুম&gt;");
    expect(mail.html).not.toContain("<উলুম>");
    expect(mail.subject).toBe("নতুন লিড: দারুল <উলুম>");
  });
});

describe("recipient validation", () => {
  it("needs a phone or an email", () => {
    expect(createRecipientSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(createRecipientSchema.safeParse({ name: "A", phone: "", email: "" }).success).toBe(false);
    expect(createRecipientSchema.parse({ name: "A", phone: "+880 1711-111111" }).phone).toBe("01711111111");
    expect(createRecipientSchema.parse({ name: "A", email: " A@X.com " }).email).toBe("a@x.com");
  });
  it("rejects bad phone / email", () => {
    expect(createRecipientSchema.safeParse({ name: "A", phone: "12345" }).success).toBe(false);
    expect(createRecipientSchema.safeParse({ name: "A", email: "nope" }).success).toBe(false);
  });
  it("update cannot clear both contacts", async () => {
    db.platformLeadAlertRecipient.findUnique.mockResolvedValue({ id: 1, name: "A", phone: "01711111111", email: null, isActive: true });
    const input = updateRecipientSchema.parse({ phone: "" });
    await expect(updateRecipient(1, input)).rejects.toMatchObject({ status: 400 });
    expect(db.platformLeadAlertRecipient.update).not.toHaveBeenCalled();
  });
});
