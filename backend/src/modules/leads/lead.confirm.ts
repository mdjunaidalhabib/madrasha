/**
 * Automatic confirmation email to the person who filled the public demo form
 * ("আপনার অনুরোধ পেয়েছি" + our demo link). Configured in Super Admin →
 * Settings → গ্রাহককে কনফার্মেশন ইমেইল (PlatformLeadConfirmEmail, id = 1),
 * sent through the platform SMTP account (Settings → Email, e.g. Resend).
 *
 * Real sends are PRODUCTION ONLY (a local backend talks to the real database
 * and must never email real people); the settings page's test button is an
 * explicit action and works anywhere. Fire-and-forget: never throws, never
 * delays the public form.
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { env } from "../../shared/config/env";
import { logger } from "../../shared/logger/logger";
import { emailService } from "../../shared/notifications/email.service";
import { smsService } from "../../shared/notifications/sms.service";
import { platformSettingsService } from "../super-admin/platform-settings.service";
import { LeadHttpError } from "./lead.service";

export const DEFAULT_CONFIRM_SUBJECT = "আপনার ডেমো অনুরোধ পেয়েছি — {institution}";
export const DEFAULT_CONFIRM_BODY = [
  "আসসালামু আলাইকুম ওয়া রাহমাতুল্লাহ,",
  "সম্মানিত {name},",
  "",
  "{institution}-এর পক্ষ থেকে EMS শিক্ষা প্রতিষ্ঠান ব্যবস্থাপনা সফটওয়্যারের ডেমো অনুরোধ পাঠানোর জন্য আপনাকে আন্তরিক ধন্যবাদ। আপনার অনুরোধটি আমরা গ্রহণ করেছি।",
  "",
  "আপনার জন্য একটি ডেমো অ্যাকাউন্ট প্রস্তুত রাখা হয়েছে। নিচের বাটনে ক্লিক করে প্রদত্ত লগইন তথ্য দিয়ে প্রবেশ করুন এবং ভর্তি, হাজিরা, ফি ও হিসাব, পরীক্ষা-ফলাফলসহ প্রতিটি অংশ নিজের মতো করে ঘুরে দেখুন।",
  "",
  "{demo_button}",
  "",
  "ডেমো ব্যবহারের সময় কোনো প্রশ্ন জাগলে বা কোনো অংশ বুঝতে অসুবিধা হলে নিঃসংকোচে আমাদের জানান। আপনার প্রতিষ্ঠানের প্রয়োজন বুঝে উপযুক্ত প্ল্যান বেছে নেওয়া, পুরনো তথ্য স্থানান্তর এবং শিক্ষক-কর্মীদের প্রশিক্ষণ পর্যন্ত প্রতিটি ধাপে আমাদের টিম আপনার পাশে থাকবে, ইনশাআল্লাহ। শিগগিরই আমাদের একজন প্রতিনিধি কল বা WhatsApp-এ আপনার সঙ্গে যোগাযোগ করবেন।",
  "",
  "যোগাযোগ:\nফোন ও WhatsApp: 01624114405\nওয়েবসাইট: https://hikmahit.com",
  "",
  "শুভেচ্ছান্তে,\nEMS টিম\nHikmah IT",
].join("\n");

/** A paragraph that is exactly this marks where the demo button + login box
 *  go; a body without it gets them at the end (older saved bodies). */
export const DEMO_BUTTON_MARK = "{demo_button}";

/* ======================= validation ======================= */
const httpUrl = z.string().trim().max(500).url("সঠিক লিংক দিন (https://...)")
  .refine((v) => /^https?:\/\//i.test(v), "লিংক http:// বা https:// দিয়ে শুরু হতে হবে");
const optionalText = (max: number) => z.union([z.null(), z.string().trim().max(max).transform((v) => v || null)]).optional();

const optionalUrl = z.union([z.null(), z.literal("").transform(() => null), httpUrl]).optional();

/** Demo-form institution types that can have their own demo (the form's
 * "other" uses the general demo). */
export const DEMO_TYPES = ["madrasa", "school", "college", "kindergarten"] as const;
export type DemoType = (typeof DEMO_TYPES)[number];
export type TypeDemo = { url: string | null; note: string | null };
export type DemoByType = Partial<Record<DemoType, TypeDemo>>;

const typeDemoSchema = z.object({ url: optionalUrl, note: optionalText(1000) }).strict();
const demoByTypeSchema = z.object(Object.fromEntries(DEMO_TYPES.map((t) => [t, typeDemoSchema.optional()])) as Record<DemoType, z.ZodOptional<typeof typeDemoSchema>>).strict();

export const confirmSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  subject: z.string().trim().min(1, "বিষয় দিন").max(200).optional(),
  body: z.string().trim().min(1, "বার্তা দিন").max(5000).optional(),
  demoUrl: optionalUrl,
  demoNote: optionalText(1000),
  demoByType: demoByTypeSchema.optional(),
}).strict().refine((v) => Object.keys(v).length > 0);

