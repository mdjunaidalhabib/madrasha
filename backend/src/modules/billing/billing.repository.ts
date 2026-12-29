import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { BillingChannel, PerformedByType } from "./billing.types";

export class BillingRepository {
  /* ================= PACKAGES ================= */

  findSellablePackages(channel: BillingChannel) {
    return prisma.messagePackage.findMany({
      where: { channel, isActive: true, deletedAt: null },
      orderBy: { price: "asc" },
    });
  }

  findAllPackages(where: Prisma.MessagePackageWhereInput) {
    return prisma.messagePackage.findMany({ where, orderBy: { id: "desc" } });
  }

  findPackageById(id: number) {
    return prisma.messagePackage.findFirst({ where: { id, deletedAt: null } });
  }

  createPackage(data: Prisma.MessagePackageUncheckedCreateInput) {
    return prisma.messagePackage.create({ data });
  }

  updatePackage(id: number, data: Prisma.MessagePackageUpdateInput) {
    return prisma.messagePackage.updateMany({ where: { id, deletedAt: null }, data });
  }

  softDeletePackage(id: number) {
    return prisma.messagePackage.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  /* ================= SUBSCRIPTION (per madrasa+channel wallet) ================= */

  findSubscription(madrasaId: number, channel: BillingChannel) {
    return prisma.messageSubscription.findUnique({
      where: { madrasaId_channel: { madrasaId, channel } },
      include: { package: { select: { id: true, name: true } } },
    });
  }

  findSubscriptionsForMadrasa(madrasaId: number) {
    return prisma.messageSubscription.findMany({
      where: { madrasaId },
      include: { package: { select: { id: true, name: true } } },
    });
  }

  setFrozen(madrasaId: number, channel: BillingChannel, frozen: boolean, note: string | null) {
    return prisma.messageSubscription.updateMany({
      where: { madrasaId, channel, frozenAt: frozen ? null : { not: null } },
      data: frozen ? { frozenAt: new Date(), freezeNote: note } : { frozenAt: null, freezeNote: null },
    });
  }

  /* ================= USAGE LOG ================= */

  createUsageLog(data: Prisma.MessageUsageLogUncheckedCreateInput, tx: Prisma.TransactionClient = prisma) {
    return tx.messageUsageLog.create({ data });
  }

  updateUsageLogStatus(
    id: number,
    status: "SENT" | "FAILED",
    extra: { providerMessageId?: string; failureReason?: string } = {},
  ) {
    return prisma.messageUsageLog.update({
      where: { id },
      data: { status, ...extra },
    });
  }

  findUsageLogs(madrasaId: number, channel: BillingChannel | undefined, limit: number) {
    return prisma.messageUsageLog.findMany({
      where: { madrasaId, ...(channel ? { channel } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  /* ================= LEDGER ================= */

  createTransaction(data: Prisma.BillingTransactionUncheckedCreateInput, tx: Prisma.TransactionClient = prisma) {
    return tx.billingTransaction.create({ data });
  }

  findTransactions(madrasaId: number, channel: BillingChannel | undefined, limit: number) {
    return prisma.billingTransaction.findMany({
      where: { madrasaId, ...(channel ? { channel } : {}) },
      include: { package: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  /** Every ledger row except the per-message charges and their refunds. */
  findTopUps(madrasaId: number, channel: BillingChannel, limit: number) {
    return prisma.billingTransaction.findMany({
      where: { madrasaId, channel, type: { notIn: ["USAGE", "REFUND"] } },
      include: { package: { select: { id: true, name: true } } },
      orderBy: { id: "desc" },
      take: limit,
    });
  }

  countPendingRequests(madrasaId: number, channel: BillingChannel) {
    return prisma.messagePurchaseRequest.count({ where: { madrasaId, channel, status: "PENDING" } });
  }

  /* ================= PRICING ================= */

  findGlobalPricing(channel: BillingChannel) {
    return prisma.platformMessagePricing.findUnique({ where: { channel } });
  }

  findAllGlobalPricing() {
    return prisma.platformMessagePricing.findMany();
  }

  upsertGlobalPricing(channel: BillingChannel, data: { sellingPrice?: number; providerCost?: number; lowBalanceThreshold?: number; minRecharge?: number }) {
    return prisma.platformMessagePricing.upsert({
      where: { channel },
      create: { channel, ...data },
      update: data,
    });
  }

  findPricingOverride(madrasaId: number, channel: BillingChannel) {
    return prisma.madrasaMessagePricing.findUnique({
      where: { madrasaId_channel: { madrasaId, channel } },
    });
  }

  upsertPricingOverride(madrasaId: number, channel: BillingChannel, sellingPrice: number) {
    return prisma.madrasaMessagePricing.upsert({
      where: { madrasaId_channel: { madrasaId, channel } },
      create: { madrasaId, channel, sellingPrice },
      update: { sellingPrice },
    });
  }

  deletePricingOverride(madrasaId: number, channel: BillingChannel) {
    return prisma.madrasaMessagePricing.deleteMany({ where: { madrasaId, channel } });
  }

  /* ================= PURCHASE REQUESTS ================= */

  createPurchaseRequest(data: Prisma.MessagePurchaseRequestUncheckedCreateInput) {
    return prisma.messagePurchaseRequest.create({ data });
  }

  findPurchaseRequestById(id: number) {
    return prisma.messagePurchaseRequest.findUnique({
      where: { id },
      include: { package: true },
    });
  }

  findPurchaseRequestsForMadrasa(madrasaId: number, limit: number) {
    return prisma.messagePurchaseRequest.findMany({
      where: { madrasaId },
      include: { package: { select: { id: true, name: true, channel: true, type: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  findAllPurchaseRequests(status: "PENDING" | "APPROVED" | "REJECTED" | undefined, limit: number) {
    return prisma.messagePurchaseRequest.findMany({
      where: status ? { status } : {},
      include: {
        package: { select: { id: true, name: true, channel: true, type: true, price: true, balanceAmount: true } },
        madrasa: {
          select: {
            id: true,
            name: true,
            slug: true,
            // Only the frozen wallets, for the status badge.
            messageSubscriptions: { where: { frozenAt: { not: null } }, select: { channel: true, freezeNote: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  /** Conditional status flip so two admins clicking approve/reject at the
   * same instant can't both succeed against the same request. */
  markPurchaseRequestReviewed(
    id: number,
    status: "APPROVED" | "REJECTED",
    reviewedById: number | undefined,
    reviewNote: string | undefined,
    tx: Prisma.TransactionClient = prisma,
  ) {
    return tx.messagePurchaseRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status, reviewedById, reviewNote, reviewedAt: new Date() },
    });
  }

  /** Edits a request only while it still has the status the caller checked, so
   * an edit can never slip in after an approve/reject. */
  updatePurchaseRequestIn(
    id: number,
    status: "PENDING" | "APPROVED" | "REJECTED",
    data: Prisma.MessagePurchaseRequestUncheckedUpdateManyInput,
  ) {
    return prisma.messagePurchaseRequest.updateMany({ where: { id, status }, data });
  }

  /* ================= REPORTING ================= */

  async reportTotals(channel: BillingChannel) {
    const [paid, wallets, activeWallets] = await Promise.all([
      prisma.billingTransaction.aggregate({
        where: { channel, type: { in: ["PACKAGE_PURCHASE", "RECHARGE", "RENEWAL"] } },
        _sum: { amount: true },
      }),
      prisma.messageSubscription.aggregate({ where: { channel }, _sum: { balance: true } }),
      prisma.messageSubscription.count({ where: { channel, balance: { gt: 0 } } }),
    ]);

    return {
      totalReceived: paid._sum.amount || new Prisma.Decimal(0),
      totalBalance: wallets._sum.balance || new Prisma.Decimal(0),
      activeWallets,
    };
  }

  reportUsageCostBetween(channel: BillingChannel, from: Date, to: Date) {
    return prisma.messageUsageLog.aggregate({
      where: { channel, createdAt: { gte: from, lt: to }, status: { in: ["SENT", "DELIVERED"] } },
      _sum: { totalCost: true, creditUsed: true },
      _count: true,
    });
  }

  findLowBalanceMadrasas(channel: BillingChannel, threshold: Prisma.Decimal | number) {
    return prisma.messageSubscription.findMany({
      where: { channel, balance: { lte: threshold } },
      include: { madrasa: { select: { id: true, name: true, slug: true } } },
      orderBy: { balance: "asc" },
    });
  }
}

export const billingRepository = new BillingRepository();
export type { PerformedByType };
