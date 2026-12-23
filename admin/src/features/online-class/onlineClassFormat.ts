import { localizeDigits, type Lang } from "@madrasha/shared-ui/src/i18n";
import type { ClassState, OnlineClassDTO, Platform } from "./onlineClass.types";
import type { OnlineClassText } from "./onlineClass.text";

/**
 * Every day boundary and displayed time of the অনলাইন ক্লাস module is
 * Asia/Dhaka (API.md) regardless of the browser's own zone. Dhaka is a fixed
 * UTC+6 with no DST, so shifting the epoch and reading the UTC fields is exact.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

const JOIN_EARLY_MS = 10 * 60 * 1000;
const SOON_WINDOW_MS = 60 * 60 * 1000;

type DhakaParts = { y: number; m: number; d: number; h: number; min: number; weekday: number };

export function dhakaParts(value: string | number | Date): DhakaParts | null {
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return null;
  const s = new Date(ms + DHAKA_OFFSET_MS);
  return {
    y: s.getUTCFullYear(),
    m: s.getUTCMonth() + 1,
    d: s.getUTCDate(),
    h: s.getUTCHours(),
    min: s.getUTCMinutes(),
    weekday: s.getUTCDay(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of the instant, in Dhaka. */
export function dhakaDateKey(value: string | number | Date = Date.now()): string {
  const p = dhakaParts(value);
  return p ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : "";
}

/** HH:mm (24h) of the instant, in Dhaka - for <input type="time">. */
export function dhakaTimeKey(value: string | number | Date): string {
  const p = dhakaParts(value);
  return p ? `${pad(p.h)}:${pad(p.min)}` : "";
}

/** Adds whole days to a YYYY-MM-DD key (calendar math, zone-free). */
export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1) + days * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function daysBetweenKeys(a: string, b: string): number {
  const toMs = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((toMs(b) - toMs(a)) / 86_400_000);
}

/** Weekday (0=Sun) of a YYYY-MM-DD key. */
export function weekdayOfKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

function periodWord(hour: number, t: OnlineClassText): string {
  const p = t.common.period;
  if (hour >= 4 && hour < 6) return p.dawn;
  if (hour >= 6 && hour < 12) return p.morning;
  if (hour >= 12 && hour < 15) return p.noon;
  if (hour >= 15 && hour < 18) return p.afternoon;
  if (hour >= 18 && hour < 20) return p.evening;
  return p.night;
}

/** "সকাল ৮:০০" (bn) / "8:00 AM" (en) from hour+minute. */
export function formatClock(hour: number, minute: number, lang: Lang, t: OnlineClassText): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const digits = localizeDigits(`${h12}:${pad(minute)}`, lang);
  if (lang === "bn") return `${periodWord(hour, t)} ${digits}`;
  return `${digits} ${hour < 12 ? "AM" : "PM"}`;
}

export function formatTime(value: string | number | Date, lang: Lang, t: OnlineClassText): string {
  const p = dhakaParts(value);
  return p ? formatClock(p.h, p.min, lang, t) : "";
}

/** "HH:mm" -> "সকাল ৮:০০". */
export function formatTimeKey(key: string, lang: Lang, t: OnlineClassText): string {
  const [h, m] = key.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  return formatClock(h, m, lang, t);
}

/** "সকাল ৮:০০ – ৮:৪৫" - the period word is repeated only when it changes. */
export function formatTimeRange(start: string, end: string, lang: Lang, t: OnlineClassText): string {
  const a = dhakaParts(start);
  const b = dhakaParts(end);
  if (!a || !b) return "";
  const from = formatClock(a.h, a.min, lang, t);
  const to = formatClock(b.h, b.min, lang, t);
  if (lang === "bn" && periodWord(a.h, t) === periodWord(b.h, t)) {
    const h12 = b.h % 12 === 0 ? 12 : b.h % 12;
    return `${from} – ${localizeDigits(`${h12}:${pad(b.min)}`, lang)}`;
  }
  return `${from} – ${to}`;
}

/** "রবিবার, ৭ ডিসেম্বর" (+ year when not the current one). */
export function formatDayDate(value: string | number | Date, lang: Lang, t: OnlineClassText, withWeekday = true): string {
  const p = dhakaParts(value);
  if (!p) return "";
  return formatKeyDate(`${p.y}-${pad(p.m)}-${pad(p.d)}`, lang, t, withWeekday);
}

