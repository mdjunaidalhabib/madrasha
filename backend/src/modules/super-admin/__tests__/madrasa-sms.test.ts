import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, notifications, billing } = vi.hoisted(() => ({
  db: { madrasa: { findFirst: vi.fn() } } as any,
  notifications: { updateSetting: vi.fn(), setMasterEnabled: vi.fn(), resendMany: vi.fn(), resend: vi.fn(), listSmsForSupport: vi.fn() },
  billing: { listMyPurchaseRequests: vi.fn(), listTopUps: vi.fn() },
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: notifications }));
vi.mock("../../billing/billing.service", () => ({ billingService: billing }));

import * as controller from "../madrasa-sms.controller";

/** Runs a handler; resolves with the reply, or rejects with what went to next(). */
const call = (handler: any, req: any) =>
  new Promise<{ body: any; locals: any }>((resolve, reject) => {
    const res: any = { locals: {}, status: () => res, json: (body: any) => resolve({ body, locals: res.locals }) };
    handler({ params: { id: "10" }, query: {}, body: {}, ...req }, res, reject);
  });

beforeEach(() => {
  vi.resetAllMocks();
  db.madrasa.findFirst.mockResolvedValue({ id: 10 });
});

describe("super-admin SMS management of one institution", () => {
  it("refuses an unknown or trashed institution before touching anything", async () => {
    db.madrasa.findFirst.mockResolvedValue(null);
    await expect(call(controller.updateMadrasaSmsMaster, { body: { enabled: false } })).rejects.toMatchObject({ statusCode: 404 });
    expect(notifications.setMasterEnabled).not.toHaveBeenCalled();
  });

  it("never reads a missing master value as off", async () => {
    await expect(call(controller.updateMadrasaSmsMaster, { body: {} })).rejects.toMatchObject({ statusCode: 400 });
    expect(notifications.setMasterEnabled).not.toHaveBeenCalled();
  });

  it("saves an auto SMS and names the event for the activity log", async () => {
    notifications.updateSetting.mockResolvedValue({ isEnabled: 0, template: "x" });
    const { body } = await call(controller.updateMadrasaSmsSetting, { body: { eventKey: "FEE_PAYMENT", isEnabled: false } });
    expect(notifications.updateSetting).toHaveBeenCalledWith(10, "FEE_PAYMENT", { isEnabled: false, template: undefined });
    expect(body.data).toEqual({ title: "ফি জমা নেওয়ার পর", isEnabled: false, template: "x" });
  });

  it.each([{ eventKey: "FEE_PAYMENT" }, { eventKey: "FEE_PAYMENT", template: "  " }, { eventKey: "FEE_PAYMENT", isEnabled: "no" }])(
    "rejects an unusable change %j",
    async (body) => {
      await expect(call(controller.updateMadrasaSmsSetting, { body })).rejects.toMatchObject({ statusCode: 400 });
      expect(notifications.updateSetting).not.toHaveBeenCalled();
    },
  );

  it("bulk resend writes one activity row: the first batch only", async () => {
    notifications.resendMany.mockResolvedValue({ sent: 1, failed: 0, skipped: 0, error: null });
    const first = await call(controller.resendMadrasaFailedSms, { body: { ids: [1], batchTotal: 21 } });
    const second = await call(controller.resendMadrasaFailedSms, { body: { ids: [2] } });
    expect(first.body.data.count).toBe(21);
    expect(first.locals.skipActivityLog).toBeUndefined();
    expect(second.locals.skipActivityLog).toBe(true);
    expect(notifications.resendMany).toHaveBeenLastCalledWith(10, [2]);
  });

  it("the account page shows only SMS requests", async () => {
    billing.listMyPurchaseRequests.mockResolvedValue([{ id: 1, channel: "SMS" }, { id: 2, channel: "EMAIL" }]);
    billing.listTopUps.mockResolvedValue([]);
    const { body } = await call(controller.getMadrasaSmsAccount, {});
    expect(body.data.requests).toEqual([{ id: 1, channel: "SMS" }]);
  });
});
