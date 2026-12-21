import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, envMock, email } = vi.hoisted(() => ({
  db: {
    platformLeadConfirmEmail: { findUnique: vi.fn(), upsert: vi.fn() },
    platformLeadActivity: { create: vi.fn() },
  },
  envMock: { nodeEnv: "production" },
  email: vi.fn(),
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));
vi.mock("../../../shared/notifications/email.service", () => ({ emailService: { send: (...a: unknown[]) => email(...a) } }));
vi.mock("../../super-admin/platform-settings.service", () => ({
  platformSettingsService: { resolveEmailConfig: vi.fn(async () => ({ smtp: true })) },
}));

import {
  DEFAULT_CONFIRM_BODY, buildConfirmEmail, confirmSettingsSchema, saveConfirmSettings, sendLeadConfirmation, sendTestConfirmation,
} from "../lead.confirm";

const saved = { id: 1, enabled: true, subject: "ধন্যবাদ {name}", body: "প্রিয় {name},\n\n{institution} — {demo_link}", demoUrl: "https://demo.example.com", demoNote: "ইউজার: demo", demoByType: null as unknown };
const lead = { id: 7, name: "করিম <b>", institution: "দারুল উলুম", email: "karim@example.com" };

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  db.platformLeadConfirmEmail.findUnique.mockResolvedValue(saved);
  db.platformLeadActivity.create.mockResolvedValue({});
  email.mockResolvedValue({ success: true, provider: "smtp" });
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
    expect(db.platformLeadActivity.create.mock.calls[0][0].data).toMatchObject({ leadId: 7, type: "NOTE" });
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
  });

  it("treats the console-only fallback as not delivered", async () => {
    email.mockResolvedValue({ success: true, provider: "console-dev-log" });
    expect(await sendLeadConfirmation(lead)).toBe(false);
    expect(db.platformLeadActivity.create.mock.calls[0][0].data.body).toContain("পাঠানো যায়নি");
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
