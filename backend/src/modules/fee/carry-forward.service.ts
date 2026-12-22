import { BadRequestError, NotFoundError } from "../../shared/errors";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { t } from "../../shared/i18n";
import { notificationService } from "../notifications/notification.service";
import { carryForwardRepository, CarryForwardRepository } from "./carry-forward.repository";
import { feeService } from "./fee.service";
import type { RecordPaymentRequestDto, WaiveInvoiceRequestDto } from "./fee.dto";
import { resolveInvoiceSessionId } from "./carry-forward.util";

export { resolveInvoiceSessionId };

export type CarryForwardSource = "PROMOTION" | "SESSION_TRANSFER" | "SESSION_CHANGE" | "MANUAL";

type InvoiceLite = {
  id: number;
  amount: unknown;
  paidAmount: unknown;
  waivedAmount: unknown;
  dueDate: Date;
  feeStructure: { sessionId: number } | null;
  carryForward: { id: number; fromSessionId: number; toSessionId: number } | null;
};

/** All money math in integer paisa, so FIFO splits never drift by 0.01. */
const toCents = (value: unknown) => Math.round(Number(value || 0) * 100);
const fromCents = (cents: number) => cents / 100;
const remainingCents = (inv: InvoiceLite) =>
  Math.max(toCents(inv.amount) - toCents(inv.paidAmount) - toCents(inv.waivedAmount), 0);

const parseAmountCents = (value: unknown) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BadRequestError(t({ bn: "টাকার পরিমাণ অবশ্যই ধনাত্মক সংখ্যা হতে হবে", en: "Amount must be a positive number" }));
  }
  return toCents(amount);
};

/**
 * আগের সেশনের বকেয়া স্থানান্তর (carry forward).
 *
 * A carry forward never copies or rewrites a due. The original invoices of
 * the old session stay exactly as they are (amount, payments, waivers,
 * accounting entries); they only get a pointer (Invoice.carryForwardId) to a
 * FeeCarryForward row that says "this open due now shows in session X as
 * আগের সেশনের বকেয়া". Consequences, by design:
 *  - no Invoice/Payment/Account row is created, so it is never new income;
 *  - the due is counted once: an invoice has one pointer, the row is unique
 *    per (student, from, to), and re-running is a no-op;
 *  - paying/waiving it settles the original old invoices (FIFO, oldest
 *    first) through the normal recordPayment/waiveInvoice paths, so partial
 *    payments, waivers, receipts and reports all keep working unchanged.
 */
export class CarryForwardService {
  constructor(private readonly repository: CarryForwardRepository = carryForwardRepository) {}

  /** Carries every open due from the student's earlier sessions into their
   * current session. Idempotent; safe to call after any move.
   * `fallbackFromSessionId` attributes an ad-hoc invoice whose session can't
   * be told from its dates (the session the student just left). */
  async carryForStudent(
    madrasaId: number,
    studentId: number,
    options: { source: CarryForwardSource; userId?: number | null; fallbackFromSessionId?: number | null },
  ) {
    return this.repository.runTransaction(async (tx) => {
      await this.repository.lockStudentOnTx(tx, madrasaId, studentId);
      const student = await this.repository.findStudentOnTx(tx, madrasaId, studentId);
      if (!student) return { invoices: 0, amount: 0, carryForwards: 0 };

      const sessions = await this.repository.findSessions(tx, madrasaId);
      const byId = new Map(sessions.map((s) => [s.id, s]));
      const target = byId.get(student.sessionId);
      if (!target) return { invoices: 0, amount: 0, carryForwards: 0 };

      const groups = new Map<number, { ids: number[]; cents: number }>();
      for (const inv of await this.repository.findOpenInvoicesOnTx(tx, madrasaId, studentId)) {
        const cents = remainingCents(inv);
        if (cents <= 0) continue;
        if (inv.carryForward?.toSessionId === target.id) continue; // already carried here
        const fromId =
          resolveInvoiceSessionId(inv, sessions, target.id) ?? options.fallbackFromSessionId ?? null;
        if (fromId == null || fromId === target.id) continue;
        const from = byId.get(fromId);
        // Only earlier sessions' dues move forward - never a later one's.
        if (!from || from.startDate.getTime() >= target.startDate.getTime()) continue;
        const group = groups.get(fromId) ?? { ids: [], cents: 0 };
        group.ids.push(inv.id);
        group.cents += cents;
        groups.set(fromId, group);
      }

      let invoices = 0;
      let cents = 0;
      for (const [fromSessionId, group] of groups) {
        const existing = await this.repository.findCarryForwardOnTx(tx, studentId, fromSessionId, target.id);
        const record = existing
          ? await this.repository.incrementCarryForwardOnTx(tx, existing.id, fromCents(group.cents), group.ids.length)
          : await this.repository.createCarryForwardOnTx(tx, {
              madrasaId,
              studentId,
              fromSessionId,
              toSessionId: target.id,
              amount: fromCents(group.cents),
              invoiceCount: group.ids.length,
              source: options.source,
              createdById: options.userId ?? null,
            });
        await this.repository.pointInvoicesOnTx(tx, madrasaId, group.ids, record.id);
        invoices += group.ids.length;
        cents += group.cents;
      }
      return { invoices, amount: fromCents(cents), carryForwards: groups.size };
    });
  }

