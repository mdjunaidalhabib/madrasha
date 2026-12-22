import { Router, Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import type { z, ZodError } from "zod";
import { superAdminMiddleware } from "../../shared/middleware/superAdmin.middleware";
import { prisma } from "../../shared/database/prisma";
import {
  addActivitySchema, analyticsQuerySchema, convertLeadSchema, createLeadSchema, leadFilterSchema,
  leadListQuerySchema, manualLeadSchema, updateLeadSchema,
} from "./lead.validation";
import {
  LeadHttpError, addLeadActivity, convertLead, createManualLead, findLeadsForExport, getLeadBoard,
  getLeadDetail, getLeadSummary, listAssignees, listLeads, submitPublicLead, updateLead,
} from "./lead.service";
import { AnalyticsRangeError, getLeadAnalytics, leadsCsvFilename, leadsToCsv } from "./lead.analytics";
import {
  alertSettingsSchema, createRecipient, createRecipientSchema, deleteRecipient, getAlertSettings,
  notifyNewLead, saveAlertSettings, sendTestLeadAlert, updateRecipient, updateRecipientSchema,
} from "./lead.notify";
import { checkLeadEmail } from "./lead.email-check";
import {
  confirmResendSchema, confirmSettingsSchema, confirmTestSchema, getConfirmSettings, notifyLeadConfirmation, resendLeadConfirmation, saveConfirmSettings,
  sendTestConfirmation,
} from "./lead.confirm";
import { confirmLogQuerySchema, listConfirmLog } from "./lead.confirm-log";
import { vendorPromoService } from "../super-admin/vendor-promo.service";
import { getMetaPixelSettings, getPublicMetaPixelId, metaPixelSettingsSchema, saveMetaPixelSettings } from "./meta-pixel";

const router = Router();

type Handler = (req: Request, res: Response) => Promise<unknown> | unknown;
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch((error) => {
    if (error instanceof LeadHttpError) { res.status(error.status).json(error.body); return; }
    if (error instanceof AnalyticsRangeError) { res.status(400).json({ message: "তারিখের সীমা সঠিক নয়। / Invalid date range." }); return; }
    next(error);
  });
};
const invalid = (message: string, error?: ZodError) =>
  new LeadHttpError(400, { message, ...(error ? { errors: error.flatten().fieldErrors } : {}) });
const parse = <S extends z.ZodTypeAny>(schema: S, value: unknown, message = "সঠিক তথ্য দিন। / Please check your details."): z.output<S> => {
  const result = schema.safeParse(value);
  if (!result.success) throw invalid(message, result.error);
  return result.data;
};
const leadId = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new LeadHttpError(404, { message: "লিড পাওয়া যায়নি। / Lead not found." });
  return id;
};
const adminId = (req: Request) => Number(req.user?.id);

/* ---------- public demo form ---------- */
router.post("/public/leads", rateLimit({
  windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false,
  message: { message: "অনেকবার চেষ্টা করেছেন। কিছুক্ষণ পরে আবার চেষ্টা করুন। / Please try again later." },
}), handle(async (req, res) => {
  const { consent: _consent, website: _website, ...data } = parse(createLeadSchema, req.body, "সঠিক তথ্য ও মোবাইল নম্বর দিন। / Please check your details.");
  // Field codes the demo form turns into its own messages.
  const emailProblem = data.email ? await checkLeadEmail(data.email) : null;
  if (emailProblem) {
    throw new LeadHttpError(400, {
      message: emailProblem.kind === "typo"
        ? `ইমেইলটি সম্ভবত ${emailProblem.suggestion} হবে। / Did you mean ${emailProblem.suggestion}?`
        : "এই ইমেইলের ডোমেইনে মেইল যায় না। সঠিক ইমেইল দিন। / This email's domain cannot receive mail.",
      errors: { email: [emailProblem.kind === "typo" ? `typo:${emailProblem.suggestion}` : "no_mail"] },
    });
  }
  const result = await submitPublicLead(data);
  if (result.kind === "created") {
    notifyNewLead(result.lead);
    notifyLeadConfirmation(result.lead);
  } else {
    // Same phone asked again: no duplicate lead, but the person still gets the
    // demo email (to the newest address) and the team is told it came back.
    // A quick retry (< 10 min) only re-sends the email if it hadn't gone out.
    const lead = await prisma.platformLead.findUnique({ where: { id: result.leadId } });
    if (lead) {
      if (result.kind === "reenquiry") notifyNewLead({ ...lead, message: data.message || lead.message });
      notifyLeadConfirmation(lead, { again: true });
    }
  }
  // Same response whatever happened - never reveal existing lead data.
  res.status(201).json({ message: "আপনার অনুরোধ পেয়েছি। / Your request has been received." });
}));

