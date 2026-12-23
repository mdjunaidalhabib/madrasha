import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { ApiError, BadRequestError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logActivity } from "../../shared/utils/activity.util";
import { tenantClassName } from "../../shared/utils/tenant-name.util";
import { creditMessages } from "../billing/billing.constants";
import {
  AVG_ATTENDANCE_WINDOW_DAYS,
  DEFAULT_REPORT_RANGE_DAYS,
  GUARDIAN_UPCOMING_DAYS,
  MAX_MATERIALS_PER_CLASS,
  MAX_REPORT_RANGE_DAYS,
  WEEKLY_MAX_CLASSES,
  WEEKLY_MAX_RANGE_DAYS,
} from "./online-class.constants";
import type {
  AttendanceBody,
  CreateBody,
  ListQuery,
  MaterialBody,
  RecordingsQuery,
  ReportQuery,
  UpdateBody,
} from "./online-class.dto";
import { onlineClassNotifier, OnlineClassNotifier } from "./online-class.notify";
import {
  MaterialRow,
  onlineClassRepository,
  OnlineClassRepository,
  OnlineClassRow,
  RosterStudent,
} from "./online-class.repository";
import {
  computeState,
  displayAttendanceStatus,
  findConflicts,
  joinOpensAt,
  meetingUrlError,
  parseHttpUrl,
  percent,
} from "./online-class.rules";
import {
  addDays,
  dateRangeUtc,
  daysBetween,
  displayLocalDate,
  displayLocalTime,
  expandWeekly,
  localDate,
  localTime,
  occurrenceFor,
  Occurrence,
  todayRange,
  weekRange,
} from "./online-class.time";
import type {
  ActorScope,
  TeacherActor,
  AttendanceRow,
  AttendanceSummary,
  MaterialDTO,
  OnlineClassDTO,
} from "./online-class.types";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const notFound = () => new NotFoundError(t({ bn: "অনলাইন ক্লাসটি পাওয়া যায়নি", en: "Online class not found" }));

export const toMaterialDTO = (m: MaterialRow): MaterialDTO => ({
  id: m.id,
  kind: m.kind,
  title: m.title,
  url: m.url,
  body: m.body,
  file_size: m.fileSize,
  created_at: m.createdAt.toISOString(),
});

const bookName = (book: { nameBn: string | null; name: string | null } | null | undefined) => book?.nameBn || book?.name || null;

/** Roster size lookup from (class, session) group counts. */
export const rosterSizeFor = (
  rosters: Array<{ classId: number; sessionId: number; count: number }>,
  classId: number,
  sessionId: number | null,
): number =>
  rosters
    .filter((r) => r.classId === classId && (sessionId == null || r.sessionId === sessionId))
    .reduce((sum, r) => sum + r.count, 0);

type AttendanceTotals = Map<number, { joined: number; total: number; records: number }>;

/** "অনলাইন ক্লাস: <বিষয়> — <শ্রেণি> — 12/12/2026 10:00 AM" (activity log headline). */
const describeForLog = (row: { title: string | null; startsAt: Date; book?: { nameBn: string | null; name: string | null } | null; class?: unknown }) => {
  const subject = row.title || bookName(row.book) || "—";
  const className = tenantClassName(row.class as never) || "—";
  return `অনলাইন ক্লাস: ${subject} — ${className} — ${displayLocalDate(row.startsAt)} ${displayLocalTime(row.startsAt)}`;
};

