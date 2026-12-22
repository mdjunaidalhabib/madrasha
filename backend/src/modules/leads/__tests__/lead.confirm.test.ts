import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, envMock, email, sms } = vi.hoisted(() => ({
  db: {
    platformLeadConfirmEmail: { findUnique: vi.fn(), upsert: vi.fn() },
    platformLeadActivity: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    platformLead: { findUnique: vi.fn() },
  },
  envMock: { nodeEnv: "production" },
  email: vi.fn(),
  sms: vi.fn(),
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));
vi.mock("../../../shared/notifications/email.service", () => ({ emailService: { send: (...a: unknown[]) => email(...a) } }));
vi.mock("../../../shared/notifications/sms.service", () => ({ smsService: { send: (...a: unknown[]) => sms(...a) } }));
vi.mock("../../super-admin/platform-settings.service", () => ({
  platformSettingsService: { resolveEmailConfig: vi.fn(async () => ({ smtp: true })), resolveSmsConfig: vi.fn(async () => ({ sms: true })) },
}));

import {
  DEFAULT_CONFIRM_BODY, buildConfirmEmail, buildDemoSms, confirmSettingsSchema, resendLeadConfirmation, saveConfirmSettings, sendLeadConfirmation, sendLeadDemoSms,
  sendTestConfirmation,
} from "../lead.confirm";
import { errorOf, statusOf } from "../lead.confirm-log";

const saved = { id: 1, enabled: true, subject: "ধন্যবাদ {name}", body: "প্রিয় {name},\n\n{institution} — {demo_link}", demoUrl: "https://demo.example.com", demoNote: "ইউজার: demo", demoByType: null as unknown };
const lead = { id: 7, name: "করিম <b>", institution: "দারুল উলুম", email: "karim@example.com" };

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  db.platformLeadConfirmEmail.findUnique.mockResolvedValue(saved);
  db.platformLeadActivity.create.mockResolvedValue({});
  db.platformLeadActivity.findFirst.mockResolvedValue(null);
  db.platformLeadActivity.update.mockResolvedValue({});
  db.platformLeadActivity.deleteMany.mockResolvedValue({ count: 0 });
  email.mockResolvedValue({ success: true, provider: "smtp" });
  sms.mockResolvedValue({ success: true, provider: "bulksms" });
});

describe("buildConfirmEmail", () => {
  it("fills placeholders, escapes HTML and shows the demo button + note", () => {
    const mail = buildConfirmEmail(saved, lead);
    expect(mail.subject).toBe("ধন্যবাদ করিম <b>");
    expect(mail.html).toContain("করিম &lt;b&gt;");
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).toContain('href="https://demo.example.com"');
    expect(mail.html).toContain("ইউজার: demo");
    expect(mail.text).toContain("দারুল উলুম — https://demo.example.com");
  });

  it("puts the button + login box at {demo_button}, not at the end", () => {
    const mail = buildConfirmEmail({ ...saved, body: "শুরু\n\n{demo_button}\n\nশেষ কথা" }, lead);
    expect(mail.html).not.toContain("{demo_button}");
    expect(mail.html.indexOf("ডেমো দেখুন")).toBeLessThan(mail.html.indexOf("শেষ কথা"));
    expect(mail.html.indexOf("ইউজার: demo")).toBeLessThan(mail.html.indexOf("শেষ কথা"));
    expect(mail.text).toBe("শুরু\n\nডেমো লিংক: https://demo.example.com\n\nইউজার: demo\n\nশেষ কথা");
    const def = buildConfirmEmail({ ...saved, body: DEFAULT_CONFIRM_BODY }, lead);
    expect(def.html.match(/ডেমো দেখুন/g)).toHaveLength(1);
  });
});

