import { ApiError, BadRequestError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t, tFor } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { resolveDefaultLanguage } from "../../shared/utils/institution.util";
import { billingService } from "../billing/billing.service";
import { notificationService } from "../notifications/notification.service";
import { groupByPhone } from "../online-class/online-class.notify";
import { dayRange, localDate } from "../online-class/online-class.time";
import { teacherMessageRepository, TeacherMessageRepository } from "../teacher-messages/teacher-message.repository";
import { toMessageItem, toRecipientItem, TeacherMessageItem } from "../teacher-messages/teacher-message.service";
import { teacherPortalSettingService, TeacherPortalSettingService } from "../teacher-messages/teacher-portal-setting.service";
import { TEACHER_MESSAGES_PAGE_SIZE, TEACHER_PORTAL_ACTIVITY, TEACHER_PORTAL_CODES } from "./teacher-portal.constants";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { TeacherPortalActor } from "./teacher-portal.types";
import { teacherPortalClassesService, TeacherPortalClassesService } from "./teacher-portal-classes.service";
import type { TeacherMessageSendInput } from "./teacher-portal.validation";

/** Just the slice of NotificationService / billing this feature uses (mockable). */
export interface MessageSmsGateway {
  send(madrasaId: number, message: string, phones: string[]): Promise<{ results: Array<{ recipient: string; status: string }> }>;
  balance(madrasaId: number): Promise<number | null>;
}

const defaultGateway: MessageSmsGateway = {
  // NotificationService.send = billing reserve per recipient → provider → NotificationLog (never bypassed).
  send: (madrasaId, message, phones) => notificationService.send(madrasaId, undefined, { channel: "SMS", recipients: phones, message }),
  balance: async (madrasaId) => {
    const summary = await billingService.getSubscriptionSummary(madrasaId, "SMS");
    return summary.active ? Number(summary.remainingCredit) : 0;
  },
};

