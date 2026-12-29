import { ApiError, BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { reportSms } from "../../shared/notifications/sms-report";
import { publicSendError } from "../../shared/notifications/send-error.util";
import { analyzeSmsContent } from "../../shared/utils/sms-segment.util";
import { logger } from "../../shared/logger/logger";
import { emailService } from "../../shared/notifications/email.service";
import { smsService } from "../../shared/notifications/sms.service";
import { platformSettingsService } from "../super-admin/platform-settings.service";
import { studentRepository } from "../students/student.repository";
import { teacherRepository } from "../teacher/teacher.repository";
import { resultPanelRepository } from "../ResultPanel/result-panel.repository";
import { billingService } from "../billing/billing.service";
import { notificationRepository, NotificationRepository } from "./notification.repository";
import {
  NotificationQueryDto,
  NotificationRecipient,
  NotificationSettingUpdateDto,
  SendNotificationRequestDto,
} from "./notification.dto";
import { renderTemplate, resolveEventConfig } from "./notification.utils";
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  effectiveTemplate,
  isEventEnabledByDefault,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  NotificationEventKey,
} from "./notification.constants";
import { t } from "../../shared/i18n";
import { phoneSearchDigits } from "../../shared/utils/person-search.util";

/** Most SMS one "resend failed" request takes; the admin sends in such batches. */
export const MAX_RESEND_BATCH = 20;
/** Sent side by side inside a batch, so it ends well before a proxy timeout. */
const RESEND_CONCURRENCY = 4;
const MAX_FAILED_ROWS = 1000;
/** Rows per page of the super admin's SMS history. */
const SUPPORT_PAGE_SIZE = 30;
const DAY_MS = 86_400_000;
const DHAKA_OFFSET_MS = 6 * 3_600_000;

/** Start (Dhaka midnight) of the last `days` days; 1 = today. */
const sinceDays = (days: number): Date => {
  const today = Math.floor((Date.now() + DHAKA_OFFSET_MS) / DAY_MS) * DAY_MS - DHAKA_OFFSET_MS;
  return new Date(today - (days - 1) * DAY_MS);
};

/** Period of the "delete failed SMS" dialog: 1-30 days, or "all" (null). A
 * delete never falls back to a default period. */
const deletePeriod = (raw: unknown): Date | null => {
  if (raw === "all") return null;
  const days = Number(raw);
  if (!raw || !Number.isInteger(days) || days < 1 || days > 30) {
    throw new BadRequestError(t({ bn: "সময়সীমা সঠিক নয়", en: "Invalid period" }));
  }
  return sinceDays(days);
};

const friendlyFailure = (logTag: string, err: unknown, friendlyMessage: string): never => {
  logger.error(logTag, err);
  throw new ApiError(friendlyMessage, 500);
};


export class NotificationService {
  constructor(private readonly repository: NotificationRepository = notificationRepository) {}