describe("demo per institution type", () => {
  const settings = {
    ...saved,
    demoByType: { school: { url: "https://school.example.com", note: "স্কুল লগইন" }, college: { url: null, note: "শুধু নোট" } },
  };

  it("uses the type's own demo link and login", () => {
    const mail = buildConfirmEmail(settings, { ...lead, institutionType: "school" });
    expect(mail.html).toContain('href="https://school.example.com"');
    expect(mail.html).toContain("স্কুল লগইন");
    expect(mail.html).not.toContain("ইউজার: demo");
  });

  it("falls back to the general demo for other / unset / link-less types", () => {
    for (const institutionType of ["other", null, "college", "madrasa"]) {
      const mail = buildConfirmEmail(settings, { ...lead, institutionType });
      expect(mail.html).toContain('href="https://demo.example.com"');
      expect(mail.html).toContain("ইউজার: demo");
    }
  });

  it("stores only clean per-type entries", async () => {
    db.platformLeadConfirmEmail.findUnique.mockResolvedValue(saved);
    await saveConfirmSettings({ demoByType: { madrasa: { url: "https://m.example.com", note: null }, school: { url: null, note: null } } });
    expect(db.platformLeadConfirmEmail.upsert.mock.calls[0][0].update.demoByType).toEqual({ madrasa: { url: "https://m.example.com", note: null } });
  });

  it("rejects a bad per-type link", () => {
    expect(confirmSettingsSchema.safeParse({ demoByType: { school: { url: "ftp://x" } } }).success).toBe(false);
    expect(confirmSettingsSchema.safeParse({ demoByType: { other: { url: "https://x.com" } } }).success).toBe(false);
  });
});