export class OnlineClassService {
  constructor(
    private readonly repository: OnlineClassRepository = onlineClassRepository,
    private readonly notifier: OnlineClassNotifier = onlineClassNotifier,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /* ================= scope ================= */

  /** Teacher-linked users without online_class.manage only ever see their own classes. */
  async resolveScope(madrasaId: number, userId: number | null, canManage: boolean): Promise<ActorScope> {
    if (canManage || !userId) return { userId, teacherId: null };
    return { userId, teacherId: await this.repository.findTeacherIdForUser(madrasaId, userId) };
  }

  private async sessionWhere(madrasaId: number, session?: string): Promise<Prisma.OnlineClassWhereInput | null> {
    if (!session || session === "all") return null;
    if (session === "active") {
      const ids = await this.repository.findActiveSessionIds(madrasaId);
      return { OR: [{ sessionId: { in: ids } }, { sessionId: null }] };
    }
    return { sessionId: Number(session) };
  }

  private async baseWhere(
    madrasaId: number,
    scope: ActorScope,
    filters: { classId?: number; teacherId?: number; q?: string; session?: string },
  ): Promise<Prisma.OnlineClassWhereInput> {
    const and: Prisma.OnlineClassWhereInput[] = [];
    if (scope.teacherId != null) and.push({ teacherId: scope.teacherId });
    if (filters.classId) and.push({ classId: filters.classId });
    if (filters.teacherId) and.push({ teacherId: filters.teacherId });
    if (filters.q) {
      const contains = { contains: filters.q, mode: "insensitive" as const };
      and.push({
        OR: [
          { title: contains },
          { book: { OR: [{ nameBn: contains }, { name: contains }] } },
          { teacher: { nameBn: contains } },
          { class: { OR: [{ nameBn: contains }, { name: contains }, { madrasaClasses: { some: { madrasaId, nameBn: contains } } }] } },
        ],
      });
    }
    const session = await this.sessionWhere(madrasaId, filters.session);
    if (session) and.push(session);
    return { madrasaId, deletedAt: null, ...(and.length ? { AND: and } : {}) };
  }

  /** Disjoint tab filters (Asia/Dhaka day). */
  private tabWhere(tab: ListQuery["tab"], now: Date): Prisma.OnlineClassWhereInput {
    const { start, end } = todayRange(now);
    switch (tab) {
      case "today":
        return {
          status: "SCHEDULED",
          OR: [{ startsAt: { gte: start, lt: end } }, { startsAt: { lt: start }, endsAt: { gt: now } }],
        };
      case "upcoming":
        return { status: "SCHEDULED", startsAt: { gte: end } };
      case "past":
        return { status: "SCHEDULED", startsAt: { lt: start }, endsAt: { lte: now } };
      default:
        return { status: "CANCELLED" };
    }
  }

  private async getOwned(madrasaId: number, id: number, scope: ActorScope): Promise<OnlineClassRow> {
    const row = await this.repository.findById(madrasaId, id);
    if (!row) throw notFound();
    if (scope.teacherActor) {
      // শিক্ষক পোর্টাল: a class I teach or one I scheduled myself.
      const me = scope.teacherActor.teacherId;
      if (row.teacherId !== me && row.createdByTeacherId !== me) throw notFound();
      return row;
    }
    if (scope.teacherId != null && row.teacherId !== scope.teacherId) throw notFound();
    return row;
  }

  /**
   * Teacher-portal activity row: userId null, JSON details with
   * teacherId/teacherName (+ the same summary lines the admin rows carry).
   */
  private async logTeacherAction(
    madrasaId: number,
    teacher: TeacherActor,
    action: string,
    entity: string,
    entityId: number | null,
    lines: string[],
    extra: Record<string, unknown> = {},
  ) {
    await logActivity({
      madrasa_id: madrasaId,
      user_id: null,
      action,
      entity,
      entity_id: entityId,
      details: JSON.stringify({ teacherId: teacher.teacherId, teacherName: teacher.name ?? null, summary: lines.join("\n"), ...extra }),
    });
  }

  /* ================= DTO building (batched) ================= */

  private async attendanceTotals(madrasaId: number, rows: Array<{ id: number; classId: number; sessionId: number | null }>): Promise<AttendanceTotals> {
    const totals: AttendanceTotals = new Map();
    if (!rows.length) return totals;
    const [rosters, attendance] = await Promise.all([
      this.repository.countRosters(madrasaId, [...new Set(rows.map((r) => r.classId))]),
      this.repository.countAttendance(madrasaId, rows.map((r) => r.id)),
    ]);
    for (const r of rows) totals.set(r.id, { joined: 0, total: rosterSizeFor(rosters, r.classId, r.sessionId), records: 0 });
    for (const a of attendance) {
      const entry = totals.get(a.onlineClassId);
      if (!entry) continue;
      entry.records += a.count;
      if (a.status === "PRESENT" || a.status === "LATE") entry.joined += a.count;
    }
    // Promoted/removed students keep their records - never report more joins than "students".
    for (const entry of totals.values()) entry.total = Math.max(entry.total, entry.records);
    return totals;
  }

  private toDTO(row: OnlineClassRow, now: Date, totals: AttendanceTotals, creators: Map<number, string> = new Map()): OnlineClassDTO {
    const att = totals.get(row.id);
    const creatorId = row.createdByTeacherId ?? null;
    const creatorName = creatorId != null ? creators.get(creatorId) ?? null : null;
    return {
      id: row.id,
      series_id: row.seriesId,
      class_id: row.classId,
      class_name: tenantClassName(row.class) || "",
      section_id: row.sectionId,
      section_name: null,
      book_id: row.bookId,
      book_name: bookName(row.book),
      teacher_id: row.teacherId,
      teacher_name: row.teacher?.nameBn ?? null,
      title: row.title,
      platform: row.platform,
      meeting_url: row.meetingUrl,
      meeting_password: row.meetingPassword,
      starts_at: row.startsAt.toISOString(),
      ends_at: row.endsAt.toISOString(),
      duration_minutes: row.durationMinutes,
      status: row.status,
      state: computeState(row, now),
      recording_url: row.recordingUrl,
      sms_reminder: row.smsReminder,
      push_reminder: row.pushReminder,
      auto_attendance: row.autoAttendance,
      purdah_notice: row.purdahNotice,
      attendance: { joined: att?.joined ?? 0, total: att?.total ?? 0 },
      material_count: row._count.materials,
      created_by_teacher_id: creatorId,
      created_by_teacher_name: creatorName,
      createdByTeacherId: creatorId,
      createdByTeacherName: creatorName,
    };
  }

  private async toDTOs(madrasaId: number, rows: OnlineClassRow[]): Promise<OnlineClassDTO[]> {
    const now = this.now();
    const creatorIds = [...new Set(rows.map((r) => r.createdByTeacherId).filter((v): v is number => v != null))];
    const [totals, creators] = await Promise.all([
      this.attendanceTotals(madrasaId, rows),
      // Only portal-created rows need a lookup - admin-only lists add no query.
      creatorIds.length ? this.repository.findTeacherNames(madrasaId, creatorIds) : Promise.resolve(new Map<number, string>()),
    ]);
    return rows.map((r) => this.toDTO(r, now, totals, creators));
  }

  private async withMaterials(madrasaId: number, dtos: OnlineClassDTO[]) {
    const materials = await this.repository.findMaterialsFor(madrasaId, dtos.map((d) => d.id));
    const byClass = new Map<number, MaterialDTO[]>();
    for (const m of materials) byClass.set(m.onlineClassId, [...(byClass.get(m.onlineClassId) ?? []), toMaterialDTO(m)]);
    return dtos.map((d) => ({ ...d, materials: byClass.get(d.id) ?? [] }));
  }

  /* ================= read ================= */

  async formOptions(madrasaId: number) {
    const { classLinks, bookLinks, teachers } = await this.repository.findFormOptions(madrasaId);
    const booksByClass = new Map<number, Array<{ id: number; name: string }>>();
    for (const b of bookLinks) {
      const list = booksByClass.get(b.book.classId) ?? [];
      list.push({ id: b.bookId, name: bookName(b.book) || "" });
      booksByClass.set(b.book.classId, list);
    }
    return {
      classes: classLinks.map((c) => ({
        id: c.classId,
        name: c.nameBn || c.class.nameBn || c.class.name || "",
        // No section table exists in the academic structure yet.
        sections: [] as Array<{ id: number; name: string }>,
        books: booksByClass.get(c.classId) ?? [],
      })),
      teachers: teachers.map((tch) => ({ id: tch.id, name: tch.nameBn })),
    };
  }

  async stats(madrasaId: number, scope: ActorScope, session?: string) {
    const now = this.now();
    const base = await this.baseWhere(madrasaId, scope, { session });
    const week = weekRange(now);
    const since = new Date(now.getTime() - AVG_ATTENDANCE_WINDOW_DAYS * DAY_MS);
    const [today, liveNow, thisWeek, ended] = await Promise.all([
      this.repository.count({ AND: [base, this.tabWhere("today", now)] }),
      this.repository.count({
        AND: [base, { status: "SCHEDULED", startsAt: { lte: new Date(now.getTime() + 10 * MINUTE_MS) }, endsAt: { gte: now } }],
      }),
      this.repository.count({ AND: [base, { status: "SCHEDULED", startsAt: { gte: week.start, lt: week.end } }] }),
      this.repository.findSlim({ AND: [base, { status: "SCHEDULED", endsAt: { gte: since, lt: now } }] }),
    ]);
    const totals = await this.attendanceTotals(madrasaId, ended);
    let joined = 0;
    let total = 0;
    for (const v of totals.values()) {
      joined += v.joined;
      total += v.total;
    }
    return { today, live_now: liveNow, this_week: thisWeek, avg_attendance_30d: percent(joined, total) };
  }

  async list(madrasaId: number, scope: ActorScope, query: ListQuery) {
    const now = this.now();
    const base = await this.baseWhere(madrasaId, scope, {
      classId: query.class_id,
      teacherId: query.teacher_id,
      q: query.q,
      session: query.session,
    });
    const order: Prisma.OnlineClassOrderByWithRelationInput[] =
      query.tab === "today" || query.tab === "upcoming"
        ? [{ startsAt: "asc" }, { id: "asc" }]
        : [{ startsAt: "desc" }, { id: "desc" }];
    const [rows, today, upcoming, past, cancelled] = await Promise.all([
      this.repository.findMany(madrasaId, { AND: [base, this.tabWhere(query.tab, now)] }, order, (query.page - 1) * query.limit, query.limit),
      this.repository.count({ AND: [base, this.tabWhere("today", now)] }),
      this.repository.count({ AND: [base, this.tabWhere("upcoming", now)] }),
      this.repository.count({ AND: [base, this.tabWhere("past", now)] }),
      this.repository.count({ AND: [base, this.tabWhere("cancelled", now)] }),
    ]);
    const counts = { today, upcoming, past, cancelled };
    return { items: await this.toDTOs(madrasaId, rows), counts, total: counts[query.tab], page: query.page, limit: query.limit };
  }

  async detail(madrasaId: number, scope: ActorScope, id: number) {
    const row = await this.getOwned(madrasaId, id, scope);
    const [dto] = await this.withMaterials(madrasaId, await this.toDTOs(madrasaId, [row]));
    return dto;
  }

  async recordings(madrasaId: number, scope: ActorScope, query: RecordingsQuery) {
    const now = this.now();
    const base = await this.baseWhere(madrasaId, scope, { classId: query.class_id, q: query.q, session: query.session });
    const where: Prisma.OnlineClassWhereInput = {
      AND: [base, { status: "SCHEDULED", endsAt: { lt: now }, OR: [{ recordingUrl: { not: null } }, { materials: { some: {} } }] }],
    };
    const [rows, total] = await Promise.all([
      this.repository.findMany(madrasaId, where, [{ startsAt: "desc" }, { id: "desc" }], (query.page - 1) * query.limit, query.limit),
      this.repository.count(where),
    ]);
    return { items: await this.withMaterials(madrasaId, await this.toDTOs(madrasaId, rows)), total, page: query.page, limit: query.limit };
  }

  /* ================= create / preview ================= */

  private async assertReferences(madrasaId: number, input: { classId: number; sectionId: number | null; bookId: number | null; teacherId: number | null }) {
    if (input.sectionId != null) {
      throw new BadRequestError(t({ bn: "এই প্রতিষ্ঠানে সেকশন চালু নেই - সেকশন ছাড়াই ক্লাস তৈরি করুন", en: "Sections are not available - leave section empty" }));
    }
    const [classLink, bookLink, teacher] = await Promise.all([
      this.repository.findClassLink(madrasaId, input.classId),
      input.bookId != null ? this.repository.findBookLink(madrasaId, input.bookId) : Promise.resolve(null),
      input.teacherId != null ? this.repository.findTeacher(madrasaId, input.teacherId) : Promise.resolve(null),
    ]);
    if (!classLink) throw new BadRequestError(t({ bn: "শ্রেণিটি পাওয়া যায়নি", en: "Class not found" }));
    if (input.bookId != null && (!bookLink || bookLink.book.classId !== input.classId)) {
      throw new BadRequestError(t({ bn: "কিতাব/বিষয়টি এই শ্রেণির নয়", en: "The book/subject does not belong to this class" }));
    }
    if (input.teacherId != null && !teacher) throw new BadRequestError(t({ bn: "শিক্ষক পাওয়া যায়নি", en: "Teacher not found" }));
    return { divisionId: classLink.class.divisionId };
  }

  private assertMeetingUrl(platform: CreateBody["platform"], url: string) {
    const error = meetingUrlError(platform, url);
    if (error) throw new BadRequestError(t(error));
  }

  /** Validated occurrences for a create body (future ones only). */
  buildOccurrences(body: CreateBody, now: Date = this.now()): Occurrence[] {
    if (body.mode === "ONCE") {
      const occ = occurrenceFor(body.date!, body.start_time, body.duration_minutes);
      if (occ.endsAt.getTime() <= now.getTime()) {
        throw new BadRequestError(t({ bn: "অতীতের সময়ে ক্লাস তৈরি করা যাবে না", en: "Cannot schedule a class in the past" }));
      }
      return [occ];
    }
    const start = body.start_date!;
    const end = body.end_date!;
    const span = daysBetween(start, end);
    if (span < 0) throw new BadRequestError(t({ bn: "শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না", en: "End date cannot be before start date" }));
    if (span > WEEKLY_MAX_RANGE_DAYS) {
      throw new BadRequestError(t({ bn: `সাপ্তাহিক ক্লাস সর্বোচ্চ ${WEEKLY_MAX_RANGE_DAYS} দিনের জন্য তৈরি করা যায়`, en: `A weekly schedule can span at most ${WEEKLY_MAX_RANGE_DAYS} days` }));
    }
    const all = expandWeekly({ startDate: start, endDate: end, weekdays: body.weekdays!, startTime: body.start_time, durationMinutes: body.duration_minutes });
    const future = all.filter((o) => o.endsAt.getTime() > now.getTime());
    if (!future.length) {
      throw new BadRequestError(t({ bn: "নির্বাচিত সময়সীমায় ভবিষ্যতের কোনো ক্লাস পড়েনি", en: "No upcoming class falls in the selected range" }));
    }
    if (future.length > WEEKLY_MAX_CLASSES) {
      throw new BadRequestError(t({ bn: `একবারে সর্বোচ্চ ${WEEKLY_MAX_CLASSES}টি ক্লাস তৈরি করা যায়`, en: `At most ${WEEKLY_MAX_CLASSES} classes can be created at once` }));
    }
    return future;
  }

  private async conflictsFor(
    madrasaId: number,
    target: { classId: number; sectionId: number | null; teacherId: number | null; excludeIds?: number[] },
    occurrences: Array<{ startsAt: Date; endsAt: Date }>,
  ) {
    if (!occurrences.length) return [];
    const from = new Date(Math.min(...occurrences.map((o) => o.startsAt.getTime())));
    const to = new Date(Math.max(...occurrences.map((o) => o.endsAt.getTime())));
    const existing = await this.repository.findPotentialConflicts(madrasaId, from, to, target.classId, target.teacherId);
    const seen = new Set<number>();
    const out: Array<{ starts_at: string; title: string | null; class_name: string; teacher_name: string | null }> = [];
    for (const { existing: e } of findConflicts(target, occurrences, existing)) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      out.push({
        starts_at: e.startsAt.toISOString(),
        title: e.title,
        class_name: tenantClassName(e.class) || "",
        teacher_name: e.teacher?.nameBn ?? null,
      });
    }
    return out;
  }

