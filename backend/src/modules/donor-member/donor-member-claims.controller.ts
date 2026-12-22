import { NextFunction, Request, Response } from "express";
import { ForbiddenError, TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { ApiResponse } from "../../shared/responses";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { portalSettingsSchema } from "../donor-portal/donor-portal.dto";
import { donorPortalService } from "../donor-portal/donor-portal.service";
import { approveClaimSchema, claimListQuerySchema, rejectClaimSchema } from "./donor-member-claims.dto";
import { donorMemberClaimsService } from "./donor-member-claims.service";
import { parseDto, positiveIntParam } from "./donor-member.dto";
import { isOwnScope } from "./donor-member-ops.rules";
import { resolveDonorScope } from "./donor-member.scope";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};
const userIdOf = (req: Request): number | null => (req.user?.id ? Number(req.user.id) : null);
const idParam = (req: Request) => positiveIntParam(req.params.id);
const memberNoParam = (req: Request) => positiveIntParam(req.params.memberNo, t({ bn: "সদস্য নং", en: "Member no" }));

/** Online claims are an office job: an own-scoped আদায়কারী (own without read) never sees them. */
export const rejectOwnScoped = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (isOwnScope(await resolveDonorScope(req))) {
    throw new ForbiddenError(t({ bn: "অনলাইন আবেদন দেখার অনুমতি আপনার নেই", en: "You may not review online claims" }));
  }
  next();
});

/* ================= claims (perm donor_member.collect) ================= */

export const listClaims = asyncHandler(async (req: Request, res: Response) => {
  const query = parseDto(claimListQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberClaimsService.list(getMadrasaId(req), query) });
});

export const getPendingCount = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorMemberClaimsService.pendingCount(getMadrasaId(req)) });
});

export const approveClaim = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(approveClaimSchema, req.body);
  const data = await donorMemberClaimsService.approve(getMadrasaId(req), userIdOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "আবেদন অনুমোদন করা হয়েছে — চাঁদা জমা হয়েছে", en: "Claim approved — payment recorded" }), data });
});

export const rejectClaim = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(rejectClaimSchema, req.body);
  const data = await donorMemberClaimsService.reject(getMadrasaId(req), userIdOf(req), idParam(req), body);
  ApiResponse.success(res, { message: t({ bn: "আবেদন বাতিল করা হয়েছে", en: "Claim rejected" }), data });
});

/* ================= portal (perm donor_member.manage) ================= */

export const getPortalSettings = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, { data: await donorPortalService.getSettings(getMadrasaId(req)) });
});

export const updatePortalSettings = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(portalSettingsSchema, req.body);
  const data = await donorPortalService.updateSettings(getMadrasaId(req), userIdOf(req), body);
  ApiResponse.success(res, { message: t({ bn: "পোর্টালের সেটিংস সংরক্ষণ হয়েছে", en: "Portal settings saved" }), data });
});

export const getMemberPortal = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  ApiResponse.success(res, { data: await donorPortalService.accountStatus(getMadrasaId(req), memberNoParam(req)) });
});

export const resetMemberPortalPassword = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const data = await donorPortalService.resetPassword(getMadrasaId(req), userIdOf(req), memberNoParam(req));
  ApiResponse.success(res, { message: t({ bn: "পাসওয়ার্ড রিসেট হয়েছে", en: "Password reset" }), data });
});
