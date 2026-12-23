import { ApiError, BadRequestError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { comparePassword, hashPassword } from "../../shared/utils/hash.util";
import { generateToken } from "../../shared/utils/jwt.util";
import { tenantClassName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { attendanceService } from "../attendance/attendance.service";
import { dateOnly, todayLocal } from "../attendance/core/attendance-calendar";
import { attendanceLeaveService, LeaveItem } from "../attendance-leave/attendance-leave.service";
import type { TeacherCreateLeaveDto } from "../attendance-leave/attendance-leave.dto";
import {
  ACCOUNT_LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  TEACHER_DASHBOARD_NOTICES,
  TEACHER_PORTAL_ACTIVITY,
  TEACHER_PORTAL_CODES,
  TEACHER_TOKEN_EXPIRY,
  TEACHER_TOKEN_TYPE,
} from "./teacher-portal.constants";
import { teacherPortalRepository, TeacherPortalAccountRow, TeacherPortalRepository } from "./teacher-portal.repository";
import { defaultTeacherPassword, normalizeBdMobile, teacherCredentialVersion, TeacherPortalToken } from "./teacher-portal.session";
import type { TeacherLoginResult, TeacherPortalActor } from "./teacher-portal.types";
import { teacherPortalMarksService, TeacherPortalMarksService } from "./teacher-portal-marks.service";
import { teacherPortalAttendanceService, TeacherPortalAttendanceService } from "./teacher-portal-attendance.service";
import { teacherPortalDutyService, TeacherPortalDutyService } from "./teacher-portal-duty.service";
import { teacherPortalQuestionPaperService, TeacherPortalQuestionPaperService } from "./teacher-portal-question-paper.service";
import { teacherPortalOnlineClassService, TeacherPortalOnlineClassService } from "./teacher-portal-online-class.service";
import { teacherPortalMessageService, TeacherPortalMessageService } from "./teacher-portal-message.service";

const WEEKDAYS_BN = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const invalidLogin = (remainingAttempts?: number) =>
  new BadRequestError(t({ bn: "মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়", en: "Invalid mobile number or password" }), {
    code: TEACHER_PORTAL_CODES.LOGIN_INVALID,
    ...(remainingAttempts !== undefined ? { remainingAttempts } : {}),
  });

const lockedError = (lockedUntil: Date, justLocked: boolean) => {
  const minutes = justLocked
    ? ACCOUNT_LOCKOUT_DURATION_MS / 60000
    : Math.ceil((lockedUntil.getTime() - Date.now()) / 60000);
  return new BadRequestError(
    justLocked
      ? t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। অ্যাকাউন্টটি ${minutes} মিনিটের জন্য লক করা হয়েছে।`, en: `Too many failed attempts. Account locked for ${minutes} minutes.` })
      : t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। ${minutes} মিনিট পর আবার চেষ্টা করুন।`, en: `Too many failed attempts. Try again in ${minutes} minute(s).` }),
    { code: TEACHER_PORTAL_CODES.LOGIN_LOCKED, lockedUntil: lockedUntil.toISOString() },
  );
};

export const portalDisabledError = () =>
  new ApiError(
    t({ bn: "আপনার শিক্ষক পোর্টাল অ্যাকাউন্ট বন্ধ আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।", en: "Your teacher portal account is disabled. Please contact the admin." }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.PORTAL_DISABLED },
  );

export const teacherInactiveError = () =>
  new ApiError(
    t({ bn: "আপনার শিক্ষক প্রোফাইল নিষ্ক্রিয় আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।", en: "Your teacher profile is inactive. Please contact the admin." }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.TEACHER_INACTIVE },
  );

const ambiguousPhoneError = () =>
  new BadRequestError(
    t({ bn: "এই নম্বরটি একাধিক শিক্ষকের প্রোফাইলে আছে, অ্যাডমিনের সাথে যোগাযোগ করুন", en: "This number is on more than one teacher profile, please contact the admin" }),
    { code: TEACHER_PORTAL_CODES.PHONE_AMBIGUOUS },
  );

/** Active = is_active 1 and not in trash. */
export const isTeacherActive = (teacher: { isActive: number | null; deletedAt?: Date | null } | null | undefined) =>
  !!teacher && teacher.isActive === 1 && !teacher.deletedAt;

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

const monthBounds = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
};

