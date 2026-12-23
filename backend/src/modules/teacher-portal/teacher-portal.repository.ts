import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { logActivity } from "../../shared/utils/activity.util";
import { tenantClassNameSelect, tenantDivisionNameSelect } from "../../shared/utils/tenant-name.util";
import { findCurrentSessionForDivision } from "../../shared/session/session-scope";
import { TEACHER_NOTICES_LIMIT } from "./teacher-portal.constants";

/** Teacher columns the portal needs on every account read. */
const teacherSelect = {
  id: true,
  madrasaId: true,
  nameBn: true,
  nameEn: true,
  phone: true,
  image: true,
  designation: true,
  isActive: true,
  deletedAt: true,
} as const;

const accountInclude = { teacher: { select: teacherSelect } } as const;

export type TeacherPortalAccountRow = Prisma.TeacherPortalAccountGetPayload<{ include: typeof accountInclude }>;
export type PhoneTeacherRow = { id: number; nameBn: string; phone: string | null; isActive: number | null };

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

export class TeacherPortalRepository {
  /* ================= accounts ================= */

  findAccountByPhone(madrasaId: number, phone: string): Promise<TeacherPortalAccountRow | null> {
    return prisma.teacherPortalAccount.findFirst({ where: { madrasaId, phone }, include: accountInclude });
  }

  findAccountByTeacherId(madrasaId: number, teacherId: number): Promise<TeacherPortalAccountRow | null> {
    return prisma.teacherPortalAccount.findFirst({ where: { madrasaId, teacherId }, include: accountInclude });
  }

  /** Non-deleted teachers whose stored phone ends with the same 10 digits;
   * the service re-checks the normalised value (stored phones are digits
   * only, but may carry an 880 prefix). */
  findTeachersByPhone(madrasaId: number, phone: string): Promise<PhoneTeacherRow[]> {
    return prisma.teacher.findMany({
      where: { madrasaId, deletedAt: null, phone: { endsWith: phone.slice(-10) } },
      select: { id: true, nameBn: true, phone: true, isActive: true },
      orderBy: { id: "asc" },
    });
  }

  /** Lazy provisioning. Returns null when a concurrent request (or a phone
   * collision) already created a row - the caller re-reads instead. */
  async createAccount(madrasaId: number, teacherId: number, phone: string, passwordHash: string) {
    try {
      return await prisma.teacherPortalAccount.create({
        data: { madrasaId, teacherId, phone, passwordHash, mustChangePassword: true },
        include: accountInclude,
      });
    } catch (err) {
      if (isUniqueViolation(err)) return null;
      throw err;
    }
  }

  recordFailedLogin(accountId: number, attempts: number, lockedUntil: Date | null) {
    return prisma.teacherPortalAccount.update({
      where: { id: accountId },
      data: { failedLoginAttempts: attempts, lockedUntil },
    });
  }