  /**
   * Sends a message to one or more recipients over SMS or Email. Every
   * recipient gets its own NotificationLog row (sent independently, so one
   * bad phone number/email doesn't block the rest of the batch) and its own
   * attempt at the underlying provider. A recipient may be a plain string
   * (message sent as-is) or `{ to, vars }`, in which case `message` is
   * rendered as a per-recipient template first (personalized bulk sends).
   */
  async send(madrasaId: number, sentById: number | undefined, dto: SendNotificationRequestDto) {
    if (!NOTIFICATION_CHANNELS.includes(dto.channel)) {
      throw new BadRequestError(t({ bn: "channel অবশ্যই SMS অথবা EMAIL হতে হবে", en: "channel must be SMS or EMAIL" }));
    }
    if (!Array.isArray(dto.recipients) || dto.recipients.length === 0) {
      throw new BadRequestError(t({ bn: "recipients একটি খালি নয় এমন তালিকা হতে হবে", en: "recipients must be a non-empty array" }));
    }
    if (!dto.message || !dto.message.trim()) {
      throw new BadRequestError(t({ bn: "বার্তা আবশ্যক", en: "message is required" }));
    }
    if (dto.channel === "EMAIL" && !dto.subject?.trim()) {
      throw new BadRequestError(t({ bn: "ইমেইলের জন্য বিষয় (subject) আবশ্যক", en: "subject is required for EMAIL" }));
    }

    // Resolved once per request (not per recipient) - the platform gateway
    // config rarely changes and this avoids a DB round trip per recipient
    // on a bulk send.
    const smsConfig = dto.channel === "SMS" ? await platformSettingsService.resolveSmsConfig() : null;
    const emailConfig =
      dto.channel === "EMAIL" ? await platformSettingsService.resolveEmailConfig() : null;

    const results = [];
    for (const raw of dto.recipients) {
      const recipient = typeof raw === "string" ? raw : raw.to;
      const message =
        typeof raw === "string" || !raw.vars ? dto.message : renderTemplate(dto.message, raw.vars);

      // Billing gate (PHASE 6/7/8/19/20): resolved per-recipient (not once
      // per batch) since a personalized template can render to a different
      // SMS segment count per recipient. Nothing is sent to the provider
      // until the cost is atomically reserved - a rejection here never
      // touches the provider at all.
      let charge;
      try {
        charge = await billingService.chargeForSend(madrasaId, dto.channel, recipient, message);
      } catch (err) {
        const errorMessage = err instanceof BadRequestError ? err.message : "বিলিং যাচাই ব্যর্থ হয়েছে";
        await this.repository.create({
          madrasaId,
          channel: dto.channel,
          recipient,
          subject: dto.channel === "EMAIL" ? dto.subject : null,
          message,
          status: "FAILED",
          provider: null,
          errorMessage,
          sentById: sentById ?? null,
        });
        results.push({ recipient, status: "FAILED", error: errorMessage });
        continue;
      }

      let log;
      try {
        log = await this.repository.create({
          madrasaId,
          channel: dto.channel,
          recipient,
          subject: dto.channel === "EMAIL" ? dto.subject : null,
          message,
          status: "PENDING",
          sentById: sentById ?? null,
        });
      } catch (err) {
        logger.error(`Notification send failed for ${recipient}:`, err);
        await billingService.releaseSendFailure(charge.usageLogId, (err as Error)?.message || "Unexpected error");
        results.push({ recipient, status: "FAILED", error: "Unexpected error" });
        continue;
      }
      results.push(await this.deliver(log, charge.usageLogId, smsConfig, emailConfig));
    }

    return {
      total: results.length,
      sent: results.filter((r) => r.status === "SENT").length,
      failed: results.filter((r) => r.status === "FAILED").length,
      results,
    };
  }

  /** Hands one already charged PENDING log row to the provider and records the outcome. */
  private async deliver(
    log: { id: number; channel: "SMS" | "EMAIL"; recipient: string; subject: string | null; message: string },
    usageLogId: number,
    smsConfig: Awaited<ReturnType<typeof platformSettingsService.resolveSmsConfig>>,
    emailConfig: Awaited<ReturnType<typeof platformSettingsService.resolveEmailConfig>>,
  ): Promise<{ recipient: string; status: "SENT" | "FAILED"; provider?: string; error?: string }> {
    const { recipient, message } = log;
    let accepted = false;
    try {
      const outcome =
        log.channel === "EMAIL"
          ? await emailService.send({ to: recipient, subject: log.subject || "", html: message, text: message }, emailConfig)
          : await smsService.send({ to: recipient, message }, smsConfig);

      if (outcome.success) {
        accepted = true;
        await this.repository.markSent(log.id, outcome.provider);
        await billingService.finalizeSendSuccess(usageLogId, outcome.provider);
        return { recipient, status: "SENT", provider: outcome.provider };
      }
      await this.repository.markFailed(log.id, outcome.provider, outcome.errorMessage || "");
      await billingService.releaseSendFailure(usageLogId, outcome.errorMessage || "Provider rejected the message");
      return { recipient, status: "FAILED", error: outcome.errorMessage };
    } catch (err) {
      logger.error(`Notification send failed for ${recipient}:`, err);
      // Never left PENDING when nothing went out: only a FAILED row can be resent.
      if (!accepted) {
        await this.repository
          .markFailed(log.id, null, "Unexpected error")
          .catch((e) => logger.error("Notification markFailed error:", e));
      }
      await billingService.releaseSendFailure(usageLogId, (err as Error)?.message || "Unexpected error");
      return { recipient, status: "FAILED", error: "Unexpected error" };
    }
  }

