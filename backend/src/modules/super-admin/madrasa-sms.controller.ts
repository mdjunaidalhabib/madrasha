import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { prisma } from "../../shared/database/prisma";
import { t } from "../../shared/i18n";
import { billingService } from "../billing/billing.service";
import { notificationService } from "../notifications/notification.service";
import { NOTIFICATION_EVENT_LABELS, NotificationEventKey } from "../notifications/notification.constants";

/**
 * SMS management of ONE institution from its super-admin profile. Everything
 * goes through the same services as the institution's own SMS pages, so the
 * charge, freeze and duplicate-send rules are identical.
 */

const MAX_ID = 2_147_483_647;
const MAX_TEMPLATE_LENGTH = 1000;

const positiveId = (raw: unknown): number => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0 || id > MAX_ID) {
    throw new BadRequestError(t({ bn: "আইডি সঠিক নয়", en: "Invalid id" }));
  }
  return id;
};

const institutionId = async (req: Request): Promise<number> => {
  const id = positiveId(req.params.id);
  const found = await prisma.madrasa.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
  if (!found) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
  return id;
};

export const getMadrasaSmsOverview = asyncHandler(async (req: Request, res: Response) => {
  const id = await institutionId(req);
  const [wallet, pricing, summary, settings, requests] = await Promise.all([
    billingService.getSubscriptionSummary(id, "SMS"),
    billingService.getMadrasaPricing(id, "SMS"),
    notificationService.getDashboardSummary(id),
    notificationService.getSettings(id),
    billingService.countPendingRequests(id, "SMS"),
  ]);
  return ApiResponse.success(res, {
    data: {
      wallet,
      pricing,
      sms: summary.byChannel.SMS,
      auto: {
        masterEnabled: settings.masterEnabled,
        enabled: settings.items.filter((item) => item.isEnabled).length,
        total: settings.items.length,
      },
      pendingRequests: requests,
    },
  });
});

export const getMadrasaSmsSettings = asyncHandler(async (req: Request, res: Response) =>
  ApiResponse.success(res, { data: await notificationService.getSettings(await institutionId(req)) }),
);

export const updateMadrasaSmsMaster = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.body?.enabled !== "boolean") {
    throw new BadRequestError(t({ bn: "চালু না বন্ধ, তা জানান", en: "enabled must be true or false" }));
  }
  const id = await institutionId(req);
  await notificationService.setMasterEnabled(id, req.body.enabled);
  return ApiResponse.success(res, { data: { enabled: req.body.enabled } });
});

/** The event comes in the body, and its name goes out in the reply: that is
 * what the platform activity log shows. */
export const updateMadrasaSmsSetting = asyncHandler(async (req: Request, res: Response) => {
  const { eventKey, isEnabled, template } = req.body ?? {};
  if (isEnabled === undefined && template === undefined) {
    throw new BadRequestError(t({ bn: "কোনো পরিবর্তন দেওয়া হয়নি", en: "Nothing to change" }));
  }
  if (isEnabled !== undefined && typeof isEnabled !== "boolean") {
    throw new BadRequestError(t({ bn: "চালু না বন্ধ, তা জানান", en: "isEnabled must be true or false" }));
  }
  if (template !== undefined && (typeof template !== "string" || !template.trim() || template.length > MAX_TEMPLATE_LENGTH)) {
    throw new BadRequestError(t({ bn: "SMS-এর লেখা সঠিক নয়", en: "Invalid SMS text" }));
  }
  const id = await institutionId(req);
  const saved = await notificationService.updateSetting(id, String(eventKey), { isEnabled, template });
  return ApiResponse.success(res, {
    data: {
      title: NOTIFICATION_EVENT_LABELS[eventKey as NotificationEventKey],
      isEnabled: !!saved.isEnabled,
      template: saved.template,
    },
  });
});

export const getMadrasaSmsHistory = asyncHandler(async (req: Request, res: Response) => {
  const id = await institutionId(req);
  const { status, q, before } = req.query;
  const data = await notificationService.listSmsForSupport(id, {
    status: status === "SENT" || status === "FAILED" || status === "PENDING" ? status : undefined,
    search: typeof q === "string" ? q.trim().slice(0, 100) : undefined,
    beforeId: before ? positiveId(before) : undefined,
  });
  return ApiResponse.success(res, { data });
});

export const resendMadrasaSms = asyncHandler(async (req: Request, res: Response) => {
  const logId = positiveId(req.params.logId);
  const data = await notificationService.resend(await institutionId(req), logId);
  return ApiResponse.success(res, { data });
});

export const getMadrasaFailedSms = asyncHandler(async (req: Request, res: Response) => {
  const data = await notificationService.getFailedSmsSummary(await institutionId(req), req.query.days);
  return ApiResponse.success(res, { data });
});

export const resendMadrasaFailedSms = asyncHandler(async (req: Request, res: Response) => {
  // One activity row per press: only the first batch carries the total.
  const count = Number(req.body?.batchTotal) || 0;
  if (!count) res.locals.skipActivityLog = true;
  const data = await notificationService.resendMany(await institutionId(req), req.body?.ids);
  return ApiResponse.success(res, { data: { ...data, ...(count && { count }) } });
});

/** Recharge requests and every top-up. Per-message charges are in the history. */
export const getMadrasaSmsAccount = asyncHandler(async (req: Request, res: Response) => {
  const id = await institutionId(req);
  const [requests, topUps] = await Promise.all([
    billingService.listMyPurchaseRequests(id, 100),
    billingService.listTopUps(id, "SMS"),
  ]);
  return ApiResponse.success(res, {
    data: { requests: requests.filter((r) => r.channel === "SMS"), topUps },
  });
});
