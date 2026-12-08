import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  Link2,
  NotebookPen,
  Play,
  ShieldCheck,
  UserRound,
  Video,
} from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { guardianText } from "../guardian.text";
import {
  classHeading,
  clockParts,
  countdown,
  formatClock,
  formatClockRange,
  formatDayDate,
  formatFileSize,
  minutesBetween,
  safeHttpUrl,
  startsSoon,
} from "./onlineClassTime";
import type { GuardianClassDTO, OnlineClassMaterial, OnlinePlatform } from "./onlineClass.types";

const ms = (iso: string) => new Date(iso).getTime();

export function PlatformTag({ platform }: { platform: OnlinePlatform }) {
  const t = useText(guardianText).oc;
  const tone = platform === "GOOGLE_MEET" ? "is-meet" : platform === "ZOOM" ? "is-zoom" : "";
  return <span className={`goc-platform ${tone}`}>{t.platform[platform] || t.platform.OTHER}</span>;
}

export function AttendanceTag({ status }: { status: GuardianClassDTO["my_attendance"] }) {
  const t = useText(guardianText);
  if (!status) return null;
  return (
    <span className={`goc-att is-${status.toLowerCase()}`}>
      {status !== "ABSENT" && <CheckCircle2 size={13} aria-hidden="true" />}
      {t.attendanceStatus[status] || status}
    </span>
  );
}

export function JoinButton({
  item,
  joining,
  onJoin,
  compact = false,
}: {
  item: GuardianClassDTO;
  joining: boolean;
  onJoin: (item: GuardianClassDTO) => void;
  compact?: boolean;
}) {
  const t = useText(guardianText).oc;
  return (
    <button
      type="button"
      className={`goc-join-btn ${compact ? "is-compact" : ""}`}
      disabled={joining}
      aria-busy={joining}
      onClick={() => onJoin(item)}
    >
      {joining ? <span className="goc-spinner" aria-hidden="true" /> : <Video size={compact ? 18 : 21} aria-hidden="true" />}
      {joining ? t.joining : compact ? t.join : t.joinClass}
    </button>
  );
}

