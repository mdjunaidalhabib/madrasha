import { firstOneSmsText } from "../../shared/utils/sms-segment.util";
import { prisma } from "../../shared/database/prisma";
import { NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { notificationService } from "../notifications/notification.service";
import { teacherPortalMarksService, TeacherPortalMarksService } from "./teacher-portal-marks.service";

/** Activity entity for the admin "নম্বর জমার রিমাইন্ডার" SMS. */
export const MARKS_REMINDER_ACTIVITY = "teacher-portal-admin/marks-reminder";

/** A book still waiting for the teacher: nothing entered, a draft, or sent back by the verifier. */
const PENDING_STATUSES = new Set(["NOT_STARTED", "DRAFT", "REJECTED"]);

const bnDigits = (value: number) => String(value).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

export type PortalAccountStatus = {
  hasAccount: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  locked: boolean;
};

export type MarksPendingTeacher = {
  teacherId: number;
  name: string;
  phone: string | null;
  pending: {
    classId: number;
    className: string | null;
    bookId: number;
    bookName: string | null;
    status: string;
    enteredCount: number;
    studentCount: number;
  }[];
};

type SendSms = (madrasaId: number, userId: number, phone: string, message: string) => Promise<boolean>;

const defaultSendSms: SendSms = async (madrasaId, userId, phone, message) => {
  const result = await notificationService.send(madrasaId, userId, { channel: "SMS", recipients: [phone], message });
  return result.sent > 0;
};

/**
 * Admin helpers around the শিক্ষক পোর্টাল that are not tied to one teacher:
 * every teacher's portal login state (teacher list column) and the marks
 * submission reminder. Kept outside the teacher module on purpose.
 */
export class TeacherPortalAdminExtrasService {
  constructor(
    private readonly marks: TeacherPortalMarksService = teacherPortalMarksService,
    private readonly sendSms: SendSms = defaultSendSms,
    private readonly db = prisma,
  ) {}

  /** { [teacherId]: status } for every teacher that has a portal account. No entry = never logged in (default password still works). */
  async accountStatuses(madrasaId: number): Promise<Record<number, PortalAccountStatus>> {
    const rows = await this.db.teacherPortalAccount.findMany({
      where: { madrasaId },
      select: { teacherId: true, isActive: true, mustChangePassword: true, lastLoginAt: true, lockedUntil: true },
    });
    const now = Date.now();
    const out: Record<number, PortalAccountStatus> = {};
    for (const r of rows) {
      out[r.teacherId] = {
        hasAccount: true,
        isActive: r.isActive,
        mustChangePassword: r.mustChangePassword,
        lastLoginAt: r.lastLoginAt,
        locked: !!r.lockedUntil && r.lockedUntil.getTime() > now,
      };
    }
    return out;
  }

  /** Teachers who still owe marks for this exam (assignment-derived tasks, same rules as the portal's নম্বর এন্ট্রি list). */
  async marksPending(madrasaId: number, examId: number): Promise<{ exam: { id: number; name: string }; teachers: MarksPendingTeacher[] }> {
    const exam = await this.db.exam.findFirst({ where: { id: examId, madrasaId, deletedAt: null }, select: { id: true, name: true } });
    if (!exam) throw new NotFoundError(t({ bn: "পরীক্ষা পাওয়া যায়নি", en: "Exam not found" }));

    const teachers = await this.db.teacher.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null, teacherAssignments: { some: { madrasaId } } },
      select: { id: true, nameBn: true, phone: true },
      orderBy: { id: "asc" },
    });

    const result: MarksPendingTeacher[] = [];
    for (const teacher of teachers) {
      const tasks = await this.marks.tasks({ madrasaId, teacherId: teacher.id, name: teacher.nameBn });
      const pending = tasks
        .filter((task) => task.examId === examId && task.editable && PENDING_STATUSES.has(task.submissionStatus))
        .map((task) => ({
          classId: task.classId,
          className: task.className,
          bookId: task.bookId,
          bookName: task.bookName,
          status: task.submissionStatus,
          enteredCount: task.enteredCount,
          studentCount: task.studentCount,
        }));
      if (pending.length) result.push({ teacherId: teacher.id, name: teacher.nameBn, phone: teacher.phone ?? null, pending });
    }
    return { exam, teachers: result };
  }

  /** One SMS per pending teacher, billed through the normal SMS credit gate. */
  async remindMarks(madrasaId: number, userId: number, examId: number, teacherIds?: number[]) {
    const { exam, teachers } = await this.marksPending(madrasaId, examId);
    const only = teacherIds?.length ? new Set(teacherIds) : null;
    const targets = only ? teachers.filter((x) => only.has(x.teacherId)) : teachers;

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    for (const teacher of targets) {
      const phone = String(teacher.phone ?? "").trim();
      if (!phone) {
        skipped += 1;
        continue;
      }
      const text = `${exam.name}: ${bnDigits(teacher.pending.length)}টি বিষয়ের নম্বর জমা দিন।`;
      const message = firstOneSmsText(`${teacher.name}, ${text}`, text);
      try {
        if (await this.sendSms(madrasaId, userId, phone, message)) sent += 1;
        else failed += 1;
      } catch (err) {
        logger.error("Marks reminder SMS failed", err);
        failed += 1;
      }
    }

    try {
      await logActivity({
        madrasa_id: madrasaId,
        user_id: userId,
        action: "CREATE",
        entity: MARKS_REMINDER_ACTIVITY,
        entity_id: examId,
        details: `${t({ bn: "নম্বর জমার রিমাইন্ডার SMS", en: "Marks submission reminder SMS" })}: ${exam.name}\n${t({
          bn: `শিক্ষক ${targets.length}, পাঠানো ${sent}, ব্যর্থ ${failed}, নম্বর নেই ${skipped}`,
          en: `teachers ${targets.length}, sent ${sent}, failed ${failed}, no phone ${skipped}`,
        })}`,
      });
    } catch (err) {
      logger.error("Marks reminder activity log failed", err);
    }
    return { teachers: targets.length, sent, failed, skipped };
  }
}

export const teacherPortalAdminExtrasService = new TeacherPortalAdminExtrasService();
