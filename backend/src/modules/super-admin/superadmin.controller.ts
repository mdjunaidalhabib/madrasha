import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { logger } from "../../shared/logger/logger";
import { superAdminService } from "./superadmin.service";
import { t } from "../../shared/i18n";

const respondError = (res: Response, error: unknown, logTag?: string) => {
  if (error instanceof ApiError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  if (logTag) logger.error(logTag, error);
  return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: (error as Error)?.message });
};

/* ================= LIST ACTIVE MADRASAS ================= */
export const listMadrasas = async (req: Request, res: Response) => {
  try {
    const { rows, meta } = await superAdminService.listMadrasas(req.query);
    res.json({ data: rows, meta });
  } catch (error) {
    respondError(res, error);
  }
};

export const listMadrasaNav = async (_req: Request, res: Response) => {
  try {
    res.json({ data: await superAdminService.listMadrasaNav() });
  } catch (error) {
    respondError(res, error, "listMadrasaNav ERROR:");
  }
};

/* ================= MADRASA DETAIL (for edit prefill) ================= */
export const getMadrasaDetail = async (req: Request, res: Response) => {
  try {
    const data = await superAdminService.getMadrasaDetail(Number(req.params.id));
    res.json({ data });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= LIST PLANS ================= */
export const listPlans = async (_req: Request, res: Response) => {
  try {
    const rows = await superAdminService.listPlans();
    res.json({ data: rows });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= ASSIGN PLAN ================= */
export const assignPlanToMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.assignPlanToMadrasa(Number(req.params.id), req.body);
    res.json({ message: t({ bn: "প্ল্যান নির্ধারণ করা হয়েছে", en: "Plan assigned successfully" }) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= NEXT AUTOMATIC LOGIN CODE (preview) ================= */
export const getNextInstitutionCode = async (_req: Request, res: Response) => {
  try {
    res.json({ data: { code: await superAdminService.nextInstitutionCode() } });
  } catch (error) {
    respondError(res, error);
  }
};

export const checkInstitutionCode = async (req: Request, res: Response) => {
  try {
    const excludeId = Number(req.query.excludeId);
    res.json({ data: await superAdminService.checkInstitutionCode(req.query.code, Number.isInteger(excludeId) && excludeId > 0 ? excludeId : undefined) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= CREATE MADRASA ================= */
export const createMadrasa = async (req: Request, res: Response) => {
  try {
    const result = await superAdminService.createMadrasa(req.body);
    res.status(HttpStatus.CREATED).json({
      message: t({
        bn: `প্রতিষ্ঠান তৈরি হয়েছে — লগইন কোড: ${result.finalSlug}`,
        en: `Institution created — login code: ${result.finalSlug}`,
      }),
      madrasa_id: result.madrasaId,
      slug: result.finalSlug,
    });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= UPDATE MADRASA ================= */
export const updateMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.updateMadrasa(Number(req.params.id), req.body);
    res.json({ message: t({ bn: "প্রতিষ্ঠান আপডেট হয়েছে", en: "Institution updated successfully" }) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= ACTIVATE / SUSPEND ================= */
export const activateMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.activateMadrasa(Number(req.params.id));
    res.json({ message: t({ bn: "সক্রিয় করা হয়েছে", en: "Activated" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const suspendMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.suspendMadrasa(Number(req.params.id), req.body);
    res.json({ message: t({ bn: "স্থগিত করা হয়েছে", en: "Suspended" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const setStudentLimitExemption = async (req: Request, res: Response) => {
  try {
    const data = await superAdminService.setStudentLimitExemption(Number(req.params.id), req.body);
    res.json({
      message: data.exempt_until
        ? t({ bn: "শিক্ষার্থী সীমায় সাময়িক ছাড় দেওয়া হয়েছে", en: "Student limit exemption granted" })
        : t({ bn: "শিক্ষার্থী সীমার ছাড় তুলে নেওয়া হয়েছে", en: "Student limit exemption removed" }),
      data,
    });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= SOFT DELETE ================= */
export const trashMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.trashMadrasa(Number(req.params.id));
    res.json({ message: t({ bn: "ট্র্যাশে পাঠানো ও স্থগিত করা হয়েছে", en: "Moved to trash and suspended" }) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= LIST TRASH ================= */
export const listTrash = async (_req: Request, res: Response) => {
  try {
    const rows = await superAdminService.listTrash();
    res.json({ data: rows });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= RESTORE (Auto Activate) ================= */
export const restoreMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.restoreMadrasa(Number(req.params.id));
    res.json({ message: t({ bn: "পুনরুদ্ধার করা হয়েছে", en: "Restored successfully" }) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= DELETE STATS (Before Permanent Delete) ================= */
export const getMadrasaDeleteStats = async (req: Request, res: Response) => {
  try {
    const stats = await superAdminService.getMadrasaDeleteStats(Number(req.params.id));
    res.json(stats);
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= SUPER ADMIN DASHBOARD STATS ================= */
export const getSuperAdminStats = async (_req: Request, res: Response) => {
  try {
    const stats = await superAdminService.getSuperAdminStats();
    res.json(stats);
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= SUPER ADMIN DASHBOARD TRENDS ================= */
export const getSuperAdminDashboardTrends = async (req: Request, res: Response) => {
  try {
    const groupBy = String(req.query.groupBy || "monthly");
    const trends = await superAdminService.getDashboardTrends(groupBy);
    res.json(trends);
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= MADRASA ROLES (for user setup dropdown) ================= */
export const listMadrasaRoles = async (req: Request, res: Response) => {
  try {
    const rows = await superAdminService.listMadrasaRoles(Number(req.params.id));
    res.json({ data: rows });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= MADRASA USERS (Super Admin setup) ================= */
export const listMadrasaUsers = async (req: Request, res: Response) => {
  try {
    const rows = await superAdminService.listMadrasaUsers(Number(req.params.id));
    res.json({ data: rows });
  } catch (error) {
    respondError(res, error);
  }
};

export const createMadrasaUser = async (req: Request, res: Response) => {
  try {
    const result = await superAdminService.createMadrasaUser(Number(req.params.id), req.body);
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "ব্যবহারকারী তৈরি হয়েছে", en: "User created" }), id: result.id });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteMadrasaUser = async (req: Request, res: Response) => {
  try {
    await superAdminService.deleteMadrasaUser(Number(req.params.id), Number(req.params.userId));
    res.json({ message: t({ bn: "ব্যবহারকারী মুছে ফেলা হয়েছে", en: "User deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const updateMadrasaUserCredentials = async (req: Request, res: Response) => {
  try {
    await superAdminService.updateMadrasaUserCredentials(
      Number(req.params.id),
      Number(req.params.userId),
      req.body,
    );
    res.json({ message: t({ bn: "ব্যবহারকারীর লগইন তথ্য আপডেট হয়েছে", en: "User credentials updated" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const updateMadrasaUserRoleStatus = async (req: Request, res: Response) => {
  try {
    await superAdminService.updateMadrasaUserRoleStatus(
      Number(req.params.id),
      Number(req.params.userId),
      req.body,
    );
    res.json({ message: t({ bn: "ব্যবহারকারীর রোল/অবস্থা আপডেট হয়েছে", en: "User role/status updated" }) });
  } catch (error) {
    respondError(res, error);
  }
};

/* ================= PERMANENT DELETE ================= */
export const permanentDeleteMadrasa = async (req: Request, res: Response) => {
  try {
    await superAdminService.permanentDeleteMadrasa(Number(req.params.id));
    res.json({ message: t({ bn: "স্থায়ীভাবে মুছে ফেলা হয়েছে", en: "Permanently deleted" }) });
  } catch (error) {
    respondError(res, error, "Permanent delete error:");
  }
};

