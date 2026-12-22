/**
 * New-lead alerts to the sales team, configured in Super Admin → Settings →
 * লিড সতর্কতা (PlatformLeadAlertSetting + PlatformLeadAlertRecipient):
 * on/off switch, channel SMS | EMAIL | BOTH, and a recipient list.
 *
 * Real alerts are PRODUCTION ONLY: a local backend points at the remote (real)
 * database and a dev run must never text/email real people. The settings
 * page's "test" button is an explicit action and sends in any environment.
 * Fire-and-forget: alerts never throw and never delay the public form.
 */
import { z } from "zod";
import type { LeadAlertChannel } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { env } from "../../shared/config/env";
import { logger } from "../../shared/logger/logger";
import { smsService } from "../../shared/notifications/sms.service";
import { emailService } from "../../shared/notifications/email.service";
import { platformSettingsService } from "../super-admin/platform-settings.service";
import { normalizeLeadPhone } from "./lead.validation";
import { LeadHttpError } from "./lead.service";

export const leadAlertChannels = ["SMS", "EMAIL", "BOTH"] as const;

/* ======================= validation ======================= */
const bdPhone = z.string().max(40).transform(normalizeLeadPhone)
  .pipe(z.string().regex(/^01[3-9]\d{8}$/, "সঠিক মোবাইল নম্বর দিন"));
const optionalPhone = z.union([z.literal("").transform(() => null), z.null(), bdPhone]).optional();
const optionalEmail = z.union([z.literal("").transform(() => null), z.null(), z.string().trim().toLowerCase().email().max(200)]).optional();

export const alertSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  channel: z.enum(leadAlertChannels).optional(),
}).strict().refine((v) => Object.keys(v).length > 0);

const recipientBase = z.object({
  name: z.string().trim().min(1).max(100),
  phone: optionalPhone,
  email: optionalEmail,
  isActive: z.boolean().optional(),
}).strict();
export const createRecipientSchema = recipientBase.refine((v) => Boolean(v.phone || v.email), {
  message: "মোবাইল বা ইমেইল — অন্তত একটি দিন", path: ["phone"],
});
export const updateRecipientSchema = recipientBase.partial().strict().refine((v) => Object.keys(v).length > 0);

/* ======================= settings CRUD ======================= */
type RecipientRow = { id: number; name: string; phone: string | null; email: string | null; isActive: boolean; createdAt: Date; updatedAt: Date };
const recipientJson = (r: RecipientRow) => ({ id: r.id, name: r.name, phone: r.phone, email: r.email, isActive: r.isActive });

async function readSetting() {
  return (await prisma.platformLeadAlertSetting.findUnique({ where: { id: 1 } })) ?? { id: 1, enabled: false, channel: "SMS" as LeadAlertChannel };
}

export async function getAlertSettings() {
  const [setting, recipients, sms, email] = await Promise.all([
    readSetting(),
    prisma.platformLeadAlertRecipient.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    platformSettingsService.resolveSmsConfig().catch(() => null),
    platformSettingsService.resolveEmailConfig().catch(() => null),
  ]);
  return {
    enabled: setting.enabled,
    channel: setting.channel,
    recipients: recipients.map(recipientJson),
    smsConfigured: Boolean(sms),
    emailConfigured: Boolean(email),
  };
}

export async function saveAlertSettings(input: z.output<typeof alertSettingsSchema>) {
  await prisma.platformLeadAlertSetting.upsert({ where: { id: 1 }, create: { id: 1, ...input }, update: input });
  return getAlertSettings();
}

const recipientNotFound = () => new LeadHttpError(404, { message: "প্রাপক পাওয়া যায়নি। / Recipient not found." });

export async function createRecipient(input: z.output<typeof createRecipientSchema>) {
  const row = await prisma.platformLeadAlertRecipient.create({
    data: { name: input.name, phone: input.phone ?? null, email: input.email ?? null, isActive: input.isActive ?? true },
  });
  return recipientJson(row);
}

export async function updateRecipient(id: number, input: z.output<typeof updateRecipientSchema>) {
  const existing = await prisma.platformLeadAlertRecipient.findUnique({ where: { id } });
  if (!existing) throw recipientNotFound();
  const phone = input.phone === undefined ? existing.phone : input.phone;
  const email = input.email === undefined ? existing.email : input.email;
  if (!phone && !email) throw new LeadHttpError(400, { message: "মোবাইল বা ইমেইল — অন্তত একটি দিন। / Give a mobile number or an email." });
  const row = await prisma.platformLeadAlertRecipient.update({
    where: { id },
    data: { ...(input.name !== undefined ? { name: input.name } : {}), phone, email, ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) },
  });
  return recipientJson(row);
}

export async function deleteRecipient(id: number) {
  const result = await prisma.platformLeadAlertRecipient.deleteMany({ where: { id } });
  if (!result.count) throw recipientNotFound();
}

/* ======================= sending ======================= */
export type AlertLead = {
  institution: string; name: string; phone: string; email?: string | null;
  institutionType?: string | null; studentCount?: string | null; district?: string | null; message?: string | null;
  utmSource?: string | null; utmCampaign?: string | null; fbclid?: string | null;
  /** > 1 = an existing lead submitted the demo form again. */
  enquiryCount?: number | null;
};

const isRepeat = (lead: AlertLead) => (lead.enquiryCount ?? 1) > 1;
const alertTitle = (lead: AlertLead) => (isRepeat(lead) ? `আবার ডেমো অনুরোধ (${lead.enquiryCount} বার)` : "নতুন লিড");

