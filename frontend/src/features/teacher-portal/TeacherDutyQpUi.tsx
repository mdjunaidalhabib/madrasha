import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight, Clock3, DoorOpen, Info, MessageSquareText, Timer, UsersRound } from "lucide-react";
import Badge, { type BadgeTone } from "@madrasha/shared-ui/src/components/ui/Badge";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import { localIsoDate, timeRange } from "./teacherPortal.types";
import { deadlineLeft, type Duty, type QpStatus } from "./teacherDutyQp.types";
import { roomLabel, useDutyDateLabel } from "./teacherDutyQpHooks";

const QP_TONE: Record<QpStatus, BadgeTone> = {
  NOT_STARTED: "slate",
  DRAFT: "yellow",
  SUBMITTED: "blue",
  APPROVED: "green",
  RETURNED: "red",
};

export function QpStatusChip({ status }: { status: QpStatus | string | null | undefined }) {
  const t = useText(teacherDutyQpText).qp;
  const key = (status || "NOT_STARTED") as QpStatus;
  return <Badge tone={QP_TONE[key] || "slate"}>{t.status[key] || key}</Badge>;
}

/** "আর ২ দিন" / "সময় শেষ" (red) / nothing when there is no deadline. */
export function DeadlineCountdown({ deadline, done }: { deadline: string | null | undefined; done?: boolean }) {
  const t = useText(teacherDutyQpText).qp;
  const lang = useLang();
  const left = deadlineLeft(deadline);
  if (!left || done) return null;
  if (left.overdue) return <Badge tone="red">{t.timeUp}</Badge>;
  const label = left.hours < 24 ? t.hoursLeft(localizeDigits(left.hours, lang)) : t.daysLeft(localizeDigits(left.days, lang));
  return (
    <Badge tone={left.days <= 2 ? "yellow" : "slate"}>
      <Timer size={12} className="me-1" />
      {label}
    </Badge>
  );
}


export function DutyRoleChip({ role }: { role: string }) {
  const t = useText(teacherDutyQpText).duty;
  return <Badge tone={role === "CHIEF" ? "purple" : "slate"}>{t.role[role] || role}</Badge>;
}

export function DutyStatusChip({ status }: { status: string }) {
  const t = useText(teacherDutyQpText).duty;
  const tone: BadgeTone = status === "CONFIRMED" ? "green" : status === "CANCELLED" ? "red" : "yellow";
  return (
    <Badge tone={tone}>
      {status === "CONFIRMED" && <CheckCircle2 size={12} className="me-1" />}
      {t.status[status] || status}
    </Badge>
  );
}


/** Body of one duty (shared by the list card and the detail page). */
export function DutyInfo({ duty, full }: { duty: Duty; full?: boolean }) {
  const t = useText(teacherDutyQpText).duty;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const room = roomLabel(duty);
  const roomExtra = [
    duty.room?.code && duty.room?.name ? `${t.roomCode}: ${duty.room.code}` : "",
    duty.room?.floor != null && duty.room?.floor !== "" ? `${t.floor}: ${duty.room.floor}` : "",
    duty.room?.location ? duty.room.location : "",
  ].filter(Boolean);
  const co = duty.coInvigilators || [];
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <DutyRoleChip role={String(duty.role)} />
        <DutyStatusChip status={String(duty.status)} />
      </div>
      <div>
        <p className="font-bold text-slate-900">{duty.subject || duty.examName}</p>
        <p className="text-sm text-slate-600">
          {duty.examName}
          {duty.className ? ` · ${duty.className}` : ""}
          {duty.divisionName ? ` (${duty.divisionName})` : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-slate-700">
        {(duty.startTime || duty.endTime) && (
          <span className="inline-flex items-center gap-1.5">
            <Clock3 size={15} className="text-slate-400" />
            {n(timeRange(duty.startTime, duty.endTime))}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <DoorOpen size={15} className="text-slate-400" />
          {room ? (
            <>
              <strong className="font-semibold">
                {t.room}: {n(room)}
              </strong>
              {roomExtra.length > 0 && <span className="text-slate-500">· {n(roomExtra.join(" · "))}</span>}
            </>
          ) : (
            <span className="text-slate-500">{t.noRoom}</span>
          )}
        </span>
        {duty.candidateCount ? (
          <span className="inline-flex items-center gap-1.5">
            <UsersRound size={15} className="text-slate-400" />
            {t.candidates(n(duty.candidateCount))}
          </span>
        ) : null}
      </div>
      {co.length > 0 && (
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-700">{t.coInvigilators}: </span>
          {co
            .map((c) => `${c.name}${c.role ? ` (${t.role[String(c.role)] || c.role})` : ""}${c.type === "STAFF" ? ` · ${t.staff}` : ""}`)
            .join(", ")}
        </p>
      )}
      {duty.instructions && (full || duty.instructions.length < 180) && (
        <p className="flex items-start gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-sm text-sky-800">
          <Info size={15} className="mt-0.5 shrink-0" />
          <span className="whitespace-pre-line">
            <strong>{t.instructions}:</strong> {duty.instructions}
          </span>
        </p>
      )}
      {duty.notes && (
        <p className="flex items-start gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700">
          <MessageSquareText size={15} className="mt-0.5 shrink-0" />
          <span className="whitespace-pre-line">
            <strong>{t.notes}:</strong> {duty.notes}
          </span>
        </p>
      )}
    </div>
  );
}

/** Compact row for the dashboard. */
export function DutyMiniRow({ duty, base }: { duty: Duty; base: string }) {
  const t = useText(teacherDutyQpText).duty;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const dateLabel = useDutyDateLabel();
  const isToday = duty.date?.slice(0, 10) === localIsoDate();
  const room = roomLabel(duty);
  return (
    <Link
      to={`${base}/duties/${duty.id}`}
      className={`flex items-center gap-3 rounded-xl border p-3 text-sm transition hover:bg-slate-50 ${
        isToday ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">
          {isToday ? `${t.today} · ` : ""}
          {dateLabel(duty.date)}
        </p>
        <p className="truncate text-slate-600">
          {n(timeRange(duty.startTime, duty.endTime))}
          {room ? ` · ${t.room}: ${n(room)}` : ""}
          {duty.subject ? ` · ${duty.subject}` : ""}
        </p>
      </div>
      <DutyStatusChip status={String(duty.status)} />
      <ChevronRight size={16} className="shrink-0 text-slate-400 rtl:rotate-180" />
    </Link>
  );
}