describe("sendLeadConfirmation", () => {
  it("emails the lead and logs a timeline note", async () => {
    expect(await sendLeadConfirmation(lead)).toBe(true);
    expect(email.mock.calls[0][0].to).toBe("karim@example.com");
    expect(db.platformLeadActivity.create.mock.calls[0][0].data).toMatchObject({
      leadId: 7, type: "NOTE", actorId: null,
      meta: { auto: "confirm_email", success: true, status: "sent", to: "karim@example.com", error: null, manual: false },
    });
  });

  it("does nothing outside production, when off, without demo link or without an email", async () => {
    envMock.nodeEnv = "development";
    expect(await sendLeadConfirmation(lead)).toBe(false);
    envMock.nodeEnv = "production";
    db.platformLeadConfirmEmail.findUnique.mockResolvedValueOnce({ ...saved, enabled: false });
    expect(await sendLeadConfirmation(lead)).toBe(false);
    db.platformLeadConfirmEmail.findUnique.mockResolvedValueOnce({ ...saved, demoUrl: null });
    expect(await sendLeadConfirmation(lead)).toBe(false);
    db.platformLeadConfirmEmail.findUnique.mockResolvedValueOnce(null);
    expect(await sendLeadConfirmation(lead)).toBe(false);
    expect(await sendLeadConfirmation({ ...lead, email: null })).toBe(false);
    expect(email).not.toHaveBeenCalled();
    // Off / no demo link (3 calls) are logged as skipped; dev and no-email are not.
    const metas = db.platformLeadActivity.create.mock.calls.map((c) => c[0].data.meta);
    expect(metas).toHaveLength(3);
    expect(metas.every((m) => m.status === "skipped" && m.success === null)).toBe(true);
    expect(metas[0].error).toBe("কনফার্মেশন ইমেইল বন্ধ ছিল");
    expect(metas[1].error).toBe("ডেমো লিংক দেওয়া ছিল না");
  });

  it("a repeat request emails the demo again, but not twice within 10 minutes", async () => {
    expect(await sendLeadConfirmation(lead, { again: true })).toBe(true);
    expect(email).toHaveBeenCalledTimes(1);
    expect(db.platformLeadActivity.create.mock.calls[0][0].data.meta).toMatchObject({ status: "sent", again: true });
    expect(db.platformLeadActivity.create.mock.calls[0][0].data.body).toContain("আবার অনুরোধের পর");

    db.platformLeadActivity.findFirst.mockResolvedValueOnce({ id: 9 });
    expect(await sendLeadConfirmation(lead, { again: true })).toBe(false);
    expect(email).toHaveBeenCalledTimes(1);
  });

  it("treats the console-only fallback as not delivered", async () => {
    email.mockResolvedValue({ success: true, provider: "console-dev-log" });
    expect(await sendLeadConfirmation(lead)).toBe(false);
    expect(db.platformLeadActivity.create.mock.calls[0][0].data.body).toContain("পাঠানো যায়নি");
    expect(db.platformLeadActivity.create.mock.calls[0][0].data.meta).toMatchObject({ status: "failed", success: false, error: "ইমেইল (SMTP) কনফিগার করা নেই" });
  });

  it("resend sends now (even when off) and logs who did it", async () => {
    envMock.nodeEnv = "development";
    db.platformLeadConfirmEmail.findUnique.mockResolvedValue({ ...saved, enabled: false });
    db.platformLead.findUnique.mockResolvedValue({ ...lead, institutionType: null });
    expect(await resendLeadConfirmation(7, 3)).toEqual({ success: true });
    expect(email.mock.calls[0][0].to).toBe("karim@example.com");
    expect(db.platformLeadActivity.create.mock.calls[0][0].data).toMatchObject({ actorId: 3, meta: { status: "sent", manual: true } });
  });

  it("resend updates the clicked log row in place instead of adding a new one", async () => {
    db.platformLead.findUnique.mockResolvedValue({ ...lead, institutionType: null });
    db.platformLeadActivity.findFirst.mockResolvedValue({
      id: 40, meta: { auto: "confirm_email", success: null, status: "skipped", to: lead.email, error: "বন্ধ ছিল", manual: false },
    });
    expect(await resendLeadConfirmation(7, 3, 40)).toEqual({ success: true });
    expect(db.platformLeadActivity.findFirst.mock.calls[0][0].where).toMatchObject({ id: 40, leadId: 7 });
    expect(db.platformLeadActivity.create).not.toHaveBeenCalled();
    const upd = db.platformLeadActivity.update.mock.calls[0][0];
    expect(upd.where).toEqual({ id: 40 });
    expect(upd.data).toMatchObject({ actorId: 3, meta: { status: "sent", success: true, error: null, manual: true, resendCount: 1 } });
    expect(typeof upd.data.meta.resentAt).toBe("string");
    // Separate rows from older resends are folded away.
    expect(db.platformLeadActivity.deleteMany).toHaveBeenCalledTimes(1);

    // A second, failing resend counts up and records the failure.
    db.platformLeadActivity.findFirst.mockResolvedValue({ id: 40, meta: upd.data.meta });
    email.mockResolvedValue({ success: false, errorMessage: "SMTP down" });
    expect(await resendLeadConfirmation(7, 3, 40)).toEqual({ success: false, error: "SMTP down" });
    expect(db.platformLeadActivity.update.mock.calls[1][0].data.meta).toMatchObject({ status: "failed", success: false, error: "SMTP down", resendCount: 2 });
  });

  it("resend refuses a missing lead, a lead without email, or no demo link", async () => {
    db.platformLead.findUnique.mockResolvedValueOnce(null);
    await expect(resendLeadConfirmation(7, 3)).rejects.toMatchObject({ status: 404 });
    db.platformLead.findUnique.mockResolvedValueOnce({ ...lead, email: null });
    await expect(resendLeadConfirmation(7, 3)).rejects.toMatchObject({ status: 400 });
    db.platformLead.findUnique.mockResolvedValueOnce(lead);
    db.platformLeadConfirmEmail.findUnique.mockResolvedValueOnce({ ...saved, demoUrl: null });
    await expect(resendLeadConfirmation(7, 3)).rejects.toMatchObject({ status: 400 });
    expect(email).not.toHaveBeenCalled();
  });

  it("test send works in any environment and while switched off", async () => {
    envMock.nodeEnv = "development";
    db.platformLeadConfirmEmail.findUnique.mockResolvedValue({ ...saved, enabled: false });
    expect(await sendTestConfirmation("me@example.com")).toEqual({ success: true });
    expect(email.mock.calls[0][0].to).toBe("me@example.com");
  });
});