  /**
   * Sends one FAILED history row again (auto SMS included: admission, fee,
   * result...) with the exact same text, on the same row. The failed attempt
   * was never charged, so this charges once. A new failure puts the row back
   * to FAILED and is reported as an error.
   */
  async resend(madrasaId: number, id: number) {
    const smsConfig = await platformSettingsService.resolveSmsConfig();
    const emailConfig = await platformSettingsService.resolveEmailConfig();

    const log = await this.repository.claimFailedForResend(madrasaId, id);
    if (log === "NOT_FOUND") throw new NotFoundError(t({ bn: "তথ্য পাওয়া যায়নি", en: "Not found" }));
    if (log === "NOT_FAILED") {
      throw new ConflictError(t({ bn: "শুধু ব্যর্থ বার্তা আবার পাঠানো যাবে", en: "Only a failed message can be sent again" }));
    }
    if (log === "ALREADY_SENT") {
      throw new ConflictError(
        t({
          bn: "এই বার্তাটি পরে পাঠানো হয়েছে বা পাঠানোর লাইনে আছে, তাই আবার পাঠানো হয়নি",
          en: "This message was sent later, or is waiting to be sent, so it was not sent again",
        }),
        { code: "ALREADY_SENT" },
      );
    }

    let charge;
    try {
      charge = await billingService.chargeForSend(madrasaId, log.channel, log.recipient, log.message);
    } catch (err) {
      const reason =
        err instanceof BadRequestError ? err.message : t({ bn: "বিলিং যাচাই ব্যর্থ হয়েছে", en: "Billing check failed" });
      if (!(err instanceof BadRequestError)) logger.error("Notification resend charge failed:", err);
      await this.repository.markFailed(log.id, null, reason);
      throw new BadRequestError(reason);
    }

    const result = await this.deliver(log, charge.usageLogId, smsConfig, emailConfig);
    if (result.status === "FAILED") {
      throw new BadRequestError(publicSendError(result.error, log.channel) || t({ bn: "পাঠানো যায়নি", en: "Could not send" }));
    }
    if (log.channel === "SMS") {
      await this.repository
        .settleFailedQueueRows(madrasaId, log.recipient, log.message)
        .catch((err) => logger.error("Notification resend queue sync failed:", err));
    }
    return { id: log.id, status: result.status };
  }

  /** What "resend all failed SMS" of the last `days` days (1 = today) would send and cost. */
  async getFailedSmsSummary(madrasaId: number, daysRaw?: unknown) {
    const since = sinceDays(Math.min(30, Math.max(1, Math.trunc(Number(daysRaw)) || 7)));

    const [{ rows, hasMore }, wallet] = await Promise.all([
      this.repository.findResendableSms(madrasaId, since, MAX_FAILED_ROWS),
      billingService.getSubscriptionSummary(madrasaId, "SMS"),
    ]);
    // Same count as chargeForSend.
    const smsCount = rows.reduce((sum, row) => sum + Math.max(analyzeSmsContent(row.message).segmentCount, 1), 0);
    return {
      ids: rows.map((row) => row.id).sort((a, b) => a - b),
      hasMore,
      smsCount,
      pricePerSms: wallet.pricePerUnit,
      totalCost: Math.round(smsCount * wallet.pricePerUnit * 10_000) / 10_000,
      balance: wallet.balance,
      isFrozen: wallet.isFrozen,
    };
  }

