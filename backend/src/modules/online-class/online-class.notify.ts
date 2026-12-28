/**
 * Guardian SMS for online classes (reminder / cancellation / absence).
 *
 * Nothing is sent from here directly: every message goes into the shared
 * SmsQueue (same queue the attendance SMS use), whose worker delivers it via
 * NotificationService.send - i.e. the existing billing gate (credit reserve/
 * refund), SMS provider and NotificationLog audit row. The dedupe key makes
 * every notification idempotent (a retried request or a second backend
 * instance can never queue the same SMS twice).
 */
import { firstOneSmsText } from "../../shared/utils/sms-segment.util";
import { Prisma } from "@prisma/client";
import { env } from "../../shared/config/env";
import { tFor } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { resolveDefaultLanguage, type AppLanguage } from "../../shared/utils/institution.util";
import { attendanceDeviceRepository } from "../attendance-device/attendance-device.repository";
import { billingService } from "../billing/billing.service";
import { ONLINE_CLASS_SMS_SOURCE } from "./online-class.constants";
import { onlineClassRepository, OnlineClassRepository } from "./online-class.repository";
import { displayLocalDate, displayLocalTime, localDate } from "./online-class.time";

export type NotifyKind = "reminder" | "cancel" | "absent";

export interface NotifyClass {
  id: number;
  madrasaId: number;
  startsAt: Date;
  cancelledAt?: Date | null;
  bookName: string | null;
  title: string | null;
}

export interface NotifyStudent {
  id: number;
  nameBn: string;
  guardianPhone: string | null;
}

export interface NotifyResult {
  sent: number;
  skipped: number;
}

type Enqueue = (data: Prisma.SmsQueueCreateManyInput) => Promise<{ count: number }>;

const cleanPhone = (phone: string | null | undefined) => String(phone || "").replace(/[\s-]/g, "").trim();

/** One message per guardian phone; siblings in the same class share it. */
export const groupByPhone = (students: NotifyStudent[]) => {
  const byPhone = new Map<string, NotifyStudent[]>();
  let noPhone = 0;
  for (const s of students) {
    const phone = cleanPhone(s.guardianPhone);
    if (!phone) {
      noPhone++;
      continue;
    }
    byPhone.set(phone, [...(byPhone.get(phone) ?? []), s]);
  }
  return { byPhone, noPhone };
};

/** Idempotency key per (kind, class occurrence, phone) - VarChar(191). */
export const dedupeKeyFor = (kind: NotifyKind, cls: NotifyClass, phone: string): string => {
  switch (kind) {
    // A rescheduled class gets a fresh reminder (startsAt is part of the key).
    case "reminder":
      return `oc:rem:${cls.id}:${cls.startsAt.getTime()}:${phone}`;
    // Cancel → restore → cancel again notifies again.
    case "cancel":
      return `oc:cxl:${cls.id}:${cls.cancelledAt?.getTime() ?? 0}:${phone}`;
    default:
      return `oc:abs:${cls.id}:${phone}`;
  }
};

export const composeMessage = (
  kind: NotifyKind,
  lang: AppLanguage,
  ctx: { madrasaName: string; names: string; cls: NotifyClass; now: Date },
): string => {
  const { cls } = ctx;
  const subject = cls.bookName || cls.title;
  const subjectBn = subject ? ` (${subject})` : "";
  const time = displayLocalTime(cls.startsAt);
  const date = displayLocalDate(cls.startsAt);
  const isToday = localDate(cls.startsAt) === localDate(ctx.now);
  const whenBn = isToday ? `আজ ${time}` : `${date} ${time}`;
  const whenEn = isToday ? `today at ${time}` : `on ${date} at ${time}`;
  const textWith = (subj: string) => {
    switch (kind) {
      case "reminder":
        return tFor(lang, {
          bn: `${ctx.names}-এর অনলাইন ক্লাস${subj} ${whenBn}`,
          en: `${ctx.names}'s online class${subj} starts ${whenEn}. Join from the guardian portal.`,
        });
      case "cancel":
        return tFor(lang, {
          bn: `${ctx.names}-এর অনলাইন ক্লাস${subj} বাতিল: ${date} ${time}`,
          en: `${ctx.names}'s online class${subj} on ${date} at ${time} has been cancelled.`,
        });
      default:
        return tFor(lang, {
          bn: `${ctx.names} অনলাইন ক্লাসে${subj} অনুপস্থিত: ${date}`,
          en: `${ctx.names} was absent from the online class${subj} on ${date}.`,
        });
    }
  };
  // Institution name, then subject, are left out when they would cost a second SMS.
  return firstOneSmsText(`${ctx.madrasaName}: ${textWith(subjectBn)}`, textWith(subjectBn), textWith(""));
};

export class OnlineClassNotifier {
  constructor(
    private readonly repository: Pick<OnlineClassRepository, "findMadrasaForSms"> = onlineClassRepository,
    private readonly enqueue: Enqueue = (data) => attendanceDeviceRepository.enqueueSms(data),
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** True when the madrasa's SMS balance covers at least one SMS. */
  async hasSmsCredit(madrasaId: number): Promise<boolean> {
    return (await billingService.getSubscriptionSummary(madrasaId, "SMS")).canSend;
  }

  /** Queues one SMS per guardian phone. sent = newly queued; skipped = no phone or already queued. */
  async notify(kind: NotifyKind, cls: NotifyClass, students: NotifyStudent[]): Promise<NotifyResult> {
    const { byPhone, noPhone } = groupByPhone(students);
    if (!byPhone.size) return { sent: 0, skipped: noPhone };

    const madrasa = await this.repository.findMadrasaForSms(cls.madrasaId);
    const lang = resolveDefaultLanguage(madrasa?.institutionType ?? "MADRASA", madrasa?.defaultLanguage);
    const madrasaName = madrasa?.name ?? "";
    const now = this.now();
    const forDate = new Date(`${localDate(cls.startsAt)}T00:00:00.000Z`);

    let sent = 0;
    let skipped = noPhone;
    for (const [phone, group] of byPhone) {
      try {
        const message = composeMessage(kind, lang, {
          madrasaName,
          names: group.map((s) => s.nameBn).join(", "),
          cls,
          now,
        });
        const res = await this.enqueue({
          madrasaId: cls.madrasaId,
          dedupeKey: dedupeKeyFor(kind, cls, phone),
          recipient: phone,
          message,
          maxAttempts: env.smsMaxAttempts,
          source: ONLINE_CLASS_SMS_SOURCE,
          studentId: group[0].id,
          forDate,
        });
        if (res.count > 0) sent++;
        else skipped++;
      } catch (err) {
        skipped++;
        logger.error("Online class SMS enqueue failed", { madrasaId: cls.madrasaId, onlineClassId: cls.id, kind, reason: (err as Error)?.message });
      }
    }
    return { sent, skipped };
  }
}

export const onlineClassNotifier = new OnlineClassNotifier();

