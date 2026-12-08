import { Request, Response } from "express";
import { TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { userHasPermission } from "../../shared/middleware/rbac.middleware";
import { ApiResponse } from "../../shared/responses";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import {
  attendanceBodySchema,
  cancelBodySchema,
  createBodySchema,
  deleteBodySchema,
  listQuerySchema,
  materialBodySchema,
  parseDto,
  positiveIdParam,
  recordingBodySchema,
  recordingsQuerySchema,
  reportQuerySchema,
  statsQuerySchema,
  updateBodySchema,
} from "./online-class.dto";
import { onlineClassService } from "./online-class.service";
import type { ActorScope } from "./online-class.types";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

const userIdOf = (req: Request): number | null => (req.user?.id ? Number(req.user.id) : null);

/** Teacher-linked users without online_class.manage only see their own classes. */
const scopeOf = async (req: Request): Promise<ActorScope> =>
  onlineClassService.resolveScope(getMadrasaId(req), userIdOf(req), await userHasPermission(req, "online_class.manage"));

const idParam = (req: Request) => positiveIdParam(req.params.id);

export const getFormOptions = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await onlineClassService.formOptions(getMadrasaId(req)) });
});

export const getStats = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(statsQuerySchema, req.query);
  ApiResponse.success(res, { data: await onlineClassService.stats(getMadrasaId(req), await scopeOf(req), q.session) });
});

export const listOnlineClasses = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(listQuerySchema, req.query);
  ApiResponse.success(res, { data: await onlineClassService.list(getMadrasaId(req), await scopeOf(req), q) });
});

export const previewOnlineClasses = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(createBodySchema, req.body);
  ApiResponse.success(res, { data: await onlineClassService.preview(getMadrasaId(req), body) });
});

export const createOnlineClasses = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(createBodySchema, req.body);
  const data = await onlineClassService.create(getMadrasaId(req), userIdOf(req), body);
  ApiResponse.success(res, {
    statusCode: 201,
    message: t({ bn: `${data.created}টি অনলাইন ক্লাস তৈরি হয়েছে`, en: `${data.created} online class(es) created` }),
    data,
  });
});

export const getOnlineClass = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await onlineClassService.detail(getMadrasaId(req), await scopeOf(req), idParam(req)) });
});

export const updateOnlineClass = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(updateBodySchema, req.body);
  const data = await onlineClassService.update(getMadrasaId(req), await scopeOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "অনলাইন ক্লাস আপডেট হয়েছে", en: "Online class updated" }), data });
});

export const cancelOnlineClass = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(cancelBodySchema, req.body);
  const data = await onlineClassService.cancel(getMadrasaId(req), await scopeOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "অনলাইন ক্লাস বাতিল করা হয়েছে", en: "Online class cancelled" }), data });
});

export const restoreOnlineClass = asyncHandler(async (req: Request, res: Response) => {
  const data = await onlineClassService.restore(getMadrasaId(req), await scopeOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "অনলাইন ক্লাস পুনরায় চালু হয়েছে", en: "Online class restored" }), data });
});

export const deleteOnlineClass = asyncHandler(async (req: Request, res: Response) => {
  // Some HTTP clients drop DELETE bodies - ?apply_to_series=true works too.
  const body = parseDto(deleteBodySchema, {
    apply_to_series: req.body?.apply_to_series ?? (req.query.apply_to_series === "true" ? true : undefined),
  });
  const data = await onlineClassService.remove(getMadrasaId(req), await scopeOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "অনলাইন ক্লাস মুছে ফেলা হয়েছে", en: "Online class deleted" }), data });
});

export const getAttendance = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await onlineClassService.attendance(getMadrasaId(req), await scopeOf(req), idParam(req)) });
});

export const saveAttendance = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(attendanceBodySchema, req.body);
  const data = await onlineClassService.saveAttendance(getMadrasaId(req), await scopeOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "হাজিরা সংরক্ষণ হয়েছে", en: "Attendance saved" }), data });
});

export const notifyAbsent = asyncHandler(async (req: Request, res: Response) => {
  const data = await onlineClassService.notifyAbsent(getMadrasaId(req), await scopeOf(req), idParam(req));
  ApiResponse.success(res, {
    message: t({ bn: `${data.sent}টি SMS পাঠানোর জন্য সারিতে রাখা হয়েছে`, en: `${data.sent} SMS queued` }),
    data,
  });
});

export const setRecording = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(recordingBodySchema, req.body);
  const data = await onlineClassService.setRecording(getMadrasaId(req), await scopeOf(req), idParam(req), body.recording_url);
  ApiResponse.success(res, { message: t({ bn: "রেকর্ডিং লিংক সংরক্ষণ হয়েছে", en: "Recording link saved" }), data });
});

export const addMaterial = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(materialBodySchema, req.body);
  const data = await onlineClassService.addMaterial(getMadrasaId(req), await scopeOf(req), idParam(req), body);
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "উপকরণ যোগ হয়েছে", en: "Material added" }), data });
});

export const deleteMaterial = asyncHandler(async (req: Request, res: Response) => {
  const data = await onlineClassService.removeMaterial(
    getMadrasaId(req),
    await scopeOf(req),
    idParam(req),
    positiveIdParam(req.params.materialId),
  );
  ApiResponse.success(res, { message: t({ bn: "উপকরণ মুছে ফেলা হয়েছে", en: "Material deleted" }), data });
});

export const listRecordings = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(recordingsQuerySchema, req.query);
  ApiResponse.success(res, { data: await onlineClassService.recordings(getMadrasaId(req), await scopeOf(req), q) });
});

export const getReport = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(reportQuerySchema, req.query);
  ApiResponse.success(res, { data: await onlineClassService.report(getMadrasaId(req), await scopeOf(req), q) });
});