export const confirmTestSchema = z.object({
  to: z.string().trim().toLowerCase().email("সঠিক ইমেইল দিন").max(200),
  institutionType: z.string().trim().max(40).optional(),
}).strict();

/* ======================= settings ======================= */
export type ConfirmSettings = {
  enabled: boolean; subject: string; body: string;
  /** General demo - used for "other" and for any type without its own link. */
  demoUrl: string | null; demoNote: string | null;
  demoByType: DemoByType;
};

/** Keeps only well-formed, non-empty per-type entries from the stored JSON. */
function cleanDemoByType(value: unknown): DemoByType {
  const out: DemoByType = {};
  if (!value || typeof value !== "object") return out;
  for (const t of DEMO_TYPES) {
    const raw = (value as Record<string, unknown>)[t] as { url?: unknown; note?: unknown } | undefined;
    if (!raw || typeof raw !== "object") continue;
    const url = typeof raw.url === "string" && raw.url.trim() ? raw.url.trim() : null;
    const note = typeof raw.note === "string" && raw.note.trim() ? raw.note.trim() : null;
    if (url || note) out[t] = { url, note };
  }
  return out;
}

/** The demo link + login box for a lead's institution type: the type's own
 * demo when it has a link, otherwise the general one. */
export function demoFor(settings: ConfirmSettings, institutionType?: string | null): TypeDemo {
  const own = institutionType ? settings.demoByType[institutionType as DemoType] : undefined;
  return own?.url ? { url: own.url, note: own.note } : { url: settings.demoUrl, note: settings.demoNote };
}

async function readConfirm(): Promise<ConfirmSettings> {
  const row = await prisma.platformLeadConfirmEmail.findUnique({ where: { id: 1 } });
  return row
    ? { enabled: row.enabled, subject: row.subject, body: row.body, demoUrl: row.demoUrl, demoNote: row.demoNote, demoByType: cleanDemoByType(row.demoByType) }
    : { enabled: false, subject: DEFAULT_CONFIRM_SUBJECT, body: DEFAULT_CONFIRM_BODY, demoUrl: null, demoNote: null, demoByType: {} };
}

export async function getConfirmSettings() {
  const [settings, smtp] = await Promise.all([readConfirm(), platformSettingsService.resolveEmailConfig().catch(() => null)]);
  return { ...settings, emailConfigured: Boolean(smtp), defaults: { subject: DEFAULT_CONFIRM_SUBJECT, body: DEFAULT_CONFIRM_BODY } };
}

export async function saveConfirmSettings(input: z.output<typeof confirmSettingsSchema>) {
  const current = await readConfirm();
  const next = { ...current, ...input, demoByType: input.demoByType ? cleanDemoByType(input.demoByType) : current.demoByType };
  if (next.enabled && !next.demoUrl) {
    throw new LeadHttpError(400, { message: "চালু করার আগে সাধারণ ডেমো লিংক দিন। / Add the general demo link before switching it on." });
  }
  const { enabled, subject, body, demoUrl, demoNote, demoByType } = next;
  const data = { enabled, subject, body, demoUrl, demoNote, demoByType };
  await prisma.platformLeadConfirmEmail.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  return getConfirmSettings();
}

/* ======================= email ======================= */
export type ConfirmLead = { id?: number; name: string; institution: string; email?: string | null; phone?: string | null; institutionType?: string | null };

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const fill = (template: string, lead: ConfirmLead, demoUrl: string | null) =>
  template
    .replace(/\{name\}/g, lead.name)
    .replace(/\{institution\}/g, lead.institution)
    .replace(/\{demo_link\}/g, demoUrl ?? "");

