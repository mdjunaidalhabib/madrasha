import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));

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

  it("never lets a package give less than its price", async () => {
    await expect(service.createPackageAdmin({ channel: "SMS", name: "x", price: 1000, balanceAmount: 900 })).rejects.toThrow();
    await expect(service.createPackageAdmin({ channel: "SMS", name: "x", price: 1000, balanceAmount: 1100 })).resolves.toBeTruthy();
  });
});
