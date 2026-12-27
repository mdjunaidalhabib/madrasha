import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { count, invalidate } = vi.hoisted(() => ({ count: vi.fn(), invalidate: vi.fn() }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../settings/settings.repository", () => ({
  settingsRepository: { countActiveStudents: count },
}));
vi.mock("../../../shared/subscription/subscription-state", () => ({
  invalidateSubscriptionCache: invalidate,
}));
import { SubscriptionsService } from "../subscriptions.service";
import { PLAN_SEEDS } from "../../../../prisma/data/plans.seed";

const plans = PLAN_SEEDS.map((p, index) => ({ ...p, id: index + 1 }));
const basic = plans.find((p) => p.name === "Basic")!;
const now = new Date("2026-11-07T00:00:00Z");
const day = 86400000;
const setup = () => {
  const tx = {};
  const repo = {
    transaction: vi.fn(async (fn) => fn(tx)),
    lock: vi.fn(async () => ({ id: 7 })),
    latest: vi.fn(async (): Promise<any> => null),
    plans: vi.fn(async () => plans),
    deactivate: vi.fn(),
    create: vi.fn(async (_tx, data) => ({ id: 30, ...data })),
    payment: vi.fn(),
    activate: vi.fn(),
    log: vi.fn(),
    refundRecord: vi.fn(
      async (): Promise<any> => ({
        id: 30,
        madrasaId: 7,
        isActive: 1,
        cycle: "FIRST",
        startDate: new Date(+now - 30 * day),
        pricePaid: 5000,
        payments: [],
      }),
    ),
    firstPurchase: vi.fn(async () => ({ id: 30 })),
    cancel: vi.fn(),
    suspend: vi.fn(),
    expiredCandidates: vi.fn(),
  };
  return { service: new SubscriptionsService(repo as any), repo, tx };
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  count.mockReset().mockResolvedValue(80);
  invalidate.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("payment date edit", () => {
  const withPayment = () => {
    const s = setup();
    Object.assign(s.repo, {
      forPayment: vi.fn(async () => ({ id: 30, agreedAmount: 6000, plan: { price: 6000 } })),
      findPayment: vi.fn(async () => ({ createdAt: new Date("2026-11-05T20:00:00Z") })), // 6 Nov in Dhaka
      updatePayment: vi.fn(async () => ({ count: 1 })),
      paidPayments: vi.fn(async () => [{ amount: 500 }]),
      setPaid: vi.fn(),
    });
    return { ...s, repo: s.repo as any };
  };
  const base = { amount: 500, payment_method: "cash" };
  it("moves the payment to the chosen day", async () => {
    const { service, repo } = withPayment();
    await service.editPayment(7, 30, 1, { ...base, payment_date: "2026-10-01" });
    expect(repo.updatePayment.mock.calls[0][4].createdAt).toEqual(new Date("2026-10-01T06:00:00Z"));
  });
  it("keeps the original time when the day is unchanged or omitted", async () => {
    const { service, repo } = withPayment();
    await service.editPayment(7, 30, 1, { ...base, payment_date: "2026-11-06" });
    await service.editPayment(7, 30, 1, base);
    for (const call of repo.updatePayment.mock.calls) expect(call[4]).not.toHaveProperty("createdAt");
  });
  it("rejects future and impossible dates", async () => {
    const { service, repo } = withPayment();
    for (const payment_date of ["2026-11-08", "2026-02-31", ""])
      await expect(service.editPayment(7, 30, 1, { ...base, payment_date })).rejects.toThrow();
    expect(repo.updatePayment).not.toHaveBeenCalled();
  });
});

describe("discount", () => {
  it("is taken off the plan fee and recorded on its own", async () => {
    const { service } = setup();
    expect(await service.purchase(7, { plan_id: basic.id, discount_amount: 1500, amount_paid: 1000 }))
      .toMatchObject({ agreedAmount: 4500, discountAmount: 1500, pricePaid: 1000 });
    expect(await service.purchase(7, { plan_id: basic.id })).not.toHaveProperty("discountAmount");
    await expect(service.purchase(7, { plan_id: basic.id, discount_amount: 6001 })).rejects.toThrow();
    await expect(service.purchase(7, { plan_id: basic.id, discount_amount: "" as any })).rejects.toThrow();
  });
  it("changes the current term's total from the same plan fee every time", async () => {
    const { service, repo, tx } = setup();
    const setDiscount = vi.fn();
    Object.assign(repo, { setDiscount });
    const term = { id: 30, isActive: 1, cancelledAt: null, cycle: "FIRST", startDate: now, endDate: new Date(+now + 364 * day), plan: basic, agreedAmount: 6000, discountAmount: null, pricePaid: 3000 };
    repo.latest.mockResolvedValue(term);
    expect(await service.updateDiscountOnTx(tx as any, 7, 1000)).toEqual({
      plan: basic.name, base_fee: 6000, discount_amount: { from: 0, to: 1000 }, agreed_amount: { from: 6000, to: 5000 }, paidTotal: 3000, due: 2000,
    });
    expect(setDiscount).toHaveBeenLastCalledWith(tx, 30, 1000, 5000);
    for (const bad of [3001, -1, "", null]) await expect(service.updateDiscountOnTx(tx as any, 7, bad)).rejects.toThrow();
    repo.latest.mockResolvedValue({ ...term, agreedAmount: 5000, discountAmount: 1000 });
    expect(await service.updateDiscountOnTx(tx as any, 7, 1000)).toBeNull();
    await service.updateDiscountOnTx(tx as any, 7, 500);
    expect(setDiscount).toHaveBeenLastCalledWith(tx, 30, 500, 5500);
    await service.updateDiscountOnTx(tx as any, 7, 0);
    expect(setDiscount).toHaveBeenLastCalledWith(tx, 30, 0, 6000);
  });
  it("uses a short term's own fee, not the full plan price", async () => {
    const { service, repo, tx } = setup();
    const setDiscount = vi.fn();
    Object.assign(repo, { setDiscount });
    repo.latest.mockResolvedValue({ id: 30, isActive: 1, cancelledAt: null, cycle: "FIRST", startDate: now, endDate: new Date(+now + 29 * day), plan: basic, agreedAmount: 494, discountAmount: null, pricePaid: 0 });
    await service.updateDiscountOnTx(tx as any, 7, 94);
    expect(setDiscount).toHaveBeenCalledWith(tx, 30, 94, 400);
  });
  it("counts from the plan price when an earlier lower total sits on a shortened term", async () => {
    const { service, repo, tx } = setup();
    const setDiscount = vi.fn();
    Object.assign(repo, { setDiscount });
    repo.latest.mockResolvedValue({ id: 30, isActive: 1, cancelledAt: null, cycle: "FIRST", startDate: now, endDate: new Date(+now + 179 * day), plan: basic, agreedAmount: 2000, discountAmount: null, pricePaid: 1100 });
    await service.updateDiscountOnTx(tx as any, 7, 500);
    expect(setDiscount).toHaveBeenCalledWith(tx, 30, 500, 5500);
  });
});

describe("payment history", () => {
  it("groups payments by term with their edits and keeps unlinked ones", async () => {
    const { service, repo } = setup();
    const plan = { name: "Basic", nameBn: null, price: 6000 };
    const row = (id: number, subscriptionId: number | null, amount: number, status = "paid") => ({ id, subscriptionId, amount, status, paymentMethod: "cash", transactionId: null, createdAt: now });
    Object.assign(repo, {
      historyTerms: vi.fn(async () => [
        { id: 31, cycle: "RENEWAL", agreedAmount: 5000, pricePaid: 1500, plan },
        { id: 30, cycle: "FIRST", agreedAmount: null, pricePaid: null, plan },
      ]),
      historyPayments: vi.fn(async () => [row(1, 30, 6000), row(2, 31, 1000), row(3, 31, 500), row(4, null, 200), row(5, 30, 900, "failed")]),
      paymentEditLogs: vi.fn(async () => [
        { details: '{"editedPaymentId":3,"amount":{"from":400,"to":500}}', createdAt: now },
        { details: '{"editedPaymentId":2,"amount":1000,"payment_method":{"from":"bank","to":"cash"}}', createdAt: now },
        { details: 'broken "editedPaymentId"', createdAt: now },
      ]),
    });
    const { terms, unlinked } = await service.paymentHistory(7);
    expect(terms.map((s) => [s.id, s.total, s.paid, s.payments.map((p) => p.id)])).toEqual([[31, 5000, 1500, [2, 3]], [30, 6000, 6000, [1, 5]]]);
    expect(terms[0].payments[0].edits).toEqual([{ at: now, method: { from: "bank", to: "cash" } }]);
    expect(terms[0].payments[1].edits).toEqual([{ at: now, amount: { from: 400, to: 500 } }]);
    expect(unlinked.map((p) => p.id)).toEqual([4]);
  });
});

describe("term edit", () => {
  const withTerm = (over = {}) => {
    const s = setup();
    const repo = Object.assign(s.repo, { setTerm: vi.fn() });
    repo.latest.mockResolvedValue({ id: 30, isActive: 1, cancelledAt: null, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), ...over });
    return { ...s, repo };
  };
  it("saves new dates and reports only what changed", async () => {
    const { service, repo, tx } = withTerm();
    const change = await service.updateTermOnTx(tx as any, 7, { start_date: "2026-01-01", days: 455 });
    expect(repo.setTerm).toHaveBeenCalledWith(tx, 30, new Date("2026-01-01"), new Date("2027-03-31"));
    expect(change).toEqual({ start_date: undefined, end_date: { from: "2026-12-31", to: "2027-03-31" } });
  });
  it("does nothing when the dates are unchanged", async () => {
    const { service, repo, tx } = withTerm();
    expect(await service.updateTermOnTx(tx as any, 7, { start_date: "2026-01-01", days: 365 })).toBeNull();
    expect(repo.setTerm).not.toHaveBeenCalled();
  });
  it("rejects invalid lengths, bad dates and cancelled terms", async () => {
    const { service, repo, tx } = withTerm();
    for (const days of [0, -5, 1.5, 3651, "", undefined])
      await expect(service.updateTermOnTx(tx as any, 7, { start_date: "2026-01-01", days })).rejects.toThrow();
    await expect(service.updateTermOnTx(tx as any, 7, { start_date: "2026-02-31", days: 30 })).rejects.toThrow();
    const cancelled = withTerm({ isActive: 0, cancelledAt: now });
    await expect(cancelled.service.updateTermOnTx(tx as any, 7, { start_date: "2026-01-01", days: 366 })).rejects.toThrow();
    expect(repo.setTerm).not.toHaveBeenCalled();
  });
});