export const leadAlertMessage = (lead: AlertLead) => `${alertTitle(lead)}: ${lead.institution}, ${lead.name}, ${lead.phone}`;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function leadAlertEmail(lead: AlertLead, test = false) {
  const source = lead.utmSource || (lead.fbclid ? "Facebook" : "Website");
  const rows: [string, string | null | undefined][] = [
    ["প্রতিষ্ঠান", lead.institution], ["নাম", lead.name], ["মোবাইল / WhatsApp", lead.phone], ["ইমেইল", lead.email],
    ["ধরন", lead.institutionType], ["ছাত্রসংখ্যা", lead.studentCount], ["জেলা", lead.district],
    ["উৎস", source], ["ক্যাম্পেইন", lead.utmCampaign], ["বার্তা", lead.message],
  ];
  const body = rows.filter(([, v]) => v).map(([k, v]) =>
    `<tr><td style="padding:6px 12px;color:#64748b;white-space:nowrap">${k}</td><td style="padding:6px 12px;color:#0f172a">${escapeHtml(String(v))}</td></tr>`).join("");
  const subject = `${test ? "[টেস্ট] " : ""}${alertTitle(lead)}: ${lead.institution}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px">
<h2 style="color:#4f46e5;margin:0 0 4px">${test ? "টেস্ট সতর্কতা — " : ""}${isRepeat(lead) ? alertTitle(lead) : "নতুন ডেমো অনুরোধ"}</h2>
<p style="color:#475569;margin:0 0 16px">${isRepeat(lead)
    ? "এই প্রতিষ্ঠান আগেও অনুরোধ করেছিল এবং আবার আগ্রহ দেখিয়েছে — এখনই যোগাযোগ করুন।"
    : "দ্রুত যোগাযোগ করুন — প্রথম ৫ মিনিটে সাড়া দিলে গ্রাহক হওয়ার সম্ভাবনা সবচেয়ে বেশি।"}</p>
<table style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;width:100%">${body}</table>
<p style="margin-top:16px"><a href="tel:${escapeHtml(lead.phone)}" style="background:#4f46e5;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">কল করুন ${escapeHtml(lead.phone)}</a></p>
</div>`;
  const text = rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
  return { subject, html, text };
}

export type AlertDelivery = { recipientId: number; name: string; channel: "SMS" | "EMAIL"; to: string; success: boolean; error?: string };

/** Sends one alert to every active recipient over the configured channel(s). */
export async function deliverLeadAlert(lead: AlertLead, channel: LeadAlertChannel, test = false): Promise<AlertDelivery[]> {
  const recipients = await prisma.platformLeadAlertRecipient.findMany({ where: { isActive: true }, orderBy: { id: "asc" } });
  const wantSms = channel === "SMS" || channel === "BOTH";
  const wantEmail = channel === "EMAIL" || channel === "BOTH";
  const [smsConfig, emailConfig] = await Promise.all([
    wantSms ? platformSettingsService.resolveSmsConfig() : null,
    wantEmail ? platformSettingsService.resolveEmailConfig() : null,
  ]);
  const smsText = (test ? "[টেস্ট] " : "") + leadAlertMessage(lead);
  const mail = leadAlertEmail(lead, test);
  const results: AlertDelivery[] = [];
  // The send services "succeed" with provider console-dev-log when no gateway
  // exists (they only print) - that is NOT a delivery, so report it as failed.
  type Outcome = { success: boolean; provider?: string; errorMessage?: string };
  const outcome = (res: Outcome, notConfigured: string): Pick<AlertDelivery, "success" | "error"> =>
    res.success && res.provider === "console-dev-log" ? { success: false, error: notConfigured }
      : res.success ? { success: true } : { success: false, error: res.errorMessage };
  const failed = (e: unknown): Outcome => ({ success: false, errorMessage: String((e as Error)?.message || e) });
  for (const r of recipients) {
    if (wantSms && r.phone) {
      const res: Outcome = await smsService.send({ to: r.phone, message: smsText }, smsConfig).catch(failed);
      results.push({ recipientId: r.id, name: r.name, channel: "SMS", to: r.phone, ...outcome(res, "SMS গেটওয়ে কনফিগার করা নেই") });
    }
    if (wantEmail && r.email) {
      const res: Outcome = await emailService.send({ to: r.email, subject: mail.subject, html: mail.html, text: mail.text }, emailConfig).catch(failed);
      results.push({ recipientId: r.id, name: r.name, channel: "EMAIL", to: r.email, ...outcome(res, "ইমেইল (SMTP) কনফিগার করা নেই") });
    }
  }
  for (const f of results.filter((x) => !x.success)) logger.warn("New lead alert failed", { channel: f.channel, to: f.to, error: f.error });
  return results;
}

export async function sendNewLeadAlert(lead: AlertLead): Promise<number> {
  if (env.nodeEnv !== "production") return 0;
  const setting = await readSetting();
  if (!setting.enabled) return 0;
  const results = await deliverLeadAlert(lead, setting.channel);
  return results.filter((r) => r.success).length;
}

/** "টেস্ট পাঠান" — uses the saved channel even when alerts are switched off. */
export async function sendTestLeadAlert() {
  const setting = await readSetting();
  const results = await deliverLeadAlert({
    institution: "টেস্ট মাদ্রাসা", name: "টেস্ট ব্যক্তি", phone: "01700000000",
    institutionType: "madrasa", studentCount: "250", message: "এটি একটি টেস্ট সতর্কতা।", utmSource: "test",
  }, setting.channel, true);
  return { channel: setting.channel, results };
}

export function notifyNewLead(lead: AlertLead): void {
  sendNewLeadAlert(lead).catch((error) => logger.error("New lead alert failed", error));
}
