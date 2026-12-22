import { Request, Response } from "express";
import { TenantNotFoundInRequestError, ValidationError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { ApiResponse } from "../../shared/responses";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { parseDto } from "./donor-member.dto";
import { applyBodySchema, candidatesQuerySchema } from "./donor-member-import.dto";
import { donorMemberImportService } from "./donor-member-import.service";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

const userIdOf = (req: Request): number | null => (req.user?.id ? Number(req.user.id) : null);

/** Group key ("p:01XXXXXXXXX" / "n:<name>"), URL-decoded by express. */
const keyParam = (req: Request): string => {
  const key = String(req.params.key ?? "").trim();
  if (!/^[pn]:.{1,250}$/s.test(key)) throw new ValidationError(t({ bn: "দাতার কী সঠিক নয়", en: "Invalid donor key" }));
  return key;
};

export const getImportCandidates = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(candidatesQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberImportService.candidates(getMadrasaId(req), q) });
});

export const getImportEntries = asyncHandler(async (req: Request, res: Response) => {
  const q = parseDto(candidatesQuerySchema, req.query);
  ApiResponse.success(res, { data: await donorMemberImportService.entries(getMadrasaId(req), keyParam(req), q) });
});

export const applyImport = asyncHandler(async (req: Request, res: Response) => {
  const body = parseDto(applyBodySchema, req.body);
  const data = await donorMemberImportService.apply(getMadrasaId(req), userIdOf(req), body);
  ApiResponse.success(res, {
    message: t({
      bn: `${data.created} জন নতুন সদস্য তৈরি, ${data.payments} টি এন্ট্রি যুক্ত হয়েছে`,
      en: `${data.created} member(s) created, ${data.payments} entr(ies) linked`,
    }),
    data,
  });
});
