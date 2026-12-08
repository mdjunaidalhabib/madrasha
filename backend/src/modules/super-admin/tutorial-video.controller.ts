import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { logger } from "../../shared/logger/logger";
import { t } from "../../shared/i18n";
import { tutorialVideoService } from "./tutorial-video.service";

const respondError = (res: Response, error: unknown, logTag: string, fallbackMessage: string) => {
  if (error instanceof ApiError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  logger.error(logTag, error);
  return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: fallbackMessage });
};

/* ---------- Super admin ---------- */

export const listTutorialVideos = async (_req: Request, res: Response) => {
  try {
    res.json({ data: await tutorialVideoService.list() });
  } catch (err) {
    respondError(res, err, "listTutorialVideos ERROR:", "Failed to load tutorial videos");
  }
};

export const createTutorialVideo = async (req: Request, res: Response) => {
  try {
    const data = await tutorialVideoService.create(req.body ?? {});
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "ভিডিও যোগ হয়েছে", en: "Video added" }), id: data.id, data });
  } catch (err) {
    respondError(res, err, "createTutorialVideo ERROR:", "Failed to create tutorial video");
  }
};

export const updateTutorialVideo = async (req: Request, res: Response) => {
  try {
    const data = await tutorialVideoService.update(Number(req.params.id), req.body ?? {});
    res.json({ message: t({ bn: "ভিডিও আপডেট হয়েছে", en: "Video updated" }), data });
  } catch (err) {
    respondError(res, err, "updateTutorialVideo ERROR:", "Failed to update tutorial video");
  }
};

export const deleteTutorialVideo = async (req: Request, res: Response) => {
  try {
    await tutorialVideoService.delete(Number(req.params.id));
    res.json({ message: t({ bn: "ভিডিও মুছে ফেলা হয়েছে", en: "Video deleted" }) });
  } catch (err) {
    respondError(res, err, "deleteTutorialVideo ERROR:", "Failed to delete tutorial video");
  }
};

export const reorderTutorialVideos = async (req: Request, res: Response) => {
  try {
    const ids = (Array.isArray(req.body?.video_ids) ? req.body.video_ids : []).map(Number);
    await tutorialVideoService.reorder(ids);
    res.json({ message: t({ bn: "ভিডিওর ক্রম সংরক্ষণ করা হয়েছে", en: "Video order saved" }) });
  } catch (err) {
    respondError(res, err, "reorderTutorialVideos ERROR:", "Failed to reorder tutorial videos");
  }
};

export const lookupTutorialVideo = async (req: Request, res: Response) => {
  try {
    res.json({ data: await tutorialVideoService.lookup(req.body?.url) });
  } catch (err) {
    respondError(res, err, "lookupTutorialVideo ERROR:", "Failed to read the YouTube video");
  }
};

/* ---------- Tenant admin (read-only) ---------- */

export const listTenantTutorialVideos = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    if (!madrasaId) return res.json({ data: [] });
    res.json({ data: await tutorialVideoService.listForTenant(madrasaId) });
  } catch (err) {
    respondError(res, err, "listTenantTutorialVideos ERROR:", "Failed to load tutorial videos");
  }
};
