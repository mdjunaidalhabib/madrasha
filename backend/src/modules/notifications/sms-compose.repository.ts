import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";

export const MANUAL_SMS_SOURCE = "manual";

const queueSelect = {
  id: true,
  recipient: true,
  recipientName: true,
  message: true,
  status: true,
  lastError: true,
  createdAt: true,
  sentAt: true,
} satisfies Prisma.SmsQueueSelect;

type Tx = Prisma.TransactionClient;

export class SmsComposeRepository {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /** Serializes sends of the same text to the same number (all instances). */
  lockMessage(tx: Tx, madrasaId: number, recipient: string, message: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sms:${madrasaId}:${recipient}:${message}`}))`;
  }

  findByDedupeKey(tx: Tx, madrasaId: number, dedupeKey: string) {
    return tx.smsQueue.findFirst({ where: { madrasaId, dedupeKey }, select: queueSelect });
  }

  findActiveDuplicate(tx: Tx, madrasaId: number, recipient: string, message: string, since: Date) {
    return tx.smsQueue.findFirst({
      where: {
        madrasaId,
        source: MANUAL_SMS_SOURCE,
        recipient,
        message,
        createdAt: { gte: since },
        status: { in: ["PENDING", "PROCESSING", "SENT"] },
      },
      select: { id: true },
    });
  }

  createQueued(
    tx: Tx,
    data: {
      madrasaId: number;
      dedupeKey: string;
      recipient: string;
      recipientName: string | null;
      message: string;
      createdById: number | null;
    },
  ) {
    return tx.smsQueue.create({
      data: { ...data, source: MANUAL_SMS_SOURCE, maxAttempts: 1 },
      select: queueSelect,
    });
  }

  findManual(tx: Tx, madrasaId: number, id: number) {
    return tx.smsQueue.findFirst({ where: { id, madrasaId, source: MANUAL_SMS_SOURCE }, select: queueSelect });
  }

  /** FAILED -> PENDING; count is 0 when the row is in any other state. */
  requeueFailed(tx: Tx, madrasaId: number, id: number, at: Date) {
    return tx.smsQueue.updateMany({
      where: { id, madrasaId, source: MANUAL_SMS_SOURCE, status: "FAILED" },
      data: { status: "PENDING", attempts: 0, createdAt: at, nextAttemptAt: at, lockedAt: null, lastError: null },
    });
  }

  listManual(madrasaId: number, limit: number) {
    return prisma.smsQueue.findMany({
      where: { madrasaId, source: MANUAL_SMS_SOURCE },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: queueSelect,
    });
  }

  /* ================= SAVED TEXTS ================= */

  listTemplates(madrasaId: number) {
    return prisma.smsTemplate.findMany({ where: { madrasaId }, orderBy: { id: "desc" } });
  }

  createTemplate(madrasaId: number, data: { title: string; message: string }) {
    return prisma.smsTemplate.create({ data: { madrasaId, ...data } });
  }

  async updateTemplate(madrasaId: number, id: number, data: { title: string; message: string }) {
    const { count } = await prisma.smsTemplate.updateMany({ where: { id, madrasaId }, data });
    return count ? prisma.smsTemplate.findFirst({ where: { id, madrasaId } }) : null;
  }

  deleteTemplate(madrasaId: number, id: number) {
    return prisma.smsTemplate.deleteMany({ where: { id, madrasaId } });
  }

  /* ================= SAVED NUMBERS ================= */

  listContacts(madrasaId: number) {
    return prisma.smsContact.findMany({ where: { madrasaId }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  }

  /** Serializes saves so two at once cannot both take the last free place. */
  lockContacts(tx: Tx, madrasaId: number) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sms-contacts:${madrasaId}`}))`;
  }

  countContacts(tx: Tx, madrasaId: number) {
    return tx.smsContact.count({ where: { madrasaId } });
  }

  createContact(tx: Tx, madrasaId: number, data: { name: string; phone: string }) {
    return tx.smsContact.create({ data: { madrasaId, ...data } });
  }

  async updateContact(madrasaId: number, id: number, data: { name: string; phone: string }) {
    const { count } = await prisma.smsContact.updateMany({ where: { id, madrasaId }, data });
    return count ? prisma.smsContact.findFirst({ where: { id, madrasaId } }) : null;
  }

  deleteContact(madrasaId: number, id: number) {
    return prisma.smsContact.deleteMany({ where: { id, madrasaId } });
  }
}

export const smsComposeRepository = new SmsComposeRepository();
