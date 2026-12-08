/**
 * Online-class reminder job (same setInterval + unref pattern as the other
 * background jobs in core/bootstrap.ts - no cron library in this codebase).
 *
 * Every minute: SCHEDULED classes with sms_reminder/push_reminder on that
 * start within the madrasa's reminder window (Setting
 * "online_class_reminder_minutes", default 15) and have reminder_sent_at
 * NULL are claimed with an atomic UPDATE ... WHERE reminder_sent_at IS NULL
 * (so with several backend instances exactly one wins), then the guardians
 * of the class roster are queued an SMS through the shared SmsQueue/billing
 * path. Push reminders are stored per class but there is no push channel in
 * the platform yet, so only SMS is delivered.
 */
import { logger } from "../../shared/logger/logger";
import {
  DEFAULT_REMINDER_MINUTES,
  MAX_REMINDER_MINUTES,
  MIN_REMINDER_MINUTES,
  REMINDER_JOB_INITIAL_DELAY_MS,
  REMINDER_JOB_INTERVAL_MS,
} from "./online-class.constants";
import { onlineClassNotifier, OnlineClassNotifier } from "./online-class.notify";
import { onlineClassRepository, OnlineClassRepository } from "./online-class.repository";

const MINUTE_MS = 60 * 1000;

/** Setting value → minutes, clamped to [5, 120]; invalid/missing → 15. */
export const parseReminderMinutes = (value: string | null | undefined): number => {
  const n = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return DEFAULT_REMINDER_MINUTES;
  return Math.min(MAX_REMINDER_MINUTES, Math.max(MIN_REMINDER_MINUTES, n));
};

export interface ReminderRunResult {
  claimed: number;
  sent: number;
}

export class OnlineClassReminderJob {
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly repository: OnlineClassRepository = onlineClassRepository,
    private readonly notifier: OnlineClassNotifier = onlineClassNotifier,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** One pass. Single-flight per process; cross-process safety comes from claimReminder. */
  async runOnce(): Promise<ReminderRunResult | null> {
    if (this.running) return null;
    this.running = true;
    const result: ReminderRunResult = { claimed: 0, sent: 0 };
    try {
      const now = this.now();
      const candidates = await this.repository.findReminderCandidates(now, new Date(now.getTime() + MAX_REMINDER_MINUTES * MINUTE_MS));
      if (!candidates.length) return result;

      const settings = await this.repository.findReminderMinutes([...new Set(candidates.map((c) => c.madrasaId))]);
      const creditByMadrasa = new Map<number, boolean>();

      for (const c of candidates) {
        const window = parseReminderMinutes(settings.get(c.madrasaId)) * MINUTE_MS;
        if (c.startsAt.getTime() - now.getTime() > window) continue;
        try {
          const claim = await this.repository.claimReminder(c.id, now);
          if (claim.count === 0) continue; // another instance (or a cancel/edit) got there first
          result.claimed++;
          result.sent += await this.remind(c.id, c.madrasaId, creditByMadrasa);
        } catch (err) {
          logger.error("Online class reminder failed", { onlineClassId: c.id, madrasaId: c.madrasaId, reason: (err as Error)?.message });
        }
      }
      if (result.claimed) logger.info("Online class reminders processed", result);
      return result;
    } catch (err) {
      logger.error("Online class reminder pass failed", { reason: (err as Error)?.message });
      return result;
    } finally {
      this.running = false;
    }
  }

  private async remind(id: number, madrasaId: number, creditByMadrasa: Map<number, boolean>): Promise<number> {
    const row = await this.repository.findById(madrasaId, id);
    if (!row || !row.smsReminder) return 0;
    if (!creditByMadrasa.has(madrasaId)) creditByMadrasa.set(madrasaId, await this.notifier.hasSmsCredit(madrasaId));
    // No SMS credit: the class stays claimed (no retry storm); nothing is queued.
    if (!creditByMadrasa.get(madrasaId)) {
      logger.warn("Online class reminder skipped - no SMS credit", { madrasaId, onlineClassId: id });
      return 0;
    }
    const roster = await this.repository.findRoster(madrasaId, row.classId, row.sessionId);
    const res = await this.notifier.notify(
      "reminder",
      { id: row.id, madrasaId, startsAt: row.startsAt, bookName: row.book?.nameBn || row.book?.name || null, title: row.title },
      roster,
    );
    return res.sent;
  }

  start(): void {
    if (this.timers.length) return;
    this.timers.push(
      setTimeout(() => void this.runOnce(), REMINDER_JOB_INITIAL_DELAY_MS),
      setInterval(() => void this.runOnce(), REMINDER_JOB_INTERVAL_MS),
    );
    this.timers.forEach((timer) => timer.unref());
    logger.info("Online class reminder job started", { intervalMs: REMINDER_JOB_INTERVAL_MS });
  }

  stop(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }
}

export const onlineClassReminderJob = new OnlineClassReminderJob();