/** Builds the confirmation email; every user-supplied value is HTML-escaped. */
export function buildConfirmEmail(settings: ConfirmSettings, lead: ConfirmLead) {
  const demo = demoFor(settings, lead.institutionType);
  const subject = fill(settings.subject, lead, demo.url).replace(/[\r\n]+/g, " ").trim();
  const bodyText = fill(settings.body, lead, demo.url);
  const url = demo.url ? escapeHtml(demo.url) : null;
  const button = url
    ? `<p style="margin:22px 0;text-align:center"><a href="${url}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:13px 28px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:16px">ডেমো দেখুন</a></p>
<p style="margin:0 0 18px;text-align:center;font-size:13px;color:#64748b">বাটন কাজ না করলে এই লিংকটি খুলুন:<br><a href="${url}" style="color:#4f46e5;word-break:break-all">${url}</a></p>`
    : "";
  const note = demo.note
    ? `<div style="margin:0 0 18px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;color:#334155;font-size:14px;line-height:1.7">${escapeHtml(demo.note).replace(/\n/g, "<br>")}</div>`
    : "";
  const blocks = bodyText.split(/\n{2,}/);
  const isMark = (p: string) => p.trim() === DEMO_BUTTON_MARK;
  const hasMark = blocks.some(isMark);
  const paragraphs = blocks.map((p) => isMark(p)
    ? `${button}${note}`
    : `<p style="margin:0 0 14px;line-height:1.7;color:#1e293b">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:8px">${paragraphs}${hasMark ? "" : `${button}${note}`}</div>`;
  const demoText = [demo.url ? `ডেমো লিংক: ${demo.url}` : "", demo.note ?? ""].filter(Boolean).join("\n\n");
  const text = (hasMark ? blocks.map((p) => (isMark(p) ? demoText : p)) : [...blocks, demoText]).filter(Boolean).join("\n\n");
  return { subject, html, text };
}

type SendOutcome = { success: boolean; error?: string };

async function deliver(settings: ConfirmSettings, lead: ConfirmLead, to: string): Promise<SendOutcome> {
  const mail = buildConfirmEmail(settings, lead);
  const config = await platformSettingsService.resolveEmailConfig().catch(() => null);
  try {
    const res = await emailService.send({ to, ...mail }, config);
    // No SMTP anywhere -> the service only prints to the console; not a delivery.
    if (res.success && res.provider === "console-dev-log") return { success: false, error: "ইমেইল (SMTP) কনফিগার করা নেই" };
    return res.success ? { success: true } : { success: false, error: res.errorMessage || "পাঠানো যায়নি" };
  } catch (e) {
    return { success: false, error: String((e as Error)?.message || e) };
  }
}

/** meta.auto of every confirmation-email timeline row (the লগ page reads these). */
export const CONFIRM_LOG_KEY = "confirm_email";
export type ConfirmLogStatus = "sent" | "failed" | "skipped";

/** One row per attempt on the lead's timeline: sent / failed (with the SMTP
 * error) / skipped (switched off or no demo link). success is true / false /
 * null so the log page can filter on it exactly. */
async function logConfirmation(leadId: number, to: string, status: ConfirmLogStatus, error: string | null, actorId?: number, again = false) {
  const manual = actorId != null;
  const auto = again ? "আবার অনুরোধের পর স্বয়ংক্রিয় কনফার্মেশন ইমেইল" : "স্বয়ংক্রিয় কনফার্মেশন ইমেইল";
  const body = status === "sent"
    ? `${manual ? "কনফার্মেশন ইমেইল আবার পাঠানো হয়েছে" : `${auto} (ডেমো লিংকসহ) পাঠানো হয়েছে`}: ${to}`
    : status === "failed"
      ? `${manual ? "কনফার্মেশন ইমেইল আবার পাঠানো যায়নি" : `${auto} পাঠানো যায়নি`} (${to}): ${error ?? ""}`.trim()
      : `${auto} পাঠানো হয়নি (${to}): ${error ?? ""}`.trim();
  await prisma.platformLeadActivity.create({
    data: {
      leadId, type: "NOTE", body, actorId: actorId ?? null,
      meta: { auto: CONFIRM_LOG_KEY, success: status === "sent" ? true : status === "failed" ? false : null, status, to, error, manual, again },
    },
  }).catch((e) => logger.error("Lead confirmation activity failed", e));
}

/** A repeat request within this window doesn't email the same address twice. */
export const CONFIRM_RESEND_GUARD_MS = 10 * 60 * 1000;

/** Sends the confirmation to a new lead, or (again: true) to an existing lead
 * that submitted the demo form once more. Returns true when delivered. */
export async function sendLeadConfirmation(lead: ConfirmLead, opts: { again?: boolean } = {}): Promise<boolean> {
  if (env.nodeEnv !== "production" || !lead.email) return false;
  const again = opts.again === true;
  if (again && lead.id) {
    // Anti-spam: the demo already reached this address a moment ago.
    const recent = await prisma.platformLeadActivity.findFirst({
      where: {
        AND: [
          { leadId: lead.id, createdAt: { gte: new Date(Date.now() - CONFIRM_RESEND_GUARD_MS) } },
          { meta: { path: ["auto"], equals: CONFIRM_LOG_KEY } },
          { meta: { path: ["success"], equals: true } },
          { meta: { path: ["to"], equals: lead.email } },
        ],
      },
      select: { id: true },
    });
    if (recent) return false;
  }
  const settings = await readConfirm();
  const skipReason = !settings.enabled ? "কনফার্মেশন ইমেইল বন্ধ ছিল" : !demoFor(settings, lead.institutionType).url ? "ডেমো লিংক দেওয়া ছিল না" : null;
  if (skipReason) {
    if (lead.id) await logConfirmation(lead.id, lead.email, "skipped", skipReason, undefined, again);
    return false;
  }
  const result = await deliver(settings, lead, lead.email);
  if (!result.success) logger.warn("Lead confirmation email failed", { leadId: lead.id, error: result.error });
  // Timeline entry so the team knows the demo link already went out.
  if (lead.id) await logConfirmation(lead.id, lead.email, result.success ? "sent" : "failed", result.success ? null : result.error ?? "পাঠানো যায়নি", undefined, again);
  return result.success;
}

export const confirmResendSchema = z.object({
  /** The log row whose "আবার পাঠান" was clicked; that row is updated in place. */
  logId: z.coerce.number().int().positive().optional(),
}).strict();

const confirmRowOf = (leadId: number): Prisma.PlatformLeadActivityWhereInput =>
  ({ leadId, meta: { path: ["auto"], equals: CONFIRM_LOG_KEY } });

/** "আবার পাঠান" on the log page: sends to the lead's email now, even when the
 * automatic email is switched off (an explicit action, like the test button).
 * The result UPDATES the clicked log row (or the lead's latest one) instead of
 * adding a new row, so one lead = one row whose status is the latest attempt. */
export async function resendLeadConfirmation(leadId: number, actorId: number, logId?: number): Promise<SendOutcome> {
  const lead = await prisma.platformLead.findUnique({ where: { id: leadId }, select: { id: true, name: true, institution: true, email: true, institutionType: true } });
  if (!lead) throw new LeadHttpError(404, { message: "লিড পাওয়া যায়নি। / Lead not found." });
  if (!lead.email) throw new LeadHttpError(400, { message: "এই লিডের কোনো ইমেইল নেই। / This lead has no email." });
  const settings = await readConfirm();
  if (!demoFor(settings, lead.institutionType).url) {
    throw new LeadHttpError(400, { message: "আগে সেটিংসে ডেমো লিংক দিন। / Add the demo link in settings first." });
  }
  const result = await deliver(settings, lead, lead.email);
  const status: ConfirmLogStatus = result.success ? "sent" : "failed";
  const error = result.success ? null : result.error ?? "পাঠানো যায়নি";

  const target = await prisma.platformLeadActivity.findFirst({
    where: logId ? { ...confirmRowOf(lead.id), id: logId } : confirmRowOf(lead.id),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, meta: true },
  });
  if (!target) {
    await logConfirmation(lead.id, lead.email, status, error, actorId);
    return result;
  }
  const old = (target.meta && typeof target.meta === "object" && !Array.isArray(target.meta) ? target.meta : {}) as Record<string, unknown>;
  const body = result.success
    ? `কনফার্মেশন ইমেইল আবার পাঠানো হয়েছে: ${lead.email}`
    : `কনফার্মেশন ইমেইল আবার পাঠানো যায়নি (${lead.email}): ${error}`;
  await prisma.platformLeadActivity.update({
    where: { id: target.id },
    data: {
      body, actorId,
      meta: {
        ...old, auto: CONFIRM_LOG_KEY, success: result.success, status, to: lead.email, error, manual: true,
        resentAt: new Date().toISOString(), resendCount: (typeof old.resendCount === "number" ? old.resendCount : 0) + 1,
      } as Prisma.InputJsonObject,
    },
  }).catch((e) => logger.error("Lead confirmation activity update failed", e));
  // Rows that older resends added as separate entries are folded into this one.
  await prisma.platformLeadActivity.deleteMany({
    where: { AND: [confirmRowOf(lead.id), { id: { not: target.id } }, { meta: { path: ["manual"], equals: true } }] },
  }).catch((e) => logger.error("Lead confirmation duplicate cleanup failed", e));
  return result;
}