  /** Runs carryForStudent for every enrolled student of a session (session
   * change without promotion, or the manual bulk action). One transaction
   * per student; a failure is logged and the rest continue. */
  async carryForSession(
    madrasaId: number,
    sessionId: number,
    options: { source: CarryForwardSource; userId?: number | null; classId?: number },
  ) {
    const students = await this.repository.findStudentIdsInSession(madrasaId, sessionId, options.classId);
    let studentsCarried = 0;
    let invoices = 0;
    let cents = 0;
    let failed = 0;
    for (const { id } of students) {
      try {
        const result = await this.carryForStudent(madrasaId, id, options);
        if (result.invoices) studentsCarried += 1;
        invoices += result.invoices;
        cents += toCents(result.amount);
      } catch (err) {
        failed += 1;
        logger.error("CARRY FORWARD DUES ERROR:", err);
      }
    }
    return { students: students.length, studentsCarried, invoices, amount: fromCents(cents), failed };
  }

  /** ফি গ্রহণ summary: current session's due and আগের সেশনের বকেয়া kept
   * apart, plus any earlier-session due not carried yet; total = all three. */
  async getStudentDues(madrasaId: number, studentId: number) {
    const student = await this.repository.findStudentOnTx(this.prismaReader(), madrasaId, studentId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));
    const sessions = await this.repository.findSessions(this.prismaReader(), madrasaId);
    const byId = new Map(sessions.map((s) => [s.id, s]));
    const current = byId.get(student.sessionId) ?? null;

    const [invoices, records] = await Promise.all([
      this.repository.findInvoicesForStudent(madrasaId, studentId),
      current ? this.repository.findCarryForwardsInto(madrasaId, studentId, current.id) : Promise.resolve([]),
    ]);

    let currentCents = 0;
    let previousCents = 0;
    let uncarriedCents = 0;
    const outstandingByRecord = new Map<number, number>();
    const uncarriedBySession = new Map<number, number>();

    for (const inv of invoices) {
      if (!["UNPAID", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status)) continue;
      const cents = remainingCents(inv);
      if (cents <= 0) continue;
      if (current && inv.carryForward?.toSessionId === current.id) {
        previousCents += cents;
        outstandingByRecord.set(inv.carryForward.id, (outstandingByRecord.get(inv.carryForward.id) ?? 0) + cents);
        continue;
      }
      const sid = resolveInvoiceSessionId(inv, sessions, current?.id);
      const session = sid != null ? byId.get(sid) : undefined;
      if (current && session && session.id !== current.id && session.startDate < current.startDate) {
        uncarriedCents += cents;
        uncarriedBySession.set(session.id, (uncarriedBySession.get(session.id) ?? 0) + cents);
      } else {
        currentCents += cents;
      }
    }

