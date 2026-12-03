import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { BadRequestError, TenantNotFoundInRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { carryForwardService } from "./carry-forward.service";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

const positiveId = (value: unknown, label: string) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new BadRequestError(`Invalid ${label}`);
  return id;
};

/** GET - চলতি সেশনের বকেয়া / আগের সেশনের বকেয়া / মোট বকেয়া for one student. */
export const getStudentDues = asyncHandler(async (req: Request, res: Response) => {
  const data = await carryForwardService.getStudentDues(getMadrasaId(req), positiveId(req.params.studentId, "student id"));
  return ApiResponse.success(res, { data });
});

/** POST - carry this student's open earlier-session dues into their current session. */
export const carryStudentDues = asyncHandler(async (req: Request, res: Response) => {
  const data = await carryForwardService.carryForStudent(getMadrasaId(req), positiveId(req.params.studentId, "student id"), {
    source: "MANUAL",
    userId: req.user?.id ?? null,
  });
  return ApiResponse.success(res, {
    message: t({ bn: "আগের সেশনের বকেয়া স্থানান্তর করা হয়েছে", en: "Previous session dues carried forward" }),
    data,
  });
});

/** POST - same, for every enrolled student of a session (optionally one class). */
export const carrySessionDues = asyncHandler(async (req: Request, res: Response) => {
  const classId = req.body?.class_id ? positiveId(req.body.class_id, "class id") : undefined;
  const data = await carryForwardService.carryForSession(getMadrasaId(req), positiveId(req.params.sessionId, "session id"), {
    source: "MANUAL",
    userId: req.user?.id ?? null,
    classId,
  });
  return ApiResponse.success(res, {
    message: t({ bn: "আগের সেশনের বকেয়া স্থানান্তর সম্পন্ন হয়েছে", en: "Previous session dues carried forward" }),
    data,
  });
});

export const payPreviousDues = asyncHandler(async (req: Request, res: Response) => {
  const data = await carryForwardService.payPreviousDues(
    getMadrasaId(req),
    positiveId(req.params.studentId, "student id"),
    req.user?.id,
    req.body,
  );
  return ApiResponse.success(res, {
    message: t({ bn: "আগের সেশনের বকেয়া জমা নেওয়া হয়েছে", en: "Previous session due collected" }),
    data,
  });
});

export const waivePreviousDues = asyncHandler(async (req: Request, res: Response) => {
  const data = await carryForwardService.waivePreviousDues(
    getMadrasaId(req),
    positiveId(req.params.studentId, "student id"),
    req.user?.id,
    req.body,
  );
  return ApiResponse.success(res, {
    message: t({ bn: "আগের সেশনের বকেয়া মওকুফ করা হয়েছে", en: "Previous session due waived" }),
    data,
  });
});
