import { ApiError, BadRequestError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { TEACHER_PORTAL_CODES, TEACHER_ONLINE_CLASS_LIST_LIMIT } from "./teacher-portal.constants";
import type { TeacherPortalActor } from "./teacher-portal.types";
import { teacherPortalClassesService, TeacherPortalClassesService } from "./teacher-portal-classes.service";
import type {
  TeacherOnlineClassCreateInput,
  TeacherOnlineClassUpdateInput,
} from "./teacher-portal.validation";
import { onlineClassService, OnlineClassService, rosterSizeFor } from "../online-class/online-class.service";
import { onlineClassRepository, OnlineClassRepository, OnlineClassRow } from "../online-class/online-class.repository";
import { computeState } from "../online-class/online-class.rules";
import { localDate, localTime, todayRange, weekdayOf } from "../online-class/online-class.time";
import type { ActorScope } from "../online-class/online-class.types";
import type { CreateBody, UpdateBody } from "../online-class/online-class.dto";
import { tenantClassName } from "../../shared/utils/tenant-name.util";
import { teacherPortalSettingService, TeacherPortalSettingService } from "../teacher-messages/teacher-portal-setting.service";

const notAssigned = () =>
  new ApiError(
    t({ bn: "এই শ্রেণি/কিতাবে আপনাকে দায়িত্ব দেওয়া হয়নি", en: "You are not assigned to this class/book" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.NOT_ASSIGNED },
  );

const createDisabled = () =>
  new ApiError(
    t({ bn: "শিক্ষকদের অনলাইন ক্লাস তৈরি প্রতিষ্ঠান বন্ধ রেখেছে", en: "Online class scheduling by teachers is turned off by the institution" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.ONLINE_CLASS_CREATE_DISABLED },
  );

const featureDisabled = () =>
  new ApiError(
    t({ bn: "এই প্রতিষ্ঠানে অনলাইন ক্লাস চালু নেই", en: "Online classes are not enabled for this institution" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.ONLINE_CLASS_DISABLED },
  );

const endedError = () =>
  new BadRequestError(t({ bn: "শেষ হয়ে যাওয়া বা বাতিল ক্লাস পরিবর্তন করা যাবে না", en: "An ended or cancelled class cannot be changed" }), {
    code: TEACHER_PORTAL_CODES.ONLINE_CLASS_ENDED,
  });

const bookName = (book: { nameBn: string | null; name: string | null } | null | undefined) => book?.nameBn || book?.name || null;

/** date + start_time from either the pair or an ISO instant (Asia/Dhaka wall clock). */
const resolveWhen = (input: { starts_at?: string; date?: string; start_time?: string }): { date: string; startTime: string } | null => {
  if (input.date && input.start_time) return { date: input.date, startTime: input.start_time };
  if (input.starts_at) {
    const at = new Date(input.starts_at);
    return { date: localDate(at), startTime: localTime(at) };
  }
  return null;
};

export interface TeacherOnlineClassItem {
  id: number;
  seriesId: string | null;
  title: string | null;
  classId: number;
  className: string;
  bookId: number | null;
  bookName: string | null;
  platform: string;
  meetingUrl: string;
  meetingPassword: string | null;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: string;
  state: string;
  recordingUrl: string | null;
  smsReminder: boolean;
  createdByMe: boolean;
  attendance: { present: number; late: number; absent: number; total: number };
}

/**
 * অনলাইন ক্লাস from the শিক্ষক পোর্টাল. Every write goes through
 * OnlineClassService with a teacher actor, so all admin validation (meeting
 * URL, duration, past time, weekly limits, references) applies unchanged.
 */
export class TeacherPortalOnlineClassService {
  constructor(
    private readonly classes: TeacherPortalClassesService = teacherPortalClassesService,
    private readonly service: OnlineClassService = onlineClassService,
    private readonly repository: OnlineClassRepository = onlineClassRepository,
    private readonly settings: TeacherPortalSettingService = teacherPortalSettingService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private scope(actor: TeacherPortalActor): ActorScope {
    return { userId: null, teacherId: actor.teacherId, teacherActor: { teacherId: actor.teacherId, name: actor.name ?? null } };
  }

  private async assertFeature(madrasaId: number) {
    if (!(await this.repository.isFeatureEnabled(madrasaId))) throw featureDisabled();
  }

  private async canCreate(madrasaId: number): Promise<{ enabled: boolean; canCreate: boolean }> {
    const [enabled, settings] = await Promise.all([this.repository.isFeatureEnabled(madrasaId), this.settings.get(madrasaId)]);
    return { enabled, canCreate: enabled && settings.onlineClassCreate };
  }

  /** 403 TEACHER_NOT_ASSIGNED unless (class, book) is mine: an assigned pair, or any/no book of a class I am ক্লাস শিক্ষক of. */
  private async assertCanSchedule(actor: TeacherPortalActor, classId: number, bookId: number | null) {
    const cls = await this.classes.findMyClass(actor, classId);
    if (!cls) throw notAssigned();
    if (cls.isClassTeacher) return cls;
    if (bookId == null || !cls.assignedBookIds.includes(bookId)) throw notAssigned();
    return cls;
  }

  /* ================= read ================= */

  private async toItems(madrasaId: number, actor: TeacherPortalActor, rows: OnlineClassRow[]): Promise<TeacherOnlineClassItem[]> {
    const now = this.now();
    const [rosters, attendance] = await Promise.all([
      this.repository.countRosters(madrasaId, [...new Set(rows.map((r) => r.classId))]),
      this.repository.countAttendance(madrasaId, rows.map((r) => r.id)),
    ]);
    return rows.map((r) => {
      const counts = { PRESENT: 0, LATE: 0, ABSENT: 0 };
      let records = 0;
      for (const a of attendance) {
        if (a.onlineClassId !== r.id) continue;
        records += a.count;
        if (a.status in counts) counts[a.status as keyof typeof counts] += a.count;
      }
      const total = Math.max(rosterSizeFor(rosters, r.classId, r.sessionId), records);
      const state = computeState(r, now);
      // No row + class ended = absent (computed, like the admin attendance view).
      const absent = state === "ENDED" ? Math.max(0, total - counts.PRESENT - counts.LATE) : counts.ABSENT;
      return {
        id: r.id,
        seriesId: r.seriesId,
        title: r.title,
        classId: r.classId,
        className: tenantClassName(r.class) || "",
        bookId: r.bookId,
        bookName: bookName(r.book),
        platform: r.platform,
        meetingUrl: r.meetingUrl,
        meetingPassword: r.meetingPassword,
        startsAt: r.startsAt.toISOString(),
        endsAt: r.endsAt.toISOString(),
        durationMinutes: r.durationMinutes,
        status: r.status,
        state,
        recordingUrl: r.recordingUrl,
        smsReminder: r.smsReminder,
        createdByMe: r.createdByTeacherId === actor.teacherId,
        attendance: { present: counts.PRESENT, late: counts.LATE, absent, total },
      };
    });
  }

  private async itemById(actor: TeacherPortalActor, id: number) {
    const row = await this.repository.findById(actor.madrasaId, id);
    return row ? (await this.toItems(actor.madrasaId, actor, [row]))[0] : null;
  }

  /** GET /online-classes?scope=upcoming|past - classes I teach (any creator) + ones I scheduled. */
  async list(actor: TeacherPortalActor, scope: "upcoming" | "past") {
    const { enabled, canCreate } = await this.canCreate(actor.madrasaId);
    if (!enabled) return { enabled, canCreate, classes: [] as TeacherOnlineClassItem[] };
    const now = this.now();
    const rows = await this.repository.findMany(
      actor.madrasaId,
      {
        madrasaId: actor.madrasaId,
        deletedAt: null,
        OR: [{ teacherId: actor.teacherId }, { createdByTeacherId: actor.teacherId }],
        ...(scope === "upcoming" ? { endsAt: { gt: now } } : { endsAt: { lte: now } }),
      },
      scope === "upcoming" ? [{ startsAt: "asc" }, { id: "asc" }] : [{ startsAt: "desc" }, { id: "desc" }],
      0,
      TEACHER_ONLINE_CLASS_LIST_LIMIT,
    );
    return { enabled, canCreate, classes: await this.toItems(actor.madrasaId, actor, rows) };
  }

  /** GET /online-classes/options */
  async options(actor: TeacherPortalActor) {
    const { enabled, canCreate } = await this.canCreate(actor.madrasaId);
    const classes = await this.classes.withBooks(actor, await this.classes.myClasses(actor));
    return {
      enabled,
      canCreate,
      classes: classes
        .filter((c) => c.isClassTeacher || c.books.length)
        .map((c) => ({ classId: c.classId, className: c.className, divisionName: c.divisionName, isClassTeacher: c.isClassTeacher, books: c.books })),
    };
  }

  /** Dashboard: my classes today (scheduled, incl. a live one that started yesterday). */
  async today(actor: TeacherPortalActor) {
    if (!(await this.repository.isFeatureEnabled(actor.madrasaId))) return [];
    const now = this.now();
    const { start, end } = todayRange(now);
    const rows = await this.repository.findMany(
      actor.madrasaId,
      {
        madrasaId: actor.madrasaId,
        deletedAt: null,
        status: "SCHEDULED",
        teacherId: actor.teacherId,
        OR: [{ startsAt: { gte: start, lt: end } }, { startsAt: { lt: start }, endsAt: { gt: now } }],
      },
      [{ startsAt: "asc" }, { id: "asc" }],
      0,
      20,
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      className: tenantClassName(r.class) || "",
      bookName: bookName(r.book),
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      meetingUrl: r.meetingUrl,
      status: r.status,
      state: computeState(r, now),
    }));
  }

  /* ================= write ================= */

  /** POST /online-classes */
  async create(actor: TeacherPortalActor, input: TeacherOnlineClassCreateInput) {
    const { enabled, canCreate } = await this.canCreate(actor.madrasaId);
    if (!enabled) throw featureDisabled();
    if (!canCreate) throw createDisabled();
    const bookId = input.book_id ?? null;
    await this.assertCanSchedule(actor, input.class_id, bookId);

    const when = resolveWhen(input)!;
    const weekly = !!input.repeat?.weekly;
    const body: CreateBody = {
      class_id: input.class_id,
      section_id: null,
      book_id: bookId,
      teacher_id: actor.teacherId,
      title: input.title ?? null,
      platform: input.platform,
      meeting_url: input.meeting_url,
      meeting_password: input.meeting_password ?? null,
      duration_minutes: input.duration_minutes,
      start_time: when.startTime,
      sms_reminder: input.sms_reminder ?? false,
      push_reminder: false,
      auto_attendance: true,
      purdah_notice: false,
      ...(weekly
        ? { mode: "WEEKLY" as const, weekdays: [weekdayOf(when.date)], start_date: when.date, end_date: input.repeat!.until! }
        : { mode: "ONCE" as const, date: when.date }),
    };
    this.assertDuration(body.duration_minutes);
    const result = await this.service.create(actor.madrasaId, null, body, { teacherId: actor.teacherId, name: actor.name ?? null });
    const rows = await this.repository.findMany(
      actor.madrasaId,
      { madrasaId: actor.madrasaId, id: { in: result.ids }, deletedAt: null },
      [{ startsAt: "asc" }, { id: "asc" }],
    );
    return { created: result.created, seriesId: result.series_id, ids: result.ids, classes: await this.toItems(actor.madrasaId, actor, rows) };
  }

  /** Same bounds as the admin DTO (15–240 minutes). */
  private assertDuration(minutes: number) {
    if (minutes < 15) throw new BadRequestError(t({ bn: "ক্লাসের সময় কমপক্ষে ১৫ মিনিট", en: "Duration must be at least 15 minutes" }));
    if (minutes > 240) throw new BadRequestError(t({ bn: "ক্লাসের সময় সর্বোচ্চ ২৪০ মিনিট", en: "Duration must be at most 240 minutes" }));
  }

  /** PATCH /online-classes/:id - own (taught or created) upcoming classes only. */
  async update(actor: TeacherPortalActor, id: number, input: TeacherOnlineClassUpdateInput) {
    await this.assertFeature(actor.madrasaId);
    const scope = this.scope(actor);
    const current = await this.service.detail(actor.madrasaId, scope, id);
    if (current.status !== "SCHEDULED" || new Date(current.ends_at).getTime() <= this.now().getTime()) throw endedError();

    const classId = input.class_id ?? current.class_id;
    const bookId = input.book_id !== undefined ? input.book_id : current.book_id;
    if (classId !== current.class_id || bookId !== current.book_id) await this.assertCanSchedule(actor, classId, bookId);
    if (input.duration_minutes !== undefined) this.assertDuration(input.duration_minutes);

    const when = resolveWhen(input);
    const body: UpdateBody = {
      ...(input.class_id !== undefined ? { class_id: input.class_id } : {}),
      ...(input.book_id !== undefined ? { book_id: input.book_id } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.platform !== undefined ? { platform: input.platform } : {}),
      ...(input.meeting_url !== undefined ? { meeting_url: input.meeting_url } : {}),
      ...(input.meeting_password !== undefined ? { meeting_password: input.meeting_password } : {}),
      ...(input.duration_minutes !== undefined ? { duration_minutes: input.duration_minutes } : {}),
      ...(input.sms_reminder !== undefined ? { sms_reminder: input.sms_reminder } : {}),
      ...(when ? { date: when.date, start_time: when.startTime } : {}),
      // Only date+time given separately: a lone start_time keeps the date.
      ...(!when && input.start_time ? { start_time: input.start_time } : {}),
      ...(!when && input.date ? { date: input.date } : {}),
      apply_to_series: input.apply_to_series ?? false,
    } as UpdateBody;
    await this.service.update(actor.madrasaId, scope, id, body);
    return this.itemById(actor, id);
  }

  /** POST /online-classes/:id/cancel */
  async cancel(actor: TeacherPortalActor, id: number, input: { reason?: string | null; apply_to_series?: boolean }) {
    await this.assertFeature(actor.madrasaId);
    const result = await this.service.cancel(actor.madrasaId, this.scope(actor), id, {
      apply_to_series: input.apply_to_series ?? false,
      notify: false,
      reason: input.reason ?? null,
    });
    return { ...result, class: await this.itemById(actor, id) };
  }

  /** PUT /online-classes/:id/recording (past classes too). */
  async setRecording(actor: TeacherPortalActor, id: number, recordingUrl: string | null) {
    await this.assertFeature(actor.madrasaId);
    await this.service.setRecording(actor.madrasaId, this.scope(actor), id, recordingUrl);
    return this.itemById(actor, id);
  }

  private shapeAttendance(data: Awaited<ReturnType<OnlineClassService["attendance"]>>) {
    return {
      summary: data.summary,
      students: data.rows.map((r) => ({
        studentId: r.student_id,
        roll: r.roll,
        registrationNo: r.registration_no,
        nameBn: r.name,
        photo: r.photo_url,
        status: r.status,
        joinedAt: r.joined_at,
        source: r.source,
      })),
    };
  }

  /** GET /online-classes/:id/attendance */
  async attendance(actor: TeacherPortalActor, id: number) {
    await this.assertFeature(actor.madrasaId);
    return this.shapeAttendance(await this.service.attendance(actor.madrasaId, this.scope(actor), id));
  }

  /** PUT /online-classes/:id/attendance - manual marks (source MANUAL, markedById null). */
  async saveAttendance(actor: TeacherPortalActor, id: number, entries: Array<{ student_id: number; status: "PRESENT" | "LATE" | "ABSENT" }>) {
    await this.assertFeature(actor.madrasaId);
    const data = await this.service.saveAttendance(actor.madrasaId, this.scope(actor), id, { rows: entries });
    return this.shapeAttendance(data);
  }
}

export const teacherPortalOnlineClassService = new TeacherPortalOnlineClassService();