/** "টেস্ট ইমেইল পাঠান" — the saved template to any address, even when switched off. */
export async function sendTestConfirmation(to: string, institutionType?: string | null) {
  const settings = await readConfirm();
  return deliver(settings, { name: "টেস্ট ব্যক্তি", institution: "টেস্ট প্রতিষ্ঠান", institutionType }, to);
}

/* ======================= SMS (no email given) ======================= */
/** meta.auto of the timeline row written for a demo-link SMS. */
export const CONFIRM_SMS_LOG_KEY = "confirm_sms";

/** The demo link (+ login note) as a plain SMS, for leads who left email blank. */
export function buildDemoSms(settings: ConfirmSettings, lead: ConfirmLead): string | null {
  const demo = demoFor(settings, lead.institutionType);
  if (!demo.url) return null;
  return [`আসসালামু আলাইকুম, ${lead.name}। EMS ফ্রি ডেমো দেখুন: ${demo.url}`, demo.note ?? "", "— Hikmah IT"]
    .filter(Boolean).join("\n");
}

/** Same switch and demo link as the confirmation email, sent through the
 * platform SMS gateway (Settings → SMS) that the team alerts already use.
 * PRODUCTION ONLY, never throws. Returns true when delivered. */
export async function sendLeadDemoSms(lead: ConfirmLead, opts: { again?: boolean } = {}): Promise<boolean> {
  if (env.nodeEnv !== "production" || !lead.phone || lead.email) return false;
  const settings = await readConfirm();
  if (!settings.enabled) return false;
  const text = buildDemoSms(settings, lead);
  if (!text) return false;
  if (opts.again && lead.id) {
    // Anti-spam: a quick repeat request doesn't text the same number twice.
    const recent = await prisma.platformLeadActivity.findFirst({
      where: {
        AND: [
          { leadId: lead.id, createdAt: { gte: new Date(Date.now() - CONFIRM_RESEND_GUARD_MS) } },
          { meta: { path: ["auto"], equals: CONFIRM_SMS_LOG_KEY } },
          { meta: { path: ["success"], equals: true } },
        ],
      },
      select: { id: true },
    });
    if (recent) return false;
  }
  let success = false;
  let error: string | null = null;
  try {
    const config = await platformSettingsService.resolveSmsConfig().catch(() => null);
    const res = await smsService.send({ to: lead.phone, message: text }, config);
    // No gateway -> the service only prints to the console; not a delivery.
    success = res.success && res.provider !== "console-dev-log";
    if (!success) error = res.success ? "SMS গেটওয়ে কনফিগার করা নেই" : res.errorMessage || "পাঠানো যায়নি";
  } catch (e) {
    error = String((e as Error)?.message || e);
  }
  if (!success) logger.warn("Lead demo SMS failed", { leadId: lead.id, error });
  if (lead.id) {
    await prisma.platformLeadActivity.create({
      data: {
        leadId: lead.id, type: "NOTE",
        body: success ? `ডেমো লিংক SMS-এ পাঠানো হয়েছে (ইমেইল দেওয়া হয়নি): ${lead.phone}` : `ডেমো লিংকের SMS পাঠানো যায়নি (${lead.phone}): ${error ?? ""}`.trim(),
        meta: { auto: CONFIRM_SMS_LOG_KEY, success, to: lead.phone, error, again: opts.again === true },
      },
    }).catch((e) => logger.error("Lead demo SMS activity failed", e));
  }
  return success;
}

/** Email when the lead gave one, otherwise the demo link by SMS. */
export function notifyLeadConfirmation(lead: ConfirmLead, opts: { again?: boolean } = {}): void {
  if (lead.email) sendLeadConfirmation(lead, opts).catch((error) => logger.error("Lead confirmation email failed", error));
  else sendLeadDemoSms(lead, opts).catch((error) => logger.error("Lead demo SMS failed", error));
}
