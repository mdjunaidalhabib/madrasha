import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { tenantClassName, tenantClassNameSelect } from "../../shared/utils/tenant-name.util";
import { REMINDER_MINUTES_SETTING_NAME } from "./online-class.constants";

/** Relations every OnlineClassDTO needs - one query, no N+1. */
export const onlineClassInclude = (madrasaId: number) =>
  Prisma.validator<Prisma.OnlineClassInclude>()({
    class: { select: tenantClassNameSelect(madrasaId) },
    book: { select: { nameBn: true, name: true } },
    teacher: { select: { nameBn: true } },
    _count: { select: { materials: true } },
  });

export type OnlineClassRow = Prisma.OnlineClassGetPayload<{ include: ReturnType<typeof onlineClassInclude> }>;

const materialSelect = Prisma.validator<Prisma.OnlineClassMaterialSelect>()({
  id: true,
  onlineClassId: true,
  kind: true,
  title: true,
  url: true,
  body: true,
  fileSize: true,
  createdAt: true,
});
export type MaterialRow = Prisma.OnlineClassMaterialGetPayload<{ select: typeof materialSelect }>;

/** Enrolled = active (1), approved, not in trash. */
const enrolledStudentWhere = (madrasaId: number): Prisma.StudentWhereInput => ({
  madrasaId,
  isActive: 1,
  deletedAt: null,
  admissionStatus: "APPROVED",
});

const rosterStudentSelect = Prisma.validator<Prisma.StudentSelect>()({
  id: true,
  nameBn: true,
  roll: true,
  registrationNo: true,
  image: true,
  guardianPhone: true,
});
export type RosterStudent = Prisma.StudentGetPayload<{ select: typeof rosterStudentSelect }>;

export class OnlineClassRepository {
  /* ================= lookups for validation ================= */

  findClassLink(madrasaId: number, classId: number) {
    return prisma.madrasaClass.findFirst({
      where: { madrasaId, classId, deletedAt: null },
      select: { classId: true, nameBn: true, class: { select: { divisionId: true, nameBn: true, name: true } } },
    });
  }

  findBookLink(madrasaId: number, bookId: number) {
    return prisma.madrasaBook.findFirst({
      where: { madrasaId, bookId, deletedAt: null },
      select: { bookId: true, book: { select: { classId: true } } },
    });
  }

  findTeacher(madrasaId: number, teacherId: number) {
    return prisma.teacher.findFirst({ where: { id: teacherId, madrasaId, deletedAt: null }, select: { id: true } });
  }

  /** Division's own current session, else the shared (division-less) current one. */
  async findCurrentSessionId(madrasaId: number, divisionId: number | null): Promise<number | null> {
    if (divisionId != null) {
      const own = await prisma.session.findFirst({ where: { madrasaId, divisionId, isActive: true }, select: { id: true } });
      if (own) return own.id;
    }
    const shared = await prisma.session.findFirst({ where: { madrasaId, divisionId: null, isActive: true }, select: { id: true } });
    return shared?.id ?? null;
  }