  async preview(madrasaId: number, body: CreateBody) {
    this.assertMeetingUrl(body.platform, body.meeting_url);
    const target = { classId: body.class_id, sectionId: body.section_id ?? null, bookId: body.book_id ?? null, teacherId: body.teacher_id ?? null };
    await this.assertReferences(madrasaId, target);
    const occurrences = this.buildOccurrences(body);
    const conflicts = await this.conflictsFor(madrasaId, target, occurrences);
    return { count: occurrences.length, dates: occurrences.map((o) => o.startsAt.toISOString()), conflicts };
  }

  /**
   * `teacherActor` = শিক্ষক পোর্টাল create: the class is the teacher's own
   * (teacherId forced to them), createdByTeacherId set / createdById null,
   * overlapping classes (same class or same teacher) are refused (409) since
   * the portal has no preview step, and the activity row is a portal row.
   */
  async create(madrasaId: number, userId: number | null, body: CreateBody, teacherActor?: TeacherActor) {
    this.assertMeetingUrl(body.platform, body.meeting_url);
    const refs = {
      classId: body.class_id,
      sectionId: body.section_id ?? null,
      bookId: body.book_id ?? null,
      teacherId: teacherActor ? teacherActor.teacherId : body.teacher_id ?? null,
    };
    const { divisionId } = await this.assertReferences(madrasaId, refs);
    const occurrences = this.buildOccurrences(body);
    if (teacherActor) {
      const conflicts = await this.conflictsFor(madrasaId, refs, occurrences);
      if (conflicts.length) {
        throw new ApiError(
          t({ bn: "এই সময়ে এই শ্রেণির বা আপনার আরেকটি অনলাইন ক্লাস আছে", en: "Another online class of this class or of yours overlaps this time" }),
          HttpStatus.CONFLICT,
          { code: "ONLINE_CLASS_CONFLICT", conflicts },
        );
      }
    }
    const sessionId = await this.repository.findCurrentSessionId(madrasaId, divisionId);
    const seriesId = body.mode === "WEEKLY" ? randomUUID() : null;

    const created = await this.repository.createMany(
      occurrences.map((o) => ({
        madrasaId,
        sessionId,
        seriesId,
        classId: refs.classId,
        sectionId: null,
        bookId: refs.bookId,
        teacherId: refs.teacherId,
        title: body.title ?? null,
        platform: body.platform,
        meetingUrl: body.meeting_url,
        meetingPassword: body.meeting_password ?? null,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
        durationMinutes: body.duration_minutes,
        smsReminder: body.sms_reminder,
        pushReminder: body.push_reminder,
        autoAttendance: body.auto_attendance,
        purdahNotice: body.purdah_notice,
        ...(teacherActor ? { createdById: null, createdByTeacherId: teacherActor.teacherId } : { createdById: userId }),
      })),
    );
    const ids = created.map((c) => c.id);

    const first = ids.length ? await this.repository.findById(madrasaId, ids[0]) : null;
    if (first) {
      const lines = [
        describeForLog(first),
        body.mode === "WEEKLY"
          ? `সাপ্তাহিক: ${ids.length}টি ক্লাস (${displayLocalDate(occurrences[0].startsAt)} – ${displayLocalDate(occurrences[occurrences.length - 1].startsAt)})`
          : "একবারের ক্লাস",
        `প্ল্যাটফর্ম: ${body.platform}`,
        `সময়: ${body.duration_minutes} মিনিট`,
      ];
      if (teacherActor) {
        await this.logTeacherAction(madrasaId, teacherActor, "CREATE", "teacher-portal/online-class/create", ids[0], lines, {
          ids,
          classId: refs.classId,
          bookId: refs.bookId,
        });
      } else {
        await logActivity({
          madrasa_id: madrasaId,
          user_id: userId,
          action: "CREATE",
          entity: "online-classes",
          entity_id: ids[0],
          details: lines.join("\n"),
        });
      }
    }
    return { created: ids.length, series_id: seriesId, ids };
  }