const messagingDisabled = () =>
  new ApiError(
    t({ bn: "শিক্ষকের মাধ্যমে অভিভাবককে বার্তা পাঠানো প্রতিষ্ঠান বন্ধ রেখেছে", en: "Messaging guardians from the teacher portal is turned off by the institution" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.MESSAGING_DISABLED },
  );

const smsDisabled = () =>
  new ApiError(
    t({ bn: "শিক্ষকের SMS পাঠানো প্রতিষ্ঠান বন্ধ রেখেছে", en: "Sending SMS from the teacher portal is turned off by the institution" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.SMS_DISABLED },
  );

const notMyClass = () =>
  new ApiError(
    t({ bn: "এই শ্রেণিটি আপনার নয়", en: "This class is not one of yours" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.NOT_MY_CLASS },
  );

/** "01XXX-XXX678" - enough for the teacher to tell siblings apart, never the full number. */
export const maskPhone = (phone: string | null | undefined): string | null => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 6) return null;
  return `${digits.slice(0, 2)}XXX-XXX${digits.slice(-3)}`;
};

/** "<প্রতিষ্ঠান>: <শিক্ষক> (শিক্ষক) - <শিরোনাম>: <বার্তা>" */
export const composeTeacherSms = (
  lang: "bn" | "en",
  ctx: { madrasaName: string; teacherName: string; title: string | null; body: string },
) => {
  const who = tFor(lang, { bn: `${ctx.teacherName} (শিক্ষক)`, en: `${ctx.teacherName} (Teacher)` });
  const prefix = ctx.madrasaName ? `${ctx.madrasaName}: ` : "";
  return `${prefix}${who} - ${ctx.title ? `${ctx.title}: ` : ""}${ctx.body}`;
};

/**
 * অভিভাবককে বার্তা from the শিক্ষক পোর্টাল: a portal-inbox message to the
 * guardians of one of "my classes" (or chosen students of it), optionally
 * also by SMS through NotificationService (billing gate per recipient, one SMS
 * per guardian phone - siblings share it).
 */
export class TeacherPortalMessageService {
  constructor(
    private readonly classes: TeacherPortalClassesService = teacherPortalClassesService,
    private readonly repository: TeacherMessageRepository = teacherMessageRepository,
    private readonly settings: TeacherPortalSettingService = teacherPortalSettingService,
    private readonly sms: MessageSmsGateway = defaultGateway,
    private readonly portal: Pick<TeacherPortalRepository, "logPortalActivity"> = teacherPortalRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private todayStart(): Date {
    return dayRange(localDate(this.now())).start;
  }

  private async roster(madrasaId: number, cls: { classId: number; divisionId: number | null }) {
    const sessionId = await this.classes.sessionIdFor(madrasaId, cls);
    return this.repository.findRosterContacts(madrasaId, cls.classId, sessionId);
  }

  private async myClassOr403(actor: TeacherPortalActor, classId: number) {
    const cls = await this.classes.findMyClass(actor, classId);
    if (!cls) throw notMyClass();
    return cls;
  }

  /** GET /messages/options */
  async options(actor: TeacherPortalActor) {
    const [settings, classes, used] = await Promise.all([
      this.settings.get(actor.madrasaId),
      this.classes.myClasses(actor),
      this.repository.smsUsedSince(actor.madrasaId, actor.teacherId, this.todayStart()),
    ]);
    const smsEnabled = settings.guardianMessaging && settings.teacherSms;
    const [counts, smsBalance] = await Promise.all([
      Promise.all(classes.map((c) => this.roster(actor.madrasaId, c).then((r) => r.length))),
      smsEnabled
        ? this.sms.balance(actor.madrasaId).catch((err) => {
            logger.error("Teacher message SMS balance lookup failed", err);
            return null;
          })
        : Promise.resolve(null),
    ]);
    return {
      enabled: settings.guardianMessaging,
      smsEnabled,
      smsDailyLimit: settings.smsDailyLimit,
      smsUsedToday: used,
      smsRemainingToday: settings.smsDailyLimit > 0 ? Math.max(0, settings.smsDailyLimit - used) : null,
      smsBalance,
      classes: classes.map((c, i) => ({ classId: c.classId, className: c.className, divisionName: c.divisionName, studentCount: counts[i] })),
    };
  }

  /** GET /messages/students?class_id */
  async students(actor: TeacherPortalActor, classId: number) {
    const cls = await this.myClassOr403(actor, classId);
    const roster = await this.roster(actor.madrasaId, cls);
    const links = await this.repository.guardianLinks(actor.madrasaId, roster.map((s) => s.id));
    return roster.map((s) => ({
      studentId: s.id,
      roll: s.roll,
      nameBn: s.nameBn,
      photo: s.image,
      guardianPhone: maskPhone(s.guardianPhone),
      hasPhone: !!maskPhone(s.guardianPhone),
      hasPortal: links.has(s.id),
    }));
  }

  /** GET /messages?page */
  async list(actor: TeacherPortalActor, page = 1, limit = TEACHER_MESSAGES_PAGE_SIZE) {
    const take = Math.min(Math.max(1, limit), 100);
    const [rows, total] = await this.repository.listForTeacher(actor.madrasaId, actor.teacherId, (Math.max(1, page) - 1) * take, take);
    const classNames = await this.repository.classNames(actor.madrasaId, [...new Set(rows.map((r) => r.classId).filter((v): v is number => v != null))]);
    return { items: rows.map((r) => toMessageItem(r, classNames)), total, page, limit: take };
  }

  /** GET /messages/:id */
  async detail(actor: TeacherPortalActor, id: number) {
    const row = await this.repository.findForTeacher(actor.madrasaId, actor.teacherId, id);
    if (!row) throw new NotFoundError(t({ bn: "বার্তাটি পাওয়া যায়নি", en: "Message not found" }));
    const [classNames, recipients] = await Promise.all([
      this.repository.classNames(actor.madrasaId, row.classId != null ? [row.classId] : []),
      this.repository.findRecipients(actor.madrasaId, row.id),
    ]);
    return { ...toMessageItem(row, classNames), recipients: recipients.map(toRecipientItem) };
  }

  /** POST /messages */
  async send(actor: TeacherPortalActor, input: TeacherMessageSendInput): Promise<TeacherMessageItem> {
    const settings = await this.settings.get(actor.madrasaId);
    if (!settings.guardianMessaging) throw messagingDisabled();
    const cls = await this.myClassOr403(actor, input.class_id);
    if (input.send_sms && !settings.teacherSms) throw smsDisabled();

    const roster = await this.roster(actor.madrasaId, cls);
    let targets = roster;
    if (input.audience === "STUDENTS") {
      const ids = [...new Set(input.student_ids ?? [])];
      if (!ids.length) {
        throw new BadRequestError(t({ bn: "অন্তত একজন শিক্ষার্থী নির্বাচন করুন", en: "Select at least one student" }));
      }
      const inClass = new Map(roster.map((s) => [s.id, s]));
      const unknown = ids.filter((id) => !inClass.has(id));
      if (unknown.length) {
        throw new BadRequestError(t({ bn: "কিছু শিক্ষার্থী এই শ্রেণির তালিকায় নেই", en: "Some students are not in this class" }), {
          code: TEACHER_PORTAL_CODES.STUDENT_NOT_IN_CLASS,
          student_ids: unknown,
        });
      }
      targets = ids.map((id) => inClass.get(id)!);
    }
    if (!targets.length) throw new BadRequestError(t({ bn: "এই শ্রেণিতে কোনো শিক্ষার্থী নেই", en: "This class has no students" }));

    // One SMS per guardian phone (siblings in the class share it).
    const { byPhone } = groupByPhone(targets);
    if (input.send_sms && settings.smsDailyLimit > 0 && byPhone.size) {
      const used = await this.repository.smsUsedSince(actor.madrasaId, actor.teacherId, this.todayStart());
      const remaining = Math.max(0, settings.smsDailyLimit - used);
      if (byPhone.size > remaining) {
        throw new BadRequestError(
          t({
            bn: `আজকের SMS সীমা পার হয়ে যাবে - আর ${remaining}টি SMS পাঠানো যাবে, প্রয়োজন ${byPhone.size}টি`,
            en: `This would exceed today's SMS limit - ${remaining} SMS left, ${byPhone.size} needed`,
          }),
          { code: TEACHER_PORTAL_CODES.SMS_DAILY_LIMIT, remaining, limit: settings.smsDailyLimit, used, required: byPhone.size },
        );
      }
    }

    const guardians = await this.repository.guardianLinks(actor.madrasaId, targets.map((s) => s.id));
    const phoneOf = new Map<number, string>();
    for (const [phone, group] of byPhone) for (const s of group) phoneOf.set(s.id, phone);
    const messageId = await this.repository.createWithRecipients(
      {
        madrasaId: actor.madrasaId,
        teacherId: actor.teacherId,
        classId: cls.classId,
        audience: input.audience,
        title: input.title ?? null,
        body: input.body,
        sendSms: !!input.send_sms,
      },
      targets.map((s) => ({
        studentId: s.id,
        guardianId: guardians.get(s.id) ?? null,
        smsStatus: input.send_sms ? (phoneOf.has(s.id) ? null : "SKIPPED") : null,
      })),
    );

    let smsSent = 0;
    let smsFailed = 0;
    if (input.send_sms) {
      const statuses = new Map<number, string>();
      for (const s of targets) if (!phoneOf.has(s.id)) statuses.set(s.id, "SKIPPED");
      if (byPhone.size) {
        const phoneStatus = await this.sendSms(actor, input, [...byPhone.keys()]);
        for (const [phone, group] of byPhone) {
          const status = phoneStatus.get(phone) === "SENT" ? "SENT" : "FAILED";
          if (status === "SENT") smsSent++;
          else smsFailed++;
          for (const s of group) statuses.set(s.id, status);
        }
      }
      try {
        await this.repository.saveSmsOutcome(messageId, smsSent, smsFailed, statuses);
      } catch (err) {
        logger.error("Teacher message SMS outcome save failed", { messageId, err });
      }
    }

    try {
      await this.portal.logPortalActivity({
        madrasaId: actor.madrasaId,
        action: "CREATE",
        entity: TEACHER_PORTAL_ACTIVITY.MESSAGE_SEND,
        entityId: messageId,
        details: {
          teacherId: actor.teacherId,
          teacherName: actor.name ?? null,
          classId: cls.classId,
          className: cls.className,
          audience: input.audience,
          title: input.title ?? null,
          recipientCount: targets.length,
          sendSms: !!input.send_sms,
          smsSent,
          smsFailed,
        },
      });
    } catch (err) {
      logger.error("Teacher portal message activity log failed", err);
    }

    const row = await this.repository.findForTeacher(actor.madrasaId, actor.teacherId, messageId);
    if (!row) throw new NotFoundError(t({ bn: "বার্তাটি পাওয়া যায়নি", en: "Message not found" }));
    return toMessageItem(row, new Map([[cls.classId, cls.className]]));
  }

  /** phone → SENT | FAILED. A gateway error counts every phone as failed (nothing charged without a reserve). */
  private async sendSms(actor: TeacherPortalActor, input: TeacherMessageSendInput, phones: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    try {
      const madrasa = await this.repository.findMadrasaForSms(actor.madrasaId);
      const lang = resolveDefaultLanguage(madrasa?.institutionType ?? "MADRASA", madrasa?.defaultLanguage);
      const text = composeTeacherSms(lang === "en" ? "en" : "bn", {
        madrasaName: madrasa?.name ?? "",
        teacherName: actor.name ?? "",
        title: input.title ?? null,
        body: input.body,
      });
      const result = await this.sms.send(actor.madrasaId, text, phones);
      for (const r of result.results) out.set(r.recipient, r.status);
    } catch (err) {
      logger.error("Teacher message SMS send failed", { madrasaId: actor.madrasaId, err });
    }
    return out;
  }

  /** Dashboard card. */
  dashboard(actor: TeacherPortalActor) {
    return this.repository.dashboardStats(actor.madrasaId, actor.teacherId, this.todayStart());
  }
}

export const teacherPortalMessageService = new TeacherPortalMessageService();
