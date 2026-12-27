import { BadRequestError, NotFoundError } from "../../shared/errors";
import { TransactionClient } from "../../shared/database/transaction";
import { settingsRepository } from "../settings/settings.repository";
import { t } from "../../shared/i18n";
import { invalidateSubscriptionCache } from "../../shared/subscription/subscription-state";
import {
  isRefundEligible,
  pickPlanForStudents,
  priceForCycle,
  renewalTerms,
  termBaseFee,
} from "../../shared/subscription/subscription-pricing";
import { DATA_RETENTION_WARNING_DAYS } from "../../shared/subscription/subscription.constants";
import { MADRASA_ACTIVITY } from "./superadmin.constants";
import { SubscriptionPurchaseDto } from "./subscriptions.dto";
import { subscriptionsRepository, SubscriptionsRepository } from "./subscriptions.repository";
import { z } from "zod";
import { isWebsiteOnly, normalizeServicePackage } from "../../shared/subscription/service-package";

/** Strict number: an empty string is an error, not a ৳0 discount. */
const discountSchema = z.number().int().min(0).max(99_999_999);

const purchaseSchema = z.object({
  discount_amount: discountSchema.optional(),
  plan_id: z.coerce.number().int().positive().optional(),
  duration_days: z.coerce.number().int().min(1).max(3650).optional(),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  custom_amount: z.coerce.number().finite().min(0).max(99_999_999).optional(),
  payment_method: z.string().trim().min(1).max(50).optional(),
  transaction_id: z.string().trim().max(100).optional(),
  amount_paid: z.coerce.number().finite().min(0).max(99_999_999).optional(),
});

const DAY = 86_400_000;
export const dateOnly = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const MAX_TERM_DAYS = 3650;
/** The calendar day in Dhaka (UTC+6, no DST) as yyyy-mm-dd. */
const dhakaDay = (date: Date) => new Date(+date + 6 * 3_600_000).toISOString().slice(0, 10);
/** A real yyyy-mm-dd day (rejects 2026-02-31). */
const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v);
    return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === v;
  });

export class SubscriptionsService {
  constructor(private readonly repository: SubscriptionsRepository = subscriptionsRepository) {}

