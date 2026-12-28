import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ $transaction: vi.fn() }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));

import { BillingService } from "../billing.service";

const D = (v: number | string) => new Prisma.Decimal(v);

const pkg = { id: 7, channel: "SMS", isActive: true, price: D(1000), balanceAmount: D(1100) };

const makeRepo = () => ({
  findSubscription: vi.fn(),
  findPricingOverride: vi.fn().mockResolvedValue(null),
  findGlobalPricing: vi.fn().mockResolvedValue({
    sellingPrice: D("0.4"),
    providerCost: D("0.25"),
    lowBalanceThreshold: D(40),
    minRecharge: D(100),
  }),
  findPackageById: vi.fn().mockResolvedValue(pkg),
  createPurchaseRequest: vi.fn(async (data) => data),
  createPackage: vi.fn(async (data) => data),
  findPurchaseRequestById: vi.fn(),
  setFrozen: vi.fn().mockResolvedValue({ count: 1 }),
  updatePurchaseRequestIn: vi.fn().mockResolvedValue({ count: 1 }),
  markPurchaseRequestReviewed: vi.fn().mockResolvedValue({ count: 1 }),
});

describe("SMS/Email balance in Taka", () => {
  let repo: ReturnType<typeof makeRepo>;
  let service: BillingService;
  beforeEach(() => {
    repo = makeRepo();
    service = new BillingService(repo as never);
  });

  const wallet = (balance: number | string) => ({ balance: D(balance), totalAdded: D(500), totalSpent: D(0), package: null });

  it("has no expiry: only the balance decides whether a message can be sent", async () => {
    repo.findSubscription.mockResolvedValue({ ...wallet(240), expiryDate: new Date("2020-01-01"), status: "EXPIRED" });
    expect(await service.getSubscriptionSummary(1, "SMS")).toMatchObject({ canSend: true, balance: 240, approxUnits: 600, isLowBalance: false });
  });

  it("cannot send below the price of one message, or without a wallet", async () => {
    repo.findSubscription.mockResolvedValue(wallet("0.39"));
    expect(await service.getSubscriptionSummary(1, "SMS")).toMatchObject({ canSend: false, approxUnits: 0, isLowBalance: true });
    repo.findSubscription.mockResolvedValue(null);
    expect(await service.getSubscriptionSummary(1, "SMS")).toMatchObject({ canSend: false, balance: 0 });
  });

  it("uses the institution's own price when it has one", async () => {
    repo.findPricingOverride.mockResolvedValue({ sellingPrice: D("0.3") });
    repo.findSubscription.mockResolvedValue(wallet(240));
    expect((await service.getSubscriptionSummary(1, "SMS")).approxUnits).toBe(800);
  });

  it("recharges any amount one to one", async () => {
    await service.createPurchaseRequest(1, 2, { channel: "SMS", amount: "500" });
    expect(repo.createPurchaseRequest).toHaveBeenCalledWith(expect.objectContaining({ packageId: null, amount: 500, balanceAmount: 500 }));
  });

  it.each([undefined, "", "abc", 0, -500, 99.99, 1_000_001])("rejects the amount %s", async (amount) => {
    await expect(service.createPurchaseRequest(1, 2, { channel: "SMS", amount: amount as never })).rejects.toThrow();
    expect(repo.createPurchaseRequest).not.toHaveBeenCalled();
  });

  it("takes a package's price and bonus from the package, never from the request", async () => {
    await service.createPurchaseRequest(1, 2, { channel: "SMS", packageId: 7, amount: 1 });
    expect(repo.createPurchaseRequest).toHaveBeenCalledWith(expect.objectContaining({ packageId: 7, amount: pkg.price, balanceAmount: pkg.balanceAmount }));
  });

  const request = (status: string) => ({ id: 5, madrasaId: 1, channel: "SMS", status, packageId: null, package: null, amount: D(500), balanceAmount: D(500) });

  it("edits money and payment details of a pending request", async () => {
    repo.findPurchaseRequestById.mockResolvedValue(request("PENDING"));
    await service.updatePurchaseRequest(5, { amount: "450", transactionRef: " TX1 ", note: "" });
    expect(repo.updatePurchaseRequestIn).toHaveBeenCalledWith(5, "PENDING", { amount: 450, balanceAmount: 450, transactionRef: "TX1", note: null });
  });

  it("adds what was received, keeping a package's bonus only at its full price", async () => {
    const packaged = { ...request("PENDING"), packageId: 7, package: pkg, amount: D(1000), balanceAmount: D(1100) };
    repo.findPurchaseRequestById.mockResolvedValue(packaged);
    await service.updatePurchaseRequest(5, { amount: 1000, note: "ok" });
    expect(repo.updatePurchaseRequestIn).toHaveBeenLastCalledWith(5, "PENDING", { note: "ok" });
    await service.updatePurchaseRequest(5, { amount: 900 });
    expect(repo.updatePurchaseRequestIn).toHaveBeenLastCalledWith(5, "PENDING", { amount: 900, balanceAmount: 900 });
    repo.findPurchaseRequestById.mockResolvedValue({ ...packaged, amount: D(900), balanceAmount: D(900) });
    await service.updatePurchaseRequest(5, { amount: 1000 });
    expect(repo.updatePurchaseRequestIn).toHaveBeenLastCalledWith(5, "PENDING", { amount: 1000, balanceAmount: pkg.balanceAmount });
  });

  it("edits only payment details once approved, and nothing once rejected", async () => {
    repo.findPurchaseRequestById.mockResolvedValue(request("APPROVED"));
    await expect(service.updatePurchaseRequest(5, { amount: 450 })).rejects.toThrow();
    expect(repo.updatePurchaseRequestIn).not.toHaveBeenCalled();
    await service.updatePurchaseRequest(5, { transactionRef: "TX2" });
    expect(repo.updatePurchaseRequestIn).toHaveBeenCalledWith(5, "APPROVED", { transactionRef: "TX2" });
    repo.findPurchaseRequestById.mockResolvedValue(request("REJECTED"));
    await expect(service.updatePurchaseRequest(5, { note: "x" })).rejects.toThrow();
  });

  it.each([0, -1, "", "abc", null, 1_000_001])("refuses to edit the amount to %s", async (amount) => {
    repo.findPurchaseRequestById.mockResolvedValue(request("PENDING"));
    await expect(service.updatePurchaseRequest(5, { amount })).rejects.toThrow();
    expect(repo.updatePurchaseRequestIn).not.toHaveBeenCalled();
  });

  it("reopens only a rejected request and refuses a lost race", async () => {
    await service.reopenPurchaseRequest(5);
    expect(repo.updatePurchaseRequestIn).toHaveBeenCalledWith(5, "REJECTED", { status: "PENDING", reviewedById: null, reviewNote: null, reviewedAt: null });
    repo.updatePurchaseRequestIn.mockResolvedValue({ count: 0 });
    await expect(service.reopenPurchaseRequest(5)).rejects.toThrow();
    repo.findPurchaseRequestById.mockResolvedValue(request("PENDING"));
    await expect(service.updatePurchaseRequest(5, { amount: 450 })).rejects.toThrow();
  });

  it("lets the super admin add to a balance, never take from it", async () => {
    const create = vi.fn();
    const tx = { messageSubscription: { upsert: vi.fn().mockResolvedValue({ balance: D(600) }) }, billingTransaction: { create } };
    db.$transaction.mockImplementation((run: (client: unknown) => unknown) => run(tx));
    await service.manualAdjustCredit(1, "SMS", 100, "bonus", 9);
    expect(create.mock.calls[0][0].data).toMatchObject({ type: "MANUAL_CREDIT", amount: null, balanceDelta: 100, note: "bonus" });
    for (const bad of [0, NaN, -50, 1_000_001]) await expect(service.manualAdjustCredit(1, "SMS", bad, undefined, 9)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("sends nothing from a frozen balance, however much is in it", async () => {
    repo.findSubscription.mockResolvedValue({ ...wallet(240), frozenAt: new Date(), freezeNote: "যাচাই চলছে" });
    expect(await service.getSubscriptionSummary(1, "SMS")).toMatchObject({ canSend: false, isFrozen: true, balance: 240, approxUnits: 0, freezeNote: "যাচাই চলছে" });
    db.$transaction.mockClear();
    await expect(service.chargeForSend(1, "SMS", "01700000000", "hi")).rejects.toThrow("ফ্রিজ");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("still refuses when the freeze lands between the check and the deduction", async () => {
    repo.findSubscription.mockResolvedValue({ ...wallet(240), frozenAt: null });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    db.$transaction.mockImplementation((run: (client: unknown) => unknown) => run({ messageSubscription: { updateMany } }));
    await expect(service.chargeForSend(1, "SMS", "01700000000", "hi")).rejects.toThrow();
    expect(updateMany.mock.calls[0][0].where).toMatchObject({ frozenAt: null });
  });

  it("freezes and unfreezes, and says why when it cannot", async () => {
    await service.setBalanceFrozen(1, "SMS", true, " যাচাই ");
    expect(repo.setFrozen).toHaveBeenLastCalledWith(1, "SMS", true, "যাচাই");
    await service.setBalanceFrozen(1, "SMS", false);
    expect(repo.setFrozen).toHaveBeenLastCalledWith(1, "SMS", false, null);
    repo.setFrozen.mockResolvedValue({ count: 0 });
    repo.findSubscription.mockResolvedValue(null);
    await expect(service.setBalanceFrozen(1, "SMS", true)).rejects.toMatchObject({ statusCode: 404 });
    repo.findSubscription.mockResolvedValue(wallet(1));
    await expect(service.setBalanceFrozen(1, "SMS", true)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("approves with the amount saved last, not the one read before the lock", async () => {
    repo.findPurchaseRequestById.mockResolvedValue(request("PENDING"));
    const upsert = vi.fn().mockResolvedValue({ balance: D(450) });
    const tx = {
      messagePurchaseRequest: { findUniqueOrThrow: vi.fn().mockResolvedValue({ ...request("APPROVED"), amount: D(450), balanceAmount: D(450) }) },
      messageSubscription: { upsert },
      billingTransaction: { create: vi.fn() },
    };
    db.$transaction.mockImplementation((run: (client: unknown) => unknown) => run(tx));
    await service.approvePurchaseRequest(5, 9);
    expect(upsert.mock.calls[0][0].update).toMatchObject({ balance: { increment: D(450) }, purchasedPrice: D(450) });
  });

  it("never lets a package give less than its price", async () => {
    await expect(service.createPackageAdmin({ channel: "SMS", name: "x", price: 1000, balanceAmount: 900 })).rejects.toThrow();
    await expect(service.createPackageAdmin({ channel: "SMS", name: "x", price: 1000, balanceAmount: 1100 })).resolves.toBeTruthy();
  });
});