    return {
      student_id: studentId,
      session: current ? { id: current.id, name: current.name } : null,
      current_due: fromCents(currentCents),
      previous_due: fromCents(previousCents),
      uncarried_previous_due: fromCents(uncarriedCents),
      total_outstanding: fromCents(currentCents + previousCents + uncarriedCents),
      carry_forwards: records.map((r) => ({
        id: r.id,
        from_session_id: r.fromSessionId,
        from_session_name: r.fromSession?.name ?? null,
        carried_amount: Number(r.amount),
        invoice_count: r.invoiceCount,
        outstanding: fromCents(outstandingByRecord.get(r.id) ?? 0),
        source: r.source,
        created_at: r.createdAt,
      })),
      uncarried_sessions: [...uncarriedBySession.entries()].map(([id, cents]) => ({
        session_id: id,
        session_name: byId.get(id)?.name ?? null,
        due: fromCents(cents),
      })),
    };
  }

  /** "আগের বকেয়া থেকে জমা": one amount, applied oldest-due-first across the
   * old invoices carried into the student's current session. Each slice goes
   * through the normal recordPayment (row-locked, own ledger entry dated at
   * payment time), so the old invoices settle and nothing is double-counted.
   * One guardian SMS + one activity row for the whole collection. */
  async payPreviousDues(
    madrasaId: number,
    studentId: number,
    receivedById: number | undefined,
    dto: RecordPaymentRequestDto & { notify_guardian?: boolean },
  ) {
    const amountCents = parseAmountCents(dto?.amount);
    const { student, invoices, totalCents } = await this.loadCarried(madrasaId, studentId);
    if (amountCents > totalCents) {
      throw new BadRequestError(
        t({
          bn: `জমার পরিমাণ আগের সেশনের বকেয়ার (৳${fromCents(totalCents)}) চেয়ে বেশি`,
          en: `The amount exceeds the previous-session due (৳${fromCents(totalCents)})`,
        }),
      );
    }

    const allocations: Array<{ invoice_id: number; amount: number; payment_id: number }> = [];
    let left = amountCents;
    let failure: { invoice_id: number; reason: string } | null = null;
    let receiptNo: string | null = null;
    for (const inv of invoices) {
      if (left <= 0) break;
      const part = Math.min(remainingCents(inv), left);
      if (part <= 0) continue;
      try {
        const result = await feeService.recordPayment(
          inv.id,
          madrasaId,
          receivedById,
          {
            ...dto,
            // সব অংশ এক আদায় - প্রথমটার রশিদ নং বাকিগুলোতেও।
            receipt_no: receiptNo ?? undefined,
            amount: fromCents(part),
            note: dto.note?.trim() || t({ bn: "আগের সেশনের বকেয়া", en: "Previous session due" }),
          },
          { notifyGuardian: false, skipActivityLog: true },
        );
        allocations.push({ invoice_id: inv.id, amount: fromCents(part), payment_id: result.paymentId });
        receiptNo ??= result.receiptNo;
        left -= part;
      } catch (err) {
        // Nothing paid yet -> surface the real error; otherwise keep what
        // already committed and report where it stopped.
        if (!allocations.length) throw err;
        failure = { invoice_id: inv.id, reason: err instanceof Error ? err.message : String(err) };
        logger.error("CARRY FORWARD PAYMENT ERROR:", err);
        break;
      }
    }

    const paidCents = amountCents - left;
    const remaining = fromCents(totalCents - paidCents);
    try {
      if (student.guardianPhone && dto.notify_guardian !== false && paidCents > 0) {
        await notificationService.triggerEvent(madrasaId, "FEE_PAYMENT", student.guardianPhone, {
          name: student.nameBn,
          amount: fromCents(paidCents),
          due: remaining,
        });
      }
      await logActivity({
        madrasa_id: madrasaId,
        user_id: receivedById ?? null,
        action: "CREATE",
        entity: "invoices/pay",
        entity_id: allocations[0]?.invoice_id ?? null,
        details: `নাম: ${student.nameBn} — আগের সেশনের বকেয়া থেকে ${fromCents(paidCents)} টাকা জমা (${allocations.length}টি ইনভয়েসে), বাকি: ${remaining} টাকা`,
      });
    } catch (err) {
      logger.error("Carry-forward payment notify/log failed:", err);
    }

    return { paid: fromCents(paidCents), remaining_previous_due: remaining, allocations, failed: failure };
  }

  /** Waives part/all of the আগের সেশনের বকেয়া, oldest due first, through the
   * normal waiveInvoice (which logs each slice with the reason). */
  async waivePreviousDues(
    madrasaId: number,
    studentId: number,
    waivedById: number | undefined,
    dto: WaiveInvoiceRequestDto,
  ) {
    const amountCents = parseAmountCents(dto?.amount);
    const reason = String(dto?.reason ?? "").trim();
    if (!reason) throw new BadRequestError(t({ bn: "মওকুফের কারণ লিখুন", en: "Enter the waiver reason" }));
    const { invoices, totalCents } = await this.loadCarried(madrasaId, studentId);
    if (amountCents > totalCents) {
      throw new BadRequestError(
        t({
          bn: `মওকুফের পরিমাণ আগের সেশনের বকেয়ার (৳${fromCents(totalCents)}) চেয়ে বেশি`,
          en: `The waiver exceeds the previous-session due (৳${fromCents(totalCents)})`,
        }),
      );
    }

    const allocations: Array<{ invoice_id: number; amount: number }> = [];
    let left = amountCents;
    for (const inv of invoices) {
      if (left <= 0) break;
      const part = Math.min(remainingCents(inv), left);
      if (part <= 0) continue;
      try {
        await feeService.waiveInvoice(inv.id, madrasaId, waivedById, { amount: fromCents(part), reason, mode: "add" });
      } catch (err) {
        if (!allocations.length) throw err;
        logger.error("CARRY FORWARD WAIVER ERROR:", err);
        break;
      }
      allocations.push({ invoice_id: inv.id, amount: fromCents(part) });
      left -= part;
    }
    const waivedCents = amountCents - left;
    return { waived: fromCents(waivedCents), remaining_previous_due: fromCents(totalCents - waivedCents), allocations };
  }

  private async loadCarried(madrasaId: number, studentId: number) {
    const student = await this.repository.findStudentOnTx(this.prismaReader(), madrasaId, studentId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থী পাওয়া যায়নি", en: "Student not found" }));
    const invoices = (await this.repository.findOpenCarriedInvoices(madrasaId, studentId, student.sessionId)).filter(
      (inv) => remainingCents(inv) > 0,
    );
    const totalCents = invoices.reduce((sum, inv) => sum + remainingCents(inv), 0);
    if (totalCents <= 0) {
      throw new BadRequestError(t({ bn: "আগের সেশনের কোনো বকেয়া নেই", en: "There is no previous-session due" }));
    }
    return { student, invoices, totalCents };
  }

  /** Reads outside a transaction use the shared client (repository decides). */
  private prismaReader() {
    return this.repository.reader();
  }
}

export const carryForwardService = new CarryForwardService();
