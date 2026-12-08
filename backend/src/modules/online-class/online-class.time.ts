/**
 * Pure calendar/time helpers for online classes. Everything is evaluated in
 * an explicit IANA time zone (Asia/Dhaka by default), never the server's own
 * zone, so a backend running in UTC still puts "today" and "10:00" where a
 * Bangladeshi admin expects them.
 */
import { localDateString, localDayRangeUtc, tzOffsetMinutes } from "../attendance-device/time.util";
import { ONLINE_CLASS_TIMEZONE, WEEK_START_DAY } from "./online-class.constants";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const isValidDateString = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

export const isValidTimeString = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** UTC instant of wall-clock `date` + `time` ("HH:mm") in `timeZone`. */
export const zonedDateTimeToUtc = (date: string, time: string, timeZone: string = ONLINE_CLASS_TIMEZONE): Date => {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes so the offset is the one in force at the actual local instant.
  let offset = tzOffsetMinutes(timeZone, new Date(naive));
  offset = tzOffsetMinutes(timeZone, new Date(naive - offset * MINUTE_MS));
  return new Date(naive - offset * MINUTE_MS);
};

/** "YYYY-MM-DD" of `at` in `timeZone`. */
export const localDate = (at: Date, timeZone: string = ONLINE_CLASS_TIMEZONE): string => localDateString(at, timeZone);

/** "HH:mm" (24h) of `at` in `timeZone`. */
export const localTime = (at: Date, timeZone: string = ONLINE_CLASS_TIMEZONE): string => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
};

/** "YYYY-MM-DD" + n calendar days. */
export const addDays = (date: string, days: number): string =>
  new Date(new Date(`${date}T00:00:00.000Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);

/** 0 = Sunday ... 6 = Saturday of a calendar date (time-zone independent). */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00.000Z`).getUTCDay();

/** Whole calendar days from `from` to `to` (to - from). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime()) / DAY_MS);

/** [start, end) UTC instants of the local calendar day `date`. */
export const dayRange = (date: string, timeZone: string = ONLINE_CLASS_TIMEZONE) => localDayRangeUtc(date, timeZone);

/** [start, end) of the local day containing `now`. */
export const todayRange = (now: Date, timeZone: string = ONLINE_CLASS_TIMEZONE) => dayRange(localDate(now, timeZone), timeZone);

/** [start, end) of the local week (WEEK_START_DAY-based) containing `now`. */
export const weekRange = (now: Date, timeZone: string = ONLINE_CLASS_TIMEZONE, weekStartDay: number = WEEK_START_DAY) => {
  const today = localDate(now, timeZone);
  const back = (weekdayOf(today) - weekStartDay + 7) % 7;
  const first = addDays(today, -back);
  return { start: dayRange(first, timeZone).start, end: dayRange(addDays(first, 7), timeZone).start };
};

/** [start of `from`, end of `to`) for an inclusive local date range. */
export const dateRangeUtc = (from: string, to: string, timeZone: string = ONLINE_CLASS_TIMEZONE) => ({
  start: dayRange(from, timeZone).start,
  end: dayRange(to, timeZone).end,
});

export interface Occurrence {
  date: string;
  startsAt: Date;
  endsAt: Date;
}

export const occurrenceFor = (date: string, startTime: string, durationMinutes: number, timeZone: string = ONLINE_CLASS_TIMEZONE): Occurrence => {
  const startsAt = zonedDateTimeToUtc(date, startTime, timeZone);
  return { date, startsAt, endsAt: new Date(startsAt.getTime() + durationMinutes * MINUTE_MS) };
};

/**
 * Every date in [startDate, endDate] (inclusive) whose weekday is listed,
 * at `startTime` local. Callers validate the range/limits first.
 */
export const expandWeekly = (input: {
  startDate: string;
  endDate: string;
  weekdays: number[];
  startTime: string;
  durationMinutes: number;
  timeZone?: string;
}): Occurrence[] => {
  const tz = input.timeZone ?? ONLINE_CLASS_TIMEZONE;
  const days = new Set(input.weekdays);
  const out: Occurrence[] = [];
  const span = daysBetween(input.startDate, input.endDate);
  for (let i = 0; i <= span; i++) {
    const date = addDays(input.startDate, i);
    if (days.has(weekdayOf(date))) out.push(occurrenceFor(date, input.startTime, input.durationMinutes, tz));
  }
  return out;
};

/** "DD/MM/YYYY" of `at` in `timeZone` (SMS text). */
export const displayLocalDate = (at: Date, timeZone: string = ONLINE_CLASS_TIMEZONE): string => {
  const [y, m, d] = localDate(at, timeZone).split("-");
  return `${d}/${m}/${y}`;
};

/** "hh:mm AM/PM" of `at` in `timeZone` (SMS text). */
export const displayLocalTime = (at: Date, timeZone: string = ONLINE_CLASS_TIMEZONE): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hour12: true }).format(at);
