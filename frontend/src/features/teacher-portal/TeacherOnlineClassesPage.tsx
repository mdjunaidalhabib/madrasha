import { useState } from "react";
import {
  Ban,
  CalendarClock,
  Check,
  Copy,
  KeyRound,
  Pencil,
  PlayCircle,
  Plus,
  UsersRound,
  Video,
} from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import Badge from "@madrasha/shared-ui/src/components/ui/Badge";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { formatClockRange, formatDayDate, useNow } from "../guardian/onlineClass/onlineClassTime";
import { teacherOnlineMsgText } from "./teacherOnlineMsg.text";
import { safeUrl, type TeacherOnlineClass, type TeacherOnlineClassList } from "./teacherOnlineMsg.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { AttendanceModal, CancelClassModal, OnlineClassFormModal, RecordingModal } from "./TeacherOnlineClassModals";

type Scope = "upcoming" | "past";
const ms = (iso: string) => new Date(iso).getTime();

export function PlatformBadge({ platform }: { platform: string }) {
  const t = useText(teacherOnlineMsgText);
  const tone = platform === "GOOGLE_MEET" ? "green" : platform === "ZOOM" ? "blue" : "slate";
  return <Badge tone={tone}>{t.platform[platform] || t.platform.OTHER}</Badge>;
}

export function PasswordCopy({ password }: { password: string }) {
  const t = useText(teacherOnlineMsgText);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable - the password is still visible
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700">
      <KeyRound size={13} aria-hidden="true" />
      {t.oc.password}: <code dir="ltr" className="font-mono font-semibold">{password}</code>
      <button
        type="button"
        onClick={() => void copy()}
        className="ms-1 rounded p-0.5 text-slate-500 hover:bg-white hover:text-slate-800"
        aria-label={copied ? t.copied : t.copy}
        title={copied ? t.copied : t.copy}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </span>
  );
}