  /** Resends one batch; every row passes the same checks as a single resend. */
  async resendMany(madrasaId: number, idsRaw: unknown) {
    const ids = Array.isArray(idsRaw) ? [...new Set(idsRaw.map(Number))] : [];
    if (!ids.length || ids.length > MAX_RESEND_BATCH || ids.some((id) => !Number.isInteger(id) || id <= 0 || id > 2_147_483_647)) {
      throw new BadRequestError(t({ bn: "তালিকাটি সঠিক নয়", en: "Invalid list" }));
    }
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let error: string | null = null;
    const pending = [...ids];
    const worker = async () => {
      for (let id = pending.shift(); id !== undefined; id = pending.shift()) {
        try {
          await this.resend(madrasaId, id);
          sent += 1;
        } catch (err) {
          // Someone else sent it (or removed it) meanwhile: not a failure.
          if (err instanceof ConflictError || err instanceof NotFoundError) {
            skipped += 1;
            continue;
          }
          if (!(err instanceof BadRequestError)) logger.error("Notification resend failed:", err);
          failed += 1;
          error = err instanceof BadRequestError ? err.message : t({ bn: "পাঠানো যায়নি", en: "Could not send" });
        }
      }
    };
    await Promise.all(Array.from({ length: RESEND_CONCURRENCY }, worker));
    return { sent, failed, skipped, error: error as string | null };
  }

  /** How many failed SMS rows a delete would remove. `upToId` goes back with
   * the delete, so an SMS failing after this count is not removed unseen. */
  async countFailedSms(madrasaId: number, period: unknown) {
    const result = await this.repository.countFailedSms(madrasaId, deletePeriod(period));
    return { count: result._count._all, upToId: result._max.id };
  }

  /** Removes failed SMS from the history for good. Balance and billing records stay. */
  async deleteFailedSms(madrasaId: number, period: unknown, upToIdRaw: unknown) {
    const since = deletePeriod(period);
    const upToId = Number(upToIdRaw);
    if (!Number.isInteger(upToId) || upToId <= 0 || upToId > 2_147_483_647) {
      throw new BadRequestError(t({ bn: "আইডি সঠিক নয়", en: "Invalid id" }));
    }
    const { count } = await this.repository.deleteFailedSms(madrasaId, since, upToId);
    return { deleted: count };
  }

  async list(madrasaId: number, query: NotificationQueryDto) {
    const where: Record<string, unknown> = {};
    if (query.channel) where.channel = query.channel;
    if (query.status) where.status = query.status;
    const limit = query.limit ? Math.min(Number(query.limit), 200) : 50;

    try {
      const rows = await this.repository.findMany(madrasaId, where, limit);
      return rows.map((row) => ({ ...row, errorMessage: publicSendError(row.errorMessage, row.channel) }));
    } catch (err) {
      return friendlyFailure("listNotifications error:", err, t({ bn: "নোটিফিকেশনের ইতিহাস লোড করা যায়নি", en: "Failed to load notification history" }));
    }
  }

  /** One page of an institution's SMS history for the super admin, who sees
   * the raw gateway error the institution itself never does. */
  async listSmsForSupport(
    madrasaId: number,
    query: { status?: "SENT" | "FAILED" | "PENDING"; search?: string; beforeId?: number },
  ) {
    const phone = phoneSearchDigits(query.search);
    const rows = await this.repository.findMany(
      madrasaId,
      {
        channel: "SMS",
        ...(query.status && { status: query.status }),
        ...(query.beforeId && { id: { lt: query.beforeId } }),
        ...(query.search && {
          OR: [...(phone ? [{ recipient: { contains: phone } }] : []), { message: { contains: query.search, mode: "insensitive" } }],
        }),
      },
      SUPPORT_PAGE_SIZE + 1,
    );
    return {
      rows: rows
        .slice(0, SUPPORT_PAGE_SIZE)
        .map(({ id, recipient, message, status, errorMessage, createdAt, sentAt }) => ({
          id, recipient, message, status, errorMessage, createdAt, sentAt,
        })),
      hasMore: rows.length > SUPPORT_PAGE_SIZE,
    };
  }