  /* ================= update ================= */

  async update(madrasaId: number, scope: ActorScope, id: number, body: UpdateBody): Promise<OnlineClassDTO> {
    const row = await this.getOwned(madrasaId, id, scope);
    const now = this.now();

    const merged = {
      classId: body.class_id ?? row.classId,
      sectionId: body.section_id !== undefined ? body.section_id : row.sectionId,
      bookId: body.book_id !== undefined ? body.book_id : row.bookId,
      teacherId: body.teacher_id !== undefined ? body.teacher_id : row.teacherId,
      platform: body.platform ?? row.platform,
      meetingUrl: body.meeting_url ?? row.meetingUrl,
    };
    if (body.platform !== undefined || body.meeting_url !== undefined) this.assertMeetingUrl(merged.platform, merged.meetingUrl);

    const refsChanged =
      merged.classId !== row.classId || merged.bookId !== row.bookId || merged.teacherId !== row.teacherId || merged.sectionId !== row.sectionId;
    let sessionId = row.sessionId;
    if (refsChanged) {
      const { divisionId } = await this.assertReferences(madrasaId, merged);
      if (merged.classId !== row.classId) sessionId = await this.repository.findCurrentSessionId(madrasaId, divisionId);
    }
    // Teacher-scoped users (attendance-only) never reach here - update needs manage.

    const common: Prisma.OnlineClassUncheckedUpdateInput = {
      ...(body.class_id !== undefined ? { classId: merged.classId, sessionId } : {}),
      ...(body.section_id !== undefined ? { sectionId: merged.sectionId } : {}),
      ...(body.book_id !== undefined ? { bookId: merged.bookId } : {}),
      ...(body.teacher_id !== undefined ? { teacherId: merged.teacherId } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.platform !== undefined ? { platform: body.platform } : {}),
      ...(body.meeting_url !== undefined ? { meetingUrl: body.meeting_url } : {}),
      ...(body.meeting_password !== undefined ? { meetingPassword: body.meeting_password } : {}),
      ...(body.sms_reminder !== undefined ? { smsReminder: body.sms_reminder } : {}),
      ...(body.push_reminder !== undefined ? { pushReminder: body.push_reminder } : {}),
      ...(body.auto_attendance !== undefined ? { autoAttendance: body.auto_attendance } : {}),
      ...(body.purdah_notice !== undefined ? { purdahNotice: body.purdah_notice } : {}),
    };

    const timeChanged = body.date !== undefined || body.start_time !== undefined || body.duration_minutes !== undefined;
    const retime = (target: { id: number; startsAt: Date; durationMinutes: number }, isPrimary: boolean) => {
      if (!timeChanged) return {};
      const date = isPrimary && body.date ? body.date : localDate(target.startsAt);
      const startTime = body.start_time ?? localTime(target.startsAt);
      const duration = body.duration_minutes ?? target.durationMinutes;
      const occ = occurrenceFor(date, startTime, duration);
      const moved = occ.startsAt.getTime() !== target.startsAt.getTime();
      return {
        startsAt: occ.startsAt,
        endsAt: occ.endsAt,
        durationMinutes: duration,
        // A rescheduled class needs a fresh reminder.
        ...(moved ? { reminderSentAt: null } : {}),
      };
    };

    const primaryTime = retime(row, true) as { startsAt?: Date; endsAt?: Date };
    if (primaryTime.endsAt && primaryTime.startsAt!.getTime() !== row.startsAt.getTime() && primaryTime.endsAt.getTime() <= now.getTime()) {
      throw new BadRequestError(t({ bn: "ক্লাসের সময় অতীতে সরানো যাবে না", en: "A class cannot be moved into the past" }));
    }

    const updates: Array<{ id: number; data: Prisma.OnlineClassUncheckedUpdateInput }> = [{ id: row.id, data: { ...common, ...primaryTime } }];
    if (body.apply_to_series && row.seriesId) {
      const siblings = await this.repository.findSeriesTargets(madrasaId, row.seriesId, now);
      for (const s of siblings) {
        if (s.id === row.id) continue;
        updates.push({ id: s.id, data: { ...common, ...retime(s, false) } });
      }
    }
    await this.repository.updateEach(updates);

    const fresh = await this.repository.findById(madrasaId, id);
    if (!fresh) throw notFound();
    // Admin edits are recorded by the auto activity logger; portal calls have no user.
    if (scope.teacherActor) {
      await this.logTeacherAction(
        madrasaId,
        scope.teacherActor,
        "UPDATE",
        "teacher-portal/online-class/update",
        row.id,
        [describeForLog(fresh), ...(updates.length > 1 ? [`সিরিজের মোট ${updates.length}টি ক্লাস আপডেট`] : [])],
        { fields: Object.keys(body).filter((k) => (body as Record<string, unknown>)[k] !== undefined && k !== "apply_to_series") },
      );
    }
    const [dto] = await this.toDTOs(madrasaId, [fresh]);
    return dto;
  }

