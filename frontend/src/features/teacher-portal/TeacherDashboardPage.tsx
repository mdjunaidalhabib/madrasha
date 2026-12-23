import { Link } from "react-router-dom";
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  ClipboardPen,
  Clock3,
  FileText,
  Megaphone,
  ShieldCheck,
  UserRound,
  UsersRound,
  Wallet,
} from "lucide-react";
import { formatDate, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import {
  attendanceCount,
  timeRange,
  type DashboardClassAttendance,
  type Notice,
  type RoutineRow,
} from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import type { Duty, QpDashboardSummary } from "./teacherDutyQp.types";
import { DeadlineCountdown, DutyMiniRow } from "./TeacherDutyQpUi";
import { formatDeadline } from "./teacherDutyQpHooks";
import TeacherDashboardExtras from "./TeacherDashboardExtras";
import type { DashboardOnlineClass } from "./teacherOnlineMsg.types";

type Dashboard = {
  today?: {
    date?: string;
    weekday?: number | string;
    routine?: RoutineRow[];
    attendance?: { status?: string; inTime?: string | null; outTime?: string | null } | null;
  };
  monthAttendance?: Record<string, number> | null;
  marksPending?: { total?: number; draft?: number; submitted?: number; rejected?: number } | null;
  notices?: Notice[];
  pendingLeaves?: number;
  classAttendance?: DashboardClassAttendance[];
  canMarkAttendance?: boolean;
  nextDuties?: Duty[];
  dutyPendingConfirm?: number;
  questionPapers?: QpDashboardSummary | null;
  onlineClassesToday?: DashboardOnlineClass[];
  messages?: { sentToday?: number; lastSentAt?: string | null } | null;
};

export default function TeacherDashboardPage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const teacher = useTeacherAuthStore((s) => s.teacher);
  const { data, loading, error, reload } = useTeacherQuery<Dashboard>("/teacher-portal/dashboard", undefined, true);

  const routine = data?.today?.routine || [];
  const todayAttendance = data?.today?.attendance;
  const month = data?.monthAttendance;
  const pending = data?.marksPending;
  const pendingTotal = Number(pending?.total || 0);
  const notices = data?.notices || [];
  const pendingLeaves = Number(data?.pendingLeaves || 0);
  const classAttendance = data?.classAttendance || [];
  const canMark = data?.canMarkAttendance !== false;
  const dq = useText(teacherDutyQpText);
  const nextDuties = data?.nextDuties || [];
  const dutyPending = Number(data?.dutyPendingConfirm || 0);
  const qp = data?.questionPapers;
  const qpPending = Number(qp?.notStarted || 0) + Number(qp?.draft || 0) + Number(qp?.returned || 0);
  const showQp = Number(qp?.total || 0) > 0;
  const todayLabel = formatDate(data?.today?.date || new Date().toISOString(), lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const stats = [
    { key: "PRESENT", tone: "green", icon: CalendarCheck },
    { key: "ABSENT", tone: "rose", icon: CalendarCheck },
    { key: "LATE", tone: "orange", icon: Clock3 },
    { key: "LEAVE", tone: "purple", icon: ClipboardList },
  ] as const;

  return (
    <div className="guardian-dashboard" aria-busy={loading}>
      <section className="guardian-welcome">
        <div className="guardian-welcome-copy">
          <span className="guardian-welcome-label">
            <BookOpen size={16} />
            {todayLabel}
          </span>
          <h2>
            {t.welcome}, {teacher?.name || t.teacher}
          </h2>
          <div className="guardian-student-meta">
            {teacher?.designation && <span>{teacher.designation}</span>}
            <span>{localizeDigits(teacher?.phone || "", lang)}</span>
          </div>
          <Link className="guardian-light-button" to={`${base}/marks`}>
            <ClipboardPen size={16} />
            {t.goToMarks}
          </Link>
        </div>
        <div className="guardian-welcome-art" aria-hidden="true">
          <div className="guardian-student-portrait">
            {teacher?.photo ? <img src={teacher.photo} alt="" /> : <UserRound size={64} strokeWidth={1.3} />}
          </div>
        </div>
      </section>

      {error && <LoadError onRetry={() => void reload()} />}

      {/* Class teacher: today's roll call comes first - it is a daily task */}
      {!loading && classAttendance.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {classAttendance.map((c) => {
            const href = `${base}/class-attendance?class=${c.classId}`;
            const todo = !c.marked;
            return (
              <Link
                key={c.classId}
                to={href}
                className={`flex items-center gap-4 rounded-2xl border p-4 shadow-sm transition hover:shadow-md sm:p-5 ${
                  todo ? "border-orange-200 bg-orange-50" : "border-emerald-200 bg-emerald-50"
                }`}
              >
                <span
                  className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
                    todo ? "bg-orange-100 text-orange-700" : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  <UsersRound size={24} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">{todo ? t.ca.todayNotTaken : t.ca.todayTaken}</p>
                  <p className="truncate text-sm text-slate-600">
                    {c.className}
                    {c.total != null ? ` · ${t.ca.total}: ${n(c.total)}` : ""}
                  </p>
                  {!todo && (
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-white px-2 py-0.5 text-emerald-700">
                        {t.ca.status.PRESENT}: {n(c.present || 0)}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-rose-700">
                        {t.ca.status.ABSENT}: {n(c.absent || 0)}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-amber-700">
                        {t.ca.status.LATE}: {n(c.late || 0)}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-indigo-700">
                        {t.ca.status.LEAVE}: {n(c.leave || 0)}
                      </span>
                    </div>
                  )}
                </div>
                {todo && canMark ? (
                  <span className="shrink-0 rounded-xl bg-orange-600 px-3 py-2 text-sm font-semibold text-white">
                    {t.ca.takeNow}
                  </span>
                ) : (
                  <span className="hidden text-sm font-semibold text-emerald-800 sm:inline">{t.ca.viewSheet} →</span>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* Marks pending - the most important call to action */}
      <Link
        to={`${base}/marks`}
        className={`flex items-center gap-4 rounded-2xl border p-4 shadow-sm transition hover:shadow-md sm:p-5 ${
          pendingTotal > 0 ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"
        }`}
      >
        <span
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
            pendingTotal > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
          }`}
        >
          <ClipboardPen size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-900">{t.marksPendingTitle}</p>
          <p className="text-sm text-slate-600">
            {loading ? t.loading : pendingTotal > 0 ? t.marksPendingHint(n(pendingTotal)) : t.marksAllDone}
          </p>
          {!loading && pending && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-white px-2 py-0.5 text-amber-700">
                {t.drafts}: {n(pending.draft || 0)}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-rose-700">
                {t.returned}: {n(pending.rejected || 0)}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-blue-700">
                {t.submittedShort}: {n(pending.submitted || 0)}
              </span>
            </div>
          )}
        </div>
        <span className="hidden text-sm font-semibold text-emerald-800 sm:inline">{t.goToMarks} →</span>
      </Link>

      {!loading && (
        <TeacherDashboardExtras base={base} classes={data?.onlineClassesToday || []} messages={data?.messages} />
      )}

      {/* Exam duties + question papers (only when there is something) */}
      {!loading && (nextDuties.length > 0 || showQp) && (
        <div className="grid gap-3 lg:grid-cols-2">
          {nextDuties.length > 0 && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                  <ShieldCheck size={22} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">{dq.duty.nextDuty}</p>
                  <p className="text-sm text-slate-600">
                    {dutyPending > 0 ? (
                      <span className="font-semibold text-amber-700">{dq.duty.pendingConfirm(n(dutyPending))}</span>
                    ) : (
                      dq.duty.status.CONFIRMED
                    )}
                  </p>
                </div>
                <Link to={`${base}/duties`} className="shrink-0 text-sm font-semibold text-indigo-700">
                  {t.viewAll} →
                </Link>
              </div>
              <div className="space-y-2">
                {nextDuties.slice(0, 3).map((duty) => (
                  <div key={duty.id} className="rounded-xl bg-white">
                    <DutyMiniRow duty={duty} base={base} />
                  </div>
                ))}
              </div>
            </section>
          )}
          {showQp && (
            <Link
              to={`${base}/question-papers`}
              className={`flex items-center gap-4 rounded-2xl border p-4 shadow-sm transition hover:shadow-md sm:p-5 ${
                qpPending > 0 ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"
              }`}
            >
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
                  qpPending > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
                }`}
              >
                <FileText size={24} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{dq.qp.dashTitle}</p>
                <p className="text-sm text-slate-600">
                  {qpPending > 0 ? dq.qp.dashPending(n(qpPending)) : dq.qp.dashAllDone}
                </p>
                {qpPending > 0 && qp?.nextDeadline && (
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {dq.qp.dashNextDeadline}: <strong>{formatDeadline(qp.nextDeadline, lang)}</strong>
                    <DeadlineCountdown deadline={qp.nextDeadline} />
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-white px-2 py-0.5 text-rose-700">
                    {dq.qp.dashReturned}: {n(qp?.returned || 0)}
                  </span>
                  {Number(qp?.overdue || 0) > 0 && (
                    <span className="rounded-full bg-white px-2 py-0.5 text-rose-700">
                      {dq.qp.dashOverdue}: {n(qp?.overdue || 0)}
                    </span>
                  )}
                  <span className="rounded-full bg-white px-2 py-0.5 text-blue-700">
                    {dq.qp.dashSubmitted}: {n(Number(qp?.submitted || 0) + Number(qp?.approved || 0))}
                  </span>
                </div>
              </div>
              <span className="hidden text-sm font-semibold text-emerald-800 sm:inline">{dq.qp.dashGo} →</span>
            </Link>
          )}
        </div>
      )}

      <div className="guardian-stats">
        {stats.map(({ key, tone, icon: Icon }) => (
          <Link to={`${base}/attendance`} className={`guardian-stat guardian-tone-${tone}`} key={key}>
            <div className="guardian-stat-top">
              <span>{t.attendanceStatus[key]}</span>
              <span className="guardian-stat-icon">
                <Icon size={22} strokeWidth={1.7} />
              </span>
            </div>
            {loading ? <div className="guardian-stat-skeleton" /> : <strong>{n(attendanceCount(month, key))}</strong>}
            <p>{t.monthSummary}</p>
          </Link>
        ))}
      </div>

      <div className="guardian-overview-grid">
        <section className="guardian-card">
          <div className="guardian-card-heading">
            <h2>{t.todayClasses}</h2>
            <Link to={`${base}/routine`}>{t.viewAll}</Link>
          </div>
          {loading ? (
            <LoadingBlock />
          ) : routine.length === 0 ? (
            <p className="guardian-empty">
              <CalendarDays size={28} />
              {t.noClassToday}
            </p>
          ) : (
            <div className="guardian-exams">
              {routine.map((row, index) => (
                <div className="guardian-exam" key={row.id ?? index}>
                  <div className="guardian-exam-date">
                    <strong>{n(row.startTime || row.period || index + 1)}</strong>
                    <span>{row.endTime ? n(row.endTime) : ""}</span>
                  </div>
                  <div>
                    <h3>{row.bookName || row.subject}</h3>
                    <p>{row.className}</p>
                    {(row.startTime || row.endTime) && <span>{n(timeRange(row.startTime, row.endTime))}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="guardian-card">
          <div className="guardian-card-heading">
            <h2>{t.todayAttendance}</h2>
            <Link to={`${base}/attendance`}>{t.viewAll}</Link>
          </div>
          {loading ? (
            <LoadingBlock />
          ) : !todayAttendance?.status ? (
            <p className="guardian-empty">
              <CalendarCheck size={28} />
              {t.notMarkedYet}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-4 p-1">
              <span className="rounded-full bg-emerald-50 px-4 py-2 text-lg font-bold text-emerald-700">
                {t.attendanceStatus[todayAttendance.status] || todayAttendance.status}
              </span>
              {todayAttendance.inTime && (
                <span className="text-sm text-slate-600">
                  {t.inTime}: <strong>{n(todayAttendance.inTime)}</strong>
                </span>
              )}
              {todayAttendance.outTime && (
                <span className="text-sm text-slate-600">
                  {t.outTime}: <strong>{n(todayAttendance.outTime)}</strong>
                </span>
              )}
            </div>
          )}
          <Link
            to={`${base}/leave`}
            className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm hover:bg-slate-50"
          >
            <ClipboardList size={18} className="text-slate-500" />
            <span className="flex-1">
              <strong className="block text-slate-800">{t.pendingLeaves}</strong>
              <span className="text-slate-500">
                {pendingLeaves > 0 ? t.pendingLeavesHint(n(pendingLeaves)) : t.noPendingLeaves}
              </span>
            </span>
          </Link>
          <Link
            to={`${base}/payslips`}
            className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm hover:bg-slate-50"
          >
            <Wallet size={18} className="text-slate-500" />
            <strong className="flex-1 text-slate-800">{t.payslips}</strong>
          </Link>
        </section>

        <section className="guardian-card" style={{ gridColumn: "1 / -1" }}>
          <div className="guardian-card-heading">
            <h2>{t.latestNotices}</h2>
            <Link to={`${base}/notices`}>{t.viewAll}</Link>
          </div>
          {loading ? (
            <LoadingBlock />
          ) : notices.length === 0 ? (
            <p className="guardian-empty">
              <Megaphone size={28} />
              {t.noNotices}
            </p>
          ) : (
            <div className="guardian-notice-list">
              {notices.slice(0, 5).map((notice) => (
                <Link to={`${base}/notices`} key={notice.id}>
                  <span className="guardian-notice-icon">
                    <Megaphone size={17} />
                  </span>
                  <div>
                    <h3>{notice.title}</h3>
                    {notice.content && <p>{notice.content}</p>}
                    {notice.publishedAt && (
                      <time dateTime={notice.publishedAt}>{formatDate(notice.publishedAt, lang)}</time>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
