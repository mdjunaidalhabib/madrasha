import { Request, Response } from "express";
import { TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { ApiResponse } from "../../shared/responses";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import {
  collectionQuerySchema,
  createMemberSchema,
  duesQuerySchema,
  listQuerySchema,
  parseDto,
  paymentBodySchema,
  pledgeBodySchema,
  positiveIntParam,
  typeBodySchema,
  typeOrderSchema,
  updateMemberSchema,
  waiverBodySchema,
} from "./donor-member.dto";
import { donorMemberService } from "./donor-member.service";
import { donorMemberOpsService } from "./donor-member-ops.service";
import { resolveDonorActor, resolveDonorScope } from "./donor-member.scope";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

const userIdOf = (req: Request): number | null => (req.user?.id ? Number(req.user.id) : null);

const memberNoParam = (req: Request) => positiveIntParam(req.params.memberNo, t({ bn: "সদস্য নং", en: "Member no" }));
const idParam = (req: Request) => positiveIntParam(req.params.id);

/* ================= types ================= */

export const listTypes = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.listTypes(getMadrasaId(req)) });
});

export const createType = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(typeBodySchema, req.body);
  const data = await donorMemberService.createType(getMadrasaId(req), userIdOf(req), body);
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "সদস্যের ধরণ যোগ হয়েছে", en: "Member type added" }), data });
});

export const updateType = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(typeBodySchema, req.body);
  const data = await donorMemberService.updateType(getMadrasaId(req), userIdOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "সদস্যের ধরণ আপডেট হয়েছে", en: "Member type updated" }), data });
});

export const deleteType = asyncHandler(async (req: Request, res: Response) => {
  const data = await donorMemberService.deleteType(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "সদস্যের ধরণ মুছে ফেলা হয়েছে", en: "Member type deleted" }), data });
});

export const reorderTypes = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(typeOrderSchema, req.body);
  const data = await donorMemberService.reorderTypes(getMadrasaId(req), userIdOf(req), body.ids);
  ApiResponse.success(res, { message: t({ bn: "ক্রম সংরক্ষণ হয়েছে", en: "Order saved" }), data });
});

/* ================= members ================= */

export const getNextNo = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.nextMemberNo(getMadrasaId(req)) });
});

/** Phase 2: managed এলাকা objects (was string[] in Phase 1). */
export const getAreas = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberOpsService.listAreas(getMadrasaId(req)) });
});

export const listMembers = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(listQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberService.list(getMadrasaId(req), q, await resolveDonorScope(req)) });
});

export const createMember = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(createMemberSchema, req.body);
  const data = await donorMemberService.create(getMadrasaId(req), userIdOf(req), body);
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "দাতা সদস্য যোগ হয়েছে", en: "Donor member added" }), data });
});

export const getMember = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.detail(getMadrasaId(req), memberNoParam(req), await resolveDonorScope(req)) });
});

export const updateMember = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(updateMemberSchema, req.body);
  const data = await donorMemberService.update(getMadrasaId(req), userIdOf(req), memberNoParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "দাতা সদস্যের তথ্য আপডেট হয়েছে", en: "Donor member updated" }), data });
});

export const deleteMember = asyncHandler(async (req: Request, res: Response) => {
  const data = await donorMemberService.remove(getMadrasaId(req), userIdOf(req), memberNoParam(req));
  ApiResponse.success(res, { message: t({ bn: "দাতা সদস্য ট্র্যাশে সরানো হয়েছে", en: "Donor member moved to trash" }), data });
});

export const changePledge = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(pledgeBodySchema, req.body);
  const data = await donorMemberService.changePledge(getMadrasaId(req), userIdOf(req), memberNoParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "অঙ্গীকার আপডেট হয়েছে", en: "Pledge updated" }), data });
});

export const getStatement = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.statement(getMadrasaId(req), memberNoParam(req), await resolveDonorScope(req)) });
});

export const addWaiver = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(waiverBodySchema, req.body);
  const data = await donorMemberService.addWaiver(getMadrasaId(req), userIdOf(req), memberNoParam(req), body);
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "চাঁদা মাফ করা হয়েছে", en: "Period waived" }), data });
});

export const deleteWaiver = asyncHandler(async (req: Request, res: Response) => {
  const data = await donorMemberService.removeWaiver(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "মাফ বাতিল করা হয়েছে", en: "Waiver removed" }), data });
});

/* ================= payments ================= */

export const collectPayment = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(paymentBodySchema, req.body);
  const data = await donorMemberService.collect(getMadrasaId(req), userIdOf(req), memberNoParam(req), body, await resolveDonorActor(req));
  ApiResponse.success(res, { statusCode: 201, message: t({ bn: "চাঁদা গ্রহণ করা হয়েছে", en: "Payment received" }), data });
});

export const getReceipt = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.receipt(getMadrasaId(req), idParam(req), await resolveDonorScope(req)) });
});

export const deletePayment = asyncHandler(async (req: Request, res: Response) => {
  const data = await donorMemberService.deletePayment(getMadrasaId(req), userIdOf(req), idParam(req));
  ApiResponse.success(res, { message: t({ bn: "চাঁদার রসিদ মুছে ফেলা হয়েছে", en: "Payment deleted" }), data });
});

/* ================= reports ================= */

export const getDuesReport = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(duesQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberService.duesReport(getMadrasaId(req), q) });
});

export const getCollectionReport = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(collectionQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberService.collectionReport(getMadrasaId(req), q) });
});

export const getSummary = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberService.summary(getMadrasaId(req)) });
});