  async purchaseOnTx(tx: TransactionClient, madrasaId: number, dto: SubscriptionPurchaseDto) {
    const parsed = purchaseSchema.safeParse(dto);
    if (!parsed.success)
      throw new BadRequestError(
        t({ bn: "পেমেন্ট ও প্ল্যানের তথ্য সঠিক নয়।", en: "Invalid payment or plan details." }),
      );
    dto = parsed.data;
    const madrasa = await this.repository.lock(tx, madrasaId);
    if (!madrasa)
      throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    const latest = await this.repository.latest(tx, madrasaId);
    // An institution is only ever sold plans of its own service package (the
    // caller has already saved a package switch on this transaction).
    const servicePackage = normalizeServicePackage(madrasa.servicePackage);
    const websiteOnly = isWebsiteOnly(servicePackage);
    const plans = (await this.repository.plans(tx)).filter(
      (p) => normalizeServicePackage(p.servicePackage) === servicePackage,
    );
    // A package switch (website -> full software or back) is a new purchase,
    // not a renewal of the other package's term.
    const previous =
      latest && normalizeServicePackage(latest.plan?.servicePackage) === servicePackage ? latest : null;
    // Student count means nothing for a website plan (no student limit).
    const students = websiteOnly ? 0 : await settingsRepository.countActiveStudents(madrasaId, tx);
    const cycle = previous ? "RENEWAL" : "FIRST";
    const fitting = pickPlanForStudents(plans, students);
    let plan =
      cycle === "FIRST"
        ? plans.find((p) => p.id === Number(dto.plan_id))
        : websiteOnly
          ? // Website renewals keep the chosen (else the current) website plan.
            (plans.find((p) => p.id === Number(dto.plan_id)) ?? plans.find((p) => p.id === previous?.planId) ?? (fitting === "CUSTOM" ? undefined : fitting))
          : fitting === "CUSTOM"
            ? undefined
            : fitting;
    if (cycle === "RENEWAL" && !websiteOnly && fitting === "CUSTOM") {
      plan = plans.find((p) => p.id === Number(dto.plan_id) && p.studentLimit >= students);
    }
    if (!plan || (fitting === "CUSTOM" && plan.studentLimit < students))
      throw new BadRequestError(
        t({
          bn: "উপযুক্ত প্ল্যান ও কাস্টম মূল্যের জন্য সাপোর্ট টিমের সাথে যোগাযোগ করুন।",
          en: "Select a fitting plan; contact the support team for custom pricing.",
        }),
      );
    let amount = priceForCycle(plan, cycle);
    if (fitting === "CUSTOM") {
      amount = Number(dto.custom_amount);
      if (!Number.isFinite(amount) || amount < 0)
        throw new BadRequestError(
          t({ bn: "কাস্টম মূল্য দিন।", en: "A negotiated Custom amount is required." }),
        );
    }
    if (dto.duration_days != null) {
      amount = (amount * Number(dto.duration_days)) / (plan.durationDays ?? 365);
    }
    const now = dateOnly(new Date());
    let startDate = dto.start_date ? new Date(dto.start_date) : now;
    if (
      Number.isNaN(+startDate) ||
      (dto.start_date && startDate.toISOString().slice(0, 10) !== dto.start_date)
    )
      throw new BadRequestError(t({ bn: "শুরুর তারিখ সঠিক নয়।", en: "Invalid start date." }));
    startDate = dateOnly(startDate);
    let endDate: Date;
    const duration = dto.duration_days == null ? (plan.durationDays ?? 365) : Number(dto.duration_days);
    if (previous?.endDate) {
      const terms = renewalTerms({ endDate: previous.endDate, now });
      amount += terms.lateFee;
      const anchored = +terms.extendsFrom === +previous.endDate;
      startDate = anchored ? new Date(+previous.endDate + DAY) : now;
      endDate = new Date(+startDate + (duration - 1) * DAY);
    } else endDate = new Date(+startDate + (duration - 1) * DAY);
    amount = Math.ceil(amount);
    // The plan fee stays as it is; the discount is recorded next to it.
    const discount = dto.discount_amount ?? 0;
    if (discount > amount)
      throw new BadRequestError(t({ bn: "ছাড় প্ল্যানের ফির বেশি হতে পারবে না।", en: "The discount cannot exceed the plan fee." }));
    amount -= discount;
    await this.repository.deactivate(tx, madrasaId);
    const paid = dto.amount_paid == null ? amount : Math.ceil(Number(dto.amount_paid));
    if (paid > amount) throw new BadRequestError(t({ bn: "জমার টাকা মোট নির্ধারিত টাকার বেশি হতে পারবে না।", en: "Payment cannot exceed the agreed total." }));
    const subscription = await this.repository.create(tx, {
      madrasaId,
      planId: plan.id,
      startDate,
      endDate,
      cycle,
      pricePaid: paid,
      agreedAmount: amount,
      ...(discount > 0 ? { discountAmount: discount } : {}),
      studentLimitAtStart: plan.studentLimit,
      isActive: 1,
    });
    await this.repository.payment(tx, {
      madrasaId,
      subscriptionId: subscription.id,
      amount: paid,
      status: paid > 0 ? "paid" : "pending",
      paymentMethod: dto.payment_method || "manual",
      transactionId: dto.transaction_id || null,
    });
    await this.repository.activate(tx, madrasaId, plan.studentLimit);
    await this.repository.log(
      tx,
      madrasaId,
      MADRASA_ACTIVITY.SUBSCRIPTION_PURCHASED,
      subscription.id,
      JSON.stringify({
        cycle,
        plan: plan.name,
        planId: plan.id,
        amount,
        ...(discount > 0 ? { base_fee: amount + discount, discount_amount: discount } : {}),
        paidTotal: paid,
        due: amount - paid,
        start_date: startDate.toISOString().slice(0, 10),
        end_date: endDate.toISOString().slice(0, 10),
      }),
    );
    return subscription;
  }

  async purchase(madrasaId: number, dto: SubscriptionPurchaseDto) {
    const result = await this.repository.transaction((tx) => this.purchaseOnTx(tx, madrasaId, dto));
    invalidateSubscriptionCache(madrasaId);
    return result;
  }

