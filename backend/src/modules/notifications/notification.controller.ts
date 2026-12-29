import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { BadRequestError, TenantNotFoundInRequestError } from "../../shared/errors";
import { publicSendError } from "../../shared/notifications/send-error.util";
import { notificationService } from "./notification.service";
import { t } from "../../shared/i18n";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

export const sendNotification = asyncHandler(async (req: Request, res: Response) => {
  const sent = await notificationService.send(getMadrasaId(req), req.user?.id, req.body);
  const results = sent.results.map((r) => ("error" in r ? { ...r, error: publicSendError(r.error, req.body.channel) } : r));
  const data = { ...sent, results };
  return ApiResponse.success(res, { message: t({ bn: "নোটিফিকেশন প্রক্রিয়া করা হয়েছে", en: "Notification(s) processed" }), data });
});

export const resendNotification = asyncHandler(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) {
    throw new BadRequestError(t({ bn: "আইডি সঠিক নয়", en: "Invalid id" }));
  }
  const data = await notificationService.resend(getMadrasaId(req), id);
  return ApiResponse.success(res, { message: t({ bn: "আবার পাঠানো হয়েছে", en: "Sent again" }), data });
});

export const getFailedSmsSummary = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getFailedSmsSummary(getMadrasaId(req), req.query.days);
  return ApiResponse.success(res, { data });
});

export const resendFailedNotifications = asyncHandler(async (req: Request, res: Response) => {
  // One activity row per press: only the first batch carries the total.
  if (!req.body?.batchTotal) res.locals.skipActivityLog = true;
  const data = await notificationService.resendMany(getMadrasaId(req), req.body?.ids);
  return ApiResponse.success(res, { data });
});

export const getFailedSmsCount = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.countFailedSms(getMadrasaId(req), req.query.period);
  return ApiResponse.success(res, { data });
});

export const deleteFailedSms = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.deleteFailedSms(getMadrasaId(req), req.query.period, req.query.upToId);
  if (!data.deleted) res.locals.skipActivityLog = true;
  return ApiResponse.success(res, { data });
});

export const getNotifications = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.list(getMadrasaId(req), req.query as any);
  res.json({ success: true, data });
});

export const getNotificationDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getDashboardSummary(getMadrasaId(req));
  res.json({ success: true, data });
});

export const getAudienceStudents = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getAudienceStudents(getMadrasaId(req), req.query as any);
  return ApiResponse.success(res, { data });
});

export const getAudienceTeachers = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getAudienceTeachers(getMadrasaId(req));
  return ApiResponse.success(res, { data });
});

export const getAudienceResults = asyncHandler(async (req: Request, res: Response) => {
  const examId = Number(req.query.examId);
  const classId = Number(req.query.classId);
  const data = await notificationService.getAudienceResults(getMadrasaId(req), examId, classId);
  return ApiResponse.success(res, { data });
});

export const getNotificationSettings = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getSettings(getMadrasaId(req));
  return ApiResponse.success(res, { data });
});

export const updateNotificationSetting = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.updateSetting(
    getMadrasaId(req),
    req.params.eventKey,
    req.body,
  );
  return ApiResponse.success(res, { message: t({ bn: "সেটিং সংরক্ষণ করা হয়েছে", en: "Setting saved" }), data });
});

export const updateNotificationMasterSetting = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.setMasterEnabled(getMadrasaId(req), !!req.body.enabled);
  return ApiResponse.success(res, { message: t({ bn: "সেটিং সংরক্ষণ করা হয়েছে", en: "Setting saved" }), data });
});
