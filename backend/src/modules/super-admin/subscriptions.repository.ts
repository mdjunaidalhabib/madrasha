import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { activityContext } from "../../shared/utils/activityContext";

export class SubscriptionsRepository {
  transaction<T>(fn: (tx: TransactionClient) => Promise<T>) {
    return prisma.$transaction(fn);
  }
  async lock(tx: TransactionClient, madrasaId: number) {
    await tx.$queryRaw`SELECT id FROM madrasas WHERE id = ${madrasaId} FOR UPDATE`;
    return tx.madrasa.findFirst({ where: { id: madrasaId, deletedAt: null } });
  }
  latest(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaSubscription.findFirst({
      where: { madrasaId },
      orderBy: { id: "desc" },
      include: { plan: { select: { name: true, servicePackage: true, price: true, renewalPrice: true, durationDays: true, studentLimit: true } } },
    });
  }
  plans(tx: TransactionClient) {
    return tx.plan.findMany({
      where: { isActive: 1, deletedAt: null },
      orderBy: { studentLimit: "asc" },
    });
  }
  deactivate(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaSubscription.updateMany({ where: { madrasaId }, data: { isActive: 0 } });
  }
  create(tx: TransactionClient, data: Prisma.MadrasaSubscriptionUncheckedCreateInput) {
    return tx.madrasaSubscription.create({ data });
  }
  payment(tx: TransactionClient, data: Prisma.SubscriptionPaymentUncheckedCreateInput) {
    return tx.subscriptionPayment.create({ data });
  }
  forPayment(tx: TransactionClient, madrasaId: number, id: number) { return tx.madrasaSubscription.findFirst({ where: { id, madrasaId }, include: { plan: { select: { price: true } } } }); }
  setPaid(tx: TransactionClient, id: number, amount: number) { return tx.madrasaSubscription.update({ where: { id }, data: { pricePaid: amount } }); }
  findPayment(tx: TransactionClient, madrasaId: number, subscriptionId: number, id: number) {
    return tx.subscriptionPayment.findFirst({ where: { id, madrasaId, subscriptionId, status: "paid" }, select: { createdAt: true, amount: true, paymentMethod: true } });
  }
  historyTerms(madrasaId: number) {
    return prisma.madrasaSubscription.findMany({
      where: { madrasaId },
      orderBy: { id: "desc" },
      select: {
        id: true, cycle: true, startDate: true, endDate: true, agreedAmount: true, discountAmount: true, pricePaid: true, refundedAt: true, refundAmount: true,
        plan: { select: { name: true, nameBn: true, price: true } },
      },
    });
  }
  historyPayments(madrasaId: number) {
    return prisma.subscriptionPayment.findMany({
      where: { madrasaId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, subscriptionId: true, amount: true, paymentMethod: true, transactionId: true, status: true, createdAt: true },
    });
  }
  paymentEditLogs(madrasaId: number) {
    return prisma.activityLog.findMany({
      where: { madrasaId, entity: "subscriptions", details: { contains: '"editedPaymentId"' } },
      orderBy: { id: "asc" },
      select: { details: true, createdAt: true },
    });
  }
  setDiscount(tx: TransactionClient, id: number, discountAmount: number, agreedAmount: number) {
    return tx.madrasaSubscription.update({ where: { id }, data: { discountAmount, agreedAmount } });
  }
  setTerm(tx: TransactionClient, id: number, startDate: Date, endDate: Date) {
    return tx.madrasaSubscription.update({ where: { id }, data: { startDate, endDate } });
  }
  updatePayment(tx: TransactionClient, madrasaId: number, subscriptionId: number, paymentId: number, data: { amount: number; paymentMethod: string; createdAt?: Date }) {
    return tx.subscriptionPayment.updateMany({ where: { id: paymentId, madrasaId, subscriptionId, status: "paid" }, data });
  }
  paidPayments(tx: TransactionClient, subscriptionId: number) {
    return tx.subscriptionPayment.findMany({ where: { subscriptionId, status: "paid" }, select: { amount: true } });
  }
  activate(tx: TransactionClient, madrasaId: number, studentLimit: number) {
    return tx.madrasa.update({
      where: { id: madrasaId },
      data: { studentLimit, userLimit: null, planStatus: "active", isActive: 1 },
    });
  }
  async log(
    tx: TransactionClient,
    madrasaId: number,
    action: string,
    entityId: number,
    details?: string,
  ) {
    const row = await tx.activityLog.create({
      data: { madrasaId, action, entity: "subscriptions", entityId, details },
    });
    activityContext.getStore()?.logged.push({ id: row.id, madrasaId: row.madrasaId, userId: row.userId, entity: row.entity ?? "" });
    return row;
  }
  refundRecord(tx: TransactionClient, madrasaId: number, id: number) {
    return tx.madrasaSubscription.findFirst({
      where: { id, madrasaId },
      include: { payments: { where: { status: "paid" }, orderBy: { createdAt: "asc" } } },
    });
  }
  firstPurchase(tx: TransactionClient, madrasaId: number) {
    return tx.madrasaSubscription.findFirst({
      where: { madrasaId },
      orderBy: { id: "asc" },
      select: { id: true },
    });
  }
  cancel(tx: TransactionClient, id: number, refundAmount: number, now: Date) {
    return tx.madrasaSubscription.update({
      where: { id },
      data: { isActive: 0, cancelledAt: now, refundedAt: now, refundAmount },
    });
  }
  suspend(tx: TransactionClient, madrasaId: number) {
    return tx.madrasa.update({ where: { id: madrasaId }, data: { planStatus: "suspended" } });
  }
  expiredCandidates() {
    // Latest row per tenant: a newer renewal excludes an older expired term.
    return prisma.madrasa.findMany({
      where: { deletedAt: null, subscriptions: { some: {} } },
      select: {
        id: true,
        name: true,
        subscriptions: { orderBy: { id: "desc" }, take: 1, select: { endDate: true } },
      },
    });
  }
}
export const subscriptionsRepository = new SubscriptionsRepository();
