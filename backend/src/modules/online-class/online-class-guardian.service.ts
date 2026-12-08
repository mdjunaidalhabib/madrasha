/**
 * Guardian-portal side of online classes. Child ownership is checked by
 * GuardianService before any of these run (see guardian.service.ts); this
 * service only scopes by the child's own class/session. The meeting link is
 * never part of a list DTO - only join() reveals it, inside the join window.
 */
import { Prisma } from "@prisma/client";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { tenantClassName } from "../../shared/utils/tenant-name.util";
import { GUARDIAN_UPCOMING_DAYS } from "./online-class.constants";
import { onlineClassRepository, OnlineClassRepository, OnlineClassRow } from "./online-class.repository";
import { attendanceStatusForJoin, computeState, isJoinable, joinOpensAt } from "./online-class.rules";
import { toMaterialDTO } from "./online-class.service";
import { todayRange } from "./online-class.time";
import type { GuardianClassDTO, MaterialDTO } from "./online-class.types";

const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => new NotFoundError(t({ bn: "অনলাইন ক্লাসটি পাওয়া যায়নি", en: "Online class not found" }));

export class OnlineClassGuardianService {
  constructor(
    private readonly repository: OnlineClassRepository = onlineClassRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async studentContext(madrasaId: number, studentId: number) {
    if (!(await this.repository.isFeatureEnabled(madrasaId))) {
      throw new ForbiddenError(t({ bn: "এই প্রতিষ্ঠানে অনলাইন ক্লাস চালু নেই", en: "Online classes are not enabled for this institution" }));
    }
    const student = await this.repository.findStudentContext(madrasaId, studentId);
    if (!student) throw new NotFoundError(t({ bn: "শিক্ষার্থীর তথ্য পাওয়া যায়নি", en: "Student not found" }));
    return student;
  }

  /** The child's own class, in the child's session (or session-less classes). */
  private classWhere(madrasaId: number, student: { classId: number; sessionId: number }): Prisma.OnlineClassWhereInput {
    return {
      madrasaId,
      deletedAt: null,
      classId: student.classId,
      OR: [{ sessionId: student.sessionId }, { sessionId: null }],
    };
  }

  private toDTO(
    row: OnlineClassRow,
    now: Date,
    myAttendance: Map<number, "PRESENT" | "LATE" | "ABSENT">,
    materials: MaterialDTO[] = [],
  ): GuardianClassDTO {
    const state = computeState(row, now);
    const record = myAttendance.get(row.id) ?? null;
    return {
      id: row.id,
      title: row.title,
      book_name: row.book?.nameBn || row.book?.name || null,
      teacher_name: row.teacher?.nameBn ?? null,
      class_name: tenantClassName(row.class) || "",
      section_name: null,
      platform: row.platform,
      starts_at: row.startsAt.toISOString(),
      ends_at: row.endsAt.toISOString(),
      duration_minutes: row.durationMinutes,
      state,
      can_join: state === "LIVE",
      join_opens_at: joinOpensAt(row.startsAt).toISOString(),
      purdah_notice: row.purdahNotice,
      // A class that ended with no record was missed.
      my_attendance: record ?? (state === "ENDED" ? "ABSENT" : null),
      recording_url: state === "ENDED" ? row.recordingUrl : null,
      materials,
    };
  }

  private async attendanceMap(madrasaId: number, studentId: number, ids: number[]) {
    const rows = await this.repository.findStudentAttendance(madrasaId, studentId, ids);
    return new Map(rows.map((r) => [r.onlineClassId, r.status]));
  }

  /** { live, today (rest of today, not live), upcoming (next 7 days after today) }. */
  async list(madrasaId: number, studentId: number) {
    const student = await this.studentContext(madrasaId, studentId);
    const now = this.now();
    const { end: todayEnd } = todayRange(now);
    const horizon = new Date(todayEnd.getTime() + GUARDIAN_UPCOMING_DAYS * DAY_MS);
    const rows = await this.repository.findMany(
      madrasaId,
      {
        ...this.classWhere(madrasaId, student),
        startsAt: { lt: horizon },
        // Still running, or starting later today/this week.
        endsAt: { gte: now },
      },
      [{ startsAt: "asc" }, { id: "asc" }],
    );
    const mine = await this.attendanceMap(madrasaId, student.id, rows.map((r) => r.id));
    const live: GuardianClassDTO[] = [];
    const today: GuardianClassDTO[] = [];
    const upcoming: GuardianClassDTO[] = [];
    for (const row of rows) {
      const dto = this.toDTO(row, now, mine);
      if (dto.state === "LIVE") live.push(dto);
      else if (row.startsAt.getTime() < todayEnd.getTime()) today.push(dto);
      else upcoming.push(dto);
    }
    return { live, today, upcoming };
  }

  async join(madrasaId: number, studentId: number, onlineClassId: number) {
    const student = await this.studentContext(madrasaId, studentId);
    const [row] = await this.repository.findMany(madrasaId, { ...this.classWhere(madrasaId, student), id: onlineClassId }, [{ id: "asc" }], 0, 1);
    if (!row) throw notFound();
    const now = this.now();
    if (!isJoinable(row, now)) {
      const state = computeState(row, now);
      if (state === "CANCELLED") throw new BadRequestError(t({ bn: "এই ক্লাসটি বাতিল করা হয়েছে", en: "This class has been cancelled" }));
      if (state === "ENDED") throw new BadRequestError(t({ bn: "ক্লাসটি শেষ হয়ে গেছে", en: "This class has already ended" }));
      throw new BadRequestError(
        t({ bn: "ক্লাস শুরুর ১০ মিনিট আগে থেকে যোগ দেওয়া যাবে", en: "You can join from 10 minutes before the class starts" }),
        { code: "ONLINE_CLASS_NOT_OPEN", join_opens_at: joinOpensAt(row.startsAt).toISOString() },
      );
    }
    if (row.autoAttendance) {
      await this.repository.recordAutoAttendance(madrasaId, row.id, student.id, attendanceStatusForJoin(row.startsAt, now), now);
    }
    return { meeting_url: row.meetingUrl, meeting_password: row.meetingPassword, purdah_notice: row.purdahNotice };
  }

  /** ENDED classes of the child's class that have a recording or materials. */
  async recordings(madrasaId: number, studentId: number, page: number, limit: number) {
    const student = await this.studentContext(madrasaId, studentId);
    const now = this.now();
    const where: Prisma.OnlineClassWhereInput = {
      AND: [
        this.classWhere(madrasaId, student),
        { status: "SCHEDULED", endsAt: { lt: now }, OR: [{ recordingUrl: { not: null } }, { materials: { some: {} } }] },
      ],
    };
    const [rows, total] = await Promise.all([
      this.repository.findMany(madrasaId, where, [{ startsAt: "desc" }, { id: "desc" }], (page - 1) * limit, limit),
      this.repository.count(where),
    ]);
    const ids = rows.map((r) => r.id);
    const [mine, materials] = await Promise.all([
      this.attendanceMap(madrasaId, student.id, ids),
      this.repository.findMaterialsFor(madrasaId, ids),
    ]);
    const byClass = new Map<number, MaterialDTO[]>();
    for (const m of materials) byClass.set(m.onlineClassId, [...(byClass.get(m.onlineClassId) ?? []), toMaterialDTO(m)]);
    return { items: rows.map((r) => this.toDTO(r, now, mine, byClass.get(r.id) ?? [])), total, page, limit };
  }
}

export const onlineClassGuardianService = new OnlineClassGuardianService();
