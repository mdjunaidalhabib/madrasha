import { Request, Response } from "express";
import { readActivityQuery } from "../activity/activity.controller";
import { activityService } from "../activity/activity.service";
import { classPanelService } from "../classPanal/class-panel.service";
import { asyncHandler } from "../../shared/utils/async-handler.util";

/** Read-only tenant overview for super-admin institution detail. */
export const getMadrasaAdminOverview = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = Number(req.params.id);
  if (!Number.isSafeInteger(madrasaId) || madrasaId <= 0) {
    return res.status(400).json({ message: "Invalid institution id" });
  }
  res.json({ data: { registrationBlocks: await classPanelService.listRegistrationBlocks(madrasaId) } });
});

/** Exactly the log the institution's own admin panel shows (same query as
 * GET /activity). Super-admin work on it: GET /super/activity?madrasa_id=. */
export const getMadrasaActivity = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = Number(req.params.id);
  if (!Number.isSafeInteger(madrasaId) || madrasaId <= 0) {
    return res.status(400).json({ message: "Invalid institution id" });
  }
  res.json(await activityService.getLogs(madrasaId, readActivityQuery(req)));
});
