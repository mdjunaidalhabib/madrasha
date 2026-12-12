import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { logger } from "../../shared/logger/logger";
import { plansService } from "./plans.service";
import { t } from "../../shared/i18n";

const respondError = (res: Response, error: unknown, logTag: string) => {
  if (error instanceof ApiError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  logger.error(logTag, error);
  return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: (error as Error)?.message });
};

export const listPlansAdmin = async (req: Request, res: Response) => {
  try {
    const [rows, totalPlans] = await Promise.all([plansService.listPlans(req.query), plansService.countPlans()]);
    res.json({ data: rows || [], meta: { totalPlans } });
  } catch (error) {
    respondError(res, error, "listPlansAdmin ERROR:");
  }
};

export const getPlanDefaults = async (req: Request, res: Response) => {
  try { res.json({ data: await plansService.getDefaults(Number(req.params.id)) }); }
  catch (error) { respondError(res, error, "getPlanDefaults ERROR:"); }
};

export const listTrashPlans = async (_req: Request, res: Response) => {
  try {
    const rows = await plansService.listTrash();
    res.json({ data: rows || [] });
  } catch (error) {
    respondError(res, error, "listTrashPlans ERROR:");
  }
};

export const createPlanAdmin = async (req: Request, res: Response) => {
  try {
    const id = await plansService.createPlan(req.body, req.user?.id ?? null);
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "প্ল্যান তৈরি হয়েছে", en: "Plan created" }), id, warnings: await plansService.planWarnings() });
  } catch (error) {
    respondError(res, error, "createPlanAdmin ERROR:");
  }
};

export const updatePlanAdmin = async (req: Request, res: Response) => {
  try {
    await plansService.updatePlan(Number(req.params.id), req.body, req.user?.id ?? null);
    res.json({ message: t({ bn: "প্ল্যান আপডেট হয়েছে", en: "Plan updated" }), warnings: await plansService.planWarnings() });
  } catch (error) {
    respondError(res, error, "updatePlanAdmin ERROR:");
  }
};

export const togglePlanAdmin = async (req: Request, res: Response) => {
  try {
    await plansService.togglePlan(Number(req.params.id), req.user?.id ?? null);
    res.json({ message: t({ bn: "প্ল্যানের অবস্থা আপডেট হয়েছে", en: "Plan status updated" }), warnings: await plansService.planWarnings() });
  } catch (error) {
    respondError(res, error, "togglePlanAdmin ERROR:");
  }
};

export const deletePlanAdmin = async (req: Request, res: Response) => {
  try {
    await plansService.deletePlan(Number(req.params.id));
    res.json({ message: t({ bn: "প্ল্যান ট্র্যাশে পাঠানো হয়েছে", en: "Plan moved to trash" }) });
  } catch (error) {
    respondError(res, error, "deletePlanAdmin ERROR:");
  }
};

export const restorePlanAdmin = async (req: Request, res: Response) => {
  try {
    await plansService.restorePlan(Number(req.params.id));
    res.json({ message: t({ bn: "প্ল্যান পুনরুদ্ধার হয়েছে", en: "Plan restored" }) });
  } catch (error) {
    respondError(res, error, "restorePlanAdmin ERROR:");
  }
};

export const permanentDeletePlanAdmin = async (req: Request, res: Response) => {
  try {
    await plansService.permanentDeletePlan(Number(req.params.id));
    res.json({ message: t({ bn: "প্ল্যান স্থায়ীভাবে মুছে ফেলা হয়েছে", en: "Plan permanently deleted" }) });
  } catch (error) {
    respondError(res, error, "permanentDeletePlanAdmin ERROR:");
  }
};

/* ---------- plan groups ---------- */
export const listPlanGroups = async (_req: Request, res: Response) => {
  try {
    res.json({ data: await plansService.listGroups() });
  } catch (error) {
    respondError(res, error, "listPlanGroups ERROR:");
  }
};

export const createPlanGroup = async (req: Request, res: Response) => {
  try {
    const id = await plansService.createGroup(req.body ?? {}, req.user?.id ?? null);
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "গ্রুপ তৈরি হয়েছে", en: "Group created" }), id });
  } catch (error) {
    respondError(res, error, "createPlanGroup ERROR:");
  }
};

export const updatePlanGroup = async (req: Request, res: Response) => {
  try {
    await plansService.updateGroup(Number(req.params.id), req.body ?? {}, req.user?.id ?? null);
    res.json({ message: t({ bn: "গ্রুপ আপডেট হয়েছে", en: "Group updated" }) });
  } catch (error) {
    respondError(res, error, "updatePlanGroup ERROR:");
  }
};

export const deletePlanGroup = async (req: Request, res: Response) => {
  try {
    await plansService.deleteGroup(Number(req.params.id), req.user?.id ?? null);
    res.json({ message: t({ bn: "গ্রুপ মুছে ফেলা হয়েছে, এর প্ল্যানগুলো গ্রুপ ছাড়া রইল", en: "Group deleted; its plans are now ungrouped" }) });
  } catch (error) {
    respondError(res, error, "deletePlanGroup ERROR:");
  }
};