export class TeacherPortalService {
  constructor(
    private readonly repository: TeacherPortalRepository = teacherPortalRepository,
    private readonly marks: TeacherPortalMarksService = teacherPortalMarksService,
    private readonly classAttendance: TeacherPortalAttendanceService = teacherPortalAttendanceService,
    private readonly duties: TeacherPortalDutyService = teacherPortalDutyService,
    private readonly questionPapers: TeacherPortalQuestionPaperService = teacherPortalQuestionPaperService,
    private readonly onlineClasses: Pick<TeacherPortalOnlineClassService, "today"> = teacherPortalOnlineClassService,
    private readonly messages: Pick<TeacherPortalMessageService, "dashboard"> = teacherPortalMessageService,
  ) {}

  private token(teacherId: number, madrasaId: number, passwordHash: string) {
    const payload: TeacherPortalToken = {
      type: TEACHER_TOKEN_TYPE,
      teacherId,
      madrasaId,
      credentialVersion: teacherCredentialVersion(passwordHash),
    };
    return generateToken({ ...payload }, TEACHER_TOKEN_EXPIRY);
  }

  /* ================= AUTH ================= */

  /**
   * Finds the account for this phone, or lazily provisions it: exactly ONE
   * active teacher with this phone gets an account with the default password
   * (last 4 digits), created before the password check so failed attempts
   * count from the first try. Several active teachers on one phone can never
   * log in until the admin fixes the phones.
   */
  private async resolveAccount(madrasaId: number, phone: string): Promise<TeacherPortalAccountRow | "INACTIVE_ONLY" | null> {
    const existing = await this.repository.findAccountByPhone(madrasaId, phone);
    if (existing) return existing;

    const teachers = (await this.repository.findTeachersByPhone(madrasaId, phone)).filter(
      (row) => normalizeBdMobile(row.phone) === phone,
    );
    const active = teachers.filter((row) => row.isActive === 1);
    if (active.length > 1) throw ambiguousPhoneError();
    if (!active.length) {
      // Only an inactive profile holds this number: say so, but only to
      // someone who knows its default password.
      return teachers.length ? "INACTIVE_ONLY" : null;
    }

    const teacher = active[0];
    // The teacher may already own an account under an older phone (a phone
    // sync that collided) - log in against that one, never a second account.
    const own = await this.repository.findAccountByTeacherId(madrasaId, teacher.id);
    if (own) return own;

    const created = await this.repository.createAccount(
      madrasaId,
      teacher.id,
      phone,
      await hashPassword(defaultTeacherPassword(phone)),
    );
    return created ?? (await this.repository.findAccountByPhone(madrasaId, phone));
  }

  async login(madrasaId: number, rawPhone: string, password: string): Promise<TeacherLoginResult> {
    const phone = normalizeBdMobile(rawPhone);
    if (!phone) throw invalidLogin();

    const account = await this.resolveAccount(madrasaId, phone);
    if (!account) throw invalidLogin();
    if (account === "INACTIVE_ONLY") {
      if (password === defaultTeacherPassword(phone)) throw teacherInactiveError();
      throw invalidLogin();
    }

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) throw lockedError(account.lockedUntil, false);

