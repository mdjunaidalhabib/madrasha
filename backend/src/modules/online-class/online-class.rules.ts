/**
 * Pure business rules of the online-class module (no I/O) - unit tested in
 * __tests__/online-class.rules.test.ts.
 */
import type { Localized } from "../../shared/i18n";
import { JOIN_EARLY_MINUTES, LATE_AFTER_MINUTES, SOON_WITHIN_MINUTES } from "./online-class.constants";
import type { ClassState, Platform, StoredStatus } from "./online-class.types";

const MINUTE_MS = 60 * 1000;

export interface TimedClass {
  status: StoredStatus;
  startsAt: Date;
  endsAt: Date;
}

/** starts_at - 10 min: from here the class is LIVE and joinable. */
export const joinOpensAt = (startsAt: Date): Date => new Date(startsAt.getTime() - JOIN_EARLY_MINUTES * MINUTE_MS);

/**
 * CANCELLED (stored) > ENDED (now > ends_at) > LIVE (now in [starts_at - 10m, ends_at])
 * > SOON (starts within 60 min) > SCHEDULED.
 */
export const computeState = (cls: TimedClass, now: Date): ClassState => {
  if (cls.status === "CANCELLED") return "CANCELLED";
  const t = now.getTime();
  if (t > cls.endsAt.getTime()) return "ENDED";
  if (t >= joinOpensAt(cls.startsAt).getTime()) return "LIVE";
  if (cls.startsAt.getTime() - t <= SOON_WITHIN_MINUTES * MINUTE_MS) return "SOON";
  return "SCHEDULED";
};

/** Guardian join window = [starts_at - 10 min, ends_at], scheduled classes only. */
export const isJoinable = (cls: TimedClass, now: Date): boolean => computeState(cls, now) === "LIVE";

/** AUTO attendance status for a join at `joinedAt`: LATE after starts_at + 10 min. */
export const attendanceStatusForJoin = (startsAt: Date, joinedAt: Date): "PRESENT" | "LATE" =>
  joinedAt.getTime() > startsAt.getTime() + LATE_AFTER_MINUTES * MINUTE_MS ? "LATE" : "PRESENT";

export type DisplayAttendance = "PRESENT" | "LATE" | "ABSENT" | "PENDING";

/** A student's row status: the stored record, else ABSENT once the class ended, else PENDING. */
export const displayAttendanceStatus = (
  record: { status: "PRESENT" | "LATE" | "ABSENT" } | null | undefined,
  state: ClassState,
): DisplayAttendance => {
  if (record) return record.status;
  return state === "ENDED" ? "ABSENT" : "PENDING";
};

/** Half-open interval overlap: [aStart, aEnd) ∩ [bStart, bEnd) ≠ ∅. */
export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean =>
  aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();

export interface ConflictCandidate {
  startsAt: Date;
  endsAt: Date;
}

export interface ExistingClass {
  id: number;
  classId: number;
  sectionId: number | null;
  teacherId: number | null;
  startsAt: Date;
  endsAt: Date;
  status: StoredStatus;
}

export interface ConflictTarget {
  classId: number;
  sectionId: number | null;
  teacherId: number | null;
  /** Classes being edited - never conflict with themselves. */
  excludeIds?: number[];
}

/**
 * Same teacher, OR same class where the sections clash (either side has no
 * section = whole class, or both name the same section), overlapping in time
 * and not cancelled.
 */
export const isConflicting = (target: ConflictTarget, existing: ExistingClass): boolean => {
  if (existing.status === "CANCELLED") return false;
  if (target.excludeIds?.includes(existing.id)) return false;
  const sameTeacher = target.teacherId != null && existing.teacherId === target.teacherId;
  const sameClass =
    existing.classId === target.classId &&
    (target.sectionId == null || existing.sectionId == null || existing.sectionId === target.sectionId);
  return sameTeacher || sameClass;
};

/** Every (candidate, existing) pair that conflicts, in candidate order. */
export const findConflicts = <E extends ExistingClass>(
  target: ConflictTarget,
  candidates: ConflictCandidate[],
  existing: E[],
): Array<{ candidate: ConflictCandidate; existing: E }> => {
  const relevant = existing.filter((e) => isConflicting(target, e));
  const out: Array<{ candidate: ConflictCandidate; existing: E }> = [];
  for (const candidate of candidates) {
    for (const e of relevant) {
      if (overlaps(candidate.startsAt, candidate.endsAt, e.startsAt, e.endsAt)) out.push({ candidate, existing: e });
    }
  }
  return out;
};

const hostMatches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * meeting_url must be http(s); Google Meet links must be on meet.google.com
 * and Zoom links on *.zoom.us (zoom.com is accepted as well - Zoom now issues
 * both). Returns the message to reject with, or null when valid.
 */
export const meetingUrlError = (platform: Platform, rawUrl: string): Localized | null => {
  const parsed = parseHttpUrl(rawUrl);
  if (!parsed) {
    return { bn: "মিটিং লিংকটি সঠিক নয় - http:// বা https:// দিয়ে শুরু হওয়া পূর্ণ লিংক দিন", en: "Meeting link must be a full http(s) URL" };
  }
  const host = parsed.hostname.toLowerCase();
  if (platform === "GOOGLE_MEET" && host !== "meet.google.com") {
    return { bn: "Google Meet লিংক অবশ্যই meet.google.com এর হতে হবে", en: "A Google Meet link must be on meet.google.com" };
  }
  if (platform === "ZOOM" && !hostMatches(host, "zoom.us") && !hostMatches(host, "zoom.com")) {
    return { bn: "Zoom লিংক অবশ্যই zoom.us এর হতে হবে", en: "A Zoom link must be on zoom.us" };
  }
  return null;
};

/** The URL when it is an absolute http(s) URL, else null. */
export const parseHttpUrl = (rawUrl: string): URL | null => {
  try {
    const url = new URL(String(rawUrl).trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
};

/** Percent 0-100 with one decimal, or null when nothing to average. */
export const percent = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