  recordSuccessfulLogin(accountId: number) {
    return prisma.teacherPortalAccount.update({
      where: { id: accountId },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
  }

  updatePassword(accountId: number, passwordHash: string) {
    return prisma.teacherPortalAccount.update({
      where: { id: accountId },
      data: { passwordHash, mustChangePassword: false },
    });
  }

  /* ================= admin controls (teacher module) ================= */

  findTeacherForAdmin(madrasaId: number, teacherId: number) {
    return prisma.teacher.findFirst({
      where: { id: teacherId, madrasaId, deletedAt: null },
      select: { id: true, nameBn: true, phone: true, isActive: true, portalAccount: true },
    });
  }

  /** Reset = (re)create the account with the default password, clear the
   * lock, force a password change, and write the activity row - one
   * transaction. A phone already used by another teacher's account is a
   * unique violation (the caller turns it into a conflict). */
  async resetPassword(params: {
    madrasaId: number;
    teacherId: number;
    teacherName: string;
    phone: string;
    passwordHash: string;
    actorId: number;
    entity: string;
  }) {
    const { madrasaId, teacherId, phone, passwordHash, actorId } = params;
    const data = {
      phone,
      passwordHash,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      passwordResetAt: new Date(),
      passwordResetById: actorId,
    };
    return prisma.$transaction(async (tx) => {
      const account = await tx.teacherPortalAccount.upsert({
        where: { teacherId },
        update: data,
        create: { madrasaId, teacherId, ...data },
      });
      await tx.activityLog.create({
        data: {
          madrasaId,
          userId: actorId,
          action: "UPDATE",
          entity: params.entity,
          entityId: teacherId,
          details: JSON.stringify({ teacherId, teacherName: params.teacherName, loginPhone: phone, resetConfirmed: true }),
        },
      });
      return account;
    });
  }

  setActive(accountId: number, isActive: boolean) {
    return prisma.teacherPortalAccount.update({ where: { id: accountId }, data: { isActive } });
  }

  /** Keeps the login phone in step with teachers.phone. Never throws for a
   * collision - the teacher update itself must still succeed. */
  async syncPhone(madrasaId: number, teacherId: number, phone: string): Promise<"updated" | "unchanged" | "collision" | "none"> {
    const account = await prisma.teacherPortalAccount.findFirst({ where: { madrasaId, teacherId }, select: { id: true, phone: true } });
    if (!account) return "none";
    if (account.phone === phone) return "unchanged";
    try {
      await prisma.teacherPortalAccount.update({ where: { id: account.id }, data: { phone } });
      return "updated";
    } catch (err) {
      if (isUniqueViolation(err)) return "collision";
      throw err;
    }
  }

  /* ================= profile / data ================= */

  findTeacherProfile(madrasaId: number, teacherId: number) {
    return prisma.teacher.findFirst({
      where: { id: teacherId, madrasaId, deletedAt: null },
      select: {
        id: true,
        registrationNo: true,
        nameBn: true,
        nameEn: true,
        nameAr: true,
        phone: true,
        email: true,
        image: true,
        designation: true,
        department: true,
        qualification: true,
        joiningDate: true,
        divisionRef: { select: tenantDivisionNameSelect(madrasaId) },
      },
    });
  }

  findAssignments(madrasaId: number, teacherId: number) {
    return prisma.teacherAssignment.findMany({
      where: { madrasaId, teacherId },
      select: {
        classId: true,
        bookId: true,
        class: {
          select: {
            ...tenantClassNameSelect(madrasaId),
            divisionId: true,
            division: { select: tenantDivisionNameSelect(madrasaId) },
          },
        },
        book: { select: { id: true, nameBn: true, name: true } },
      },
      orderBy: [{ classId: "asc" }, { bookId: "asc" }],
    });
  }

  findAssignment(madrasaId: number, teacherId: number, classId: number, bookId: number) {
    return prisma.teacherAssignment.findFirst({
      where: { madrasaId, teacherId, classId, bookId },
      select: { id: true },
    });
  }

  findRoutines(madrasaId: number, teacherId: number) {
    return prisma.classRoutine.findMany({
      where: { madrasaId, teacherId, isActive: true },
      select: {
        id: true,
        classId: true,
        dayOfWeek: true,
        subject: true,
        startTime: true,
        endTime: true,
        class: { select: tenantClassNameSelect(madrasaId) },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }, { id: "asc" }],
    });
  }

  findAttendanceOn(madrasaId: number, teacherId: number, date: Date) {
    return prisma.attendance.findFirst({
      where: { madrasaId, attendeeType: "TEACHER", attendeeId: teacherId, date },
      select: { status: true, checkInAt: true, checkOutAt: true, remarks: true },
    });
  }

  countPendingLeaves(madrasaId: number, teacherId: number) {
    return prisma.leaveRequest.count({
      where: { madrasaId, attendeeType: "TEACHER", attendeeId: teacherId, status: "PENDING" },
    });
  }

  findPayslips(madrasaId: number, teacherId: number) {
    return prisma.payrollRecord.findMany({
      where: { madrasaId, teacherId },
      orderBy: [{ month: "desc" }, { id: "desc" }],
    });
  }

  findPayslip(madrasaId: number, teacherId: number, id: number) {
    return prisma.payrollRecord.findFirst({
      where: { id, madrasaId, teacherId },
      include: {
        teacher: { select: { nameBn: true, nameEn: true, registrationNo: true, designation: true, phone: true } },
        madrasa: { select: { name: true } },
      },
    });
  }

  findNotices(madrasaId: number, take = TEACHER_NOTICES_LIMIT) {
    return prisma.websiteNotice.findMany({
      where: { madrasaId, isPublished: 1 },
      orderBy: { publishedAt: "desc" },
      take,
      select: { id: true, title: true, content: true, publishedAt: true },
    });
  }

  /* ================= marks ================= */

  findCurrentSession(madrasaId: number, divisionId: number | null) {
    return findCurrentSessionForDivision(prisma, madrasaId, divisionId);
  }

  /** Live exams a class of `divisionId` sits: সকল বিভাগ exams or ones that
   * list this বিভাগ (ExamDivision scope), of the given শিক্ষাবর্ষ when known. */
  findExamsForDivision(madrasaId: number, divisionId: number | null, year: string | null) {
    return prisma.exam.findMany({
      where: {
        madrasaId,
        deletedAt: null,
        isActive: true,
        ...(year ? { year } : {}),
        OR: [{ divisions: { none: {} } }, ...(divisionId ? [{ divisions: { some: { divisionId } } }] : [])],
      },
      select: { id: true, name: true, year: true, startDate: true, endDate: true, questionPaperDeadline: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findExam(madrasaId: number, examId: number) {
    return prisma.exam.findFirst({
      where: { id: examId, madrasaId, deletedAt: null },
      select: { id: true, name: true, year: true, isActive: true, questionPaperDeadline: true },
    });
  }

  findClass(madrasaId: number, classId: number) {
    return prisma.class.findUnique({
      where: { id: classId },
      select: {
        id: true,
        ...tenantClassNameSelect(madrasaId),
        divisionId: true,
        division: { select: tenantDivisionNameSelect(madrasaId) },
      },
    });
  }

  findResultMasters(madrasaId: number, examIds: number[], classIds: number[]) {
    if (!examIds.length || !classIds.length) return Promise.resolve([]);
    return prisma.resultMaster.findMany({
      where: { madrasaId, deletedAt: null, examId: { in: examIds }, classId: { in: classIds } },
      select: { id: true, examId: true, classId: true, status: true },
      orderBy: { id: "desc" },
    });
  }

  findSubmissions(resultMasterIds: number[]) {
    if (!resultMasterIds.length) return Promise.resolve([]);
    return prisma.markSubmission.findMany({
      where: { resultMasterId: { in: resultMasterIds } },
      select: { resultMasterId: true, bookId: true, status: true, comment: true, submittedAt: true },
    });
  }

  async countMarksByBook(resultMasterIds: number[]) {
    if (!resultMasterIds.length) return [];
    const rows = await prisma.mark.groupBy({
      by: ["resultMasterId", "bookId"],
      where: { resultMasterId: { in: resultMasterIds } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ resultMasterId: r.resultMasterId, bookId: r.bookId, count: r._count._all }));
  }

  findStudentCards(madrasaId: number, studentIds: number[]) {
    if (!studentIds.length) return Promise.resolve([]);
    return prisma.student.findMany({
      where: { madrasaId, id: { in: studentIds } },
      select: { id: true, nameBn: true, roll: true, registrationNo: true, image: true },
    });
  }

  /** Existing marks of one book (keeps admin-only flags/notes intact on a portal save). */
  findBookMarks(resultMasterId: number, bookId: number) {
    return prisma.mark.findMany({
      where: { resultMasterId, bookId },
      select: { studentId: true, isWithheld: true, note: true },
    });
  }

  /* ================= ক্লাস শিক্ষক / হাজিরা ================= */

  /** Active classes this teacher is ক্লাস শিক্ষক of (unsorted). */
  findClassTeacherClasses(madrasaId: number, teacherId: number, classId?: number) {
    return prisma.madrasaClass.findMany({
      where: { madrasaId, classTeacherId: teacherId, isActive: 1, deletedAt: null, ...(classId ? { classId } : {}) },
      select: {
        classId: true,
        sortOrder: true,
        nameBn: true,
        class: {
          select: { nameBn: true, name: true, divisionId: true, division: { select: tenantDivisionNameSelect(madrasaId) } },
        },
      },
    });
  }

  /** madrasa_divisions.sort_order by division id. */
  async divisionSerials(madrasaId: number): Promise<Map<number, number>> {
    const rows = await prisma.madrasaDivision.findMany({
      where: { madrasaId, deletedAt: null },
      select: { divisionId: true, sortOrder: true },
    });
    return new Map(rows.map((r) => [r.divisionId, r.sortOrder]));
  }

  /** Active, approved students of a class (of the given session when known) -
   * the list the admin manual-attendance page shows for that class. */
  findClassRoster(madrasaId: number, classId: number, sessionId: number | null) {
    return prisma.student.findMany({
      where: {
        madrasaId,
        classId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...(sessionId ? { sessionId } : {}),
      },
      select: { id: true, roll: true, registrationNo: true, nameBn: true, image: true },
      orderBy: [{ roll: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    });
  }

  findStudentAttendanceOn(madrasaId: number, studentIds: number[], date: Date) {
    if (!studentIds.length) return Promise.resolve([]);
    return prisma.attendance.findMany({
      where: { madrasaId, attendeeType: "STUDENT", attendeeId: { in: studentIds }, date },
      select: { attendeeId: true, status: true, remarks: true, source: true, markedById: true, markedByTeacherId: true },
    });
  }

  async userNames(userIds: number[]): Promise<Map<number, string>> {
    if (!userIds.length) return new Map();
    const rows = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async teacherNames(madrasaId: number, teacherIds: number[]): Promise<Map<number, string>> {
    if (!teacherIds.length) return new Map();
    const rows = await prisma.teacher.findMany({ where: { madrasaId, id: { in: teacherIds } }, select: { id: true, nameBn: true } });
    return new Map(rows.map((r) => [r.id, r.nameBn]));
  }

  /* ================= "my classes" (online class + messages) ================= */

  /** Active class links of this madrasa for the given classes (unsorted). */
  findClassLinks(madrasaId: number, classIds: number[]) {
    if (!classIds.length) return Promise.resolve([]);
    return prisma.madrasaClass.findMany({
      where: { madrasaId, classId: { in: classIds }, isActive: 1, deletedAt: null },
      select: {
        classId: true,
        sortOrder: true,
        nameBn: true,
        class: {
          select: { nameBn: true, name: true, divisionId: true, division: { select: tenantDivisionNameSelect(madrasaId) } },
        },
      },
    });
  }

  /** Active books (this madrasa's links) of the given classes, in book serial order. */
  findClassBooks(madrasaId: number, classIds: number[]) {
    if (!classIds.length) return Promise.resolve([]);
    return prisma.madrasaBook.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null, book: { classId: { in: classIds } } },
      select: { bookId: true, book: { select: { classId: true, nameBn: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  /* ================= activity ================= */

  /** Portal rows: userId null, details JSON with teacherId + teacherName. */
  logPortalActivity(args: { madrasaId: number; action: string; entity: string; entityId?: number | null; details: Record<string, unknown> }) {
    return logActivity({
      madrasa_id: args.madrasaId,
      user_id: null,
      action: args.action,
      entity: args.entity,
      entity_id: args.entityId ?? null,
      details: JSON.stringify(args.details),
    });
  }
}

export const teacherPortalRepository = new TeacherPortalRepository();
