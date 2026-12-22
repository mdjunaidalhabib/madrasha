import { Request, Response } from "express";
import { TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { ApiResponse } from "../../shared/responses";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { parseDto, positiveIntParam } from "./donor-member.dto";
import {
  areaBodySchema,
  assignAreaCollectorSchema,
  assignMembersSchema,
  collectorBodySchema,
  collectorsReportQuerySchema,
  handoverBodySchema,
  idOrderSchema,
  receiptBookBodySchema,
  reminderLogsQuerySchema,
  reminderSettingsSchema,
  reminderTargetSchema,
  voidBodySchema,
} from "./donor-member-ops.dto";
import { donorMemberOpsService } from "./donor-member-ops.service";
import { resolveDonorScope } from "./donor-member.scope";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};
const userIdOf = (req: Request): number | null => (req.user?.id ? Number(req.user.id) : null);
const idParam = (req: Request) => positiveIntParam(req.params.id);

const svc = donorMemberOpsService;

/* ================= areas ================= */

export const createArea = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.createArea(getMadrasaId(req), userIdOf(req), parseDto(areaBodySchema, req.body));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "এলাকা যোগ হয়েছে", en: "Area added" }), data });
});

export const updateArea = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.updateArea(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(areaBodySchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "এলাকা আপডেট হয়েছে", en: "Area updated" }), data });
});

export const deleteArea = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.deleteArea(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "এলাকা মুছে ফেলা হয়েছে", en: "Area deleted" }), data });
});

export const reorderAreas = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(idOrderSchema, req.body);
  const data = await svc.reorderAreas(getMadrasaId(req), userIdOf(req), body.ids);
  ApiResponse.success(res, { message: t({ bn: "ক্রম সংরক্ষণ হয়েছে", en: "Order saved" }), data });
});

export const assignAreaCollector = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.assignAreaCollector(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(assignAreaCollectorSchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "এলাকার সদস্যদের আদায়কারী নির্ধারণ হয়েছে", en: "Collector assigned to the area's members" }), data });
});

/* ================= collectors ================= */

export const listCollectors = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.listCollectors(getMadrasaId(req)) });
});

export const getCollector = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.getCollector(getMadrasaId(req), idParam(req)) });
});

export const listLinkableUsers = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.linkableUsers(getMadrasaId(req)) });
});

export const createCollector = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.createCollector(getMadrasaId(req), userIdOf(req), parseDto(collectorBodySchema, req.body));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "আদায়কারী যোগ হয়েছে", en: "Collector added" }), data });
});

export const updateCollector = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.updateCollector(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(collectorBodySchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "আদায়কারীর তথ্য আপডেট হয়েছে", en: "Collector updated" }), data });
});

export const deleteCollector = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.deleteCollector(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "আদায়কারী মুছে ফেলা হয়েছে", en: "Collector deleted" }), data });
});

export const assignCollectorMembers = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(assignMembersSchema, req.body);
  const data = await svc.assignMembers(getMadrasaId(req), userIdOf(req), idParam(req), body.memberNos);
  ApiResponse.success(res, { message: t({ bn: "সদস্যদের আদায়কারী পরিবর্তন হয়েছে", en: "Members reassigned" }), data });
});

export const getPending = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.pending(getMadrasaId(req), idParam(req)) });
});

export const createHandover = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.createHandover(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(handoverBodySchema, req.body));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "জমা গ্রহণ করা হয়েছে", en: "Hand-over received" }), data });
});

export const listHandovers = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.listHandovers(getMadrasaId(req), idParam(req)) });
});

export const getHandover = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.getHandover(getMadrasaId(req), idParam(req)) });
});

export const deleteHandover = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.deleteHandover(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "জমা বাতিল করা হয়েছে", en: "Hand-over cancelled" }), data });
});

export const getMyCollector = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.myCollector(getMadrasaId(req), userIdOf(req)) });
});

/* ================= receipt books ================= */

export const listBooks = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.listBooks(getMadrasaId(req), await resolveDonorScope(req)) });
});

export const createBook = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.createBook(getMadrasaId(req), userIdOf(req), parseDto(receiptBookBodySchema, req.body));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "রসিদ বই যোগ হয়েছে", en: "Receipt book added" }), data });
});

export const updateBook = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.updateBook(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(receiptBookBodySchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "রসিদ বই আপডেট হয়েছে", en: "Receipt book updated" }), data });
});

export const deleteBook = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.deleteBook(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "রসিদ বই মুছে ফেলা হয়েছে", en: "Receipt book deleted" }), data });
});

export const getBookLeaves = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.leaves(getMadrasaId(req), idParam(req)) });
});

export const addVoid = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.addVoid(getMadrasaId(req), userIdOf(req), idParam(req), parseDto(voidBodySchema, req.body));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "পাতা বাতিল করা হয়েছে", en: "Leaf voided" }), data });
});

export const removeVoid = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.removeVoid(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "বাতিল পাতা ফিরিয়ে আনা হয়েছে", en: "Void removed" }), data });
});

/* ================= reminders ================= */

export const getReminderSettings = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.getReminderSettings(getMadrasaId(req)) });
});

export const updateReminderSettings = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.updateReminderSettings(getMadrasaId(req), userIdOf(req), parseDto(reminderSettingsSchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "রিমাইন্ডার সেটিংস সংরক্ষণ হয়েছে", en: "Reminder settings saved" }), data });
});

export const previewReminders = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.previewReminders(getMadrasaId(req), parseDto(reminderTargetSchema, req.body)) });
});

export const sendReminders = asyncHandler(async (req: Request, res: Response) => {
  const data = await svc.sendReminders(getMadrasaId(req), userIdOf(req), parseDto(reminderTargetSchema, req.body));
  ApiResponse.success(res, { message: t({ bn: "রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Reminder SMS sent" }), data });
});

export const getReminderLogs = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.reminderLogs(getMadrasaId(req), parseDto(reminderLogsQuerySchema, req.query)) });
});

/* ================= reports ================= */

export const getCollectorsReport = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.collectorsReport(getMadrasaId(req), parseDto(collectorsReportQuerySchema, req.query)) });
});

export const getReceiptAudit = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await svc.receiptAudit(getMadrasaId(req)) });
});
