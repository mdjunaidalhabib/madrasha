import { useEffect, useState } from "react";
import { formatDate, localizeDigits, type Lang } from "@madrasha/shared-ui/src/i18n";
import type { GuardianClassDTO, GuardianClassesResponse } from "./onlineClass.types";

export const DHAKA_TZ = "Asia/Dhaka";
// Bangladesh is UTC+6 all year (no DST since 2009), so day boundaries and
// clock times can be read off a fixed offset instead of per-call Intl parsing.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const ms = (iso: string) => new Date(iso).getTime();
const dhaka = (time: number) => new Date(time + DHAKA_OFFSET_MS);

/** Calendar day number in Dhaka - equal numbers mean the same Dhaka date. */
export const dhakaDay = (time: number) => Math.floor((time + DHAKA_OFFSET_MS) / DAY);

/** Re-renders every `interval` ms (and when the tab becomes visible again,
 * since mobile browsers freeze timers in background tabs). */
export function useNow(interval = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, interval);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [interval]);
  return now;
}

export type DayPeriods = {
  dawn: string;
  morning: string;
  noon: string;
  afternoon: string;
  evening: string;
  night: string;
};

const periodOf = (hour: number): keyof DayPeriods =>
  hour >= 4 && hour < 6
    ? "dawn"
    : hour >= 6 && hour < 12
      ? "morning"
      : hour >= 12 && hour < 15
        ? "noon"
        : hour >= 15 && hour < 18
          ? "afternoon"
          : hour >= 18 && hour < 20
            ? "evening"
            : "night";

/** Clock time in Dhaka, split so the UI can stack it ("৮:০০" over "সকাল"). */
export function clockParts(iso: string, lang: Lang, periods: DayPeriods) {
  const d = dhaka(ms(iso));
  const hour = d.getUTCHours();
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  const clock = localizeDigits(`${hour % 12 || 12}:${minute}`, lang);
  const period = lang === "bn" ? periods[periodOf(hour)] : hour < 12 ? "AM" : "PM";
  return { clock, period, periodKey: lang === "bn" ? periodOf(hour) : period };
}

/** "সকাল ৮:০০" / "8:00 AM" */
export function formatClock(iso: string, lang: Lang, periods: DayPeriods) {
  const { clock, period } = clockParts(iso, lang, periods);
  return lang === "bn" ? `${period} ${clock}` : `${clock} ${period}`;
}

/** "সকাল ৮:০০–৮:৪৫" - the end repeats its period only when it differs. */
export function formatClockRange(start: string, end: string, lang: Lang, periods: DayPeriods) {
  const a = clockParts(start, lang, periods);
  const b = clockParts(end, lang, periods);
  const same = a.periodKey === b.periodKey;
  if (lang === "bn") return `${a.period} ${a.clock}–${same ? b.clock : `${b.period} ${b.clock}`}`;
  return same ? `${a.clock}–${b.clock} ${b.period}` : `${a.clock} ${a.period}–${b.clock} ${b.period}`;
}

/** Long weekday + date in Dhaka, e.g. "সোমবার, ৮ ডিসেম্বর". */
export const formatDayDate = (iso: string, lang: Lang) =>
  formatDate(iso, lang, { weekday: "long", day: "numeric", month: "long", timeZone: DHAKA_TZ });

export type CountdownText = {
  startingNow: string;
  inMinutes: (n: string) => string;
  inHours: (h: string, m: string) => string;
  inWholeHours: (h: string) => string;
  inDays: (n: string) => string;
};

/** Relative "৪৮ মিনিট পর" style countdown to `target`. */
export function countdown(target: number, now: number, lang: Lang, t: CountdownText) {
  const n = (value: number) => localizeDigits(value, lang);
  const diff = target - now;
  if (diff < MINUTE) return t.startingNow;
  const minutes = Math.ceil(diff / MINUTE);
  if (minutes < 60) return t.inMinutes(n(minutes));
  const days = dhakaDay(target) - dhakaDay(now);
  if (minutes < 24 * 60 && days <= 1) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? t.inHours(n(h), n(m)) : t.inWholeHours(n(h));
  }
  return t.inDays(n(Math.max(1, days)));
}

export const minutesBetween = (from: number, to: number) => Math.max(0, Math.round((to - from) / MINUTE));

/** Join window = [join_opens_at, ends_at]; the server re-checks on POST. */
export const isJoinOpen = (item: GuardianClassDTO, now: number) =>
  item.state !== "CANCELLED" && now >= ms(item.join_opens_at) && now <= ms(item.ends_at);

export const startsSoon = (item: GuardianClassDTO, now: number) =>
  ms(item.starts_at) - now <= 60 * MINUTE;

export type ClassBuckets = {
  live: GuardianClassDTO[];
  today: GuardianClassDTO[];
  upcoming: { day: number; iso: string; items: GuardianClassDTO[] }[];
  total: number;
};

/**
 * Re-buckets the server lists against the ticking clock, so a "today" class
 * moves into "এখন চলছে" the moment its join window opens and drops off once
 * it ends - without waiting for the next fetch.
 */
export function bucketClasses(data: GuardianClassesResponse | null, now: number): ClassBuckets {
  const seen = new Set<number>();
  const all = [...(data?.live ?? []), ...(data?.today ?? []), ...(data?.upcoming ?? [])]
    .filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)))
    .filter((item) => item.state !== "ENDED" && ms(item.ends_at) >= now)
    .sort((a, b) => ms(a.starts_at) - ms(b.starts_at));
  const today = dhakaDay(now);
  const buckets: ClassBuckets = { live: [], today: [], upcoming: [], total: 0 };
  for (const item of all) {
    if (isJoinOpen(item, now)) buckets.live.push(item);
    else if (dhakaDay(ms(item.starts_at)) <= today) buckets.today.push(item);
    else {
      const day = dhakaDay(ms(item.starts_at));
      const group = buckets.upcoming.find((g) => g.day === day);
      if (group) group.items.push(item);
      else buckets.upcoming.push({ day, iso: item.starts_at, items: [item] });
    }
  }
  buckets.total = all.filter((item) => item.state !== "CANCELLED").length;
  return buckets;
}

/** The single class the dashboard card should feature. */
export const featuredClass = (buckets: ClassBuckets) =>
  buckets.live[0] ??
  [...buckets.today, ...buckets.upcoming.flatMap((g) => g.items)].find(
    (item) => item.state !== "CANCELLED",
  ) ??
  null;

/** Only http(s) links are ever opened or rendered as href. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number | null, lang: Lang) {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${localizeDigits(rounded, lang)} ${units[unit]}`;
}

/** Subject first, then the topic - "মিজানুস সরফ" / "বাব-এ নাসারা". */
export const classHeading = (item: GuardianClassDTO) => ({
  name: item.book_name || item.title || item.class_name,
  topic: item.book_name && item.title ? item.title : null,
});
