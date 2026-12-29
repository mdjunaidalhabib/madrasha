import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { BadRequestError, TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { publicSendError } from "../../shared/notifications/send-error.util";
import { smsComposeService } from "./sms-compose.service";

const tenantId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

const rowId = (req: Request): number => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) {
    throw new BadRequestError(t({ bn: "আইডি সঠিক নয়", en: "Invalid id" }));
  }
  return id;
};

const saved = () => t({ bn: "সেভ হয়েছে", en: "Saved" });
const deleted = () => t({ bn: "মুছে ফেলা হয়েছে", en: "Deleted" });
const queued = () => t({ bn: "SMS পাঠানোর লাইনে যোগ হয়েছে", en: "SMS added to the sending queue" });

export const enqueueSms = asyncHandler(async (req: Request, res: Response) => {
  const data = await smsComposeService.enqueue(tenantId(req), req.user?.id, req.body ?? {});
  return ApiResponse.created(res, data, queued());
});

export const getSmsQueue = asyncHandler(async (req: Request, res: Response) => {
  const rows = await smsComposeService.list(tenantId(req), req.query.limit);
  const data = rows.map((row) => ({ ...row, lastError: publicSendError(row.lastError) }));
  return ApiResponse.success(res, { data });
});

export const retrySms = asyncHandler(async (req: Request, res: Response) => {
  const data = await smsComposeService.retry(tenantId(req), rowId(req));
  return ApiResponse.success(res, { message: queued(), data });
});

export const getSmsTemplates = asyncHandler(async (req: Request, res: Response) => {
  return ApiResponse.success(res, { data: await smsComposeService.listTemplates(tenantId(req)) });
});

export const createSmsTemplate = asyncHandler(async (req: Request, res: Response) => {
  return ApiResponse.created(res, await smsComposeService.createTemplate(tenantId(req), req.body), saved());
});

export const updateSmsTemplate = asyncHandler(async (req: Request, res: Response) => {
  const data = await smsComposeService.updateTemplate(tenantId(req), rowId(req), req.body);
  return ApiResponse.success(res, { message: saved(), data });
});

export const deleteSmsTemplate = asyncHandler(async (req: Request, res: Response) => {
  await smsComposeService.deleteTemplate(tenantId(req), rowId(req));
  return ApiResponse.message(res, deleted());
});

export const getSmsContacts = asyncHandler(async (req: Request, res: Response) => {
  return ApiResponse.success(res, { data: await smsComposeService.listContacts(tenantId(req)) });
});

export const createSmsContact = asyncHandler(async (req: Request, res: Response) => {
  return ApiResponse.created(res, await smsComposeService.createContact(tenantId(req), req.body), saved());
});

export const updateSmsContact = asyncHandler(async (req: Request, res: Response) => {
  const data = await smsComposeService.updateContact(tenantId(req), rowId(req), req.body);
  return ApiResponse.success(res, { message: saved(), data });
});

export const deleteSmsContact = asyncHandler(async (req: Request, res: Response) => {
  await smsComposeService.deleteContact(tenantId(req), rowId(req));
  return ApiResponse.message(res, deleted());
});
