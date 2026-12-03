import { prisma } from "../../shared/database/prisma";
import { TransactionClient } from "../../shared/database/transaction";
import { studentRepository } from "../students/student.repository";

/** Open = still has something left to collect. PAID/WAIVED never carry. */
export const OPEN_INVOICE_STATUSES = ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] as const;

const invoiceSelect = {
  id: true,
  studentId: true,
  title: true,
  amount: true,
  paidAmount: true,
  waivedAmount: true,
  dueDate: true,
  month: true,
  status: true,
  carryForwardId: true,
  feeStructure: { select: { sessionId: true } },
  carryForward: { select: { id: true, fromSessionId: true, toSessionId: true } },
} as const;

/** Data access for আগের সেশনের বকেয়া স্থানান্তর (see CarryForwardService).
 * Every query is scoped by madrasaId (tenant isolation). */
export class CarryForwardRepository {
  runTransaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /** The shared client, for reads that don't need a transaction. */
  reader() {
    return prisma;
  }

  /** Same per-student lock promotion/transfer/approval use, so a carry never
   * races a concurrent move of the same student. */
  lockStudentOnTx(tx: TransactionClient, madrasaId: number, studentId: number) {
    return studentRepository.lockStudentRecordOnTx(tx, madrasaId, studentId);
  }

  findStudentOnTx(tx: TransactionClient | typeof prisma, madrasaId: number, studentId: number) {
    return tx.student.findFirst({
      where: { id: studentId, madrasaId, deletedAt: null },
      select: { id: true, sessionId: true, nameBn: true, guardianPhone: true },
    });
  }

  findSessions(tx: TransactionClient | typeof prisma, madrasaId: number) {
    return tx.session.findMany({
      where: { madrasaId },
      select: { id: true, name: true, startDate: true, endDate: true },
    });
  }

  findOpenInvoicesOnTx(tx: TransactionClient, madrasaId: number, studentId: number) {
    return tx.invoice.findMany({
      where: { madrasaId, studentId, status: { in: [...OPEN_INVOICE_STATUSES] } },
      select: invoiceSelect,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    });
  }

  findInvoicesForStudent(madrasaId: number, studentId: number) {
    return prisma.invoice.findMany({
      where: { madrasaId, studentId },
      select: invoiceSelect,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    });
  }

  /** Open invoices carried into `toSessionId`, oldest due first - the FIFO
   * order a carry-forward payment/waiver is applied in. */
  findOpenCarriedInvoices(madrasaId: number, studentId: number, toSessionId: number) {
    return prisma.invoice.findMany({
      where: {
        madrasaId,
        studentId,
        status: { in: [...OPEN_INVOICE_STATUSES] },
        carryForward: { toSessionId, madrasaId },
      },
      select: invoiceSelect,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    });
  }

  findCarryForwardsInto(madrasaId: number, studentId: number, toSessionId: number) {
    return prisma.feeCarryForward.findMany({
      where: { madrasaId, studentId, toSessionId },
      orderBy: { createdAt: "asc" },
      include: { fromSession: { select: { id: true, name: true } } },
    });
  }

  findCarryForwardOnTx(tx: TransactionClient, studentId: number, fromSessionId: number, toSessionId: number) {
    return tx.feeCarryForward.findUnique({
      where: { studentId_fromSessionId_toSessionId: { studentId, fromSessionId, toSessionId } },
    });
  }

  createCarryForwardOnTx(
    tx: TransactionClient,
    data: {
      madrasaId: number;
      studentId: number;
      fromSessionId: number;
      toSessionId: number;
      amount: number;
      invoiceCount: number;
      source: string;
      createdById: number | null;
    },
  ) {
    return tx.feeCarryForward.create({ data });
  }

  incrementCarryForwardOnTx(tx: TransactionClient, id: number, amount: number, invoiceCount: number) {
    return tx.feeCarryForward.update({
      where: { id },
      data: { amount: { increment: amount }, invoiceCount: { increment: invoiceCount } },
    });
  }

  pointInvoicesOnTx(tx: TransactionClient, madrasaId: number, invoiceIds: number[], carryForwardId: number) {
    return tx.invoice.updateMany({
      where: { madrasaId, id: { in: invoiceIds } },
      data: { carryForwardId },
    });
  }

  /** Approved, enrolled students of one session (optionally one class). */
  findStudentIdsInSession(madrasaId: number, sessionId: number, classId?: number) {
    return prisma.student.findMany({
      where: {
        madrasaId,
        sessionId,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...(classId ? { classId } : {}),
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
  }
}

export const carryForwardRepository = new CarryForwardRepository();