export function formatKeyDate(key: string, lang: Lang, t: OnlineClassText, withWeekday = true): string {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return "";
  const currentYear = dhakaParts(Date.now())?.y;
  const month = t.common.months[m - 1] ?? "";
  const dayMonth = lang === "bn" ? `${localizeDigits(d, lang)} ${month}` : `${month} ${d}`;
  const withYear = y !== currentYear ? `${dayMonth}, ${localizeDigits(y, lang)}` : dayMonth;
  return withWeekday ? `${t.common.weekdaysLong[weekdayOfKey(key)]}, ${withYear}` : withYear;
}

/** "আজ" / "আগামীকাল" / "গতকাল" or the weekday+date. */
export function formatRelativeDay(value: string, lang: Lang, t: OnlineClassText): string {
  const key = dhakaDateKey(value);
  const today = dhakaDateKey();
  const diff = daysBetweenKeys(today, key);
  if (diff === 0) return t.common.today;
  if (diff === 1) return t.common.tomorrow;
  if (diff === -1) return t.common.yesterday;
  return formatKeyDate(key, lang, t);
}

export function formatDuration(minutes: number, lang: Lang, t: OnlineClassText): string {
  const n = Math.max(0, Math.round(minutes || 0));
  if (n < 60) return t.common.minutes(localizeDigits(n, lang));
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? t.common.hoursMinutes(localizeDigits(h, lang), localizeDigits(m, lang)) : t.common.hours(localizeDigits(h, lang));
}

/** Contract state derived from the clock, so chips move on between refreshes. */
export function effectiveState(cls: Pick<OnlineClassDTO, "status" | "starts_at" | "ends_at" | "state">, now: number): ClassState {
  if (cls.status === "CANCELLED") return "CANCELLED";
  const start = new Date(cls.starts_at).getTime();
  const end = new Date(cls.ends_at).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return cls.state;
  if (now > end) return "ENDED";
  if (now >= start - JOIN_EARLY_MS) return "LIVE";
  if (start - now <= SOON_WINDOW_MS) return "SOON";
  return "SCHEDULED";
}

export function minutesUntil(value: string, now: number): number {
  return Math.ceil((new Date(value).getTime() - now) / 60_000);
}

export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function formatFileSize(bytes: number | null | undefined, lang: Lang): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return localizeDigits(`${Math.max(1, Math.round(bytes / 1024))} KB`, lang);
  return localizeDigits(`${(bytes / (1024 * 1024)).toFixed(1)} MB`, lang);
}

/** "মিজানুস সরফ" or the class name when no book - the class's headline. */
export function classHeadline(cls: Pick<OnlineClassDTO, "book_name" | "title" | "class_name">): string {
  return cls.book_name || cls.title || cls.class_name;
}

/** "মিজান (ক)" - class with its section. */
export function classWithSection(cls: Pick<OnlineClassDTO, "class_name" | "section_name">): string {
  return cls.section_name ? `${cls.class_name} (${cls.section_name})` : cls.class_name;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Client copy of the backend's link rule - returns the error key or null. */
export function meetingUrlError(value: string, platform: Platform): "urlRequired" | "urlInvalid" | "urlMeet" | "urlZoom" | null {
  const raw = value.trim();
  if (!raw) return "urlRequired";
  if (!isHttpUrl(raw)) return "urlInvalid";
  const host = new URL(raw).hostname.toLowerCase();
  if (platform === "GOOGLE_MEET" && host !== "meet.google.com") return "urlMeet";
  if (platform === "ZOOM" && host !== "zoom.us" && !host.endsWith(".zoom.us")) return "urlZoom";
  return null;
}

export function openInNewTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Name of the teacher who created the class from the teacher portal, or null (admin-created). */
export function portalCreatorName(cls: OnlineClassDTO): string | null {
  const id = cls.created_by_teacher_id ?? cls.createdByTeacherId ?? null;
  const name = (cls.created_by_teacher_name ?? cls.createdByTeacherName ?? "").trim();
  if (!id && !name) return null;
  return name || cls.teacher_name || null;
}