describe("settings", () => {
  it("refuses to switch on without a demo link", async () => {
    db.platformLeadConfirmEmail.findUnique.mockResolvedValue(null);
    await expect(saveConfirmSettings({ enabled: true })).rejects.toMatchObject({ status: 400 });
    expect(db.platformLeadConfirmEmail.upsert).not.toHaveBeenCalled();
  });

  it("creates the row with defaults on first save", async () => {
    db.platformLeadConfirmEmail.findUnique.mockResolvedValue(null);
    await saveConfirmSettings({ demoUrl: "https://demo.example.com" });
    expect(db.platformLeadConfirmEmail.upsert.mock.calls[0][0].create).toMatchObject({ id: 1, enabled: false, body: DEFAULT_CONFIRM_BODY, demoUrl: "https://demo.example.com" });
  });

  it("validates the demo link", () => {
    expect(confirmSettingsSchema.safeParse({ demoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(confirmSettingsSchema.safeParse({ demoUrl: "" }).data).toEqual({ demoUrl: null });
  });
});

describe("confirm log rows", () => {
  it("reads status from new and old rows", () => {
    expect(statusOf({ status: "skipped", success: null })).toBe("skipped");
    expect(statusOf({ success: true })).toBe("sent");
    expect(statusOf({ success: false })).toBe("failed");
  });

  it("takes the error from meta, or from an old row's body", () => {
    expect(errorOf({ success: false, error: "timeout" }, null)).toBe("timeout");
    expect(errorOf({ success: false }, "স্বয়ংক্রিয় কনফার্মেশন ইমেইল পাঠানো যায়নি (a@x.com): Invalid login")).toBe("Invalid login");
    expect(errorOf({ success: true }, "পাঠানো হয়েছে: a@x.com")).toBeNull();
  });
});

describe("demo link by SMS when no email was given", () => {
  const noEmail = { id: 9, name: "রহিম", institution: "নূরানী মাদরাসা", email: null, phone: "01712345678" };

  it("builds a short SMS with the demo link and login note", () => {
    const text = buildDemoSms(saved as never, noEmail)!;
    expect(text).toContain("https://demo.example.com");
    expect(text).toContain("ইউজার: demo");
    expect(buildDemoSms({ ...saved, demoUrl: null } as never, noEmail)).toBeNull();
  });

  it("texts the lead's phone and logs a timeline note", async () => {
    expect(await sendLeadDemoSms(noEmail)).toBe(true);
    expect(sms).toHaveBeenCalledWith(expect.objectContaining({ to: "01712345678" }), { sms: true });
    expect(email).not.toHaveBeenCalled();
    expect(db.platformLeadActivity.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ leadId: 9, meta: expect.objectContaining({ auto: "confirm_sms", success: true }) }),
    }));
  });

  it("does nothing outside production, when switched off, or when the lead has an email", async () => {
    envMock.nodeEnv = "development";
    expect(await sendLeadDemoSms(noEmail)).toBe(false);
    envMock.nodeEnv = "production";
    db.platformLeadConfirmEmail.findUnique.mockResolvedValueOnce({ ...saved, enabled: false });
    expect(await sendLeadDemoSms(noEmail)).toBe(false);
    expect(await sendLeadDemoSms({ ...noEmail, email: "a@b.com" })).toBe(false);
    expect(sms).not.toHaveBeenCalled();
  });

  it("a gateway failure or the console fallback is logged as not sent, never thrown", async () => {
    sms.mockResolvedValueOnce({ success: true, provider: "console-dev-log" });
    expect(await sendLeadDemoSms(noEmail)).toBe(false);
    sms.mockRejectedValueOnce(new Error("timeout"));
    expect(await sendLeadDemoSms(noEmail)).toBe(false);
    expect(db.platformLeadActivity.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ meta: expect.objectContaining({ success: false, error: "timeout" }) }),
    }));
  });

  it("a quick repeat request does not text the same number twice", async () => {
    db.platformLeadActivity.findFirst.mockResolvedValueOnce({ id: 1 });
    expect(await sendLeadDemoSms(noEmail, { again: true })).toBe(false);
    expect(sms).not.toHaveBeenCalled();
  });
});
