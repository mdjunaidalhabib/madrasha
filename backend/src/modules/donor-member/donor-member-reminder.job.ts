/**
 * দাতা সদস্য auto reminder SMS job (same setInterval + unref pattern as
 * online-class-reminder.job.ts; registered in core/bootstrap.ts).
 *
 * Hourly: for every madrasa with auto reminders on, FULL package, live and
 * the donor_member module active, once the Dhaka day of month reaches the
 * configured day (09:00-20:00 Dhaka only - see isAutoReminderDue), each
 * eligible member not yet reminded this month is claimed by inserting its
 * AUTO DonorReminderLog row (unique member+month+kind), so several backend
 * instances never double-send. Sending goes through NotificationService
 * (billing gate) in production only; elsewhere the row is SKIPPED
 * "non-production". A madrasa without SMS credit is skipped for this pass
 * without claiming anyone, so it is retried next hour.
 */
import { logger } from "../../shared/logger/logger";
import { billingService } from "../billing/billing.service";
import { REMINDER_JOB_INITIAL_DELAY_MS, REMINDER_JOB_INTERVAL_MS } from "./donor-member.constants";
import { donorMemberOpsRepository, DonorMemberOpsRepository } from "./donor-member-ops.repository";
import { isAutoReminderDue } from "./donor-member-ops.rules";
import { donorMemberOpsService, DonorMemberOpsService } from "./donor-member-ops.service";
import { env } from "../../shared/config/env";

export interface DonorReminderRunResult {
  madrasas: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
}

const defaultHasCredit = async (madrasaId: number): Promise<boolean> => {
  const summary = await billingService.getSubscriptionSummary(madrasaId, "SMS");
  return summary.active && summary.remainingCredit > 0;
};

export class DonorMemberReminderJob {
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly repository: DonorMemberOpsRepository = donorMemberOpsRepository,
    private readonly service: DonorMemberOpsService = donorMemberOpsService,
    private readonly now: () => Date = () => new Date(),
    private readonly hasSmsCredit: (madrasaId: number) => Promise<boolean> = defaultHasCredit,
  ) {}

  /** One pass. Single-flight per process; cross-process safety comes from the log claim. */
  async runOnce(): Promise<DonorReminderRunResult | null> {
    if (this.running) return null;
    this.running = true;
    const result: DonorReminderRunResult = { madrasas: 0, claimed: 0, sent: 0, failed: 0, skipped: 0 };
    try {
      const now = this.now();
      const settings = (await this.repository.findAutoReminderSettings()).filter((s) => isAutoReminderDue(now, s));
      for (const setting of settings) {
        try {
          // Outside production nothing is sent anyway (rows become SKIPPED), so no credit lookup.
          if (env.nodeEnv === "production" && !(await this.hasSmsCredit(setting.madrasaId))) {
            logger.warn("Donor member auto reminders skipped - no SMS credit", { madrasaId: setting.madrasaId });
            continue;
          }
          const res = await this.service.runAutoReminders(setting.madrasaId, setting);
          result.madrasas++;
          result.claimed += res.claimed;
          result.sent += res.sent;
          result.failed += res.failed;
          result.skipped += res.skipped;
        } catch (err) {
          logger.error("Donor member auto reminder failed", { madrasaId: setting.madrasaId, reason: (err as Error)?.message });
        }
      }
      if (result.claimed) logger.info("Donor member auto reminders processed", result);
      return result;
    } catch (err) {
      logger.error("Donor member auto reminder pass failed", { reason: (err as Error)?.message });
      return result;
    } finally {
      this.running = false;
    }
  }

  start(): void {
    if (this.timers.length) return;
    this.timers.push(
      setTimeout(() => void this.runOnce(), REMINDER_JOB_INITIAL_DELAY_MS),
      setInterval(() => void this.runOnce(), REMINDER_JOB_INTERVAL_MS),
    );
    this.timers.forEach((timer) => timer.unref());
    logger.info("Donor member reminder job started", { intervalMs: REMINDER_JOB_INTERVAL_MS });
  }

  stop(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }
}

export const donorMemberReminderJob = new DonorMemberReminderJob();