    if (!(await comparePassword(password, account.passwordHash))) {
      // Once the lock expires, start a fresh allowance of failed attempts.
      const attempts = (account.lockedUntil ? 0 : account.failedLoginAttempts) + 1;
      const lockedUntil = attempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + ACCOUNT_LOCKOUT_DURATION_MS) : null;
      await this.repository.recordFailedLogin(account.id, attempts, lockedUntil);
      if (lockedUntil) throw lockedError(lockedUntil, true);
      throw invalidLogin(MAX_FAILED_LOGIN_ATTEMPTS - attempts);
    }

    // Status checks only after the password matched (no account probing).
    if (!account.isActive) throw portalDisabledError();
    if (!isTeacherActive(account.teacher)) throw teacherInactiveError();

    await this.repository.recordSuccessfulLogin(account.id);
    return {
      token: this.token(account.teacherId, madrasaId, account.passwordHash),
      teacher: {
        id: account.teacher.id,
        name: account.teacher.nameBn,
        phone: account.phone,
        photo: account.teacher.image,
        designation: account.teacher.designation,
        mustChangePassword: account.mustChangePassword,
      },
    };
  }

  async changePassword(actor: TeacherPortalActor, newPassword: string): Promise<{ token: string }> {
    const account = await this.repository.findAccountByTeacherId(actor.madrasaId, actor.teacherId);
    if (!account || !account.isActive) throw new NotFoundError(t({ bn: "পোর্টাল অ্যাকাউন্ট পাওয়া যায়নি", en: "Portal account not found" }));
    if (newPassword === defaultTeacherPassword(account.phone)) {
      throw new BadRequestError(t({ bn: "মোবাইল নম্বরের শেষ ৪ সংখ্যা নতুন পাসওয়ার্ড হিসেবে দেওয়া যাবে না", en: "The last 4 digits of the phone cannot be the new password" }));
    }
    const passwordHash = await hashPassword(newPassword);
    await this.repository.updatePassword(account.id, passwordHash);
    await this.logSafely(actor, "UPDATE", TEACHER_PORTAL_ACTIVITY.PASSWORD_CHANGE, account.teacherId, {});
    return { token: this.token(account.teacherId, actor.madrasaId, passwordHash) };
  }

  /** Portal activity row (userId null; details carry teacherId + teacherName). Never fails the action. */
  async logSafely(actor: TeacherPortalActor, action: string, entity: string, entityId: number | null, details: Record<string, unknown>) {
    try {
      await this.repository.logPortalActivity({
        madrasaId: actor.madrasaId,
        action,
        entity,
        entityId,
        details: { teacherId: actor.teacherId, teacherName: actor.name ?? null, ...details },
      });
    } catch (err) {
      logger.error("Teacher portal activity log failed", { entity, err });
    }
  }

  /* ================= PROFILE ================= */

  async me(actor: TeacherPortalActor) {
    const [profile, assignments, classTeacherOf] = await Promise.all([
      this.repository.findTeacherProfile(actor.madrasaId, actor.teacherId),
      this.repository.findAssignments(actor.madrasaId, actor.teacherId),
      this.classAttendance.classTeacherOf(actor),
    ]);
    if (!profile) throw new NotFoundError(t({ bn: "শিক্ষকের তথ্য পাওয়া যায়নি", en: "Teacher profile not found" }));
    return {
      id: profile.id,
      name: profile.nameBn,
      nameEn: profile.nameEn,
      nameAr: profile.nameAr,
      photo: profile.image,
      designation: profile.designation,
      department: profile.department,
      qualification: profile.qualification,
      phone: profile.phone,
      email: profile.email,
      joiningDate: ymd(profile.joiningDate),
      registrationNo: profile.registrationNo,
      // Per-madrasa serial shown as the teacher's ID (no separate local_no column on teachers).
      localNo: profile.registrationNo,
      divisionName: tenantDivisionName(profile.divisionRef),
      assignments: assignments.map((a) => ({
        classId: a.classId,
        className: tenantClassName(a.class),
        divisionName: tenantDivisionName(a.class.division),
        bookId: a.bookId,
        bookName: a.book.nameBn || a.book.name || null,
      })),
      // ক্লাস শিক্ষক of these classes (marks their daily attendance).
      classTeacherOf: classTeacherOf.map((c) => ({ classId: c.classId, className: c.className, divisionName: c.divisionName })),
    };
  }

  /* ================= ROUTINE ================= */

  async routine(actor: TeacherPortalActor) {
    // Flat rows, ordered by day then time; dayOfWeek is JS numbering (0 = রবিবার).
    const rows = await this.repository.findRoutines(actor.madrasaId, actor.teacherId);
    return rows.map((r) => ({
      id: r.id,
      dayOfWeek: r.dayOfWeek,
      dayName: t({ bn: WEEKDAYS_BN[r.dayOfWeek] ?? "", en: WEEKDAYS_EN[r.dayOfWeek] ?? "" }),
      classId: r.classId,
      className: tenantClassName(r.class),
      bookName: r.subject,
      subject: r.subject,
      startTime: r.startTime,
      endTime: r.endTime,
    }));
  }

  /* ================= ATTENDANCE ================= */

  async attendance(actor: TeacherPortalActor, month?: string) {
    const resolved = month || todayLocal().slice(0, 7);
    const { from, to } = monthBounds(resolved);
    const [summary, rows] = await Promise.all([
      attendanceService.summary(actor.madrasaId, { attendee_type: "TEACHER", attendee_id: String(actor.teacherId), month: resolved }),
      attendanceService.list(actor.madrasaId, { attendee_type: "TEACHER", attendee_id: String(actor.teacherId), from, to }),
    ]);
    const recent = (rows as Array<{ id: number; date: Date; status: string; remarks: string | null; source: string; checkInAt: Date | null; checkOutAt: Date | null }>).map((r) => ({
      id: r.id,
      date: ymd(r.date),
      status: r.status,
      remarks: r.remarks,
      source: r.source,
      inTime: r.checkInAt ? r.checkInAt.toISOString() : null,
      outTime: r.checkOutAt ? r.checkOutAt.toISOString() : null,
    }));
    return { summary, recent };
  }

  /* ================= LEAVE ================= */

  listLeaves(actor: TeacherPortalActor): Promise<LeaveItem[]> {
    return attendanceLeaveService.listForTeacher(actor.madrasaId, actor.teacherId);
  }

  async createLeave(actor: TeacherPortalActor, dto: TeacherCreateLeaveDto): Promise<LeaveItem> {
    const item = await attendanceLeaveService.createForTeacher(actor.madrasaId, actor.teacherId, dto);
    await this.logSafely(actor, "CREATE", TEACHER_PORTAL_ACTIVITY.LEAVE_CREATE, item.id, {
      fromDate: item.from_date,
      toDate: item.to_date,
      leaveType: item.leave_type,
      reason: item.reason,
    });
    return item;
  }

  async cancelLeave(actor: TeacherPortalActor, leaveId: number): Promise<LeaveItem> {
    const item = await attendanceLeaveService.cancelForTeacher(actor.madrasaId, actor.teacherId, leaveId);
    await this.logSafely(actor, "UPDATE", TEACHER_PORTAL_ACTIVITY.LEAVE_CANCEL, item.id, {
      fromDate: item.from_date,
      toDate: item.to_date,
    });
    return item;
  }

  /* ================= PAYSLIPS ================= */

  async payslips(actor: TeacherPortalActor) {
    const rows = await this.repository.findPayslips(actor.madrasaId, actor.teacherId);
    return rows.map((r) => ({
      id: r.id,
      month: r.month,
      basicSalary: Number(r.basicSalary),
      allowances: Number(r.allowances),
      deductions: Number(r.deductions),
      net: Number(r.netAmount),
      netAmount: Number(r.netAmount),
      status: r.status,
      paidAt: r.paidAt,
    }));
  }

  async payslip(actor: TeacherPortalActor, id: number) {
    const r = await this.repository.findPayslip(actor.madrasaId, actor.teacherId, id);
    if (!r) throw new NotFoundError(t({ bn: "বেতন স্লিপ পাওয়া যায়নি", en: "Payslip not found" }));
    return {
      id: r.id,
      month: r.month,
      basicSalary: Number(r.basicSalary),
      allowances: Number(r.allowances),
      deductions: Number(r.deductions),
      net: Number(r.netAmount),
      netAmount: Number(r.netAmount),
      status: r.status,
      paidAt: r.paidAt,
      createdAt: r.createdAt,
      // PayrollRecord stores only totals, so the breakdown is these three lines.
      items: [
        { label: t({ bn: "মূল বেতন", en: "Basic salary" }), amount: Number(r.basicSalary), kind: "earning" },
        { label: t({ bn: "ভাতা", en: "Allowances" }), amount: Number(r.allowances), kind: "earning" },
        { label: t({ bn: "কর্তন", en: "Deductions" }), amount: Number(r.deductions), kind: "deduction" },
      ],
      teacher: {
        name: r.teacher.nameBn,
        nameEn: r.teacher.nameEn,
        registrationNo: r.teacher.registrationNo,
        designation: r.teacher.designation,
        phone: r.teacher.phone,
      },
      institution: { name: r.madrasa?.name ?? null },
    };
  }

  /* ================= NOTICES ================= */

  notices(actor: TeacherPortalActor) {
    return this.repository.findNotices(actor.madrasaId);
  }

  /* ================= DASHBOARD ================= */

  async dashboard(actor: TeacherPortalActor) {
    const today = todayLocal();
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();

    const [routine, attendanceRow, month, tasks, notices, pendingLeaves, classAttendance, canMark, duty, qp, onlineToday, messageStats] = await Promise.allSettled([
      this.routine(actor),
      this.repository.findAttendanceOn(actor.madrasaId, actor.teacherId, dateOnly(today)),
      attendanceService.summary(actor.madrasaId, { attendee_type: "TEACHER", attendee_id: String(actor.teacherId), month: today.slice(0, 7) }),
      this.marks.tasks(actor),
      this.repository.findNotices(actor.madrasaId, TEACHER_DASHBOARD_NOTICES),
      this.repository.countPendingLeaves(actor.madrasaId, actor.teacherId),
      this.classAttendance.todayOverview(actor),
      this.classAttendance.canMark(actor.madrasaId),
      this.duties.overview(actor),
      this.questionPapers.summary(actor),
      this.onlineClasses.today(actor),
      this.messages.dashboard(actor),
    ]);
    const settle = <T>(result: PromiseSettledResult<T>, fallback: T, label: string): T => {
      if (result.status === "fulfilled") return result.value;
      logger.error(`teacher portal dashboard: ${label} failed`, result.reason);
      return fallback;
    };

    const todayPeriods = settle(routine, [], "routine").filter((p) => p.dayOfWeek === weekday);
    const att = settle(attendanceRow, null, "attendance");
    const stats = settle(month, null as Awaited<ReturnType<typeof attendanceService.summary>> | null, "month attendance") as
      | (Record<string, number> & { PRESENT?: number })
      | null;
    const taskList = settle(tasks, [], "marks tasks");
    const count = (status: string) => taskList.filter((task) => task.submissionStatus === status).length;

    return {
      today: {
        date: today,
        weekday,
        weekdayName: t({ bn: WEEKDAYS_BN[weekday], en: WEEKDAYS_EN[weekday] }),
        routine: todayPeriods.map((p, index) => ({
          period: index + 1,
          className: p.className,
          bookName: p.bookName,
          startTime: p.startTime,
          endTime: p.endTime,
        })),
        attendance: att
          ? {
              status: att.status,
              inTime: att.checkInAt ? att.checkInAt.toISOString() : null,
              outTime: att.checkOutAt ? att.checkOutAt.toISOString() : null,
            }
          : null,
      },
      monthAttendance: stats
        ? {
            month: today.slice(0, 7),
            present: stats.PRESENT ?? 0,
            absent: stats.ABSENT ?? 0,
            late: stats.LATE ?? 0,
            leave: stats.LEAVE ?? 0,
            workingDays: stats.working_days ?? 0,
            percentage: stats.percentage ?? 0,
          }
        : { month: today.slice(0, 7), present: 0, absent: 0, late: 0, leave: 0, workingDays: 0, percentage: 0 },
      marksPending: {
        total: taskList.filter((task) => task.editable && task.submissionStatus !== "SUBMITTED" && task.submissionStatus !== "VERIFIED").length,
        notStarted: count("NOT_STARTED"),
        draft: count("DRAFT"),
        submitted: count("SUBMITTED"),
        rejected: count("REJECTED"),
      },
      notices: settle(notices, [], "notices"),
      pendingLeaves: settle(pendingLeaves, 0, "pending leaves"),
      // ক্লাস শিক্ষক: today's attendance of my classes ([] when I am not one).
      classAttendance: settle(classAttendance, [], "class attendance"),
      canMarkAttendance: settle(canMark, false, "class teacher marking policy"),
      // গার্ড ডিউটি: next 3 upcoming duties + how many still need my confirmation.
      ...settle(duty, { nextDuties: [], dutyPendingConfirm: 0 } as Awaited<ReturnType<TeacherPortalDutyService["overview"]>>, "exam duties"),
      // প্রশ্নপত্র জমা
      questionPapers: settle(
        qp,
        { total: 0, notStarted: 0, draft: 0, submitted: 0, approved: 0, returned: 0, overdue: 0, nextDeadline: null } as Awaited<
          ReturnType<TeacherPortalQuestionPaperService["summary"]>
        >,
        "question papers",
      ),
      // অনলাইন ক্লাস: my classes today.
      onlineClassesToday: settle(onlineToday, [] as Awaited<ReturnType<TeacherPortalOnlineClassService["today"]>>, "online classes today"),
      // অভিভাবককে বার্তা
      messages: (() => {
        const stats = settle(messageStats, { sentToday: 0, lastSentAt: null as Date | null }, "messages");
        return { sentToday: stats.sentToday, lastSentAt: stats.lastSentAt ? stats.lastSentAt.toISOString() : null };
      })(),
    };
  }
}

export const teacherPortalService = new TeacherPortalService();
