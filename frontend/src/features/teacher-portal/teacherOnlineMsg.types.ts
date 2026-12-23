// Teacher-portal online class + guardian messaging contract
// (online-class-messages-contract.md). camelCase, as the teacher portal API.

export type OnlinePlatform = "GOOGLE_MEET" | "ZOOM" | "OTHER";
export type OnlineClassStatus = "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED" | string;
export type OnlineAttendanceStatus = "PRESENT" | "LATE" | "ABSENT";

export interface TeacherOnlineClass {
  id: number;
  title: string | null;
  classId: number;
  className: string | null;
  bookId: number | null;
  bookName: string | null;
  platform: OnlinePlatform;
  meetingUrl: string | null;
  meetingPassword: string | null;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: OnlineClassStatus;
  recordingUrl: string | null;
  createdByMe: boolean;
  attendance?: { present?: number; late?: number; absent?: number; total?: number } | null;
}

export interface TeacherOnlineClassList {
  canCreate: boolean;
  classes: TeacherOnlineClass[];
}

export interface OnlineClassOptions {
  canCreate: boolean;
  classes: {
    classId: number;
    className: string;
    divisionName?: string | null;
    books: { bookId: number; bookName: string }[];
  }[];
}

export interface OnlineAttendanceRow {
  studentId: number;
  roll: number | string | null;
  nameBn: string;
  status: OnlineAttendanceStatus | null;
  joinedAt: string | null;
  source: string | null;
}

export interface DashboardOnlineClass {
  id: number;
  title: string | null;
  className: string | null;
  bookName: string | null;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  status: OnlineClassStatus;
}

// ── Messages ───────────────────────────────────────────────────────────────
export type MessageAudience = "CLASS" | "STUDENTS";
export type SmsStatus = "SENT" | "FAILED" | "SKIPPED" | null;

export interface MessageOptions {
  enabled: boolean;
  smsEnabled: boolean;
  smsDailyLimit: number;
  smsUsedToday: number;
  smsBalance?: number | null;
  classes: { classId: number; className: string; divisionName?: string | null; studentCount: number }[];
}

export interface MessageStudent {
  studentId: number;
  roll: number | string | null;
  nameBn: string;
  photo: string | null;
  guardianPhone: string | null;
  hasPortal: boolean;
}

export interface TeacherMessageItem {
  id: number;
  classId: number | null;
  className: string | null;
  audience: MessageAudience;
  title: string | null;
  body: string;
  sendSms: boolean;
  recipientCount: number;
  readCount: number;
  smsSent: number;
  smsFailed: number;
  createdAt: string;
}

export interface TeacherMessageDetail extends TeacherMessageItem {
  recipients: { studentId: number; roll: number | string | null; nameBn: string; readAt: string | null; smsStatus: SmsStatus }[];
}

export interface TeacherMessageList {
  items: TeacherMessageItem[];
  total: number;
}

export const MESSAGE_MAX = 1000;

/** SMS parts for a body: Unicode (Bangla) = 70 / 67 per part, GSM = 160 / 153. */
export function smsSegments(text: string) {
  const unicode = /[^\x20-\x7E\n\r]/.test(text);
  const length = [...text].length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
  return { unicode, length, segments, perSegment: segments > 1 ? multi : single };
}

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** ISO instant -> Dhaka "YYYY-MM-DD" + "HH:mm" for the form inputs. */
export function toDhakaParts(iso: string) {
  const d = new Date(new Date(iso).getTime() + DHAKA_OFFSET_MS).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}

/** Dhaka date + time -> ISO instant. */
export const fromDhakaParts = (date: string, time: string) => new Date(`${date}T${time}:00+06:00`).toISOString();

export const todayDhaka = () => toDhakaParts(new Date().toISOString()).date;

const PLATFORM_HOSTS: Record<string, string[]> = {
  GOOGLE_MEET: ["meet.google.com"],
  ZOOM: ["zoom.us", "zoom.com"],
};

/** "" when fine, otherwise an error key: invalid | meet | zoom. */
export function meetingUrlError(value: string, platform: OnlinePlatform): "" | "invalid" | "meet" | "zoom" {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return "invalid";
  }
  if (url.protocol !== "https:" || !url.hostname.includes(".")) return "invalid";
  const hosts = PLATFORM_HOSTS[platform];
  if (!hosts) return "";
  const host = url.hostname.toLowerCase();
  const ok = hosts.some((h) => host === h || host.endsWith(`.${h}`));
  return ok ? "" : platform === "GOOGLE_MEET" ? "meet" : "zoom";
}

/** Only http(s) links are ever rendered as href / opened. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Backend error code from an axios error. */
export const errorCode = (err: unknown): string | undefined =>
  (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
export const errorMessage = (err: unknown): string | undefined =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
export const errorData = (err: unknown): Record<string, unknown> | undefined =>
  (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