  /* ================= AUDIENCE RESOLUTION (Bulk Send) ================= */

  async getAudienceStudents(madrasaId: number, query: { sessionId?: string; classId?: string }) {
    const where: Record<string, unknown> = { madrasaId, isActive: 1, admissionStatus: "APPROVED" };
    if (query.sessionId) where.sessionId = Number(query.sessionId);
    if (query.classId) where.classId = Number(query.classId);

    const rows = await studentRepository.findMany(madrasaId, where as any);
    return rows
      .filter((s) => s.guardianPhone)
      .map((s) => ({ id: s.id, name: s.nameBn, roll: s.roll, registration_no: s.registrationNo ?? null, phone: s.guardianPhone as string }));
  }

  async getAudienceTeachers(madrasaId: number) {
    const rows = await teacherRepository.findMany(madrasaId);
    return rows
      .filter((t) => t.isActive !== 0 && (t.phone || t.email))
      .map((t) => ({ id: t.id, name: t.nameBn, registration_no: t.registrationNo, phone: t.phone, email: t.email }));
  }

  /** Per-student result data (own roll/GPA/grade) for a personalized "রেজাল্ট
   * পাঠান" bulk send - each recipient's `vars` carries their own marks. */
  async getAudienceResults(madrasaId: number, examId: number, classId: number) {
    const summaries = await resultPanelRepository.findResultSummaries(madrasaId, examId, classId);
    if (!summaries.length) return [];

    const studentIds = [...new Set(summaries.map((s) => s.studentId))];
    const students = await studentRepository.findMany(madrasaId, { id: { in: studentIds } });
    const phoneById = new Map(students.map((s) => [s.id, s.guardianPhone]));
    const rollById = new Map(students.map((s) => [s.id, s.roll]));

    return summaries
      .filter((s) => phoneById.get(s.studentId))
      .map((s) => ({
        studentId: s.studentId,
        name: s.student?.nameBn || "",
        roll: rollById.get(s.studentId) ?? "",
        phone: phoneById.get(s.studentId) as string,
        gpa: s.average != null ? String(s.average) : "",
        grade: s.generalGrade || s.madrasaGrade || "",
        status: s.status || "",
      }));
  }

  /* ================= AUTO NOTIFICATION SETTINGS ================= */

  async getSettings(madrasaId: number) {
    const [rows, masterEnabled] = await Promise.all([
      this.repository.findAllSettings(madrasaId),
      this.repository.findMasterEnabled(madrasaId),
    ]);
    const byKey = new Map(rows.map((r) => [r.eventKey, r]));

    const items = NOTIFICATION_EVENTS.map((eventKey) => {
      const row = byKey.get(eventKey);
      return {
        eventKey,
        isEnabled: row ? !!row.isEnabled : isEventEnabledByDefault(eventKey),
        template: effectiveTemplate(eventKey, row?.template),
        defaultTemplate: DEFAULT_NOTIFICATION_TEMPLATES[eventKey],
      };
    });

    return { masterEnabled, items };
  }

  /** Master kill-switch for the whole অটো নোটিফিকেশন page - pausing it never
   * touches any individual event's isEnabled row (see triggerEvent below),
   * so turning it back on resumes exactly the per-event state it had before. */
  async setMasterEnabled(madrasaId: number, enabled: boolean) {
    await this.repository.setMasterEnabled(madrasaId, enabled);
    return { masterEnabled: enabled };
  }