  /* ================= cancel / restore / delete ================= */

  async cancel(madrasaId: number, scope: ActorScope, id: number, opts: { apply_to_series: boolean; notify: boolean; reason?: string | null }) {
    const row = await this.getOwned(madrasaId, id, scope);
    const now = this.now();
    const primaryCancellable = row.status === "SCHEDULED" && row.endsAt.getTime() > now.getTime();
    if (!opts.apply_to_series || !row.seriesId) {
      if (row.status === "CANCELLED") throw new BadRequestError(t({ bn: "ক্লাসটি আগেই বাতিল করা হয়েছে", en: "The class is already cancelled" }));
      if (!primaryCancellable) throw new BadRequestError(t({ bn: "শেষ হয়ে যাওয়া ক্লাস বাতিল করা যাবে না", en: "An ended class cannot be cancelled" }));
    }

    const ids = new Set<number>(primaryCancellable ? [row.id] : []);
    if (opts.apply_to_series && row.seriesId) {
      for (const s of await this.repository.findSeriesTargets(madrasaId, row.seriesId, now)) ids.add(s.id);
    }
    if (!ids.size) throw new BadRequestError(t({ bn: "বাতিল করার মতো কোনো আসন্ন ক্লাস নেই", en: "No upcoming class to cancel" }));

    const result = await this.repository.updateMany(
      { id: { in: [...ids] }, madrasaId, deletedAt: null, status: "SCHEDULED" },
      { status: "CANCELLED", cancelledAt: now, cancelledById: scope.userId },
    );

    let sms: { sent: number; skipped: number } | null = null;
    if (opts.notify && result.count) sms = await this.notifyCancelled(madrasaId, [...ids], now);

    const lines = [
      describeForLog(row),
      "কাজ: ক্লাস বাতিল করা হয়েছে",
      ...(result.count > 1 ? [`সিরিজের মোট ${result.count}টি আসন্ন ক্লাস বাতিল`] : []),
      ...(sms ? [`অভিভাবকদের SMS: ${sms.sent}টি পাঠানোর জন্য সারিতে`] : []),
    ];
    if (scope.teacherActor) {
      await this.logTeacherAction(
        madrasaId,
        scope.teacherActor,
        "UPDATE",
        "teacher-portal/online-class/cancel",
        row.id,
        opts.reason ? [...lines, `কারণ: ${opts.reason}`] : lines,
        { reason: opts.reason ?? null, cancelled: result.count },
      );
    } else {
      await logActivity({
        madrasa_id: madrasaId,
        user_id: scope.userId,
        action: "UPDATE",
        entity: "online-classes/cancel",
        entity_id: row.id,
        details: lines.join("\n"),
      });
    }
    return { cancelled: result.count };
  }