/* ---------- Meta Pixel for the EMS marketing site (public read) ---------- */
router.get("/public/meta-pixel", handle(async (_req, res) => {
  // Always fresh, so a save in Super Admin works on the next page load.
  res.set("Cache-Control", "no-store");
  res.json({ data: { pixelId: await getPublicMetaPixelId() } });
}));

/* ---------- EMS site contact (footer, call/WhatsApp) — public read ---------- */
router.get("/public/platform-contact", handle(async (_req, res) => {
  // Edited in Super Admin → প্রচার সেটিংস → যোগাযোগ; fresh on every load.
  res.set("Cache-Control", "no-store");
  res.json({ data: await vendorPromoService.getPublicContact() });
}));

/* ---------- super admin (static paths before /:id) ---------- */
router.get("/super/leads/summary", superAdminMiddleware, handle(async (req, res) => {
  res.json({ data: await getLeadSummary(adminId(req)) });
}));

router.get("/super/leads/board", superAdminMiddleware, handle(async (req, res) => {
  res.json(await getLeadBoard(parse(leadFilterSchema, req.query, "ফিল্টার সঠিক নয়। / Invalid filters."), adminId(req)));
}));

router.get("/super/leads/assignees", superAdminMiddleware, handle(async (_req, res) => {
  res.json({ data: await listAssignees() });
}));

router.get("/super/leads/export.csv", superAdminMiddleware, handle(async (req, res) => {
  const leads = await findLeadsForExport(parse(leadFilterSchema, req.query, "ফিল্টার সঠিক নয়। / Invalid filters."), adminId(req));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${leadsCsvFilename()}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(leadsToCsv(leads));
}));

router.get("/super/leads/analytics", superAdminMiddleware, handle(async (req, res) => {
  const { from, to } = parse(analyticsQuerySchema, req.query, "তারিখ সঠিক নয় (YYYY-MM-DD)। / Invalid date (YYYY-MM-DD).");
  res.json({ data: await getLeadAnalytics(from, to) });
}));

/* ---------- new-lead alert settings (Super Admin → Settings → লিড সতর্কতা) ---------- */
const recipientId = (req: Request) => {
  const id = Number(req.params.recipientId);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new LeadHttpError(404, { message: "প্রাপক পাওয়া যায়নি। / Recipient not found." });
  return id;
};
router.get("/super/leads/alert-settings", superAdminMiddleware, handle(async (_req, res) => {
  res.json({ data: await getAlertSettings() });
}));
router.put("/super/leads/alert-settings", superAdminMiddleware, handle(async (req, res) => {
  res.json({ data: await saveAlertSettings(parse(alertSettingsSchema, req.body, "সেটিংস সঠিক নয়। / Invalid settings.")) });
}));
router.post("/super/leads/alert-settings/recipients", superAdminMiddleware, handle(async (req, res) => {
  const input = parse(createRecipientSchema, req.body, "নাম এবং সঠিক মোবাইল বা ইমেইল দিন। / Give a name and a valid mobile or email.");
  res.status(201).json({ data: await createRecipient(input) });
}));
router.patch("/super/leads/alert-settings/recipients/:recipientId", superAdminMiddleware, handle(async (req, res) => {
  const id = recipientId(req);
  const input = parse(updateRecipientSchema, req.body, "নাম এবং সঠিক মোবাইল বা ইমেইল দিন। / Give a name and a valid mobile or email.");
  res.json({ data: await updateRecipient(id, input) });
}));
router.delete("/super/leads/alert-settings/recipients/:recipientId", superAdminMiddleware, handle(async (req, res) => {
  await deleteRecipient(recipientId(req));
  res.json({ message: "প্রাপক মুছে ফেলা হয়েছে। / Recipient removed." });
}));
router.post("/super/leads/alert-settings/test", superAdminMiddleware, rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false,
  message: { message: "অনেকবার টেস্ট পাঠিয়েছেন। কিছুক্ষণ পরে চেষ্টা করুন। / Too many tests, try again later." },
}), handle(async (_req, res) => {
  res.json({ data: await sendTestLeadAlert() });
}));

