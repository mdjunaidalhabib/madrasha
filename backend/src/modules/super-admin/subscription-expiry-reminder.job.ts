/**
 * Subscription expiry reminder SMS (same setInterval + unref pattern as the
 * other background jobs in core/bootstrap.ts - no cron library here).
 *
 * The institution's contact number (Madrasa.phone - the account owner's, never
 * staff or guardians) gets one SMS 7 days and one 3 days before the plan ends,
 * so a lapse never comes as a surprise. Each stage is claimed with an atomic
 * UPDATE first, so with several backend instances exactly one sends it. A
 * renewal moves endDate, which makes the stored pair stale and re-arms the
 * reminders for the new term.
 *
 * PRODUCTION ONLY: a local backend points at the remote (real) database, and a
 * dev run must never text real customers. Kill switch:
 * SUBSCRIPTION_REMINDER_SMS=false.
 */
import { prisma } from "../../shared/database/prisma";
import { env } from "../../shared/config/env";
import { logger } from "../../shared/logger/logger";
import { smsService } from "../../shared/notifications/sms.service";
import { daysRemainingInTerm } from "../../shared/subscription/subscription-pricing";
import { platformSettingsService } from "./platform-settings.service";
import { vendorPromoService } from "./vendor-promo.service";

/** Days-left stages, largest first. */
export const EXPIRY_REMINDER_STAGES = [30, 7, 3, 1] as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 6 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 2 * 60 * 1000;

const sameDay = (a: Date | null | undefined, b: Date | null | undefined) =>
  !!a && !!b && a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

/**
 * The stage due now, or null. daysLeft 5 -> 7, daysLeft 2 -> 3 (even when the
 * 7-day one was missed, only the nearest stage is sent - never two at once).
 */
