import { comparePassword, hashPassword } from "../../shared/utils/hash.util";
import { generateToken } from "../../shared/utils/jwt.util";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../shared/errors";
import { logger } from "../../shared/logger/logger";
import { attendanceService } from "../attendance/attendance.service";
import { attendanceLeaveService, LeaveItem } from "../attendance-leave/attendance-leave.service";
import type { GuardianCreateLeaveDto } from "../attendance-leave/attendance-leave.dto";
import { feeService } from "../fee/fee.service";
import { libraryService } from "../library/library.service";
import { onlineClassGuardianService } from "../online-class/online-class-guardian.service";
import { teacherMessageService } from "../teacher-messages/teacher-message.service";
import { promotionRepository } from "../promotion/promotion.repository";
import { routineRepository } from "../routine/routine.repository";
import { resultPanelRepository } from "../ResultPanel/result-panel.repository";
import { MadrasaGradingConfig } from "../ResultPanel/result-grading-config";
import { guardianRepository, GuardianRepository } from "./guardian.repository";
import {
  ACCOUNT_LOCKOUT_DURATION_MS,
  DEFAULT_PASSWORD_SUFFIX_LENGTH,
  GUARDIAN_TOKEN_EXPIRY,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from "./guardian.constants";
import {
  GuardianChildSummary,
  GuardianExamRoutineRow,
  GuardianLoginResult,
  GuardianMarksheetDetail,
  GuardianNoticeRow,
  GuardianResultRow,
} from "./guardian.types";
import { tenantClassName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { t } from "../../shared/i18n";
import { guardianCredentialVersion } from "./guardian-session";

const cleanPhone = (value: string | null | undefined) => String(value || "").trim();

export class GuardianService {
  constructor(private readonly repository: GuardianRepository = guardianRepository) {}

  /* ================= AUTO-PROVISIONING (called from student admission flows) ================= */

  /** Finds-or-creates a Guardian for (madrasaId, guardianPhone) and links
   * the given student to it. Idempotent - safe to call again for the same
   * student (e.g. a sibling admission, or a retried approval). Never throws
   * for a missing phone; it just skips (a student can legitimately have no
   * guardian phone on file). */
  async ensureGuardianForStudent(
    madrasaId: number,
    studentId: number,
    guardianPhone: string | null | undefined,
    fallbackName: string | null | undefined,
  ): Promise<void> {
    const phone = cleanPhone(guardianPhone);
    if (!phone) return;

    try {
      const defaultPassword = phone.slice(-DEFAULT_PASSWORD_SUFFIX_LENGTH);
      const passwordHash = await hashPassword(defaultPassword);

      const { guardian } = await this.repository.upsertGuardian({
        madrasaId,
        phone,
        name: fallbackName || null,
        passwordHash,
      });

      await this.repository.linkStudentIfMissing(guardian.id, studentId);
    } catch (err) {
      // Guardian provisioning must never block/roll back a student
      // admission - log and move on.
      logger.error("ensureGuardianForStudent failed", { madrasaId, studentId, err });
    }
  }

  /* ================= AUTH ================= */

  async resetPasswordForStudent(madrasaId: number, studentId: number, actorId: number) {
    const guardian = await this.repository.findForStudent(madrasaId, studentId);
    if (!guardian) throw new NotFoundError(t({ bn: "এই শিক্ষার্থীর নিবন্ধিত নম্বরে যুক্ত সক্রিয় অভিভাবক অ্যাকাউন্ট পাওয়া যায়নি।", en: "No active guardian account linked to this student's registered phone." }));
    const temporaryPassword = cleanPhone(guardian.phone).slice(-DEFAULT_PASSWORD_SUFFIX_LENGTH);
    await this.repository.resetPassword(guardian.id, madrasaId, await hashPassword(temporaryPassword), actorId, studentId);
    return { phone: guardian.phone, temporaryPassword };
  }

  async login(phone: string, password: string, madrasaId: number): Promise<GuardianLoginResult> {
    const guardian = await this.repository.findActiveByPhone(madrasaId, cleanPhone(phone));
    if (!guardian) {
      throw new BadRequestError(t({ bn: "ইমেইল বা পাসওয়ার্ড সঠিক নয়", en: "Invalid credentials" }));
    }

    if (guardian.lockedUntil && guardian.lockedUntil.getTime() > Date.now()) {
      const minutesLeft = Math.ceil((guardian.lockedUntil.getTime() - Date.now()) / 60000);
      throw new BadRequestError(t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। ${minutesLeft} মিনিট পর আবার চেষ্টা করুন।`, en: `Too many failed attempts. Try again in ${minutesLeft} minute(s).` }), {
        code: "GUARDIAN_LOGIN_LOCKED", lockedUntil: guardian.lockedUntil.toISOString(),
      });
    }

    const validPassword = await comparePassword(password, guardian.passwordHash);
    if (!validPassword) {
      // Once the lock expires, start a fresh allowance of failed attempts.
      const attempts = (guardian.lockedUntil ? 0 : guardian.failedLoginAttempts) + 1;
      const lockedUntil =
        attempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + ACCOUNT_LOCKOUT_DURATION_MS) : null;
      await this.repository.recordFailedLogin(guardian.id, attempts, lockedUntil);

      if (lockedUntil) {
        throw new BadRequestError(
          t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। অ্যাকাউন্টটি ${ACCOUNT_LOCKOUT_DURATION_MS / 60000} মিনিটের জন্য লক করা হয়েছে।`, en: `Too many failed attempts. Account locked for ${ACCOUNT_LOCKOUT_DURATION_MS / 60000} minutes.` }),
          { code: "GUARDIAN_LOGIN_LOCKED", lockedUntil: lockedUntil.toISOString() },
        );
      }
      throw new BadRequestError(t({ bn: "ইমেইল বা পাসওয়ার্ড সঠিক নয়", en: "Invalid credentials" }), {
        code: "GUARDIAN_LOGIN_INVALID",
        remainingAttempts: MAX_FAILED_LOGIN_ATTEMPTS - attempts,
      });
    }

    await this.repository.recordSuccessfulLogin(guardian.id);

    const token = generateToken(
      { type: "guardian", guardianId: guardian.id, madrasaId: guardian.madrasaId, credentialVersion: guardianCredentialVersion(guardian.passwordHash) },
      GUARDIAN_TOKEN_EXPIRY,
    );

    return {
      token,
      guardian: {
        id: guardian.id,
        name: guardian.name,
        phone: guardian.phone,
        mustChangePassword: guardian.mustChangePassword,
      },
    };
  }

  async changePassword(guardianId: number, madrasaId: number, newPassword: string): Promise<string> {
    const guardian = await this.repository.findByIdForTenant(guardianId, madrasaId);
    if (!guardian) throw new NotFoundError(t({ bn: "অভিভাবক অ্যাকাউন্ট পাওয়া যায়নি", en: "Guardian account not found" }));

    const passwordHash = await hashPassword(newPassword);
    await this.repository.updatePassword(guardian.id, passwordHash);
    return generateToken({ type: "guardian", guardianId, madrasaId, credentialVersion: guardianCredentialVersion(passwordHash) }, GUARDIAN_TOKEN_EXPIRY);
  }

  /* ================= OWNERSHIP ================= */

  private async assertOwnsStudent(guardianId: number, studentId: number): Promise<void> {
    const link = await this.repository.findOwnership(guardianId, studentId);
    if (!link) throw new ForbiddenError(t({ bn: "এই শিক্ষার্থীর তথ্য দেখার অনুমতি আপনার নেই", en: "You do not have access to this student's records" }));
  }

  /* ================= DATA ================= */

  async getChildPersonalProfile(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    const student = await this.repository.findPersonalProfile(madrasaId, studentId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থীর তথ্য পাওয়া যায়নি।", en: "Student profile not found." }));
    const { classRef, divisionRef, previousClass, sessionRef, ...profile } = student;
    return {
      ...profile,
      className: tenantClassName(classRef),
      divisionName: tenantDivisionName(divisionRef),
      previousDivisionName: tenantDivisionName(previousClass?.division),
      previousClassName: tenantClassName(previousClass),
      sessionName: sessionRef?.name || student.academicYear,
    };
  }

  async listMyChildren(guardianId: number, madrasaId: number): Promise<GuardianChildSummary[]> {
    const rows = await this.repository.findChildrenForGuardian(guardianId, madrasaId);
    // অভিভাবককে বার্তা: unread teacher messages per child (never fails the list).
    const unread = await teacherMessageService
      .unreadByStudent(madrasaId, rows.map(({ student }) => student.id))
      .catch((err) => {
        logger.error("Guardian unread message count failed", err);
        return new Map<number, number>();
      });
    return rows.map(({ student }) => ({
      unreadMessages: unread.get(student.id) ?? 0,
      id: student.id,
      nameBn: student.nameBn,
      roll: student.roll,
      registrationNo: student.registrationNo,
      className: tenantClassName(student.classRef),
      image: student.image,
      isActive: student.isActive,
      admissionStatus: student.admissionStatus,
    }));
  }

  async getChildAttendance(guardianId: number, madrasaId: number, studentId: number, month?: string) {
    await this.assertOwnsStudent(guardianId, studentId);

    const summary = await attendanceService.summary(madrasaId, {
      attendee_id: String(studentId),
      attendee_type: "STUDENT",
      month,
    });

    const recent = await attendanceService.list(madrasaId, {
      attendee_type: "STUDENT",
      attendee_id: String(studentId),
    });

    return { summary, recent };
  }

  async getChildResults(guardianId: number, madrasaId: number, studentId: number): Promise<GuardianResultRow[]> {
    await this.assertOwnsStudent(guardianId, studentId);

    const rows = await this.repository.findPublishedResultsForStudent(madrasaId, studentId);
    return rows.map((row) => ({
      resultMasterId: row.resultMasterId,
      examName: row.resultMaster.exam.name,
      className: tenantClassName(row.resultMaster.class) || "",
      total: row.total,
      average: row.average,
      generalGrade: row.generalGrade,
      madrasaGrade: row.madrasaGrade,
      rankNo: row.rankNo,
      roll: row.roll,
    }));
  }

  /** Full subject-wise marksheet for one PUBLISHED result of the guardian's
   * own child - reuses the same PUBLISHED-only lookup as getChildResults, so
   * a guardian can never view (or print) a DRAFT marksheet by guessing a
   * resultMasterId that belongs to their child. */
  async getChildResultDetail(
    guardianId: number,
    madrasaId: number,
    studentId: number,
    resultMasterId: number,
  ): Promise<GuardianMarksheetDetail> {
    await this.assertOwnsStudent(guardianId, studentId);

    const detail = await this.repository.findResultSummaryDetail(madrasaId, studentId, resultMasterId);
    if (!detail) throw new NotFoundError(t({ bn: "প্রকাশিত ফলাফল পাওয়া যায়নি", en: "Published result not found" }));

    const [marks, subjects, failMark] = await Promise.all([
      this.repository.findMarksForResult(resultMasterId, studentId),
      resultPanelRepository.findActiveSubjectsForClass(madrasaId, detail.resultMaster.classId),
      new MadrasaGradingConfig(resultPanelRepository, madrasaId).failMarkForClass(detail.resultMaster.classId),
    ]);

    const fullMarksByBookId = new Map(subjects.filter((s) => s.book).map((s) => [s.book!.id, s.fullMark]));
    const passMarksByBookId = new Map(subjects.filter((s) => s.book).map((s) => [s.book!.id, s.passMark ?? failMark]));

    return {
      examName: detail.resultMaster.exam.name,
      examYear: detail.resultMaster.exam.year,
      className: tenantClassName(detail.resultMaster.class) || "",
      studentName: detail.student.nameBn,
      roll: detail.roll ?? detail.student.roll,
      registrationNo: detail.student.registrationNo,
      fatherName: detail.student.fatherName,
      dob: detail.student.dob,
      total: detail.total,
      average: detail.average,
      generalGrade: detail.generalGrade,
      madrasaGrade: detail.madrasaGrade,
      status: detail.status,
      rankNo: detail.rankNo,
      subjects: marks.map((m) => ({
        bookId: m.bookId,
        subjectName: m.book.nameBn || m.book.name || `বিষয় ${m.bookId}`,
        mark: m.isAbsent ? null : Number(m.mark),
        isAbsent: m.isAbsent,
        fullMarks: fullMarksByBookId.get(m.bookId) ?? null,
        passMark: passMarksByBookId.get(m.bookId) ?? failMark,
      })),
    };
  }

  /** Exam-day schedule for the guardian's own child's current class - reuses
   * RoutineRepository.findExamRoutines (the same query the admin Routine
   * module lists from), restricted to active routines for that class. */
  async getChildExamRoutine(
    guardianId: number,
    madrasaId: number,
    studentId: number,
  ): Promise<GuardianExamRoutineRow[]> {
    await this.assertOwnsStudent(guardianId, studentId);

    const classId = await this.repository.findStudentClassId(madrasaId, studentId);
    if (!classId) return [];

    const rows = await routineRepository.findExamRoutines(madrasaId, undefined, classId, true);
    return rows.map((row) => ({
      id: row.id,
      examName: row.exam.name,
      examYear: row.exam.year,
      className: row.class?.nameBn || row.class?.name || "",
      subject: row.subject,
      examDate: row.examDate,
      startTime: row.startTime,
      endTime: row.endTime,
      roomNo: row.roomNo,
    }));
  }

  async getChildFees(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return feeService.getStudentStatement(madrasaId, studentId);
  }

  async getChildLibrary(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return libraryService.listBorrowRecords(madrasaId, { student_id: String(studentId) });
  }

  async getChildPromotion(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return promotionRepository.getHistoryForStudent(studentId, madrasaId);
  }

  /* ================= ONLINE CLASS ================= */

  async getChildOnlineClasses(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return onlineClassGuardianService.list(madrasaId, studentId);
  }

  /** Reveals the meeting link only inside the join window; records AUTO attendance. */
  async joinChildOnlineClass(guardianId: number, madrasaId: number, studentId: number, onlineClassId: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return onlineClassGuardianService.join(madrasaId, studentId, onlineClassId);
  }

  async getChildOnlineRecordings(guardianId: number, madrasaId: number, studentId: number, page: number, limit: number) {
    await this.assertOwnsStudent(guardianId, studentId);
    return onlineClassGuardianService.recordings(madrasaId, studentId, page, limit);
  }

  /** Combined read-only 360 view for the guardian's own child. Reuses each
   * per-section method above rather than re-implementing their queries -
   * every one of them re-checks ownership on its own (a cheap unique-index
   * lookup), so this stays safe on its own even if a section's internals
   * change later. Promise.allSettled means one section failing (e.g. the
   * fee module having a hiccup) never blocks the rest of the profile. */
  async getChildProfile360(guardianId: number, madrasaId: number, studentId: number) {
    await this.assertOwnsStudent(guardianId, studentId);

    const [attendance, results, fees, library, promotion] = await Promise.allSettled([
      this.getChildAttendance(guardianId, madrasaId, studentId),
      this.getChildResults(guardianId, madrasaId, studentId),
      this.getChildFees(guardianId, madrasaId, studentId),
      this.getChildLibrary(guardianId, madrasaId, studentId),
      this.getChildPromotion(guardianId, madrasaId, studentId),
    ]);

    const settle = <T>(result: PromiseSettledResult<T>, fallback: T, label: string): T => {
      if (result.status === "fulfilled") return result.value;
      logger.error(`guardian getChildProfile360: ${label} failed`, result.reason);
      return fallback;
    };

    return {
      attendance: settle(attendance, null as any, "attendance"),
      results: settle(results, [] as GuardianResultRow[], "results"),
      fees: settle(
        fees,
        { invoices: [], summary: { totalBilled: 0, totalPaid: 0, totalWaived: 0, totalDue: 0 } } as any,
        "fees",
      ),
      library: settle(library, [] as any[], "library"),
      promotion: settle(promotion, [] as any[], "promotion"),
    };
  }

  async getNotices(guardianId: number, madrasaId: number): Promise<GuardianNoticeRow[]> {
    // Notices aren't per-child, but still require a valid, logged-in
    // guardian - guardianId kept in the signature for consistency/future
    // per-class notice targeting.
    void guardianId;
    return this.repository.findNotices(madrasaId);
  }

  /* ================= অভিভাবককে বার্তা (teacher messages inbox) ================= */

  /** Own children only (GuardianStudent ownership); one child when studentId is given. */
  private async messageStudentIds(guardianId: number, madrasaId: number, studentId?: number): Promise<number[]> {
    if (studentId) {
      await this.assertOwnsStudent(guardianId, studentId);
      return [studentId];
    }
    return this.ownStudentIds(guardianId, madrasaId);
  }

  async listMessages(guardianId: number, madrasaId: number, opts: { studentId?: number; page?: number; limit?: number } = {}) {
    const ids = await this.messageStudentIds(guardianId, madrasaId, opts.studentId);
    return teacherMessageService.inbox(madrasaId, ids, { page: opts.page, limit: opts.limit });
  }

  /** Marks the message read for every one of my children it reached. */
  async markMessageRead(guardianId: number, madrasaId: number, messageId: number) {
    return teacherMessageService.markRead(madrasaId, await this.ownStudentIds(guardianId, madrasaId), messageId);
  }

  async unreadMessageCount(guardianId: number, madrasaId: number): Promise<number> {
    return teacherMessageService.unreadMessageCount(madrasaId, await this.ownStudentIds(guardianId, madrasaId));
  }

  /* ================= LEAVE (attendance/ATTENDANCE_V3_API.md section 2) ================= */

  private async ownStudentIds(guardianId: number, madrasaId: number): Promise<number[]> {
    const rows = await this.repository.findChildrenForGuardian(guardianId, madrasaId);
    return rows.map(({ student }) => student.id);
  }

  /** Leave requests of the guardian's own children (optionally one child). */
  async listLeaves(guardianId: number, madrasaId: number, studentId?: number): Promise<LeaveItem[]> {
    if (studentId) {
      await this.assertOwnsStudent(guardianId, studentId);
      return attendanceLeaveService.listForStudents(madrasaId, [studentId]);
    }
    return attendanceLeaveService.listForStudents(madrasaId, await this.ownStudentIds(guardianId, madrasaId));
  }

  async createLeave(guardianId: number, madrasaId: number, dto: GuardianCreateLeaveDto): Promise<LeaveItem> {
    await this.assertOwnsStudent(guardianId, dto.student_id);
    return attendanceLeaveService.createForGuardian(madrasaId, guardianId, dto);
  }

  async cancelLeave(guardianId: number, madrasaId: number, leaveId: number): Promise<LeaveItem> {
    return attendanceLeaveService.cancelForGuardian(
      madrasaId,
      guardianId,
      await this.ownStudentIds(guardianId, madrasaId),
      leaveId,
    );
  }
}

export const guardianService = new GuardianService();