  /**
   * SMS for freshly cancelled classes. A long weekly series is limited to the
   * classes in the next GUARDIAN_UPCOMING_DAYS days - guardians see the rest
   * in the portal, and a 30-class series must not fire 30 SMS per guardian.
   */
  private async notifyCancelled(madrasaId: number, ids: number[], now: Date) {
    const horizon = now.getTime() + GUARDIAN_UPCOMING_DAYS * DAY_MS;
    const rows = await this.repository.findMany(madrasaId, { madrasaId, id: { in: ids }, status: "CANCELLED", deletedAt: null }, [{ startsAt: "asc" }]);
    const rosterCache = new Map<string, RosterStudent[]>();
    const total = { sent: 0, skipped: 0 };
    for (const r of rows.filter((x) => x.startsAt.getTime() <= horizon)) {
      const key = `${r.classId}:${r.sessionId ?? ""}`;
      if (!rosterCache.has(key)) rosterCache.set(key, await this.repository.findRoster(madrasaId, r.classId, r.sessionId));
      const res = await this.notifier.notify(
        "cancel",
        { id: r.id, madrasaId, startsAt: r.startsAt, cancelledAt: r.cancelledAt, bookName: bookName(r.book), title: r.title },
        rosterCache.get(key)!,
      );
      total.sent += res.sent;
      total.skipped += res.skipped;
    }
    return total;
  }

  async restore(madrasaId: number, scope: ActorScope, id: number): Promise<OnlineClassDTO> {
    const row = await this.getOwned(madrasaId, id, scope);
    if (row.status !== "CANCELLED") throw new BadRequestError(t({ bn: "ক্লাসটি বাতিল অবস্থায় নেই", en: "The class is not cancelled" }));
    await this.repository.update(row.id, { status: "SCHEDULED", cancelledAt: null, cancelledById: null });
    await logActivity({
      madrasa_id: madrasaId,
      user_id: scope.userId,
      action: "UPDATE",
      entity: "online-classes/restore",
      entity_id: row.id,
      details: [describeForLog(row), "কাজ: বাতিল ক্লাস পুনরায় চালু করা হয়েছে"].join("\n"),
    });
    const fresh = await this.repository.findById(madrasaId, id);
    const [dto] = await this.toDTOs(madrasaId, [fresh!]);
    return dto;
  }

  async remove(madrasaId: number, scope: ActorScope, id: number, opts: { apply_to_series: boolean }) {
    const row = await this.getOwned(madrasaId, id, scope);
    const now = this.now();
    const ids = new Set<number>([row.id]);
    if (opts.apply_to_series && row.seriesId) {
      for (const s of await this.repository.findSeriesTargets(madrasaId, row.seriesId, now, { includeCancelled: true })) ids.add(s.id);
    }
    const result = await this.repository.updateMany({ id: { in: [...ids] }, madrasaId, deletedAt: null }, { deletedAt: now });
    await logActivity({
      madrasa_id: madrasaId,
      user_id: scope.userId,
      action: "DELETE",
      entity: "online-classes",
      entity_id: row.id,
      details: [
        describeForLog(row),
        "কাজ: ক্লাস মুছে ফেলা হয়েছে",
        ...(result.count > 1 ? [`সিরিজের মোট ${result.count}টি ক্লাস মুছে ফেলা হয়েছে`] : []),
      ].join("\n"),
    });
    return { deleted: result.count };
  }

  /* ================= attendance ================= */

  async attendance(madrasaId: number, scope: ActorScope, id: number) {
    const row = await this.getOwned(madrasaId, id, scope);
    return this.buildAttendance(madrasaId, row);
  }

  private async buildAttendance(madrasaId: number, row: OnlineClassRow): Promise<{ summary: AttendanceSummary; rows: AttendanceRow[] }> {
    const state = computeState(row, this.now());
    const [roster, records] = await Promise.all([
      this.repository.findRoster(madrasaId, row.classId, row.sessionId),
      this.repository.findAttendanceRecords(madrasaId, row.id),
    ]);
    const recordByStudent = new Map(records.map((r) => [r.studentId, r]));
    const rosterIds = new Set(roster.map((s) => s.id));
    // Students who left the class later still show with their record.
    const students: RosterStudent[] = [...roster, ...records.filter((r) => !rosterIds.has(r.studentId)).map((r) => r.student)];

    const summary: AttendanceSummary = { total: students.length, present: 0, late: 0, absent: 0, pending: 0 };
    const rows: AttendanceRow[] = students.map((s) => {
      const record = recordByStudent.get(s.id);
      const status = displayAttendanceStatus(record, state);
      summary[status.toLowerCase() as "present" | "late" | "absent" | "pending"]++;
      return {
        student_id: s.id,
        roll: s.roll != null ? String(s.roll) : null,
        name: s.nameBn,
        photo_url: s.image ?? null,
        registration_no: s.registrationNo != null ? String(s.registrationNo) : null,
        status,
        joined_at: record?.joinedAt ? record.joinedAt.toISOString() : null,
        source: record?.source ?? null,
      };
    });
    return { summary, rows };
  }

