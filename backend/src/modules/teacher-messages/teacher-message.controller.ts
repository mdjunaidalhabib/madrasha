import { Request, Response } from "express";
import { z, ZodTypeAny } from "zod";
import { ApiError, ValidationError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { localizeZodFlatten } from "../../shared/validators/messages";
import { teacherMessageService } from "./teacher-message.service";
import { teacherPortalSettingService } from "./teacher-portal-setting.service";

const parse = <S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ValidationError(t({ bn: "তথ্য যাচাই ব্যর্থ হয়েছে", en: "Validation failed" }), localizeZodFlatten(result.error.flatten()));
  }
  return result.data;
};

const respondWithError = (res: Response, error: unknown, logTag: string) => {
  if (error instanceof ApiError) {
    const body: Record<string, unknown> = { success: false, message: error.message };
    if (error instanceof ValidationError) body.errors = error.details;
    else if (error.details && typeof error.details === "object" && !Array.isArray(error.details)) Object.assign(body, error.details);
    return res.status(error.statusCode).json(body);
  }
  logger.error(logTag, error);
  return res
    .status(HttpStatus.INTERNAL_SERVER_ERROR)
    .json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।", en: "Something went wrong. Please try again." }) });
};

const handle =
  (logTag: string, fn: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      respondWithError(res, err, logTag);
    }
  };

const id = z.coerce.number().int().positive();

export const settingsUpdateSchema = z
  .object({
    guardianMessaging: z.boolean().optional(),
    teacherSms: z.boolean().optional(),
    smsDailyLimit: z.coerce.number().int().min(0).max(10000).optional(),
    onlineClassCreate: z.boolean().optional(),
  })
  .strip();

const listQuerySchema = z.object({
  teacher_id: id.optional(),
  class_id: id.optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const idParam = (value: unknown) => parse(z.object({ id }), { id: value }).id;

/* ================= /teacher-portal-settings ================= */

export const getTeacherPortalSettings = handle("TEACHER PORTAL SETTINGS GET ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalSettingService.get(req.tenant!.madrasa_id) });
});

export const updateTeacherPortalSettings = handle("TEACHER PORTAL SETTINGS UPDATE ERROR:", async (req, res) => {
  const body = parse(settingsUpdateSchema, req.body);
  const data = await teacherPortalSettingService.update(req.tenant!.madrasa_id, req.user?.id ?? null, body);
  res.json({ success: true, message: t({ bn: "শিক্ষক পোর্টাল সেটিংস সংরক্ষণ করা হয়েছে", en: "Teacher portal settings saved" }), data });
});

/* ================= /teacher-messages ================= */

export const listTeacherMessages = handle("TEACHER MESSAGES LIST ERROR:", async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  res.json({ success: true, data: await teacherMessageService.adminList(req.tenant!.madrasa_id, q) });
});

export const getTeacherMessage = handle("TEACHER MESSAGE DETAIL ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherMessageService.adminDetail(req.tenant!.madrasa_id, idParam(req.params.id)) });
});

export const deleteTeacherMessage = handle("TEACHER MESSAGE DELETE ERROR:", async (req, res) => {
  const data = await teacherMessageService.adminDelete(req.tenant!.madrasa_id, req.user?.id ?? null, idParam(req.params.id));
  res.json({ success: true, message: t({ bn: "বার্তাটি সরিয়ে দেওয়া হয়েছে", en: "Message removed" }), data });
});
