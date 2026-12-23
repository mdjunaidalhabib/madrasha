import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { HttpStatus } from "../../shared/constants";
import { teacherService } from "./teacher.service";
import { t } from "../../shared/i18n";
import { BadRequestError } from "../../shared/errors";
import { teacherPortalAdminService } from "./teacher-portal-admin.service";

export const createTeacher = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const id = await teacherService.createTeacher(req.body, madrasaId);

  return ApiResponse.success(res, {
    message: t({ bn: "শিক্ষক তৈরি হয়েছে", en: "Teacher created successfully" }),
    statusCode: HttpStatus.CREATED,
    extra: { id },
  });
});

export const bulkCreateTeachers = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const teachers = Array.isArray(req.body?.teachers) ? req.body.teachers : [];
  const result = await teacherService.bulkCreateTeachers(teachers, madrasaId);

  return ApiResponse.success(res, {
    message: t({ bn: "শিক্ষকদের তথ্য প্রক্রিয়া করা হয়েছে", en: "Teachers processed successfully" }),
    statusCode: HttpStatus.CREATED,
    extra: result,
  });
});

export const getTeachers = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const data = await teacherService.listTeachers(madrasaId);
  return ApiResponse.success(res, { data });
});

export const getTeacherDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const data = await teacherService.getDashboardSummary(madrasaId);
  return ApiResponse.success(res, { data });
});

export const getTeacherById = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const data = await teacherService.getTeacherDetail(Number(req.params.id), madrasaId);
  return ApiResponse.success(res, { data });
});

export const updateTeacher = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const affectedRows = await teacherService.updateTeacher(Number(req.params.id), madrasaId, req.body);

  return ApiResponse.success(res, {
    message: t({ bn: "শিক্ষকের তথ্য আপডেট হয়েছে", en: "Teacher updated successfully" }),
    extra: { affectedRows },
  });
});

export const updateTeachersBulk = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const teachers = Array.isArray(req.body?.teachers) ? req.body.teachers : [];
  const result = await teacherService.updateTeachersBulk(teachers, madrasaId);

  return ApiResponse.success(res, {
    message: t({ bn: "একসাথে আপডেট প্রক্রিয়া সম্পন্ন হয়েছে", en: "Bulk update processed" }),
    extra: result,
  });
});

export const deleteTeacher = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const affectedRows = await teacherService.deleteTeacher(Number(req.params.id), madrasaId);

  return ApiResponse.success(res, {
    message: t({ bn: "শিক্ষক মুছে ফেলা হয়েছে", en: "Teacher deleted" }),
    extra: { affectedRows },
  });
});

/* NAMES BULK (নাম (৩ ভাষা) page) */
export const updateTeacherNamesBulk = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const data = await teacherService.updateNamesBulk(madrasaId, req.body.items || []);
  return ApiResponse.success(res, { message: t({ bn: "শিক্ষকদের নাম আপডেট হয়েছে", en: "Teacher names updated" }), data });
});

/* ক্রম সাজান (display order, not registration no) */
export const reorderTeachers = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = req.tenant?.madrasa_id;
  const data = await teacherService.reorderTeachers(madrasaId, req.body.ids || []);
  return ApiResponse.success(res, { message: t({ bn: "শিক্ষকদের ক্রম আপডেট হয়েছে", en: "Teacher order updated" }), data });
});

/* শিক্ষক পোর্টাল login controls (teachers.update) */
const portalTeacherId = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new BadRequestError(t({ bn: "id সঠিক নয়", en: "id is invalid" }));
  return id;
};

export const getTeacherPortal = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const data = await teacherPortalAdminService.getStatus(req.tenant!.madrasa_id, portalTeacherId(req));
  return ApiResponse.success(res, { data });
});

export const resetTeacherPortalPassword = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.body?.reset_confirmed !== true) {
    throw new BadRequestError(t({ bn: "রিসেট নিশ্চিত করুন", en: "Please confirm the reset" }));
  }
  const data = await teacherPortalAdminService.resetPassword(req.tenant!.madrasa_id, portalTeacherId(req), req.user!.id);
  return ApiResponse.success(res, {
    message: t({ bn: "পাসওয়ার্ড রিসেট হয়েছে", en: "Password reset" }),
    data,
  });
});

export const setTeacherPortalStatus = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.body?.is_active !== "boolean") {
    throw new BadRequestError(t({ bn: "is_active (true/false) আবশ্যক", en: "is_active (true/false) is required" }));
  }
  const data = await teacherPortalAdminService.setStatus(req.tenant!.madrasa_id, portalTeacherId(req), req.body.is_active, req.user!.id);
  return ApiResponse.success(res, {
    message: req.body.is_active
      ? t({ bn: "শিক্ষক পোর্টাল চালু করা হয়েছে", en: "Teacher portal enabled" })
      : t({ bn: "শিক্ষক পোর্টাল বন্ধ করা হয়েছে", en: "Teacher portal disabled" }),
    data,
  });
});