  async saveAttendance(madrasaId: number, scope: ActorScope, id: number, body: AttendanceBody) {
    const row = await this.getOwned(madrasaId, id, scope);
    const now = this.now();
    if (row.status === "CANCELLED") throw new BadRequestError(t({ bn: "বাতিল ক্লাসের হাজিরা নেওয়া যাবে না", en: "Cannot take attendance for a cancelled class" }));
    if (now.getTime() < joinOpensAt(row.startsAt).getTime()) {
      throw new BadRequestError(t({ bn: "ক্লাস শুরুর আগে হাজিরা নেওয়া যাবে না", en: "Attendance opens when the class starts" }));
    }

    // Last status wins when a student is sent twice.
    const byStudent = new Map(body.rows.map((r) => [r.student_id, r.status]));
    const ids = [...byStudent.keys()];
    const [inClass, records] = await Promise.all([
      this.repository.findStudentsInClass(madrasaId, row.classId, ids),
      this.repository.findAttendanceRecords(madrasaId, row.id),
    ]);
    const allowed = new Set([...inClass.map((s) => s.id), ...records.map((r) => r.studentId)]);
    const unknown = ids.filter((sid) => !allowed.has(sid));
    if (unknown.length) {
      throw new BadRequestError(t({ bn: "কিছু শিক্ষার্থী এই শ্রেণির নয়", en: "Some students do not belong to this class" }), { student_ids: unknown });
    }

    await this.repository.upsertManualAttendance(
      madrasaId,
      row.id,
      scope.userId,
      ids.map((sid) => ({ studentId: sid, status: byStudent.get(sid)! })),
    );

    const counts = { PRESENT: 0, LATE: 0, ABSENT: 0 };
    for (const s of byStudent.values()) counts[s]++;
    const lines = [
      describeForLog(row),
      `হাজিরা সংরক্ষণ: ${ids.length} জন`,
      `উপস্থিত: ${counts.PRESENT}, দেরিতে: ${counts.LATE}, অনুপস্থিত: ${counts.ABSENT}`,
    ];
    if (scope.teacherActor) {
      // markedById stays null (no users row); the teacher is recorded here.
      await this.logTeacherAction(madrasaId, scope.teacherActor, "UPDATE", "teacher-portal/online-class/attendance", row.id, lines, { counts });
    } else {
      await logActivity({
        madrasa_id: madrasaId,
        user_id: scope.userId,
        action: "UPDATE",
        entity: "online-classes/attendance",
        entity_id: row.id,
        details: lines.join("\n"),
      });
    }
    return this.buildAttendance(madrasaId, row);
  }

  async notifyAbsent(madrasaId: number, scope: ActorScope, id: number) {
    const row = await this.getOwned(madrasaId, id, scope);
    const now = this.now();
    if (row.status === "CANCELLED") throw new BadRequestError(t({ bn: "বাতিল ক্লাসের জন্য SMS পাঠানো যাবে না", en: "Cannot notify for a cancelled class" }));
    if (now.getTime() < row.startsAt.getTime()) {
      throw new BadRequestError(t({ bn: "ক্লাস শুরু হওয়ার পর অনুপস্থিতির SMS পাঠানো যাবে", en: "Absence SMS can be sent once the class has started" }));
    }
    const { rows } = await this.buildAttendance(madrasaId, row);
    const absentIds = new Set(rows.filter((r) => r.status === "ABSENT").map((r) => r.student_id));
    if (!absentIds.size) return { sent: 0, skipped: 0 };

    if (!(await this.notifier.hasSmsCredit(madrasaId))) {
      throw new BadRequestError(creditMessages("SMS").exhausted);
    }

    const students = await this.repository.findStudentsByIds(madrasaId, [...absentIds]);
    const result = await this.notifier.notify(
      "absent",
      { id: row.id, madrasaId, startsAt: row.startsAt, bookName: bookName(row.book), title: row.title },
      students,
    );
    await logActivity({
      madrasa_id: madrasaId,
      user_id: scope.userId,
      action: "CREATE",
      entity: "online-classes/notify-absent",
      entity_id: row.id,
      details: [describeForLog(row), `অনুপস্থিত ${absentIds.size} জনের অভিভাবককে SMS`, `পাঠানো: ${result.sent}, বাদ: ${result.skipped}`].join("\n"),
    });
    return result;
  }

  /* ================= recording & materials ================= */

  async setRecording(madrasaId: number, scope: ActorScope, id: number, recordingUrl: string | null): Promise<OnlineClassDTO> {
    const row = await this.getOwned(madrasaId, id, scope);
    if (recordingUrl && !parseHttpUrl(recordingUrl)) {
      throw new BadRequestError(t({ bn: "রেকর্ডিং লিংকটি সঠিক নয় - http(s) দিয়ে শুরু হওয়া পূর্ণ লিংক দিন", en: "Recording link must be a full http(s) URL" }));
    }
    await this.repository.update(row.id, { recordingUrl });
    if (scope.teacherActor) {
      await this.logTeacherAction(
        madrasaId,
        scope.teacherActor,
        row.recordingUrl ? "UPDATE" : "CREATE",
        "teacher-portal/online-class/recording",
        row.id,
        [describeForLog(row), recordingUrl ? `রেকর্ডিং লিংক: ${recordingUrl}` : "রেকর্ডিং লিংক সরানো হয়েছে"],
        { recordingUrl },
      );
    }
    const fresh = await this.repository.findById(madrasaId, id);
    const [dto] = await this.toDTOs(madrasaId, [fresh!]);
    return dto;
  }

  async addMaterial(madrasaId: number, scope: ActorScope, id: number, body: MaterialBody): Promise<MaterialDTO> {
    const row = await this.getOwned(madrasaId, id, scope);
    if (body.kind !== "TEXT" && !parseHttpUrl(body.url!)) {
      throw new BadRequestError(t({ bn: "লিংকটি সঠিক নয় - http(s) দিয়ে শুরু হওয়া পূর্ণ লিংক দিন", en: "Link must be a full http(s) URL" }));
    }
    if ((await this.repository.countMaterials(madrasaId, row.id)) >= MAX_MATERIALS_PER_CLASS) {
      throw new BadRequestError(t({ bn: `একটি ক্লাসে সর্বোচ্চ ${MAX_MATERIALS_PER_CLASS}টি উপকরণ রাখা যায়`, en: `At most ${MAX_MATERIALS_PER_CLASS} materials per class` }));
    }
    const material = await this.repository.createMaterial({
      madrasaId,
      onlineClassId: row.id,
      kind: body.kind,
      title: body.title,
      url: body.kind === "TEXT" ? null : body.url,
      body: body.kind === "TEXT" ? body.body : null,
      fileSize: body.kind === "FILE" ? body.file_size : null,
      createdById: scope.userId,
    });
    await logActivity({
      madrasa_id: madrasaId,
      user_id: scope.userId,
      action: "CREATE",
      entity: "online-classes/materials",
      entity_id: row.id,
      details: [describeForLog(row), `উপকরণ যোগ: ${body.title} (${body.kind})`].join("\n"),
    });
    return toMaterialDTO(material);
  }

