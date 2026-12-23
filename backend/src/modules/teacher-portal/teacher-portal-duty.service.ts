import { NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { tenantClassName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { dateOnly, todayLocal } from "../attendance/core/attendance-calendar";
import { TEACHER_PORTAL_ACTIVITY } from "./teacher-portal.constants";
import { DutyRow, teacherPortalDutyRepository, TeacherPortalDutyRepository } from "./teacher-portal-duty.repository";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { TeacherPortalActor } from "./teacher-portal.types";

export type DutyScope = "upcoming" | "past";

export interface DutyView {
  id: number;
  examId: number;
  examName: string;
  date: string;
  startTime: string;
  endTime: string;
  className: string | null;
  divisionName: string | null;
  subject: string;
  room: { name: string; code: string; floor: string | null; location: string | null } | null;
  roomNo: string | null;
  role: "CHIEF" | "ASSISTANT";
  status: "ASSIGNED" | "CONFIRMED";
  notes: string | null;
  instructions: string | null;
  coInvigilators: Array<{ name: string; role: "CHIEF" | "ASSISTANT"; type: "TEACHER" | "STAFF" }>;
  candidateCount: number;
}

const PAST_LIMIT = 100;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const seatOrder = new Intl.Collator("en", { numeric: true });

/** গার্ড ডিউটি (exam invigilation) in the শিক্ষক পোর্টাল - read + confirm only. */
export class TeacherPortalDutyService {
  constructor(
    private readonly repository: TeacherPortalDutyRepository = teacherPortalDutyRepository,
    private readonly portal: TeacherPortalRepository = teacherPortalRepository,
    private readonly today: () => string = () => todayLocal(),
  ) {}

  async list(actor: TeacherPortalActor, scope: DutyScope = "upcoming", take?: number): Promise<DutyView[]> {
    const today = dateOnly(this.today());
    const rows = await this.repository.findDuties(
      actor.madrasaId,
      actor.teacherId,
      scope === "past" ? { before: today } : { from: today },
      scope === "past" ? take ?? PAST_LIMIT : take,
    );
    return this.views(actor, rows);
  }

  /** Dashboard: next 3 duties + how many still wait for my confirmation. */
  async overview(actor: TeacherPortalActor) {
    const upcoming = await this.list(actor, "upcoming");
    return {
      nextDuties: upcoming.slice(0, 3),
      dutyPendingConfirm: upcoming.filter((d) => d.status === "ASSIGNED").length,
    };
  }

  private async findOwn(actor: TeacherPortalActor, id: number) {
    const [row] = await this.repository.findDuties(actor.madrasaId, actor.teacherId, { id });
    if (!row) throw new NotFoundError(t({ bn: "ডিউটি পাওয়া যায়নি", en: "Duty not found" }));
    return row;
  }

  async detail(actor: TeacherPortalActor, id: number) {
    const row = await this.findOwn(actor, id);
    const [view] = await this.views(actor, [row]);
    const seats = await this.repository.findSeats(actor.madrasaId, row.examRoutine.id, row.examRoutine.roomId ?? null);
    return {
      ...view,
      seats: seats
        .map((s) => ({
          seatNo: s.seatNo,
          roll: s.examCandidate.student?.roll ?? null,
          registrationNo: s.examCandidate.student?.registrationNo ?? s.examCandidate.registrationNo ?? null,
          nameBn: s.examCandidate.student?.nameBn ?? null,
          className: tenantClassName(s.examCandidate.class),
        }))
        .sort((a, b) => seatOrder.compare(a.seatNo, b.seatNo)),
    };
  }

  /** ASSIGNED → CONFIRMED (already CONFIRMED = no-op). */
  async confirm(actor: TeacherPortalActor, id: number) {
    const row = await this.findOwn(actor, id);
    if (row.status === "ASSIGNED") {
      const result = await this.repository.setConfirmed(actor.madrasaId, id);
      if (result.count > 0) {
        try {
          await this.portal.logPortalActivity({
            madrasaId: actor.madrasaId,
            action: "UPDATE",
            entity: TEACHER_PORTAL_ACTIVITY.DUTY_CONFIRM,
            entityId: id,
            details: {
              teacherId: actor.teacherId,
              teacherName: actor.name ?? null,
              examName: row.examRoutine.exam.name,
              date: ymd(row.examRoutine.examDate),
              subject: row.examRoutine.subject,
              startTime: row.examRoutine.startTime,
              className: tenantClassName(row.examRoutine.class),
            },
          });
        } catch (err) {
          logger.error("Teacher portal duty confirm activity log failed", err);
        }
      }
    }
    const fresh = await this.findOwn(actor, id);
    const [view] = await this.views(actor, [fresh]);
    return view;
  }

  private async views(actor: TeacherPortalActor, rows: DutyRow[]): Promise<DutyView[]> {
    if (!rows.length) return [];
    const { madrasaId } = actor;
    const routineIds = [...new Set(rows.map((r) => r.examRoutine.id))];
    const [others, seatCounts] = await Promise.all([
      this.repository.findSlotInvigilators(madrasaId, routineIds),
      this.repository.seatCounts(madrasaId, routineIds),
    ]);
    const [teacherNames, staffNames] = await Promise.all([
      this.repository.teacherNames(madrasaId, [...new Set(others.filter((o) => o.invigilatorType === "TEACHER").map((o) => o.invigilatorId))]),
      this.repository.staffNames(madrasaId, [...new Set(others.filter((o) => o.invigilatorType === "STAFF").map((o) => o.invigilatorId))]),
    ]);

    const candidateCache = new Map<string, Promise<number>>();
    const candidateCount = (r: DutyRow["examRoutine"]) => {
      const seats = seatCounts.filter((s) => s.examRoutineId === r.id);
      if (seats.length) {
        const inRoom = r.roomId ? seats.filter((s) => s.roomId === r.roomId) : seats;
        return Promise.resolve(inRoom.reduce((sum, s) => sum + s.count, 0));
      }
      const key = `${r.examId}:${r.classId}:${r.divisionId ?? ""}`;
      if (!candidateCache.has(key)) candidateCache.set(key, this.repository.countCandidates(madrasaId, r.examId, r.classId, r.divisionId ?? null));
      return candidateCache.get(key)!;
    };

    return Promise.all(
      rows.map(async (row) => {
        const r = row.examRoutine;
        return {
          id: row.id,
          examId: r.examId,
          examName: r.exam.name,
          date: ymd(r.examDate),
          startTime: r.startTime,
          endTime: r.endTime,
          className: tenantClassName(r.class),
          divisionName: tenantDivisionName(r.division) ?? tenantDivisionName(r.class.division),
          subject: r.subject,
          room: r.room ? { name: r.room.name, code: r.room.code, floor: r.room.floor ?? null, location: r.room.location ?? null } : null,
          roomNo: r.roomNo ?? null,
          role: row.role,
          status: row.status === "CONFIRMED" ? "CONFIRMED" : "ASSIGNED",
          notes: row.notes ?? null,
          instructions: r.instructions ?? null,
          coInvigilators: others
            .filter((o) => o.examRoutineId === r.id && o.id !== row.id)
            .map((o) => ({
              name: (o.invigilatorType === "TEACHER" ? teacherNames : staffNames).get(o.invigilatorId) ?? "—",
              role: o.role,
              type: o.invigilatorType,
            })),
          candidateCount: await candidateCount(r),
        } satisfies DutyView;
      }),
    );
  }
}

export const teacherPortalDutyService = new TeacherPortalDutyService();