describe("subscription purchase and renewal", () => {
  it("records first-cycle price, limit snapshot and a paid payment in one transaction", async () => {
    const { service, repo, tx } = setup();
    const result = await service.purchase(7, { plan_id: basic.id, transaction_id: "receipt-1" });
    expect(result).toMatchObject({
      cycle: "FIRST",
      pricePaid: 6000,
      studentLimitAtStart: 100,
      startDate: now,
      endDate: new Date(+now + 364 * day),
    });
    expect(repo.payment).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        madrasaId: 7,
        subscriptionId: 30,
        amount: 6000,
        status: "paid",
        transactionId: "receipt-1",
      }),
    );
    expect(count).toHaveBeenCalledWith(7, tx);
    expect(repo.activate).toHaveBeenCalledWith(tx, 7, 100);
    expect(invalidate).toHaveBeenCalledWith(7);
  });
  it.each([0, 15, 16, 60, 61])(
    "renews %i days after expiry using the fitting plan and correct anchor",
    async (days) => {
      const { service, repo } = setup();
      count.mockResolvedValue(450);
      const endDate = new Date(+now - days * day);
      repo.latest.mockResolvedValue({ id: 5, endDate });
      const result = await service.purchase(7, { plan_id: basic.id });
      expect(result).toMatchObject({ cycle: "RENEWAL", pricePaid: 5500, studentLimitAtStart: 500 });
      expect(result.startDate).toEqual(days <= 60 ? new Date(+endDate + day) : now);
      expect(result.endDate).toEqual(
        new Date(+(days <= 60 ? endDate : now) + (days <= 60 ? 365 : 364) * day),
      );
    },
  );
  it("does not charge, suspend or invalidate before a failed transaction commits", async () => {
    const { service, repo } = setup();
    repo.payment.mockRejectedValue(new Error("payment failed"));
    await expect(service.purchase(7, { plan_id: basic.id })).rejects.toThrow("payment failed");
    expect(invalidate).not.toHaveBeenCalled();
  });
  it("requires a negotiated amount for Custom renewals", async () => {
    const { service, repo } = setup();
    count.mockResolvedValue(2100);
    repo.latest.mockResolvedValue({ id: 5, endDate: now });
    const custom = { ...basic, id: 100, studentLimit: 3000 };
    repo.plans.mockResolvedValue([...plans, custom]);
    await expect(service.purchase(7, { plan_id: 100 })).rejects.toThrow();
    expect((await service.purchase(7, { plan_id: 100, custom_amount: 20000 })).pricePaid).toBe(
      20000,
    );
  });
});