function ClassCard({
  item,
  now,
  onEdit,
  onCancel,
  onRecording,
  onAttendance,
}: {
  item: TeacherOnlineClass;
  now: number;
  onEdit: () => void;
  onCancel: () => void;
  onRecording: () => void;
  onAttendance: () => void;
}) {
  const t = useText(teacherOnlineMsgText);
  const oc = t.oc;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const cancelled = item.status === "CANCELLED";
  const start = ms(item.startsAt);
  const end = ms(item.endsAt);
  const live = !cancelled && now >= start - 15 * 60_000 && now <= end;
  const started = now >= start;
  const ended = now > end || item.status === "ENDED";
  const joinUrl = safeUrl(item.meetingUrl);
  const recording = safeUrl(item.recordingUrl);
  const att = item.attendance;
  const heading = item.bookName || item.title || item.className || oc.title;
  const topic = item.bookName && item.title ? item.title : null;

  return (
    <article
      className={`rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${
        cancelled ? "opacity-70" : live ? "border-emerald-300 ring-2 ring-emerald-100" : ""
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className={`text-lg font-bold text-slate-900 ${cancelled ? "line-through" : ""}`}>{heading}</h3>
          {topic && <p className="text-sm text-slate-600">{topic}</p>}
          <p className="text-sm text-slate-500">{item.className}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {cancelled ? (
            <Badge tone="red">{oc.cancelled}</Badge>
          ) : live && started ? (
            <Badge tone="green">{oc.live}</Badge>
          ) : ended ? (
            <Badge tone="slate">{oc.ended}</Badge>
          ) : null}
          <PlatformBadge platform={item.platform} />
          {!item.createdByMe && <Badge tone="purple">{oc.createdByOther}</Badge>}
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <CalendarClock size={16} className="text-slate-400" aria-hidden="true" />
        <span className="font-medium">{formatDayDate(item.startsAt, lang)}</span>
        <span>· {formatClockRange(item.startsAt, item.endsAt, lang, t.periods)}</span>
        <span className="text-slate-500">({oc.minutes(n(item.durationMinutes))})</span>
      </p>

      {!cancelled && !ended && (joinUrl || item.meetingPassword) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {joinUrl && (
            <a
              href={joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm ${
                live ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <Video size={18} aria-hidden="true" />
              {oc.join}
            </a>
          )}
          {item.meetingPassword && <PasswordCopy password={item.meetingPassword} />}
        </div>
      )}

      {(started || ended) && !cancelled && att && (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-600">
          <UsersRound size={14} className="text-slate-400" aria-hidden="true" />
          {oc.attendanceCounts(n(att.present || 0), n(att.late || 0), n(att.absent || 0))}
          {att.total != null ? ` / ${n(att.total)}` : ""}
        </p>
      )}

      {recording && (
        <a
          href={recording}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline"
        >
          <PlayCircle size={16} aria-hidden="true" />
          {oc.recording}
        </a>
      )}

      {!cancelled && (
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
          {!started && (
            <>
              <button type="button" onClick={onEdit} className="tp-oc-action">
                <Pencil size={15} aria-hidden="true" />
                {oc.edit}
              </button>
              <button type="button" onClick={onCancel} className="tp-oc-action is-danger">
                <Ban size={15} aria-hidden="true" />
                {oc.cancelClass}
              </button>
            </>
          )}
          {started && (
            <button type="button" onClick={onAttendance} className="tp-oc-action">
              <UsersRound size={15} aria-hidden="true" />
              {oc.attendance}
            </button>
          )}
          {(started || ended) && (
            <button type="button" onClick={onRecording} className="tp-oc-action">
              <PlayCircle size={15} aria-hidden="true" />
              {recording ? oc.editRecording : oc.addRecording}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export default function TeacherOnlineClassesPage() {
  const t = useText(teacherOnlineMsgText);
  const oc = t.oc;
  const now = useNow();
  const [scope, setScope] = useState<Scope>("upcoming");
  const { data, loading, error, reload } = useTeacherQuery<TeacherOnlineClassList>(
    "/teacher-portal/online-classes",
    { scope },
    true,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherOnlineClass | null>(null);
  const [cancelling, setCancelling] = useState<TeacherOnlineClass | null>(null);
  const [recordingFor, setRecordingFor] = useState<TeacherOnlineClass | null>(null);
  const [attendanceFor, setAttendanceFor] = useState<TeacherOnlineClass | null>(null);
  const classes = data?.classes || [];
  const refresh = () => void reload();

  return (
    <div className="space-y-5">
      <PageHeader
        title={oc.title}
        subtitle={oc.subtitle}
        actions={
          data?.canCreate ? (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Plus size={18} aria-hidden="true" />
              {oc.newClass}
            </button>
          ) : undefined
        }
      />
      <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
        {(["upcoming", "past"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={scope === key}
            onClick={() => setScope(key)}
            className={`rounded-lg px-4 py-2 transition ${scope === key ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600"}`}
          >
            {key === "upcoming" ? oc.tabUpcoming : oc.tabPast}
          </button>
        ))}
      </div>
      {error && <LoadError onRetry={refresh} />}
      {loading && !data ? (
        <LoadingBlock />
      ) : !error && classes.length === 0 ? (
        <EmptyState title={scope === "upcoming" ? oc.emptyUpcoming : oc.emptyPast} hint={oc.emptyHint} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {classes.map((item) => (
            <ClassCard
              key={item.id}
              item={item}
              now={now}
              onEdit={() => {
                setEditing(item);
                setFormOpen(true);
              }}
              onCancel={() => setCancelling(item)}
              onRecording={() => setRecordingFor(item)}
              onAttendance={() => setAttendanceFor(item)}
            />
          ))}
        </div>
      )}
      <OnlineClassFormModal open={formOpen} editing={editing} onClose={() => setFormOpen(false)} onSaved={refresh} />
      <CancelClassModal item={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />
      <RecordingModal item={recordingFor} onClose={() => setRecordingFor(null)} onDone={refresh} />
      <AttendanceModal item={attendanceFor} onClose={() => setAttendanceFor(null)} onDone={refresh} />
    </div>
  );
}