  async recordPayment(madrasaId: number, subscriptionId: number, dto: { amount?: unknown; payment_method?: unknown; transaction_id?: unknown }) {
    const parsed = z.object({ amount: z.coerce.number().finite().positive().max(99_999_999), payment_method: z.string().trim().min(1).max(50).optional(), transaction_id: z.string().trim().max(100).optional() }).safeParse(dto);
    if (!parsed.success) throw new BadRequestError(t({ bn: "জমার তথ্য সঠিক নয়।", en: "Invalid payment details." }));
    const result = await this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, madrasaId);
      const sub = await this.repository.forPayment(tx, madrasaId, subscriptionId);
      if (!sub) throw new NotFoundError();
      const total = Number(sub.agreedAmount ?? sub.plan.price);
      const paid = Number(sub.pricePaid ?? 0);
      if (parsed.data.amount > total - paid) throw new BadRequestError(t({ bn: "জমার টাকা বকেয়ার বেশি হতে পারবে না।", en: "Payment cannot exceed the outstanding balance." }));
      await this.repository.payment(tx, { madrasaId, subscriptionId, amount: parsed.data.amount, status: "paid", paymentMethod: parsed.data.payment_method || "manual", transactionId: parsed.data.transaction_id || null });
      const updated = await this.repository.setPaid(tx, subscriptionId, paid + parsed.data.amount);
      await this.repository.log(tx, madrasaId, MADRASA_ACTIVITY.SUBSCRIPTION_PURCHASED, subscriptionId, JSON.stringify({ installment: parsed.data.amount, payment_method: parsed.data.payment_method || "manual", paidTotal: paid + parsed.data.amount, due: total - paid - parsed.data.amount }));
      return updated;
    });
    invalidateSubscriptionCache(madrasaId);
    return result;
  }

  async editPayment(madrasaId: number, subscriptionId: number, paymentId: number, dto: { amount?: unknown; payment_method?: unknown; payment_date?: unknown }) {
    const parsed = z.object({ amount: z.coerce.number().finite().positive().max(99_999_999), payment_method: z.string().trim().min(1).max(50), payment_date: daySchema.optional() }).safeParse(dto);
    if (!parsed.success) throw new BadRequestError(t({ bn: "জমার তথ্য সঠিক নয়।", en: "Invalid payment details." }));
    const newDay = parsed.data.payment_date;
    if (newDay && newDay > dhakaDay(new Date()))
      throw new BadRequestError(t({ bn: "জমার তারিখ ভবিষ্যতের হতে পারবে না।", en: "The payment date cannot be in the future." }));
    const result = await this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, madrasaId);
      const sub = await this.repository.forPayment(tx, madrasaId, subscriptionId);
      if (!sub) throw new NotFoundError();
      const before = await this.repository.findPayment(tx, madrasaId, subscriptionId, paymentId);
      const oldDay = before ? dhakaDay(before.createdAt) : undefined;
      const dateChanged = !!newDay && newDay !== oldDay;
      const updated = await this.repository.updatePayment(tx, madrasaId, subscriptionId, paymentId, {
        amount: parsed.data.amount,
        paymentMethod: parsed.data.payment_method,
        // created_at is the payment date everywhere (history, revenue). Noon in
        // Dhaka stays on the chosen day in UTC too.
        ...(dateChanged ? { createdAt: new Date(`${newDay}T06:00:00.000Z`) } : {}),
      });
      if (!updated.count) throw new NotFoundError(t({ bn: "জমার রেকর্ড পাওয়া যায়নি।", en: "Payment record not found." }));
      const payments = await this.repository.paidPayments(tx, subscriptionId);
      const paidTotal = payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
      const total = Number(sub.agreedAmount ?? sub.plan.price);
      if (paidTotal > total) throw new BadRequestError(t({ bn: "মোট জমা নির্ধারিত ফির বেশি হতে পারবে না।", en: "Total paid cannot exceed the agreed fee." }));
      await this.repository.setPaid(tx, subscriptionId, paidTotal);
      await this.repository.log(tx, madrasaId, MADRASA_ACTIVITY.SUBSCRIPTION_PURCHASED, subscriptionId, JSON.stringify({
        editedPaymentId: paymentId,
        // An unchanged amount still says which payment this was.
        amount: before && Number(before.amount) !== parsed.data.amount ? { from: Number(before.amount), to: parsed.data.amount } : parsed.data.amount,
        ...(before && before.paymentMethod !== parsed.data.payment_method ? { payment_method: { from: before.paymentMethod, to: parsed.data.payment_method } } : {}),
        ...(dateChanged ? { paymentDate: { from: oldDay, to: newDay } } : {}),
        paidTotal,
        due: total - paidTotal,
      }));
      return { paidTotal };
    });
    invalidateSubscriptionCache(madrasaId);
    return result;
  }

  /** Every payment ever recorded, grouped by the term it was paid for. */
  async paymentHistory(madrasaId: number) {
    const [terms, rows, logs] = await Promise.all([
      this.repository.historyTerms(madrasaId),
      this.repository.historyPayments(madrasaId),
      this.repository.paymentEditLogs(madrasaId),
    ]);
    type Change<T> = { from: T; to: T };
    type Edit = { at: Date; amount?: Change<number>; method?: Change<string | null>; date?: Change<string> };
    // editPayment logs { from, to } for what changed (a plain value otherwise).
    const change = <T>(value: any): Change<T> | undefined =>
      value && typeof value === "object" && "from" in value && "to" in value ? { from: value.from, to: value.to } : undefined;
    const edits = new Map<number, Edit[]>();
    for (const log of logs) {
      let d: any;
      try {
        d = JSON.parse(log.details ?? "");
      } catch {
        continue;
      }
      const key = Number(d?.editedPaymentId);
      if (!key) continue;
      edits.set(key, [...(edits.get(key) ?? []), { at: log.createdAt, amount: change(d.amount), method: change(d.payment_method), date: change(d.paymentDate) }]);
    }
    const payments = rows.map((p) => ({
      id: p.id,
      subscription_id: p.subscriptionId,
      amount: Number(p.amount ?? 0),
      method: p.paymentMethod,
      transaction_id: p.transactionId,
      status: p.status,
      date: p.createdAt,
      edits: edits.get(p.id) ?? [],
    }));
    return {
      terms: terms.map((s) => {
        const own = payments.filter((p) => p.subscription_id === s.id);
        return {
          id: s.id,
          plan_name: s.plan.name,
          plan_name_bn: s.plan.nameBn,
          cycle: s.cycle,
          start_date: s.startDate,
          end_date: s.endDate,
          discount: Number(s.discountAmount ?? 0),
          total: Number(s.agreedAmount ?? s.plan.price ?? 0),
          // Rows from before price_paid existed: add up their payments.
          paid: s.pricePaid != null ? Number(s.pricePaid) : own.reduce((sum, p) => sum + (p.status === "paid" ? p.amount : 0), 0),
          refunded_at: s.refundedAt,
          refund_amount: s.refundAmount == null ? null : Number(s.refundAmount),
          payments: own,
        };
      }),
      unlinked: payments.filter((p) => p.subscription_id == null),
    };
  }

  /** Set the current term's discount; plan fee and past payments stay. */
  async updateDiscountOnTx(tx: TransactionClient, madrasaId: number, value: unknown) {
    const parsed = discountSchema.safeParse(value);
    if (!parsed.success)
      throw new BadRequestError(t({ bn: "ছাড়ের পরিমাণ সঠিক নয়।", en: "Invalid discount." }));
    await this.repository.lock(tx, madrasaId);
    const current = await this.repository.latest(tx, madrasaId);
    if (!current || !current.isActive || current.cancelledAt)
      throw new BadRequestError(t({ bn: "ছাড় দেওয়ার মতো চালু সাবস্ক্রিপশন নেই।", en: "There is no active subscription to change." }));
    const from = current.discountAmount == null ? 0 : Number(current.discountAmount);
    if (current.discountAmount != null && from === parsed.data) return null;
    const base = termBaseFee(current);
    const agreed = base - parsed.data;
    if (agreed < 0)
      throw new BadRequestError(t({ bn: "ছাড় প্ল্যানের ফির বেশি হতে পারবে না।", en: "The discount cannot exceed the plan fee." }));
    const paid = Number(current.pricePaid ?? 0);
    if (agreed < paid)
      throw new BadRequestError(t({
        bn: `এই মেয়াদে ইতিমধ্যে ৳${paid} জমা হয়েছে, তাই সর্বোচ্চ ৳${Math.max(0, base - paid)} ছাড় দেওয়া যাবে।`,
        en: `৳${paid} is already paid for this term, so the discount can be at most ৳${Math.max(0, base - paid)}.`,
      }));
    await this.repository.setDiscount(tx, current.id, parsed.data, agreed);
    // Logged as is: what the discount was taken off, and what is left to pay.
    return {
      plan: current.plan.name,
      base_fee: base,
      discount_amount: { from, to: parsed.data },
      agreed_amount: { from: Number(current.agreedAmount ?? base), to: agreed },
      paidTotal: paid,
      due: agreed - paid,
    };
  }

  /** Set the current term to `days` days from `start_date` (both ends count);
   * price and payments stay. */
  async updateTermOnTx(tx: TransactionClient, madrasaId: number, dto: { start_date?: unknown; days?: unknown }) {
    const parsed = z.object({ start_date: daySchema, days: z.coerce.number().int().min(1).max(MAX_TERM_DAYS) }).safeParse(dto);
    if (!parsed.success)
      throw new BadRequestError(t({ bn: "শুরুর তারিখ ও মেয়াদ (১ থেকে ৩৬৫০ দিন) সঠিকভাবে দিন।", en: "Enter a valid start date and a term of 1 to 3650 days." }));
    const startDate = new Date(parsed.data.start_date);
    const endDate = new Date(+startDate + (parsed.data.days - 1) * DAY);
    await this.repository.lock(tx, madrasaId);
    const current = await this.repository.latest(tx, madrasaId);
    if (!current || !current.isActive || current.cancelledAt)
      throw new BadRequestError(t({ bn: "মেয়াদ বদলানোর মতো চালু সাবস্ক্রিপশন নেই।", en: "There is no active subscription to change." }));
    const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? "";
    const from = { start: day(current.startDate), end: day(current.endDate) };
    const to = { start: parsed.data.start_date, end: day(endDate) };
    if (from.start === to.start && from.end === to.end) return null;
    await this.repository.setTerm(tx, current.id, startDate, endDate);
    return {
      start_date: from.start === to.start ? undefined : { from: from.start, to: to.start },
      end_date: from.end === to.end ? undefined : { from: from.end, to: to.end },
    };
  }

  async cancelAndRefund(madrasaId: number, id: number) {
    const result = await this.repository.transaction(async (tx) => {
      if (!(await this.repository.lock(tx, madrasaId))) throw new NotFoundError();
      const subscription = await this.repository.refundRecord(tx, madrasaId, id);
      const first = await this.repository.firstPurchase(tx, madrasaId);
      const now = new Date();
      if (
        !subscription ||
        !subscription.isActive ||
        subscription.cancelledAt ||
        subscription.refundedAt ||
        first?.id !== id ||
        !subscription.startDate ||
        !isRefundEligible({ startDate: subscription.startDate, now, cycle: subscription.cycle })
      ) {
        throw new BadRequestError(
          t({
            bn: "শুধু প্রথম ক্রয়ের ৩০ দিনের মধ্যে একবার ফেরত দেওয়া যায়।",
            en: "A refund is available once, within 30 days of the first purchase only.",
          }),
        );
      }
      const amount =
        subscription.pricePaid == null
          ? subscription.payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)
          : Number(subscription.pricePaid);
      await this.repository.cancel(tx, id, amount, now);
      await this.repository.suspend(tx, madrasaId);
      await this.repository.log(
        tx,
        madrasaId,
        MADRASA_ACTIVITY.SUBSCRIPTION_REFUNDED,
        id,
        JSON.stringify({ refundAmount: amount }),
      );
      return {
        refundAmount: amount,
        message: t({
          bn: `৳${amount} ফেরত রেকর্ড করা হয়েছে। প্রতিষ্ঠান স্থগিত করা হয়েছে।`,
          en: `Refund of ৳${amount} recorded. The institution is suspended.`,
        }),
      };
    });
    invalidateSubscriptionCache(madrasaId);
    return result;
  }

  async listExpired() {
    const now = dateOnly(new Date());
    const rows = await this.repository.expiredCandidates();
    const expired = rows.flatMap((m) => {
      const end = m.subscriptions[0]?.endDate;
      const days = end ? Math.floor((+now - +end) / DAY) : 0;
      return end && days > DATA_RETENTION_WARNING_DAYS
        ? [{ id: m.id, name: m.name, endDate: end, daysSinceExpiry: days }]
        : [];
    });
    return Promise.all(
      expired.map(async (m) => ({
        ...m,
        studentCount: await settingsRepository.countActiveStudents(m.id),
      })),
    );
  }
}
export const subscriptionsService = new SubscriptionsService();
