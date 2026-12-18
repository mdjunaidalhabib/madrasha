import { Request, Response } from "express";
import { activityService } from "../activity/activity.service";
import { classPanelService } from "../classPanal/class-panel.service";
import { asyncHandler } from "../../shared/utils/async-handler.util";

/** Read-only tenant overview for super-admin institution detail. */
export const getMadrasaAdminOverview = asyncHandler(async (req: Request, res: Response) => {
  const madrasaId = Number(req.params.id);
  if (!Number.isSafeInteger(madrasaId) || madrasaId <= 0) {
    return res.status(400).json({ message: "Invalid institution id" });
  }
  const { page, limit, days } = req.query;
  const [activity, registrationBlocks] = await Promise.all([
    activityService.getLogs(madrasaId, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 10,
      days: days ? Number(days) : 30,
    }),
    classPanelService.listRegistrationBlocks(madrasaId),
  ]);
  res.json({ data: { activity, registrationBlocks } });
});
