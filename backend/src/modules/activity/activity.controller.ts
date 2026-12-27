import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { activityService } from "./activity.service";

export const readActivityQuery = (req: Request, entityOverride?: string) => {
  const { days, from, to, page, limit, entity, action, search } = req.query;
  return {
    days: days ? Number(days) : undefined,
    from: typeof from === "string" ? from : undefined,
    to: typeof to === "string" ? to : undefined,
    page: page ? Number(page) : undefined,
    limit: limit ? Number(limit) : undefined,
    entity: entityOverride ?? (typeof entity === "string" && entity ? entity : undefined),
    action: typeof action === "string" && action ? action : undefined,
    search: typeof search === "string" ? search.trim().slice(0, 200) : undefined,
  };
};

export const getLogs = asyncHandler(async (req: Request, res: Response) => {
  res.json(await activityService.getLogs(req.tenant!.madrasa_id, readActivityQuery(req)));
});

/** হিসাব বিভাগের নিজস্ব লগ - আয়/ব্যয়, ফান্ড-খাত, পেরোল; module always forced,
 * gated on accounts.read so an accountant needs no activity.read. */
export const getAccountsLogs = asyncHandler(async (req: Request, res: Response) => {
  res.json(await activityService.getLogs(req.tenant!.madrasa_id, readActivityQuery(req, "accounts_section")));
});