  async removeMaterial(madrasaId: number, scope: ActorScope, id: number, materialId: number) {
    const row = await this.getOwned(madrasaId, id, scope);
    const material = await this.repository.findMaterial(madrasaId, row.id, materialId);
    if (!material) throw new NotFoundError(t({ bn: "উপকরণটি পাওয়া যায়নি", en: "Material not found" }));
    await this.repository.deleteMaterial(madrasaId, row.id, materialId);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: scope.userId,
      action: "DELETE",
      entity: "online-classes/materials",
      entity_id: row.id,
      details: [describeForLog(row), `উপকরণ মুছে ফেলা হয়েছে: ${material.title}`].join("\n"),
    });
    return { ok: true as const };
  }

  /* ================= report ================= */

  async report(madrasaId: number, scope: ActorScope, query: ReportQuery) {
    const now = this.now();
    const today = localDate(now);
    const to = query.to ?? today;
    const from = query.from ?? addDays(to, -(DEFAULT_REPORT_RANGE_DAYS - 1));
    const span = daysBetween(from, to);
    if (span < 0) throw new BadRequestError(t({ bn: "শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না", en: "End date cannot be before start date" }));
    if (span >= MAX_REPORT_RANGE_DAYS) {
      throw new BadRequestError(t({ bn: `রিপোর্ট সর্বোচ্চ ${MAX_REPORT_RANGE_DAYS} দিনের জন্য দেখা যায়`, en: `The report range can be at most ${MAX_REPORT_RANGE_DAYS} days` }));
    }
    const range = dateRangeUtc(from, to);
    const base = await this.baseWhere(madrasaId, scope, { classId: query.class_id, session: query.session });
    const rows = await this.repository.findSlim({ AND: [base, { startsAt: { gte: range.start, lt: range.end } }] });

    const held = rows.filter((r) => r.status === "SCHEDULED" && r.endsAt.getTime() < now.getTime());
    const [totals, classNames, teacherNames] = await Promise.all([
      this.attendanceTotals(madrasaId, held),
      this.repository.findClassNames(madrasaId, [...new Set(rows.map((r) => r.classId))]),
      this.repository.findTeacherNames(madrasaId, [...new Set(rows.map((r) => r.teacherId).filter((v): v is number => v != null))]),
    ]);

    type Agg = { held: number; cancelled: number; joined: number; total: number };
    const byClass = new Map<number, Agg>();
    const byTeacher = new Map<number, Agg>();
    const bump = (map: Map<number, Agg>, key: number) => {
      if (!map.has(key)) map.set(key, { held: 0, cancelled: 0, joined: 0, total: 0 });
      return map.get(key)!;
    };
    for (const r of rows) {
      const isHeld = r.status === "SCHEDULED" && r.endsAt.getTime() < now.getTime();
      const isCancelled = r.status === "CANCELLED";
      if (!isHeld && !isCancelled) continue;
      const c = bump(byClass, r.classId);
      const tch = r.teacherId != null ? bump(byTeacher, r.teacherId) : null;
      if (isCancelled) {
        c.cancelled++;
        if (tch) tch.cancelled++;
        continue;
      }
      const att = totals.get(r.id) ?? { joined: 0, total: 0 };
      for (const agg of tch ? [c, tch] : [c]) {
        agg.held++;
        agg.joined += att.joined;
        agg.total += att.total;
      }
    }

    const result: {
      from: string;
      to: string;
      by_class: Array<{ class_id: number; class_name: string; section_name: string | null; held: number; cancelled: number; avg_attendance: number | null }>;
      by_teacher: Array<{ teacher_id: number; teacher_name: string; held: number; avg_attendance: number | null }>;
      by_student?: Array<{ student_id: number; name: string; roll: string | null; attended: number; total: number; percent: number | null }>;
    } = {
      from,
      to,
      by_class: [...byClass.entries()]
        .map(([classId, a]) => ({
          class_id: classId,
          class_name: classNames.get(classId) ?? "",
          section_name: null,
          held: a.held,
          cancelled: a.cancelled,
          avg_attendance: percent(a.joined, a.total),
        }))
        .sort((x, y) => x.class_name.localeCompare(y.class_name, "bn")),
      by_teacher: [...byTeacher.entries()]
        .map(([teacherId, a]) => ({
          teacher_id: teacherId,
          teacher_name: teacherNames.get(teacherId) ?? "",
          held: a.held,
          avg_attendance: percent(a.joined, a.total),
        }))
        .sort((x, y) => y.held - x.held || x.teacher_name.localeCompare(y.teacher_name, "bn")),
    };

    if (query.class_id) {
      const classHeld = held.filter((r) => r.classId === query.class_id);
      const sessionIds = [...new Set(classHeld.map((r) => r.sessionId))];
      const sessionId = sessionIds.length === 1 ? sessionIds[0] : null;
      const [roster, attended] = await Promise.all([
        this.repository.findRoster(madrasaId, query.class_id, sessionId),
        this.repository.countStudentAttendance(madrasaId, classHeld.map((r) => r.id)),
      ]);
      result.by_student = roster.map((s) => {
        const count = attended.get(s.id) ?? 0;
        return {
          student_id: s.id,
          name: s.nameBn,
          roll: s.roll != null ? String(s.roll) : null,
          attended: count,
          total: classHeld.length,
          percent: percent(count, classHeld.length),
        };
      });
    }
    return result;
  }
}

export const onlineClassService = new OnlineClassService();
