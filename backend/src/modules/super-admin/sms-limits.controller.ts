import { Request, Response } from "express";
import { t } from "../../shared/i18n";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { DEFAULT_SMS_LIMITS, getSmsLimits } from "../../shared/utils/sms-segment.util";
import { smsLimitsService } from "./sms-limits.service";

/** Public: just the four numbers, from memory. */
export const getPublicSmsLimits = (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: getSmsLimits() });
};

export const getPlatformSmsLimits = asyncHandler(async (_req: Request, res: Response) => {
  await smsLimitsService.refresh();
  res.json({ data: { limits: getSmsLimits(), defaults: DEFAULT_SMS_LIMITS } });
});

export const savePlatformSmsLimits = asyncHandler(async (req: Request, res: Response) => {
  const data = await smsLimitsService.save(req.body);
  res.json({ data, message: t({ bn: "SMS-এর অক্ষরের সীমা সেভ হয়েছে", en: "SMS character limits saved" }) });
});
