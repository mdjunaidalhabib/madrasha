import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { analyzeSmsContent } from "../../shared/utils/sms-segment.util";
import { billingRepository, BillingRepository } from "./billing.repository";
import { BillingChannel, BILLING_CHANNELS, PerformedByType, SubscriptionSummaryDto } from "./billing.types";
import {
  balanceMessages,
  DEFAULT_LOW_BALANCE_THRESHOLD,
  DEFAULT_MIN_RECHARGE,
  DEFAULT_PROVIDER_COST,
  DEFAULT_SELLING_PRICE,
  MAX_RECHARGE,
} from "./billing.constants";
import { t } from "../../shared/i18n";

const num = (v: unknown, def = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

/** Taka amount with at most 2 decimals, or NaN. */
const money = (v: unknown) => {
  const n = typeof v === "string" && !v.trim() ? NaN : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export interface ChargeResult {
  usageLogId: number;
  encoding: "GSM_7" | "UNICODE" | null;
  characterCount: number | null;
  segmentCount: number;
  pricePerUnit: Prisma.Decimal;
  totalCost: Prisma.Decimal;
  balanceAfter: Prisma.Decimal;
}

export class BillingService {
  constructor(private readonly repository: BillingRepository = billingRepository) {}

  /* ================= TENANT-FACING READS ================= */

  listPackages(channel: BillingChannel) {
    return this.repository.findSellablePackages(channel);
  }

  async getSubscriptionSummary(madrasaId: number, channel: BillingChannel): Promise<SubscriptionSummaryDto> {
    const [sub, pricing] = await Promise.all([
      this.repository.findSubscription(madrasaId, channel),
      this.resolvePricing(madrasaId, channel),
    ]);
    const balance = sub?.balance ?? new Prisma.Decimal(0);
    const price = pricing.sellingPrice;
    return {
      channel,
      canSend: !!sub && balance.gte(price),
      balance: balance.toNumber(),
      totalAdded: sub?.totalAdded.toNumber() ?? 0,
      totalSpent: sub?.totalSpent.toNumber() ?? 0,
      pricePerUnit: price.toNumber(),
      approxUnits: price.gt(0) ? balance.div(price).floor().toNumber() : null,
      isLowBalance: !!sub && balance.lte(pricing.lowBalanceThreshold),
      minRecharge: pricing.minRecharge.toNumber(),
      packageName: sub?.package?.name ?? null,
    };
  }

  async getAllSubscriptionSummaries(madrasaId: number): Promise<SubscriptionSummaryDto[]> {
    return Promise.all(BILLING_CHANNELS.map((channel) => this.getSubscriptionSummary(madrasaId, channel)));
  }

  async previewSms(madrasaId: number, message: string) {
    if (!message || !message.trim()) throw new BadRequestError(t({ bn: "message আবশ্যক", en: "message is required" }));
    const analysis = analyzeSmsContent(message);
    const { sellingPrice } = await this.resolvePricing(madrasaId, "SMS");
    const sub = await this.repository.findSubscription(madrasaId, "SMS");
    return {
      ...analysis,
      pricePerSegment: sellingPrice,
      estimatedCost: sellingPrice.mul(analysis.segmentCount),
      balance: sub?.balance ?? new Prisma.Decimal(0),
    };
  }

  findTransactions(madrasaId: number, channel: BillingChannel | undefined, limit = 50) {
    return this.repository.findTransactions(madrasaId, channel, Math.min(limit, 200));
  }

  findUsageLogs(madrasaId: number, channel: BillingChannel | undefined, limit = 50) {
    return this.repository.findUsageLogs(madrasaId, channel, Math.min(limit, 200));
  }

  /* ================= PRICING ================= */

  async resolvePricing(madrasaId: number, channel: BillingChannel) {
    const [override, global] = await Promise.all([
      this.repository.findPricingOverride(madrasaId, channel),
      this.repository.findGlobalPricing(channel),
    ]);
    return {
      sellingPrice: override?.sellingPrice ?? global?.sellingPrice ?? new Prisma.Decimal(DEFAULT_SELLING_PRICE),
      providerCost: global?.providerCost ?? new Prisma.Decimal(DEFAULT_PROVIDER_COST),
      lowBalanceThreshold: global?.lowBalanceThreshold ?? new Prisma.Decimal(DEFAULT_LOW_BALANCE_THRESHOLD),
      minRecharge: global?.minRecharge ?? new Prisma.Decimal(DEFAULT_MIN_RECHARGE),
    };
  }

  /* ================= SEND-TIME BALANCE CHECK + DEDUCT ================= */

  /**
   * Pre-flight check used to fail fast with a specific, user-friendly
   * message before any provider call is attempted. This is advisory only -
   * `chargeForSend` re-checks atomically regardless, so a race lost between
   * this check and the actual deduct still fails safely.
   */
  private async assertCanSend(madrasaId: number, channel: BillingChannel, cost: Prisma.Decimal) {
    const sub = await this.repository.findSubscription(madrasaId, channel);
    const messages = balanceMessages(channel);
    if (!sub || (sub.balance.lte(0) && cost.gt(0))) throw new BadRequestError(messages.empty);
    if (sub.balance.lt(cost)) throw new BadRequestError(messages.insufficient);
  }

  /**
   * Computes cost, atomically reserves/deducts it from the balance, and writes both the
   * usage log row and its ledger entry in one DB transaction. Throws (with
   * nothing deducted) if the wallet is missing or short on balance - callers must catch this per-recipient and skip that recipient
   * rather than aborting the whole batch (see notification.service.ts).
   */
  async chargeForSend(
    madrasaId: number,
    channel: BillingChannel,
    recipient: string,
    message: string,
  ): Promise<ChargeResult> {
    const analysis = channel === "SMS" ? analyzeSmsContent(message) : null;
    const units = channel === "SMS" ? Math.max(analysis!.segmentCount, 1) : 1;

    const { sellingPrice } = await this.resolvePricing(madrasaId, channel);
    const totalCost = sellingPrice.mul(units);

    await this.assertCanSend(madrasaId, channel, totalCost);

    return prisma.$transaction(async (tx) => {
      const deductResult = await tx.messageSubscription.updateMany({
        where: { madrasaId, channel, balance: { gte: totalCost } },
        data: { balance: { decrement: totalCost }, totalSpent: { increment: totalCost } },
      });
      if (deductResult.count === 0) {
        throw new BadRequestError(balanceMessages(channel).insufficient);
      }

      const sub = await tx.messageSubscription.findUniqueOrThrow({
        where: { madrasaId_channel: { madrasaId, channel } },
      });

      const usageLog = await tx.messageUsageLog.create({
        data: {
          madrasaId,
          channel,
          recipient,
          encoding: analysis?.encoding ?? null,
          characterCount: analysis?.characterCount ?? null,
          segmentCount: units,
          pricePerUnit: sellingPrice,
          totalCost,
          creditUsed: units,
          status: "PENDING",
        },
      });

      await tx.billingTransaction.create({
        data: {
          madrasaId,
          channel,
          type: "USAGE",
          amount: null,
          balanceDelta: totalCost.neg(),
          balanceAfterAmount: sub.balance,
          performedByType: "SYSTEM",
          usageLogId: usageLog.id,
        },
      });

      return {
        usageLogId: usageLog.id,
        encoding: analysis?.encoding ?? null,
        characterCount: analysis?.characterCount ?? null,
        segmentCount: units,
        pricePerUnit: sellingPrice,
        totalCost,
        balanceAfter: sub.balance,
      };
    });
  }

  /** Marks the reserved usage as actually sent - the provider accepted it,
   * so the deducted money stands. */
  async finalizeSendSuccess(usageLogId: number, provider: string, providerMessageId?: string) {
    await this.repository.updateUsageLogStatus(usageLogId, "SENT", { providerMessageId });
    await prisma.messageUsageLog.update({ where: { id: usageLogId }, data: { provider } });
  }

  /**
   * Provider rejected the message before acceptance - returns exactly what
   * was charged to the wallet and records the reversal (never silently
   * deduct on failure). Only a still-PENDING usage row is refunded, so a
   * repeated call, or one after the send already succeeded, pays nothing back.
   */
  async releaseSendFailure(usageLogId: number, reason: string) {
    await prisma.$transaction(async (tx) => {
      const flip = await tx.messageUsageLog.updateMany({
        where: { id: usageLogId, status: "PENDING" },
        data: { status: "FAILED", failureReason: reason.slice(0, 500) },
      });
      if (flip.count === 0) return;

      const { madrasaId, channel, totalCost } = await tx.messageUsageLog.findUniqueOrThrow({ where: { id: usageLogId } });
      const sub = await tx.messageSubscription.update({
        where: { madrasaId_channel: { madrasaId, channel } },
        data: { balance: { increment: totalCost }, totalSpent: { decrement: totalCost } },
      });
      await tx.billingTransaction.create({
        data: {
          madrasaId,
          channel,
          type: "REFUND",
          amount: null,
          balanceDelta: totalCost,
          balanceAfterAmount: sub.balance,
          note: "Provider send failed before acceptance",
          performedByType: "SYSTEM",
          usageLogId,
        },
      });
    });
  }

  /* ================= PURCHASE REQUESTS (manual-approval flow) ================= */

  /** With packageId: buys that package. Without: recharges any `amount` (≥ the channel minimum). */
  async createPurchaseRequest(
    madrasaId: number,
    requestedById: number | undefined,
    dto: { channel?: string; packageId?: number | string | null; amount?: number | string; paymentMethodLabel?: string; transactionRef?: string; note?: string },
  ) {
    const channel = String(dto.channel || "").toUpperCase();
    if (channel !== "SMS" && channel !== "EMAIL") throw new BadRequestError(t({ bn: "channel অবশ্যই SMS অথবা EMAIL হতে হবে", en: "channel must be SMS or EMAIL" }));

    let packageId: number | null = null;
    let amount: Prisma.Decimal | number;
    let balanceAmount: Prisma.Decimal | number;
    if (dto.packageId) {
      const pkg = await this.repository.findPackageById(num(dto.packageId));
      if (!pkg || !pkg.isActive || pkg.channel !== channel) {
        throw new NotFoundError(t({ bn: "প্যাকেজ পাওয়া যায়নি বা নিষ্ক্রিয়", en: "Package not found or inactive" }));
      }
      packageId = pkg.id;
      amount = pkg.price;
      balanceAmount = pkg.balanceAmount;
    } else {
      amount = money(dto.amount);
      if (!(amount > 0)) throw new BadRequestError(t({ bn: "রিচার্জের টাকার পরিমাণ দিন", en: "Enter the recharge amount" }));
      const { minRecharge } = await this.resolvePricing(madrasaId, channel as BillingChannel);
      if (minRecharge.gt(amount)) {
        throw new BadRequestError(t({ bn: `সর্বনিম্ন রিচার্জ ৳${minRecharge}`, en: `The minimum recharge is ৳${minRecharge}` }));
      }
      if (amount > MAX_RECHARGE) {
        throw new BadRequestError(t({ bn: `একবারে সর্বোচ্চ ৳${MAX_RECHARGE} রিচার্জ করা যায়`, en: `The maximum single recharge is ৳${MAX_RECHARGE}` }));
      }
      balanceAmount = amount;
    }

    return this.repository.createPurchaseRequest({
      madrasaId,
      channel: channel as BillingChannel,
      packageId,
      amount,
      balanceAmount,
      paymentMethodLabel: dto.paymentMethodLabel?.trim() || null,
      transactionRef: dto.transactionRef?.trim() || null,
      note: dto.note?.trim() || null,
      requestedById: requestedById ?? null,
    });
  }

  listMyPurchaseRequests(madrasaId: number, limit = 50) {
    return this.repository.findPurchaseRequestsForMadrasa(madrasaId, Math.min(limit, 200));
  }

  listAllPurchaseRequests(status: "PENDING" | "APPROVED" | "REJECTED" | undefined, limit = 100) {
    return this.repository.findAllPurchaseRequests(status, Math.min(limit, 200));
  }

  async approvePurchaseRequest(id: number, reviewedById: number | undefined, reviewNote?: string) {
    const request = await this.repository.findPurchaseRequestById(id);
    if (!request) throw new NotFoundError(t({ bn: "ক্রয়ের অনুরোধ পাওয়া যায়নি", en: "Purchase request not found" }));
    if (request.status !== "PENDING") throw new ConflictError(t({ bn: "এই অনুরোধ ইতিমধ্যে পর্যালোচনা হয়ে গেছে", en: "This request has already been reviewed" }));

    // One transaction: an approved request always has its money in the wallet.
    await prisma.$transaction(async (tx) => {
      const flip = await this.repository.markPurchaseRequestReviewed(id, "APPROVED", reviewedById, reviewNote, tx);
      if (flip.count === 0) throw new ConflictError(t({ bn: "এই অনুরোধ ইতিমধ্যে পর্যালোচনা হয়ে গেছে", en: "This request has already been reviewed" }));

      await this.topUp(tx, {
        madrasaId: request.madrasaId,
        channel: request.channel,
        type: request.packageId ? "PACKAGE_PURCHASE" : "RECHARGE",
        packageId: request.packageId,
        amount: request.amount,
        // Requests from before the Taka balance carry no balanceAmount.
        balanceAmount: request.balanceAmount ?? request.package?.balanceAmount ?? request.amount,
        performedById: reviewedById,
        performedByType: "SUPER_ADMIN",
      });
    });
  }

  async rejectPurchaseRequest(id: number, reviewedById: number | undefined, reviewNote?: string) {
    const flip = await this.repository.markPurchaseRequestReviewed(id, "REJECTED", reviewedById, reviewNote);
    if (flip.count === 0) throw new ConflictError(t({ bn: "এই অনুরোধ পাওয়া যায়নি বা ইতিমধ্যে পর্যালোচনা হয়ে গেছে", en: "This request was not found or has already been reviewed" }));
  }

  /** Adds money to the wallet (creating it on the first top-up) and writes its
   * ledger row - always inside the caller's transaction, so the balance and
   * its audit row never diverge. The balance never expires. */
  private async topUp(
    tx: Prisma.TransactionClient,
    p: {
      madrasaId: number;
      channel: BillingChannel;
      type: "PACKAGE_PURCHASE" | "RECHARGE" | "MANUAL_CREDIT";
      balanceAmount: Prisma.Decimal | number;
      amount?: Prisma.Decimal | number | null;
      packageId?: number | null;
      note?: string | null;
      performedById: number | undefined;
      performedByType: PerformedByType;
    },
  ) {
    const { madrasaId, channel, balanceAmount } = p;
    const packageId = p.packageId ?? null;
    const paid = p.type === "MANUAL_CREDIT" ? {} : { packageId, purchasedPrice: p.amount ?? 0 };
    const wallet = await tx.messageSubscription.upsert({
      where: { madrasaId_channel: { madrasaId, channel } },
      create: { madrasaId, channel, startDate: new Date(), balance: balanceAmount, totalAdded: balanceAmount, ...paid },
      update: { balance: { increment: balanceAmount }, totalAdded: { increment: balanceAmount }, ...paid },
    });
    await tx.billingTransaction.create({
      data: {
        madrasaId,
        channel,
        type: p.type,
        packageId,
        amount: p.amount ?? null,
        balanceDelta: balanceAmount,
        balanceAfterAmount: wallet.balance,
        note: p.note ?? null,
        performedById: p.performedById ?? null,
        performedByType: p.performedByType,
      },
    });
    return wallet;
  }

  /** Super Admin's direct balance change in Taka (MANUAL_*), bypassing the
   * purchase-request flow entirely - e.g. a goodwill top-up or correcting a
   * mistake. A positive one also opens the wallet of a new institution. */
  async manualAdjustCredit(
    madrasaId: number,
    channel: BillingChannel,
    delta: number,
    note: string | undefined,
    performedById: number | undefined,
  ) {
    const amount = money(delta);
    if (!Number.isFinite(amount) || amount === 0) throw new BadRequestError(t({ bn: "delta একটি শূন্য নয় এমন সংখ্যা হতে হবে", en: "delta must be a non-zero number" }));
    const cleanNote = note?.trim() || null;

    return prisma.$transaction(async (tx) => {
      if (amount > 0) {
        return this.topUp(tx, {
          madrasaId,
          channel,
          type: "MANUAL_CREDIT",
          balanceAmount: amount,
          note: cleanNote,
          performedById,
          performedByType: "SUPER_ADMIN",
        });
      }

      const deduct = await tx.messageSubscription.updateMany({
        where: { madrasaId, channel, balance: { gte: -amount } },
        data: { balance: { increment: amount }, totalAdded: { increment: amount } },
      });
      if (deduct.count === 0) throw new BadRequestError(t({ bn: "বর্তমান ব্যালেন্সের চেয়ে বেশি কমানো যাবে না", en: "Cannot deduct more than the current balance" }));
      const wallet = await tx.messageSubscription.findUniqueOrThrow({ where: { madrasaId_channel: { madrasaId, channel } } });
      await tx.billingTransaction.create({
        data: {
          madrasaId,
          channel,
          type: "MANUAL_DEDUCTION",
          amount: null,
          balanceDelta: amount,
          balanceAfterAmount: wallet.balance,
          note: cleanNote,
          performedById: performedById ?? null,
          performedByType: "SUPER_ADMIN",
        },
      });
      return wallet;
    });
  }

  /* ================= SUPER ADMIN: PACKAGES ================= */

  listPackagesAdmin(channel?: BillingChannel) {
    return this.repository.findAllPackages(channel ? { channel, deletedAt: null } : { deletedAt: null });
  }

  private validatePackage(name: string, price: number, balanceAmount: number) {
    if (!name) throw new BadRequestError(t({ bn: "প্যাকেজের নাম আবশ্যক", en: "Package name is required" }));
    if (!(price >= 0)) throw new BadRequestError(t({ bn: "মূল্য ঋণাত্মক হতে পারবে না", en: "Price cannot be negative" }));
    if (!(balanceAmount > 0)) throw new BadRequestError(t({ bn: "ব্যালেন্স 0 এর বেশি হতে হবে", en: "Balance must be greater than 0" }));
    if (balanceAmount < price) throw new BadRequestError(t({ bn: "ব্যালেন্স মূল্যের চেয়ে কম হতে পারবে না", en: "Balance cannot be less than the price" }));
  }

  async createPackageAdmin(dto: Record<string, unknown>, createdById?: number) {
    const channel = String(dto.channel || "").toUpperCase();
    if (channel !== "SMS" && channel !== "EMAIL") throw new BadRequestError(t({ bn: "channel অবশ্যই SMS অথবা EMAIL হতে হবে", en: "channel must be SMS or EMAIL" }));
    const name = String(dto.name || "").trim();
    const price = money(dto.price);
    const balanceAmount = money(dto.balanceAmount ?? dto.price);
    this.validatePackage(name, price, balanceAmount);

    return this.repository.createPackage({
      channel: channel as BillingChannel,
      name,
      description: dto.description ? String(dto.description).trim() : null,
      price,
      currency: dto.currency ? String(dto.currency).trim() : "BDT",
      balanceAmount,
      credit: 0,
      isActive: dto.isActive === undefined ? true : Boolean(dto.isActive),
      createdById: createdById ?? null,
    });
  }

  async updatePackageAdmin(id: number, dto: Record<string, unknown>, updatedById?: number) {
    const existing = await this.repository.findPackageById(id);
    if (!existing) throw new NotFoundError(t({ bn: "প্যাকেজ পাওয়া যায়নি", en: "Package not found" }));

    const name = String(dto.name || existing.name).trim();
    const price = dto.price === undefined ? Number(existing.price) : money(dto.price);
    const balanceAmount = dto.balanceAmount === undefined ? Number(existing.balanceAmount) : money(dto.balanceAmount);
    this.validatePackage(name, price, balanceAmount);

    const result = await this.repository.updatePackage(id, {
      name,
      description: dto.description === undefined ? existing.description : String(dto.description || "").trim() || null,
      price,
      balanceAmount,
      isActive: dto.isActive === undefined ? existing.isActive : Boolean(dto.isActive),
      updatedById: updatedById ?? null,
    });
    if (result.count === 0) throw new NotFoundError(t({ bn: "প্যাকেজ পাওয়া যায়নি", en: "Package not found" }));
  }

  async togglePackageAdmin(id: number) {
    const pkg = await this.repository.findPackageById(id);
    if (!pkg) throw new NotFoundError(t({ bn: "প্যাকেজ পাওয়া যায়নি", en: "Package not found" }));
    await this.repository.updatePackage(id, { isActive: !pkg.isActive });
  }

  async deletePackageAdmin(id: number) {
    const result = await this.repository.softDeletePackage(id);
    if (result.count === 0) throw new NotFoundError(t({ bn: "প্যাকেজ পাওয়া যায়নি", en: "Package not found" }));
  }

  /* ================= SUPER ADMIN: PRICING ================= */

  async getGlobalPricingAdmin() {
    const rows = await this.repository.findAllGlobalPricing();
    return BILLING_CHANNELS.map((channel) => {
      const row = rows.find((r) => r.channel === channel);
      return {
        channel,
        sellingPrice: row?.sellingPrice ?? new Prisma.Decimal(DEFAULT_SELLING_PRICE),
        providerCost: row?.providerCost ?? new Prisma.Decimal(DEFAULT_PROVIDER_COST),
        lowBalanceThreshold: row?.lowBalanceThreshold ?? new Prisma.Decimal(DEFAULT_LOW_BALANCE_THRESHOLD),
        minRecharge: row?.minRecharge ?? new Prisma.Decimal(DEFAULT_MIN_RECHARGE),
      };
    });
  }

  setGlobalPricingAdmin(
    channel: BillingChannel,
    dto: { sellingPrice?: number; providerCost?: number; lowBalanceThreshold?: number; minRecharge?: number },
  ) {
    const value = (raw: number | undefined, bn: string, en: string) => {
      if (raw === undefined) return undefined;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) throw new BadRequestError(t({ bn: `${bn} ঋণাত্মক হতে পারবে না`, en: `${en} cannot be negative` }));
      return n;
    };
    return this.repository.upsertGlobalPricing(channel, {
      sellingPrice: value(dto.sellingPrice, "বিক্রয় মূল্য", "Selling price"),
      providerCost: value(dto.providerCost, "প্রোভাইডার খরচ", "Provider cost"),
      lowBalanceThreshold: value(dto.lowBalanceThreshold, "কম ব্যালেন্সের সীমা", "Low balance limit"),
      minRecharge: value(dto.minRecharge, "সর্বনিম্ন রিচার্জ", "Minimum recharge"),
    });
  }

  setPricingOverrideAdmin(madrasaId: number, channel: BillingChannel, sellingPrice: number) {
    if (num(sellingPrice) < 0) throw new BadRequestError(t({ bn: "বিক্রয় মূল্য ঋণাত্মক হতে পারবে না", en: "Selling price cannot be negative" }));
    return this.repository.upsertPricingOverride(madrasaId, channel, num(sellingPrice));
  }

  deletePricingOverrideAdmin(madrasaId: number, channel: BillingChannel) {
    return this.repository.deletePricingOverride(madrasaId, channel);
  }

  /* ================= SUPER ADMIN: TENANT VIEW / REPORTING ================= */

  getMadrasaSubscriptions(madrasaId: number) {
    return this.repository.findSubscriptionsForMadrasa(madrasaId);
  }

  getMadrasaUsage(madrasaId: number, channel?: BillingChannel, limit = 100) {
    return this.repository.findUsageLogs(madrasaId, channel, Math.min(limit, 300));
  }

  getMadrasaTransactions(madrasaId: number, channel?: BillingChannel, limit = 100) {
    return this.repository.findTransactions(madrasaId, channel, Math.min(limit, 300));
  }

  async getReport(channel: BillingChannel) {
    const pricing = await this.repository.findGlobalPricing(channel);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);
    const now = new Date();

    const [totals, lowBalance, allTime, today, month] = await Promise.all([
      this.repository.reportTotals(channel),
      this.repository.findLowBalanceMadrasas(channel, pricing?.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_THRESHOLD),
      this.repository.reportUsageCostBetween(channel, new Date(0), now),
      this.repository.reportUsageCostBetween(channel, startOfToday, now),
      this.repository.reportUsageCostBetween(channel, startOfMonth, now),
    ]);
    const usage = (row: typeof today) => ({
      count: row._count,
      units: row._sum.creditUsed || 0,
      cost: row._sum.totalCost || new Prisma.Decimal(0),
    });

    const totalUnits = allTime._sum.creditUsed || 0;
    const providerCostTotal = (pricing?.providerCost ?? new Prisma.Decimal(DEFAULT_PROVIDER_COST)).mul(totalUnits);

    return {
      channel,
      revenue: totals.totalRevenue,
      totalUnits,
      totalBalance: totals.totalBalance,
      activeWallets: totals.activeWallets,
      providerCostTotal,
      profit: totals.totalRevenue.sub(providerCostTotal),
      today: usage(today),
      month: usage(month),
      lowBalanceMadrasas: lowBalance.map((s) => ({
        madrasaId: s.madrasaId,
        name: s.madrasa.name,
        slug: s.madrasa.slug,
        balance: s.balance,
      })),
    };
  }
}

export const billingService = new BillingService();