describe("manual refunds", () => {
  it("refunds 100% on day 30, records timestamps, suspends and invalidates", async () => {
    const { service, repo, tx } = setup();
    expect(await service.cancelAndRefund(7, 30)).toMatchObject({ refundAmount: 5000 });
    expect(repo.refundRecord).toHaveBeenCalledWith(tx, 7, 30);
    expect(repo.cancel).toHaveBeenCalledWith(tx, 30, 5000, now);
    expect(repo.suspend).toHaveBeenCalledWith(tx, 7);
    expect(repo.log).toHaveBeenCalledWith(
      tx,
      7,
      "SUPER_ADMIN_SUBSCRIPTION_REFUNDED",
      30,
      expect.any(String),
    );
    expect(invalidate).toHaveBeenCalledWith(7);
  });
  it.each([
    { startDate: new Date(+now - 31 * day) },
    { cycle: "RENEWAL" },
    { cancelledAt: now },
    { isActive: 0 },
  ])("rejects expired, renewal or duplicate refunds: %o", async (override) => {
    const { service, repo } = setup();
    const original = await repo.refundRecord();
    repo.refundRecord.mockResolvedValue({ ...original, ...override });
    await expect(service.cancelAndRefund(7, 30)).rejects.toThrow();
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
  it("cannot refund a later purchase even if legacy data labels it FIRST", async () => {
    const { service, repo } = setup();
    repo.firstPurchase.mockResolvedValue({ id: 1 });
    await expect(service.cancelAndRefund(7, 30)).rejects.toThrow();
  });
});

describe("manual deletion work list", () => {
  it("includes only latest expiries strictly beyond 60 days and reuses active-student counts", async () => {
    const { service, repo } = setup();
    repo.expiredCandidates.mockResolvedValue([
      { id: 7, name: "Old", subscriptions: [{ endDate: new Date(+now - 61 * day) }] },
      { id: 8, name: "Grace", subscriptions: [{ endDate: new Date(+now - 60 * day) }] },
      { id: 9, name: "Renewed", subscriptions: [{ endDate: new Date(+now + day) }] },
    ]);
    expect(await service.listExpired()).toEqual([
      {
        id: 7,
        name: "Old",
        endDate: new Date(+now - 61 * day),
        daysSinceExpiry: 61,
        studentCount: 80,
      },
    ]);
    expect(count).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith(7);
  });
});