/* ---------- confirmation email to the lead (Super Admin → Settings) ---------- */
router.get("/super/leads/confirm-email", superAdminMiddleware, handle(async (_req, res) => {
  res.json({ data: await getConfirmSettings() });
}));
router.put("/super/leads/confirm-email", superAdminMiddleware, handle(async (req, res) => {
  res.json({ data: await saveConfirmSettings(parse(confirmSettingsSchema, req.body, "সেটিংস সঠিক নয়। / Invalid settings.")) });
}));
router.post("/super/leads/confirm-email/test", superAdminMiddleware, rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false,
  message: { message: "অনেকবার টেস্ট পাঠিয়েছেন। কিছুক্ষণ পরে চেষ্টা করুন। / Too many tests, try again later." },
}), handle(async (req, res) => {
  const { to, institutionType } = parse(confirmTestSchema, req.body, "সঠিক ইমেইল দিন। / Give a valid email.");
  res.json({ data: await sendTestConfirmation(to, institutionType) });
}));

/* ---------- Facebook / Meta Pixel (Super Admin → Settings) ---------- */
router.get("/super/leads/meta-pixel", superAdminMiddleware, handle(async (_req, res) => {
  res.json({ data: await getMetaPixelSettings() });
}));
router.put("/super/leads/meta-pixel", superAdminMiddleware, handle(async (req, res) => {
  const data = await saveMetaPixelSettings(parse(metaPixelSettingsSchema, req.body, "সেটিংস সঠিক নয়। / Invalid settings."));
  res.json({ data, message: "Meta Pixel সেটিং সেভ হয়েছে। / Meta Pixel settings saved." });
}));

/* ---------- অটো ইমেইল লগ ---------- */
router.get("/super/leads/confirm-email/log", superAdminMiddleware, handle(async (req, res) => {
  res.json(await listConfirmLog(parse(confirmLogQuerySchema, req.query, "ফিল্টার সঠিক নয়। / Invalid filters.")));
}));

router.get("/super/leads", superAdminMiddleware, handle(async (req, res) => {
  res.json(await listLeads(parse(leadListQuerySchema, req.query, "ফিল্টার সঠিক নয়। / Invalid filters."), adminId(req)));
}));

router.post("/super/leads", superAdminMiddleware, handle(async (req, res) => {
  const input = parse(manualLeadSchema, req.body, "সঠিক তথ্য ও মোবাইল নম্বর দিন। / Please check your details.");
  res.status(201).json({ data: await createManualLead(input, adminId(req)) });
}));

router.get("/super/leads/:id", superAdminMiddleware, handle(async (req, res) => {
  res.json({ data: await getLeadDetail(leadId(req)) });
}));

router.patch("/super/leads/:id", superAdminMiddleware, handle(async (req, res) => {
  const id = leadId(req);
  const input = parse(updateLeadSchema, req.body, "লিড আপডেটের তথ্য সঠিক নয়। / Invalid lead update.");
  res.json({ data: await updateLead(id, input, adminId(req)) });
}));

router.post("/super/leads/:id/activities", superAdminMiddleware, handle(async (req, res) => {
  const id = leadId(req);
  const input = parse(addActivitySchema, req.body, "কার্যক্রমের তথ্য সঠিক নয়। / Invalid activity.");
  res.status(201).json({ data: await addLeadActivity(id, input, adminId(req)) });
}));

router.post("/super/leads/:id/confirm-email/resend", superAdminMiddleware, rateLimit({
  windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { message: "অনেকবার পাঠিয়েছেন। কিছুক্ষণ পরে চেষ্টা করুন। / Too many sends, try again later." },
}), handle(async (req, res) => {
  const { logId } = parse(confirmResendSchema, req.body ?? {}, "সঠিক তথ্য দিন। / Invalid request.");
  res.json({ data: await resendLeadConfirmation(leadId(req), adminId(req), logId) });
}));

router.post("/super/leads/:id/convert", superAdminMiddleware, handle(async (req, res) => {
  const id = leadId(req);
  const { madrasaId } = parse(convertLeadSchema, req.body, "প্রতিষ্ঠান নির্বাচন করুন। / Please choose an institution.");
  res.json({ data: await convertLead(id, madrasaId, adminId(req)) });
}));

export default router;
