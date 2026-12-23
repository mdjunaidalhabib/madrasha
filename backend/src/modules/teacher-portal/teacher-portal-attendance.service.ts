import type { AttendanceStatus } from "@prisma/client";
import { ApiError, BadRequestError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { linkName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { attendanceService, AttendanceService } from "../attendance/attendance.service";
import { classifyMarkDate, isProtectedSource } from "../attendance/attendance.rules";
import { attendanceCalendar, dateOnly, isValidDateString, monthBounds, OffDay, todayLocal } from "../attendance/core/attendance-calendar";
import { getPolicy, Policy } from "../attendance/core/attendance-policy";
import { AttendanceStats, statsForAttendees } from "../attendance/core/attendance-stats";
import { sortClassLinks } from "../TeacherAssignment/teacher-assignment.repository";
import { TEACHER_PORTAL_ACTIVITY, TEACHER_PORTAL_CODES } from "./teacher-portal.constants";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { TeacherPortalActor } from "./teacher-portal.types";

/**
 * ক্লাস শিক্ষক + হাজিরা: the class teacher marks daily student attendance of
 * their own class(es) from the teacher portal. Every save goes through
 * AttendanceService.bulkMark with a teacher actor that can never pass
 * attendance.edit or override_protected, so the admin rules (edit window,
 * off day, device/leave rows, reason for past changes, SMS) apply unchanged.
 */

/** Pluggable for tests (no DB/clock). */
export interface TeacherAttendanceDeps {
  getPolicy: (madrasaId: number) => Promise<Policy>;
  offDay: (madrasaId: number, date: string) => Promise<OffDay | null>;
  today: () => string;
  workingDays: (madrasaId: number, from: string, to: string) => Promise<string[]>;
  stats: (madrasaId: number, ids: number[], from: string, to: string) => Promise<Map<number, AttendanceStats>>;
}

const defaultDeps: TeacherAttendanceDeps = {
  getPolicy,
  offDay: (madrasaId, date) => attendanceCalendar.offDay(madrasaId, date),
  today: () => todayLocal(),
  workingDays: async (madrasaId, from, to) => (await attendanceCalendar.range(madrasaId, from, to)).workingDays,
  stats: (madrasaId, ids, from, to) => statsForAttendees(madrasaId, "STUDENT", ids, from, to),
};

export interface ClassTeacherClass {
  classId: number;
  className: string;
  divisionId: number | null;
  divisionName: string | null;
}

export interface ClassSheetEntryInput {
  student_id: number;
  status: AttendanceStatus;
  remarks?: string | null;
}

export interface ClassSheetSaveInput {
  class_id: number;
  date: string;
  entries: ClassSheetEntryInput[];
  /** Needed (like the admin page) when a past day's status changes. */
  reason?: string | null;
}

const notClassTeacher = () =>
  new ApiError(
    t({ bn: "আপনি এই শ্রেণির ক্লাস শিক্ষক নন", en: "You are not the class teacher of this class" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.NOT_CLASS_TEACHER },
  );

const markingDisabled = () =>
  new ApiError(
    t({ bn: "ক্লাস শিক্ষকের হাজিরা নেওয়া প্রতিষ্ঠান বন্ধ রেখেছে", en: "Class teacher attendance marking is turned off by the institution" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.CLASS_TEACHER_MARKING_DISABLED },
  );

const offDayText = (off: OffDay) =>
  off.reason === "holiday"
    ? t({ bn: `এই দিনটি ছুটির দিন${off.title ? ` (${off.title})` : ""}`, en: `This day is a holiday${off.title ? ` (${off.title})` : ""}` })
    : t({ bn: "এই দিনটি সাপ্তাহিক ছুটি", en: "This day is a weekly off day" });

const lockedRowReason = (source: string) =>
  source === "leave"
    ? t({ bn: "অনুমোদিত ছুটি - পরিবর্তন করা যাবে না", en: "Approved leave - cannot be changed" })
    : t({ bn: "ডিভাইস/QR হাজিরা - পরিবর্তন করা যাবে না", en: "Device/QR attendance - cannot be changed" });

const parseDate = (value: unknown, today: string): string => {
  if (value === undefined || value === null || value === "") return today;
  const s = String(value).slice(0, 10);
  if (!isValidDateString(s)) {
    throw new BadRequestError(t({ bn: "তারিখ অবশ্যই YYYY-MM-DD ফরম্যাটে হতে হবে", en: "date must be in YYYY-MM-DD format" }));
  }
  return s;
};

type Counts = { total: number; present: number; absent: number; late: number; leave: number; unmarked: number };

const countStatuses = (statuses: Array<AttendanceStatus | null>): Counts => {
  const c: Counts = { total: statuses.length, present: 0, absent: 0, late: 0, leave: 0, unmarked: 0 };
  for (const s of statuses) {
    if (s === "PRESENT") c.present++;
    else if (s === "ABSENT") c.absent++;
    else if (s === "LATE") c.late++;
    else if (s === "LEAVE") c.leave++;
    else c.unmarked++;
  }
  return c;
};

export class TeacherPortalAttendanceService {
  constructor(
    private readonly repository: TeacherPortalRepository = teacherPortalRepository,
    private readonly attendance: AttendanceService = attendanceService,
    private readonly deps: TeacherAttendanceDeps = defaultDeps,
  ) {}

  /** Classes I am ক্লাস শিক্ষক of, in this madrasa's class order. */
  async classTeacherOf(actor: TeacherPortalActor): Promise<ClassTeacherClass[]> {
    const [links, serials] = await Promise.all([
      this.repository.findClassTeacherClasses(actor.madrasaId, actor.teacherId),
      this.repository.divisionSerials(actor.madrasaId),
    ]);
    return sortClassLinks(links, serials).map((l) => ({
      classId: l.classId,
      className: linkName(l, l.class) || `#${l.classId}`,
      divisionId: l.class.divisionId,
      divisionName: tenantDivisionName(l.class.division),
    }));
  }

  /** 403 NOT_CLASS_TEACHER unless I am this class's class teacher. */
  private async assertClassTeacher(actor: TeacherPortalActor, classId: number): Promise<ClassTeacherClass> {
    const [link] = await this.repository.findClassTeacherClasses(actor.madrasaId, actor.teacherId, classId);
    if (!link) throw notClassTeacher();
    return {
      classId: link.classId,
      className: linkName(link, link.class) || `#${link.classId}`,
      divisionId: link.class.divisionId,
      divisionName: tenantDivisionName(link.class.division),
    };
  }

  private async roster(madrasaId: number, cls: ClassTeacherClass) {
    const session = await this.repository.findCurrentSession(madrasaId, cls.divisionId);
    return this.repository.findClassRoster(madrasaId, cls.classId, session?.id ?? null);
  }

  /** GET /attendance/classes */
  async classes(actor: TeacherPortalActor) {
    const [policy, classes] = await Promise.all([this.deps.getPolicy(actor.madrasaId), this.classTeacherOf(actor)]);
    const counts = await Promise.all(classes.map((c) => this.roster(actor.madrasaId, c).then((r) => r.length)));
    return {
      enabled: policy.classTeacherMarking,
      editWindowDays: policy.editWindowDays,
      classes: classes.map((c, i) => ({ classId: c.classId, className: c.className, divisionName: c.divisionName, studentCount: counts[i] })),
    };
  }

  /** GET /attendance/class-sheet */
  async sheet(actor: TeacherPortalActor, classId: number, dateParam?: string) {
    const cls = await this.assertClassTeacher(actor, classId);
    const today = this.deps.today();
    const date = parseDate(dateParam, today);
    const [policy, off, students] = await Promise.all([
      this.deps.getPolicy(actor.madrasaId),
      this.deps.offDay(actor.madrasaId, date),
      this.roster(actor.madrasaId, cls),
    ]);

    // The teacher has no attendance.edit: outside the edit window = read-only.
    const kind = classifyMarkDate(date, today, policy.editWindowDays);
    let lockReason: string | undefined;
    if (!policy.classTeacherMarking) lockReason = markingDisabled().message;
    else if (kind === "future") lockReason = t({ bn: "ভবিষ্যতের তারিখে হাজিরা নেওয়া যাবে না", en: "Attendance cannot be marked for a future date" });
    else if (kind === "outside_window")
      lockReason = t({
        bn: `${policy.editWindowDays} দিনের বেশি পুরনো হাজিরা পরিবর্তন করা যাবে না`,
        en: `Attendance older than ${policy.editWindowDays} days cannot be changed`,
      });
    else if (off) lockReason = `${offDayText(off)} - ${t({ bn: "হাজিরা নেওয়া যাবে না", en: "attendance cannot be marked" })}`;

    const rows = await this.repository.findStudentAttendanceOn(actor.madrasaId, students.map((s) => s.id), dateOnly(date));
    const byStudent = new Map(rows.map((r) => [r.attendeeId, r]));
    const [users, teachers] = await Promise.all([
      this.repository.userNames([...new Set(rows.map((r) => r.markedById).filter((id): id is number => id !== null))]),
      this.repository.teacherNames(
        actor.madrasaId,
        [...new Set(rows.filter((r) => r.markedById === null).map((r) => r.markedByTeacherId).filter((id): id is number => id !== null))],
      ),
    ]);

    const list = students.map((s) => {
      const row = byStudent.get(s.id);
      const locked = !!row && isProtectedSource(row.source);
      const markedByName = row
        ? row.markedById !== null
          ? users.get(row.markedById)
          : row.markedByTeacherId !== null
            ? teachers.get(row.markedByTeacherId)
            : undefined
        : undefined;
      return {
        studentId: s.id,
        roll: s.roll,
        registrationNo: s.registrationNo,
        nameBn: s.nameBn,
        photo: s.image,
        status: (row?.status ?? null) as AttendanceStatus | null,
        remarks: row?.remarks ?? null,
        source: row?.source ?? null,
        locked,
        ...(locked ? { lockedReason: lockedRowReason(row!.source) } : {}),
        ...(markedByName ? { markedByName } : {}),
      };
    });

    return {
      classId: cls.classId,
      className: cls.className,
      date,
      editable: !lockReason,
      ...(lockReason ? { lockReason } : {}),
      offDay: off ? { reason: off.reason, title: off.title } : null,
      editWindowDays: policy.editWindowDays,
      students: list,
      summary: countStatuses(list.map((s) => s.status)),
    };
  }

  /** POST /attendance/class-sheet - saves through AttendanceService.bulkMark. */
  async save(actor: TeacherPortalActor, body: ClassSheetSaveInput) {
    const cls = await this.assertClassTeacher(actor, body.class_id);
    const policy = await this.deps.getPolicy(actor.madrasaId);
    if (!policy.classTeacherMarking) throw markingDisabled();

    const date = parseDate(body.date, this.deps.today());
    const students = await this.roster(actor.madrasaId, cls);
    const inClass = new Set(students.map((s) => s.id));
    for (const e of body.entries) {
      if (!inClass.has(e.student_id)) {
        throw new BadRequestError(
          t({ bn: `শিক্ষার্থী আইডি ${e.student_id} এই শ্রেণির তালিকায় নেই`, en: `Student ID ${e.student_id} is not in this class` }),
          { code: "student_not_in_class", student_id: e.student_id },
        );
      }
    }

    const result = await this.attendance.bulkMark(
      actor.madrasaId,
      // Never a users.id, never attendance.edit; bulkMark ignores override_protected for a teacher actor.
      { userId: null, teacherId: actor.teacherId, canEdit: async () => false },
      {
        attendee_type: "STUDENT",
        class_id: cls.classId,
        date,
        entries: body.entries.map((e) => ({ attendee_id: e.student_id, status: e.status, remarks: e.remarks ?? undefined })),
        reason: body.reason ?? undefined,
        override_protected: false,
      },
    );

    const counts = countStatuses(body.entries.map((e) => e.status));
    try {
      await this.repository.logPortalActivity({
        madrasaId: actor.madrasaId,
        action: "CREATE",
        entity: TEACHER_PORTAL_ACTIVITY.ATTENDANCE_MARK,
        entityId: cls.classId,
        details: {
          teacherId: actor.teacherId,
          teacherName: actor.name ?? null,
          classId: cls.classId,
          className: cls.className,
          date,
          counts: {
            total: counts.total,
            present: counts.present,
            absent: counts.absent,
            late: counts.late,
            leave: counts.leave,
            created: result.created,
            updated: result.updated,
            unchanged: result.unchanged,
            skipped: result.skipped.length,
          },
        },
      });
    } catch (err) {
      logger.error("Teacher portal attendance activity log failed", err);
    }

    const sheet = await this.sheet(actor, cls.classId, date);
    return { ...sheet, result };
  }

  /** GET /attendance/class-report?month=YYYY-MM */
  async report(actor: TeacherPortalActor, classId: number, monthParam?: string) {
    const cls = await this.assertClassTeacher(actor, classId);
    const today = this.deps.today();
    const month = monthParam || today.slice(0, 7);
    const bounds = monthBounds(month);
    if (!bounds) throw new BadRequestError(t({ bn: "month অবশ্যই YYYY-MM ফরম্যাটে হতে হবে", en: "month must be in YYYY-MM format" }));
    const end = bounds.to > today ? today : bounds.to;

    const students = await this.roster(actor.madrasaId, cls);
    const [workingDays, stats] = await Promise.all([
      bounds.from > end ? Promise.resolve([] as string[]) : this.deps.workingDays(actor.madrasaId, bounds.from, end),
      this.deps.stats(actor.madrasaId, students.map((s) => s.id), bounds.from, bounds.to),
    ]);
    return {
      classId: cls.classId,
      className: cls.className,
      month,
      workingDays: workingDays.length,
      students: students.map((s) => {
        const st = stats.get(s.id);
        return {
          studentId: s.id,
          roll: s.roll,
          registrationNo: s.registrationNo,
          nameBn: s.nameBn,
          present: st?.PRESENT ?? 0,
          absent: st?.ABSENT ?? 0,
          late: st?.LATE ?? 0,
          leave: st?.LEAVE ?? 0,
          unmarked: st?.unmarked ?? 0,
          percentage: st?.percentage ?? 0,
        };
      }),
    };
  }

  /** Dashboard card: today's state of each of my classes. */
  async todayOverview(actor: TeacherPortalActor) {
    const date = this.deps.today();
    const classes = await this.classTeacherOf(actor);
    return Promise.all(
      classes.map(async (c) => {
        const students = await this.roster(actor.madrasaId, c);
        const rows = await this.repository.findStudentAttendanceOn(actor.madrasaId, students.map((s) => s.id), dateOnly(date));
        const byStudent = new Map(rows.map((r) => [r.attendeeId, r.status]));
        const { total, present, absent, late, leave } = countStatuses(students.map((s) => byStudent.get(s.id) ?? null));
        return { classId: c.classId, className: c.className, date, marked: rows.length > 0, total, present, absent, late, leave };
      }),
    );
  }

  async canMark(madrasaId: number): Promise<boolean> {
    return (await this.deps.getPolicy(madrasaId)).classTeacherMarking;
  }
}

export const teacherPortalAttendanceService = new TeacherPortalAttendanceService();