  async updateSetting(madrasaId: number, eventKey: string, dto: NotificationSettingUpdateDto) {
    if (!NOTIFICATION_EVENTS.includes(eventKey as NotificationEventKey)) {
      throw new BadRequestError(t({ bn: "ইভেন্ট কী সঠিক নয়", en: "Invalid event key" }));
    }
    const existing = await this.repository.findSetting(madrasaId, eventKey);

    return this.repository.upsertSetting(madrasaId, eventKey, {
      isEnabled:
        dto.isEnabled === undefined
          ? existing
            ? existing.isEnabled
            : isEventEnabledByDefault(eventKey as NotificationEventKey)
              ? 1
              : 0
          : dto.isEnabled
            ? 1
            : 0,
      template:
        dto.template?.trim() ||
        effectiveTemplate(eventKey as NotificationEventKey, existing?.template),
    });
  }

  /* ================= DASHBOARD SUMMARY ================= */

  /** Aggregate stats for the SMS/ইমেইল module dashboard - sent/failed/
   * pending totals per channel and a 14-day sending trend. Separate from
   * BillingDashboardPage, which covers credit balance/subscriptions, not
   * message-sending outcomes. */
  async getDashboardSummary(madrasaId: number) {
    try {
      const [channelStatusGroups, trend] = await Promise.all([
        this.repository.groupByChannelAndStatus(madrasaId),
        this.repository.findDailyTrend(madrasaId, 14),
      ]);

      const byChannel: Record<"SMS" | "EMAIL", { sent: number; failed: number; pending: number }> = {
        SMS: { sent: 0, failed: 0, pending: 0 },
        EMAIL: { sent: 0, failed: 0, pending: 0 },
      };
      for (const group of channelStatusGroups) {
        const bucket = byChannel[group.channel as "SMS" | "EMAIL"];
        if (!bucket) continue;
        const count = group._count._all;
        if (group.status === "SENT") bucket.sent = count;
        else if (group.status === "FAILED") bucket.failed = count;
        else if (group.status === "PENDING") bucket.pending = count;
      }

      return {
        totalSent: byChannel.SMS.sent + byChannel.EMAIL.sent,
        totalFailed: byChannel.SMS.failed + byChannel.EMAIL.failed,
        totalPending: byChannel.SMS.pending + byChannel.EMAIL.pending,
        byChannel,
        trend: trend.map((row) => ({
          period: row.period,
          sent: Number(row.sent || 0),
          failed: Number(row.failed || 0),
        })),
      };
    } catch (err) {
      return friendlyFailure(
        "getDashboardSummary error:",
        err,
        t({ bn: "নোটিফিকেশন ড্যাশবোর্ডের সারাংশ লোড করা যায়নি", en: "Failed to load notification dashboard summary" }),
      );
    }
  }

  /* ================= AUTO-TRIGGER (called from other modules) ================= */

  /** Whether an auto-notification event should fire for a madrasa, and with
   * which template: master switch on AND the event's own setting enabled
   * (no row = the event's default, see DEFAULT_DISABLED_EVENTS). */
  async resolveEventConfig(madrasaId: number, eventKey: NotificationEventKey) {
    return resolveEventConfig(this.repository, madrasaId, eventKey);
  }

  /** Fire-and-forget SMS for a business event (admission approved, student
   * info updated, fee payment recorded). Never throws - a notification
   * failure must never affect the underlying admission/update/payment. */
  async triggerEvent(
    madrasaId: number,
    eventKey: NotificationEventKey,
    phone: string | null | undefined,
    vars: Record<string, string | number>,
  ) {
    let due = false;
    try {
      if (!phone) return;

      const config = await this.resolveEventConfig(madrasaId, eventKey);
      if (!config.enabled) return;
      due = true;

      const message = renderTemplate(config.template, vars);

      const { results } = await this.send(madrasaId, undefined, { channel: "SMS", recipients: [phone], message });
      for (const r of results) reportSms(r.status === "SENT" ? "sent" : "failed", "error" in r ? r.error : null);
    } catch (err) {
      logger.error(`triggerEvent(${eventKey}) failed:`, err);
      if (due) reportSms("failed");
    }
  }
}

export const notificationService = new NotificationService();
export type { NotificationRecipient };