/** Big card for a class whose join window is open. */
export function LiveClassCard({
  item,
  now,
  joining,
  onJoin,
}: {
  item: GuardianClassDTO;
  now: number;
  joining: boolean;
  onJoin: (item: GuardianClassDTO) => void;
}) {
  const g = useText(guardianText);
  const t = g.oc;
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);
  const start = ms(item.starts_at);
  const end = ms(item.ends_at);
  const started = now >= start;
  const progress = started ? Math.min(100, Math.max(0, ((now - start) / Math.max(1, end - start)) * 100)) : 0;
  const { name, topic } = classHeading(item);
  const attended = item.my_attendance === "PRESENT" || item.my_attendance === "LATE";
  return (
    <article className="goc-live" aria-label={`${started ? t.liveNow : t.opensSoon}: ${name}`}>
      <div className="goc-live-top">
        <span className={`goc-live-pill ${started ? "" : "is-opening"}`}>
          <i className="goc-pulse" aria-hidden="true" />
          {started ? t.liveNow : t.startsIn(countdown(start, now, lang, t))}
        </span>
        <PlatformTag platform={item.platform} />
      </div>
      <div className="goc-live-main">
        <div>
          <h3>{name}</h3>
          {topic && <p className="goc-topic">{topic}</p>}
          <div className="goc-meta">
            {item.teacher_name && (
              <span>
                <UserRound size={15} aria-hidden="true" />
                {item.teacher_name}
              </span>
            )}
            <span>
              <Clock3 size={15} aria-hidden="true" />
              {formatClockRange(item.starts_at, item.ends_at, lang, t.periods)}
            </span>
          </div>
          {started && (
            <>
              <div
                className="goc-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="goc-progress-label">
                <span>{t.runningFor(n(minutesBetween(start, now)))}</span>
                <span>{t.remaining(n(minutesBetween(now, end)))}</span>
              </div>
            </>
          )}
        </div>
        <div className="goc-live-action">
          <JoinButton item={item} joining={joining} onJoin={onJoin} />
          {attended ? (
            <p className="goc-join-note is-done">
              <CheckCircle2 size={15} aria-hidden="true" />
              {t.attendanceMarked(g.attendanceStatus[item.my_attendance!] || "")}
            </p>
          ) : (
            <p className="goc-join-note">
              <ShieldCheck size={15} aria-hidden="true" />
              {t.attendanceNote}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

/** One schedule row (today / next 7 days) with a ticking countdown chip. */
export function ClassRow({ item, now }: { item: GuardianClassDTO; now: number }) {
  const t = useText(guardianText).oc;
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);
  const { clock, period } = clockParts(item.starts_at, lang, t.periods);
  const { name, topic } = classHeading(item);
  const cancelled = item.state === "CANCELLED";
  const soon = !cancelled && startsSoon(item, now);
  return (
    <li className={`goc-row ${cancelled ? "is-cancelled" : soon ? "is-soon" : ""}`}>
      <div className="goc-row-time">
        <strong>{clock}</strong>
        <span>{period}</span>
      </div>
      <div className="goc-row-body">
        <h3>{name}</h3>
        <div className="goc-meta">
          {topic && <span>{topic}</span>}
          {item.teacher_name && <span>{item.teacher_name}</span>}
          <span>
            <PlatformTag platform={item.platform} />
          </span>
          <span>{t.minutes(n(item.duration_minutes))}</span>
        </div>
      </div>
      {cancelled ? (
        <span className="goc-chip is-cancelled">{t.cancelled}</span>
      ) : (
        <span
          className={`goc-chip ${soon ? "is-soon" : ""}`}
          title={t.opensAt(formatClock(item.join_opens_at, lang, t.periods))}
        >
          <Clock3 size={13} aria-hidden="true" />
          {countdown(ms(item.starts_at), now, lang, t)}
        </span>
      )}
    </li>
  );
}

function MaterialItem({ material }: { material: OnlineClassMaterial }) {
  const t = useText(guardianText).oc;
  const lang = useLang();
  const url = safeHttpUrl(material.url);
  const Icon = material.kind === "FILE" ? FileText : material.kind === "LINK" ? Link2 : NotebookPen;
  const size = material.kind === "FILE" ? formatFileSize(material.file_size, lang) : "";
  return (
    <li className={`goc-material ${material.kind === "TEXT" ? "is-text" : ""}`}>
      <span className="goc-material-icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="goc-material-body">
        <strong>{material.title}</strong>
        <small>
          {material.kind === "TEXT" ? t.homework : t.materialKinds[material.kind]}
          {size ? ` · ${size}` : ""}
        </small>
        {material.kind === "TEXT" && material.body && (
          <p className="goc-material-text">{material.body}</p>
        )}
      </div>
      {material.kind !== "TEXT" && url && (
        <a
          className="goc-link-btn"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          {...(material.kind === "FILE" ? { download: "" } : {})}
        >
          {material.kind === "FILE" ? <Download size={14} aria-hidden="true" /> : <ExternalLink size={14} aria-hidden="true" />}
          {material.kind === "FILE" ? t.download : t.openLink}
        </a>
      )}
    </li>
  );
}

/** A past class: play affordance, attendance and expandable materials. */
export function RecordingItem({ item }: { item: GuardianClassDTO }) {
  const t = useText(guardianText).oc;
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);
  const [open, setOpen] = useState(false);
  const recording = safeHttpUrl(item.recording_url);
  const materials = item.materials ?? [];
  const hasHomework = materials.some((m) => m.kind === "TEXT");
  const { name, topic } = classHeading(item);
  const panelId = `goc-materials-${item.id}`;
  const meta = [
    formatDayDate(item.starts_at, lang),
    t.minutes(n(item.duration_minutes)),
    item.teacher_name,
  ].filter(Boolean);
  return (
    <li className="goc-rec">
      <div className="goc-rec-head">
        {recording ? (
          <a
            className="goc-rec-play"
            href={recording}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.watchRecording}: ${name}`}
          >
            <Play size={18} fill="currentColor" aria-hidden="true" />
          </a>
        ) : (
          <span className="goc-rec-play is-none" title={t.noRecordingYet} aria-hidden="true">
            <FileText size={18} />
          </span>
        )}
        <div className="goc-rec-body">
          <h3>
            {name}
            {topic && <span> — {topic}</span>}
          </h3>
          <p>{meta.join(" · ")}</p>
        </div>
        <AttendanceTag status={item.my_attendance} />
      </div>
      {(recording || materials.length > 0) && (
        <div className="goc-rec-actions">
          {recording && (
            <a className="goc-link-btn" href={recording} target="_blank" rel="noopener noreferrer">
              <Play size={13} fill="currentColor" aria-hidden="true" />
              {t.watchRecording}
            </a>
          )}
          {materials.length > 0 && (
            <button
              type="button"
              className="goc-link-btn"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((value) => !value)}
            >
              <FileText size={14} aria-hidden="true" />
              {t.materials(n(materials.length))}
              <ChevronDown size={14} className="goc-caret" aria-hidden="true" />
            </button>
          )}
          {hasHomework && !open && (
            <span className="goc-hw-flag">
              <NotebookPen size={13} aria-hidden="true" />
              {t.hasHomework}
            </span>
          )}
        </div>
      )}
      {open && materials.length > 0 && (
        <ul className="goc-materials" id={panelId}>
          {materials.map((material) => (
            <MaterialItem key={material.id} material={material} />
          ))}
        </ul>
      )}
    </li>
  );
}
