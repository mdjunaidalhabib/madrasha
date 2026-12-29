import { beforeEach, describe, expect, it, vi } from "vitest";

const { sms, billing, db } = vi.hoisted(() => ({
  db: {} as any,
  sms: { send: vi.fn() },
  billing: { getSubscriptionSummary: vi.fn(), chargeForSend: vi.fn(), finalizeSendSuccess: vi.fn(), releaseSendFailure: vi.fn() },
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../../../shared/notifications/sms.service", () => ({ smsService: sms }));
vi.mock("../../../shared/notifications/email.service", () => ({ emailService: { send: vi.fn() } }));
vi.mock("../../super-admin/platform-settings.service", () => ({
  platformSettingsService: { resolveSmsConfig: vi.fn(async () => null), resolveEmailConfig: vi.fn(async () => null) },
}));
vi.mock("../../students/student.repository", () => ({ studentRepository: {} }));
vi.mock("../../teacher/teacher.repository", () => ({ teacherRepository: {} }));
vi.mock("../../ResultPanel/result-panel.repository", () => ({ resultPanelRepository: {} }));
vi.mock("../../billing/billing.service", () => ({ billingService: billing }));

import { BadRequestError } from "../../../shared/errors";
import { findBulkDescriber } from "../../../shared/utils/activityBulkDetails";
import { NotificationRepository } from "../notification.repository";
import { NotificationService } from "../notification.service";

const log = { id: 9, channel: "SMS", recipient: "01712345678", subject: null, message: "ভর্তি হলো" };
const build = (claimed: unknown = log) => {
  const repo: any = {
    create: vi.fn().mockResolvedValue(log),
    claimFailedForResend: vi.fn().mockResolvedValue(claimed),
    markSent: vi.fn().mockResolvedValue({}),
    markFailed: vi.fn().mockResolvedValue({}),
    settleFailedQueueRows: vi.fn().mockResolvedValue({ count: 0 }),
  };
  return { repo, service: new NotificationService(repo) };
};

beforeEach(() => {
  vi.resetAllMocks();
  billing.chargeForSend.mockResolvedValue({ usageLogId: 3 });
  sms.send.mockResolvedValue({ success: true, provider: "sms-gateway" });
});

describe("resend", () => {
  it("charges once, sends the same text and marks the same row SENT", async () => {
    const { repo, service } = build();
    await expect(service.resend(10, 9)).resolves.toEqual({ id: 9, status: "SENT" });
    expect(billing.chargeForSend).toHaveBeenCalledTimes(1);
    expect(sms.send.mock.calls[0][0]).toEqual({ to: "01712345678", message: "ভর্তি হলো" });
    expect(repo.markSent).toHaveBeenCalledWith(9, "sms-gateway");
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.settleFailedQueueRows).toHaveBeenCalledWith(10, "01712345678", "ভর্তি হলো");
  });

  it.each([["NOT_FOUND", 404], ["NOT_FAILED", 409], ["ALREADY_SENT", 409]])("%s sends nothing", async (state, statusCode) => {
    const { service } = build(state);
    await expect(service.resend(10, 9)).rejects.toMatchObject({ statusCode });
    expect(billing.chargeForSend).not.toHaveBeenCalled();
    expect(sms.send).not.toHaveBeenCalled();
  });

  it("no balance: back to FAILED with the reason, provider untouched", async () => {
    billing.chargeForSend.mockRejectedValue(new BadRequestError("no balance"));
    const { repo, service } = build();
    await expect(service.resend(10, 9)).rejects.toThrow("no balance");
    expect(repo.markFailed).toHaveBeenCalledWith(9, null, "no balance");
    expect(sms.send).not.toHaveBeenCalled();
  });

  it("gateway failure: FAILED again and refunded", async () => {
    sms.send.mockResolvedValue({ success: false, provider: "sms-gateway", errorMessage: "down" });
    const { repo, service } = build();
    await expect(service.resend(10, 9)).rejects.toThrow("সাময়িক কারিগরি কারণে SMS পাঠানো যায়নি");
    expect(repo.markFailed).toHaveBeenCalledWith(9, "sms-gateway", "down");
    expect(billing.releaseSendFailure).toHaveBeenCalledWith(3, "down");
    expect(repo.settleFailedQueueRows).not.toHaveBeenCalled();
  });
});

describe("resend all failed", () => {
  it("counts SMS parts, not messages, and prices them", async () => {
    billing.getSubscriptionSummary.mockResolvedValue({ pricePerUnit: 0.45, balance: 10, isFrozen: false });
    const { repo, service } = build();
    repo.findResendableSms = vi.fn().mockResolvedValue({
      rows: [{ id: 8, message: "ক".repeat(71) }, { id: 5, message: "ক" }],
      hasMore: false,
    });
    await expect(service.getFailedSmsSummary(10, 7)).resolves.toMatchObject({ ids: [5, 8], smsCount: 3, totalCost: 1.35, balance: 10 });
  });

  it("keeps going past a failure and does not count an already sent one as failed", async () => {
    const { repo, service } = build();
    repo.claimFailedForResend.mockImplementation(async (_m: number, id: number) => (id === 2 ? "ALREADY_SENT" : { ...log, id }));
    sms.send.mockResolvedValueOnce({ success: false, provider: "g", errorMessage: "down" });
    await expect(service.resendMany(10, [1, 2, 3, 3])).resolves.toEqual({
      sent: 1,
      failed: 1,
      skipped: 1,
      error: expect.stringContaining("সাময়িক কারিগরি কারণে SMS পাঠানো যায়নি"),
    });
    expect(sms.send).toHaveBeenCalledTimes(2);
  });

  it.each([[[]], ["x"], [[0]], [Array.from({ length: 21 }, (_, i) => i + 1)]])("refuses a bad list", async (ids) => {
    await expect(build().service.resendMany(10, ids)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("findResendableSms", () => {
  it("drops SMS sent later or still queued, and repeated attempts", async () => {
    const at = (min: number) => new Date(Date.UTC(2026, 11, 29, 5, min));
    const f = (id: number, recipient: string) => ({ id, recipient, message: "m", createdAt: at(id) });
    db.notificationLog = {
      findMany: vi
        .fn()
        .mockResolvedValueOnce([f(9, "a"), f(8, "a"), f(7, "b"), f(6, "c"), f(5, "d")])
        .mockResolvedValueOnce([{ recipient: "b", message: "m", sentAt: at(20) }, { recipient: "d", message: "m", sentAt: at(1) }]),
    };
    db.smsQueue = { findMany: vi.fn().mockResolvedValue([{ recipient: "c", message: "m" }]) };
    const { rows } = await new NotificationRepository().findResendableSms(10, at(0), 100);
    expect(rows.map((r) => r.id)).toEqual([9, 5]);
  });
});

describe("send", () => {
  const dto = { channel: "SMS" as const, recipients: ["01712345678"], message: "x" };
  it("a crash before acceptance leaves a FAILED (resendable) row", async () => {
    sms.send.mockRejectedValue(new Error("boom"));
    const { repo, service } = build();
    await expect(service.send(10, undefined, dto)).resolves.toMatchObject({ sent: 0, failed: 1 });
    expect(repo.markFailed).toHaveBeenCalledWith(9, null, "Unexpected error");
  });
  it("never marks an accepted SMS as FAILED", async () => {
    billing.finalizeSendSuccess.mockRejectedValue(new Error("db"));
    const { repo, service } = build();
    await service.send(10, undefined, dto);
    expect(repo.markFailed).not.toHaveBeenCalled();
  });
});

describe("delete failed SMS", () => {
  it("removes only this institution's failed SMS, up to the counted one", async () => {
    db.notificationLog = { deleteMany: vi.fn().mockResolvedValue({ count: 4 }) };
    const service = new NotificationService(new NotificationRepository());
    await expect(service.deleteFailedSms(10, "all", "99")).resolves.toEqual({ deleted: 4 });
    expect(db.notificationLog.deleteMany).toHaveBeenCalledWith({
      where: { madrasaId: 10, channel: "SMS", status: "FAILED", id: { lte: 99 } },
    });
    await service.deleteFailedSms(10, "7", "99");
    expect(db.notificationLog.deleteMany.mock.calls[1][0].where.createdAt.gte).toBeInstanceOf(Date);
  });

  it.each([[undefined, 99], ["", 99], ["0", 99], ["31", 99], ["x", 99], ["all", undefined], ["all", "0"]])(
    "deletes nothing for period %s, id %s",
    async (period, upToId) => {
      db.notificationLog = { deleteMany: vi.fn() };
      const service = new NotificationService(new NotificationRepository());
      await expect(service.deleteFailedSms(10, period, upToId)).rejects.toMatchObject({ statusCode: 400 });
      expect(db.notificationLog.deleteMany).not.toHaveBeenCalled();
    },
  );
});

it("the activity log says how many failed SMS were deleted", async () => {
  const response = { success: true, data: { deleted: 4 } };
  const text = await findBulkDescriber("notifications/failed-sms")!.describe({ madrasaId: 10, body: {}, response, before: null });
  expect(text).toContain("মোট 4টি");
});