export function dueReminderStage(input: {
  daysLeft: number | null;
  endDate: Date | null;
  sentForEndDate: Date | null;
  sentStage: number | null;
}): number | null {
  const { daysLeft, endDate } = input;
  if (daysLeft === null || !endDate || daysLeft < 0 || daysLeft > EXPIRY_REMINDER_STAGES[0]) return null;
  const stage = [...EXPIRY_REMINDER_STAGES].reverse().find((s) => daysLeft <= s) ?? null;
  if (stage === null) return null;
  const alreadySent = sameDay(input.sentForEndDate, endDate) && input.sentStage !== null && input.sentStage <= stage;
  return alreadySent ? null : stage;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnDigits = (value: string | number) => String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
const ddmmyyyy = (d: Date) => {
  const iso = d.toISOString().slice(0, 10);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
};

export function expiryReminderMessage(input: {
  institutionName: string;
  daysLeft: number;
  endDate: Date;
  supportPhone: string;
  companyName: string;
  lang: "bn" | "en";
}): string {
  const { institutionName, daysLeft, endDate, supportPhone, companyName, lang } = input;
  if (lang === "en") {
    const when = daysLeft === 0 ? "ends today" : `ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"} (${ddmmyyyy(endDate)})`;
    return `Assalamu Alaikum. The software subscription of ${institutionName} ${when}. Please renew to keep the service running without interruption. Contact: ${supportPhone} - ${companyName}`;
  }
  const when = daysLeft === 0
    ? "আজ শেষ হচ্ছে"
    : `আর ${bnDigits(daysLeft)} দিন বাকি (${bnDigits(ddmmyyyy(endDate))} পর্যন্ত)`;
  return `আসসালামু আলাইকুম। ${institutionName}-এর সফটওয়্যার সেবার মেয়াদ ${when}। সেবা নিরবচ্ছিন্ন রাখতে অনুগ্রহ করে নবায়ন করুন। যোগাযোগ: ${bnDigits(supportPhone)} - ${companyName}`;
}

export async function runSubscriptionExpiryReminders(now = new Date()): Promise<{ sent: number }> {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const horizon = new Date(today.getTime() + EXPIRY_REMINDER_STAGES[0] * DAY_MS);

  // Latest subscription per institution (the one getSubscriptionState reads).
  const rows = await prisma.madrasaSubscription.findMany({
    where: { madrasa: { deletedAt: null } },
    orderBy: [{ madrasaId: "asc" }, { id: "desc" }],
    distinct: ["madrasaId"],
    select: {
      id: true,
      endDate: true,
      isActive: true,
      cancelledAt: true,
      expiryReminderEndDate: true,
      expiryReminderStage: true,
      madrasa: { select: { name: true, phone: true, isActive: true, defaultLanguage: true } },
    },
  });
  const candidates = rows.filter(
    (r) =>
      r.isActive === 1 &&
      !r.cancelledAt &&
      r.endDate &&
      r.endDate >= today &&
      r.endDate <= horizon &&
      r.madrasa.isActive !== 0 && // a manually suspended account gets no renewal nudge
      r.madrasa.phone?.trim(),
  );
  if (!candidates.length) return { sent: 0 };

  const [smsConfig, vendor] = await Promise.all([
    platformSettingsService.resolveSmsConfig(),
    vendorPromoService.getConfig(),
  ]);

  let sent = 0;
  for (const row of candidates) {
    const daysLeft = daysRemainingInTerm(row.endDate, now);
    const stage = dueReminderStage({
      daysLeft,
      endDate: row.endDate,
      sentForEndDate: row.expiryReminderEndDate,
      sentStage: row.expiryReminderStage,
    });
    if (stage === null || daysLeft === null || !row.endDate) continue;

    // Claim first: only the instance whose UPDATE matched sends.
    const claimed = await prisma.madrasaSubscription.updateMany({
      where: {
        id: row.id,
        OR: [
          { expiryReminderEndDate: null },
          { expiryReminderEndDate: { not: row.endDate } },
          { expiryReminderStage: null },
          { expiryReminderStage: { gt: stage } },
        ],
      },
      data: { expiryReminderEndDate: row.endDate, expiryReminderStage: stage },
    });
    if (!claimed.count) continue;

    const message = expiryReminderMessage({
      institutionName: row.madrasa.name,
      daysLeft,
      endDate: row.endDate,
      supportPhone: vendor.phone_display,
      companyName: vendor.company_name,
      lang: row.madrasa.defaultLanguage === "en" ? "en" : "bn",
    });
    const result = await smsService.send({ to: row.madrasa.phone!.trim(), message }, smsConfig);
    if (result.success) sent += 1;
    else logger.warn("Subscription expiry reminder SMS failed", { subscriptionId: row.id, error: result.errorMessage });
  }
  return { sent };
}

/** Persist expired subscriptions as inactive. Access is already blocked by the
 * subscription middleware; this keeps the billing record status in sync too. */
export async function deactivateExpiredSubscriptions(now = new Date()): Promise<number> {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const result = await prisma.madrasaSubscription.updateMany({
    where: { isActive: 1, endDate: { lt: today } },
    data: { isActive: 0 },
  });
  return result.count;
}

let running = false;
const runSafely = async () => {
  if (running) return;
  running = true;
  try {
    const deactivated = await deactivateExpiredSubscriptions();
    if (deactivated) logger.info("Expired subscriptions deactivated", { count: deactivated });
    const { sent } = await runSubscriptionExpiryReminders();
    if (sent) logger.info("Subscription expiry reminders sent", { sent });
  } catch (error) {
    logger.error("Subscription expiry reminder job failed", error);
  } finally {
    running = false;
  }
};

export const startSubscriptionExpiryReminderJob = (): void => {
  if (env.nodeEnv !== "production" || process.env.SUBSCRIPTION_REMINDER_SMS === "false") {
    logger.info("Subscription expiry reminder SMS job disabled (production only / SUBSCRIPTION_REMINDER_SMS=false)");
    return;
  }
  setTimeout(runSafely, INITIAL_DELAY_MS).unref();
  setInterval(runSafely, INTERVAL_MS).unref();
};