  async findActiveSessionIds(madrasaId: number): Promise<number[]> {
    const rows = await prisma.session.findMany({ where: { madrasaId, isActive: true }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  /**
   * Users and teachers have no FK between them; a login is "the teacher's"
   * when its email (case-insensitive) or mobile matches a live teacher row of
   * the same madrasa.
   */
  async findTeacherIdForUser(madrasaId: number, userId: number): Promise<number | null> {
    const user = await prisma.user.findFirst({ where: { id: userId, madrasaId }, select: { email: true, mobile: true } });
    if (!user) return null;
    const or: Prisma.TeacherWhereInput[] = [];
    if (user.email?.trim()) or.push({ email: { equals: user.email.trim(), mode: "insensitive" } });
    if (user.mobile?.trim()) or.push({ phone: user.mobile.trim() });
    if (!or.length) return null;
    const teacher = await prisma.teacher.findFirst({
      where: { madrasaId, deletedAt: null, OR: or },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    return teacher?.id ?? null;
  }

  /* ================= form options ================= */

  async findFormOptions(madrasaId: number) {
    const [classLinks, bookLinks, teachers] = await Promise.all([
      prisma.madrasaClass.findMany({
        where: { madrasaId, isActive: 1, deletedAt: null },
        select: { classId: true, nameBn: true, class: { select: { nameBn: true, name: true } } },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      }),
      prisma.madrasaBook.findMany({
        where: { madrasaId, isActive: 1, deletedAt: null },
        select: { bookId: true, book: { select: { classId: true, nameBn: true, name: true } } },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      }),
      prisma.teacher.findMany({
        where: { madrasaId, deletedAt: null, isActive: 1 },
        select: { id: true, nameBn: true },
        orderBy: [{ registrationNo: "asc" }, { id: "asc" }],
      }),
    ]);
    return { classLinks, bookLinks, teachers };
  }

  /** Tenant display names (rename override first) - includes inactive classes. */
  async findClassNames(madrasaId: number, classIds: number[]): Promise<Map<number, string>> {
    if (!classIds.length) return new Map();
    const rows = await prisma.class.findMany({ where: { id: { in: classIds } }, select: { id: true, ...tenantClassNameSelect(madrasaId) } });
    return new Map(rows.map((r) => [r.id, tenantClassName(r) || ""]));
  }

  /** Includes teachers that are inactive or in trash (historic report rows). */
  async findTeacherNames(madrasaId: number, teacherIds: number[]): Promise<Map<number, string>> {
    if (!teacherIds.length) return new Map();
    const rows = await prisma.teacher.findMany({ where: { madrasaId, id: { in: teacherIds } }, select: { id: true, nameBn: true } });
    return new Map(rows.map((r) => [r.id, r.nameBn]));
  }

  /* ================= online classes ================= */

  findById(madrasaId: number, id: number) {
    return prisma.onlineClass.findFirst({ where: { id, madrasaId, deletedAt: null }, include: onlineClassInclude(madrasaId) });
  }

  findMany(madrasaId: number, where: Prisma.OnlineClassWhereInput, orderBy: Prisma.OnlineClassOrderByWithRelationInput[], skip?: number, take?: number) {
    return prisma.onlineClass.findMany({ where, orderBy, skip, take, include: onlineClassInclude(madrasaId) });
  }

  count(where: Prisma.OnlineClassWhereInput) {
    return prisma.onlineClass.count({ where });
  }

  /** Lightweight rows for stats/report aggregation. */
  findSlim(where: Prisma.OnlineClassWhereInput) {
    return prisma.onlineClass.findMany({
      where,
      select: { id: true, classId: true, sectionId: true, sessionId: true, teacherId: true, status: true, startsAt: true, endsAt: true },
    });
  }

  /** Non-cancelled classes overlapping [from, to) that share the teacher or the class. */
  findPotentialConflicts(madrasaId: number, from: Date, to: Date, classId: number, teacherId: number | null) {
    return prisma.onlineClass.findMany({
      where: {
        madrasaId,
        deletedAt: null,
        status: "SCHEDULED",
        startsAt: { lt: to },
        endsAt: { gt: from },
        OR: [{ classId }, ...(teacherId != null ? [{ teacherId }] : [])],
      },
      select: {
        id: true,
        classId: true,
        sectionId: true,
        teacherId: true,
        startsAt: true,
        endsAt: true,
        status: true,
        title: true,
        class: { select: tenantClassNameSelect(madrasaId) },
        teacher: { select: { nameBn: true } },
      },
      orderBy: { startsAt: "asc" },
    });
  }

  createMany(rows: Prisma.OnlineClassCreateManyInput[]) {
    return prisma.onlineClass.createManyAndReturn({ data: rows, select: { id: true } });
  }

  update(id: number, data: Prisma.OnlineClassUncheckedUpdateInput) {
    return prisma.onlineClass.update({ where: { id }, data });
  }

  updateMany(where: Prisma.OnlineClassWhereInput, data: Prisma.OnlineClassUncheckedUpdateManyInput) {
    return prisma.onlineClass.updateMany({ where, data });
  }

  /** Per-row updates (different starts_at per class) in one transaction. */
  updateEach(updates: Array<{ id: number; data: Prisma.OnlineClassUncheckedUpdateInput }>) {
    return prisma.$transaction(updates.map((u) => prisma.onlineClass.update({ where: { id: u.id }, data: u.data })));
  }

  findSeriesTargets(madrasaId: number, seriesId: string, fromInstant: Date, opts: { includeCancelled?: boolean } = {}) {
    return prisma.onlineClass.findMany({
      where: {
        madrasaId,
        seriesId,
        deletedAt: null,
        startsAt: { gte: fromInstant },
        ...(opts.includeCancelled ? {} : { status: "SCHEDULED" }),
      },
      select: { id: true, startsAt: true, endsAt: true, durationMinutes: true, status: true },
    });
  }

  /* ================= roster & attendance ================= */

  /** Enrolled students of a class (in `sessionId` when known). */
  findRoster(madrasaId: number, classId: number, sessionId: number | null) {
    return prisma.student.findMany({
      where: { ...enrolledStudentWhere(madrasaId), classId, ...(sessionId != null ? { sessionId } : {}) },
      select: rosterStudentSelect,
      orderBy: [{ roll: { sort: "asc", nulls: "last" } }, { nameBn: "asc" }],
    });
  }

  /** Enrolled-student counts per (class, session) for many classes in one query. */
  async countRosters(madrasaId: number, classIds: number[]) {
    if (!classIds.length) return [] as Array<{ classId: number; sessionId: number; count: number }>;
    const groups = await prisma.student.groupBy({
      by: ["classId", "sessionId"],
      where: { ...enrolledStudentWhere(madrasaId), classId: { in: classIds } },
      _count: { _all: true },
    });
    return groups.map((g) => ({ classId: g.classId, sessionId: g.sessionId, count: g._count._all }));
  }

  /** Attendance row counts per (class, status) for many classes in one query. */
  async countAttendance(madrasaId: number, onlineClassIds: number[]) {
    if (!onlineClassIds.length) return [] as Array<{ onlineClassId: number; status: string; count: number }>;
    const groups = await prisma.onlineClassAttendance.groupBy({
      by: ["onlineClassId", "status"],
      where: { madrasaId, onlineClassId: { in: onlineClassIds } },
      _count: { _all: true },
    });
    return groups.map((g) => ({ onlineClassId: g.onlineClassId, status: g.status as string, count: g._count._all }));
  }

  findAttendanceRecords(madrasaId: number, onlineClassId: number) {
    return prisma.onlineClassAttendance.findMany({
      where: { madrasaId, onlineClassId },
      select: { studentId: true, status: true, source: true, joinedAt: true, student: { select: rosterStudentSelect } },
    });
  }

  /** PRESENT/LATE counts per student over a set of classes (report). */
  async countStudentAttendance(madrasaId: number, onlineClassIds: number[]) {
    if (!onlineClassIds.length) return new Map<number, number>();
    const groups = await prisma.onlineClassAttendance.groupBy({
      by: ["studentId"],
      where: { madrasaId, onlineClassId: { in: onlineClassIds }, status: { in: ["PRESENT", "LATE"] } },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.studentId, g._count._all]));
  }

  findStudentsByIds(madrasaId: number, ids: number[]) {
    if (!ids.length) return Promise.resolve([] as RosterStudent[]);
    return prisma.student.findMany({ where: { madrasaId, id: { in: ids }, deletedAt: null }, select: rosterStudentSelect });
  }

  findStudentsInClass(madrasaId: number, classId: number, ids: number[]) {
    return prisma.student.findMany({ where: { madrasaId, classId, id: { in: ids }, deletedAt: null }, select: { id: true } });
  }

  upsertManualAttendance(
    madrasaId: number,
    onlineClassId: number,
    markedById: number | null,
    rows: Array<{ studentId: number; status: "PRESENT" | "LATE" | "ABSENT" }>,
  ) {
    return prisma.$transaction(
      rows.map((r) =>
        prisma.onlineClassAttendance.upsert({
          where: { onlineClassId_studentId: { onlineClassId, studentId: r.studentId } },
          create: { madrasaId, onlineClassId, studentId: r.studentId, status: r.status, source: "MANUAL", markedById },
          update: { status: r.status, source: "MANUAL", markedById },
        }),
      ),
    );
  }

  findStudentAttendance(madrasaId: number, studentId: number, onlineClassIds: number[]) {
    if (!onlineClassIds.length) return Promise.resolve([] as Array<{ onlineClassId: number; status: "PRESENT" | "LATE" | "ABSENT" }>);
    return prisma.onlineClassAttendance.findMany({
      where: { madrasaId, studentId, onlineClassId: { in: onlineClassIds } },
      select: { onlineClassId: true, status: true },
    });
  }

  /** First join wins: never overwrites an existing (e.g. manual) record. */
  recordAutoAttendance(madrasaId: number, onlineClassId: number, studentId: number, status: "PRESENT" | "LATE", joinedAt: Date) {
    return prisma.onlineClassAttendance.createMany({
      data: [{ madrasaId, onlineClassId, studentId, status, source: "AUTO", joinedAt }],
      skipDuplicates: true,
    });
  }

  /* ================= materials ================= */

  countMaterials(madrasaId: number, onlineClassId: number) {
    return prisma.onlineClassMaterial.count({ where: { madrasaId, onlineClassId } });
  }

  createMaterial(data: Prisma.OnlineClassMaterialUncheckedCreateInput) {
    return prisma.onlineClassMaterial.create({ data, select: materialSelect });
  }

  deleteMaterial(madrasaId: number, onlineClassId: number, materialId: number) {
    return prisma.onlineClassMaterial.deleteMany({ where: { id: materialId, madrasaId, onlineClassId } });
  }

  findMaterialsFor(madrasaId: number, onlineClassIds: number[]) {
    if (!onlineClassIds.length) return Promise.resolve([] as MaterialRow[]);
    return prisma.onlineClassMaterial.findMany({
      where: { madrasaId, onlineClassId: { in: onlineClassIds } },
      select: materialSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  findMaterial(madrasaId: number, onlineClassId: number, materialId: number) {
    return prisma.onlineClassMaterial.findFirst({ where: { id: materialId, madrasaId, onlineClassId }, select: materialSelect });
  }

  /* ================= guardian ================= */

  /** Guardian side has no RBAC/sidebar gate: the feature is on only for a
   * FULL-package madrasa whose online_class module row is active. */
  async isFeatureEnabled(madrasaId: number): Promise<boolean> {
    const row = await prisma.madrasaModule.findFirst({
      where: {
        madrasaId,
        isActive: 1,
        module: { keyName: "online_class" },
        madrasa: { servicePackage: "FULL", deletedAt: null },
      },
      select: { madrasaId: true },
    });
    return !!row;
  }

  findStudentContext(madrasaId: number, studentId: number) {
    return prisma.student.findFirst({
      where: { id: studentId, madrasaId, deletedAt: null },
      select: { id: true, classId: true, sessionId: true },
    });
  }

  /* ================= reminders / SMS ================= */

  findReminderCandidates(now: Date, until: Date) {
    return prisma.onlineClass.findMany({
      where: {
        status: "SCHEDULED",
        deletedAt: null,
        reminderSentAt: null,
        OR: [{ smsReminder: true }, { pushReminder: true }],
        startsAt: { gt: now, lte: until },
      },
      select: { id: true, madrasaId: true, startsAt: true },
      orderBy: { startsAt: "asc" },
      take: 500,
    });
  }

  async findReminderMinutes(madrasaIds: number[]): Promise<Map<number, string | null>> {
    if (!madrasaIds.length) return new Map();
    const rows = await prisma.setting.findMany({
      where: { madrasaId: { in: madrasaIds }, name: REMINDER_MINUTES_SETTING_NAME },
      select: { madrasaId: true, value: true },
    });
    return new Map(rows.map((r) => [r.madrasaId, r.value]));
  }

  /** Atomic claim - only one backend instance ever gets count = 1. */
  claimReminder(id: number, now: Date) {
    return prisma.onlineClass.updateMany({
      where: { id, reminderSentAt: null, status: "SCHEDULED", deletedAt: null },
      data: { reminderSentAt: now },
    });
  }

  findMadrasaForSms(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { name: true, institutionType: true, defaultLanguage: true },
    });
  }
}

export const onlineClassRepository = new OnlineClassRepository();
