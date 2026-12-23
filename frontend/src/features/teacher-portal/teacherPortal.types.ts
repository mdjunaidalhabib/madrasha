/** Wire shapes of the `/teacher-portal/*` API (see the shared contract).
 * Optional fields are tolerated so a slightly different backend reply
 * degrades gracefully instead of crashing a page. */

export type SubmissionStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "VERIFIED" | "REJECTED";

export type MarksTask = {
  examId: number;
  examName: string;
  classId: number;
  className: string;
  divisionName?: string | null;
  bookId: number;
  bookName: string;
  fullMark: number;
  resultMasterId: number | null;
  resultStatus?: string | null;
  submissionStatus: SubmissionStatus;
  rejectComment?: string | null;
  enteredCount: number;
  studentCount: number;
  editable: boolean;
  lockReason?: string | null;
};

/** One mark component (e.g. লিখিত / মৌখিক) when the book is split. */
export type MarkComponent = {
  key?: string;
  id?: number | string;
  name: string;
  fullMark: number;
};

export type SheetStudent = {
  studentId: number;
  roll: number | null;
  registrationNo: number | string | null;
  nameBn: string;
  photo?: string | null;
  mark: number | string | null;
  isAbsent: boolean;
  isExempted?: boolean;
  note?: string | null;
  components?: Record<string, number | string | null> | null;
};

export type MarksSheet = {
  resultMasterId: number | null;
  exam: { id: number; name: string } | null;
  class: { id: number; name: string; divisionName?: string | null } | null;
  book: { id: number; name: string } | null;
  fullMark: number;
  passMark?: number | null;
  components?: MarkComponent[] | null;
  submission: { status: SubmissionStatus; comment?: string | null; submittedAt?: string | null } | null;
  editable: boolean;
  lockReason?: string | null;
  students: SheetStudent[];
};

export type RoutineRow = {
  id?: number;
  dayOfWeek?: number;
  className?: string | null;
  bookName?: string | null;
  subject?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  period?: string | number | null;
};

export type Notice = { id: number; title: string; content?: string | null; publishedAt?: string | null };

export type LeaveItem = {
  id: number;
  from_date: string;
  to_date: string;
  days: number;
  leave_type: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  requested_via?: string;
  review_note: string | null;
  created_at: string;
};

export type Payslip = {
  id: number;
  month: string;
  basicSalary?: number | string;
  allowances?: number | string;
  deductions?: number | string;
  netAmount?: number | string;
  net?: number | string;
  status: string;
  paidAt?: string | null;
};

export type TeacherProfile = {
  id: number;
  name?: string | null;
  nameBn?: string | null;
  nameEn?: string | null;
  photo?: string | null;
  designation?: string | null;
  phone?: string | null;
  email?: string | null;
  joiningDate?: string | null;
  localNo?: number | string | null;
  serial?: number | string | null;
  assignments?: Array<{
    classId: number;
    className: string;
    divisionName?: string | null;
    bookId?: number | null;
    bookName?: string | null;
  }>;
  isClassTeacher?: boolean;
  classTeacherOf?: ClassTeacherOf[] | string[] | null;
};

// ---- Class teacher attendance ----

export type ClassTeacherOf = { classId: number; className: string; divisionName?: string | null };

export type ClassAttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
export const CLASS_ATTENDANCE_STATUSES: ClassAttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "LEAVE"];

export type AttendanceClassesResponse = {
  enabled: boolean;
  editWindowDays?: number | null;
  classes: Array<{ classId: number; className: string; divisionName?: string | null; studentCount?: number | null }>;
};

export type ClassSheetStudent = {
  studentId: number;
  roll: number | string | null;
  registrationNo?: number | string | null;
  nameBn: string;
  photo?: string | null;
  status: ClassAttendanceStatus | null;
  remarks?: string | null;
  source?: string | null;
  locked: boolean;
  lockedReason?: string | null;
  markedByName?: string | null;
};

export type ClassSheet = {
  classId: number;
  className: string;
  date: string;
  editable: boolean;
  lockReason?: string | null;
  offDay?: { reason?: string | null; title?: string | null } | null;
  students: ClassSheetStudent[];
  summary?: { total: number; present: number; absent: number; late: number; leave: number; unmarked: number } | null;
};

export type ClassReport = {
  classId: number;
  className: string;
  month: string;
  workingDays?: number | null;
  students: Array<{
    studentId: number;
    roll: number | string | null;
    nameBn: string;
    present: number;
    absent: number;
    late: number;
    leave: number;
    percentage: number | null;
  }>;
};

/** Dashboard `classAttendance[]` (today, one per class I am class teacher of). */
export type DashboardClassAttendance = {
  classId: number;
  className: string;
  date?: string;
  marked: boolean;
  total?: number;
  present?: number;
  absent?: number;
  late?: number;
  leave?: number;
};

/** Normalised `classTeacherOf` (old replies may send plain names). */
export function classTeacherList(list: ClassTeacherOf[] | string[] | null | undefined): ClassTeacherOf[] {
  return (list || [])
    .map((c, i) => (typeof c === "string" ? { classId: -(i + 1), className: c } : c))
    .filter((c) => c && c.className);
}

/** YYYY-MM-DD in local time. */
export const localIsoDate = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Shift a YYYY-MM-DD date by `days` (local, DST-safe at noon). */
export const shiftIsoDate = (iso: string, days: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1, 12);
  date.setDate(date.getDate() + days);
  return localIsoDate(date);
};

/** Group routine rows by JS weekday (0 = Sunday … 6 = Saturday). Accepts
 * a flat list of rows or a list of `{ dayOfWeek|day, rows|items|periods }`. */
export function normalizeRoutine(data: unknown): Map<number, RoutineRow[]> {
  const byDay = new Map<number, RoutineRow[]>();
  const push = (day: unknown, row: RoutineRow) => {
    const d = Number(day);
    if (!Number.isInteger(d) || d < 0 || d > 6) return;
    byDay.set(d, [...(byDay.get(d) || []), row]);
  };
  const source: any = data && !Array.isArray(data) && typeof data === "object" ? (data as any).days ?? data : data;
  if (Array.isArray(source)) {
    for (const item of source) {
      const nested = item?.rows ?? item?.items ?? item?.periods ?? item?.classes;
      const day = item?.dayOfWeek ?? item?.day_of_week ?? item?.day ?? item?.weekday;
      if (Array.isArray(nested)) nested.forEach((row: RoutineRow) => push(day ?? row.dayOfWeek, row));
      else push(day, item);
    }
  } else if (source && typeof source === "object") {
    // { "0": [...], "6": [...] }
    for (const [day, rows] of Object.entries(source)) if (Array.isArray(rows)) rows.forEach((row) => push(day, row));
  }
  for (const rows of byDay.values()) rows.sort((a, b) => String(a.startTime || "").localeCompare(String(b.startTime || "")));
  return byDay;
}

/** Saturday-first week, as madrasas run it. */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

/** Read PRESENT/present style keys alike. */
export function attendanceCount(summary: Record<string, any> | null | undefined, key: string) {
  if (!summary) return 0;
  return Number(summary[key] ?? summary[key.toLowerCase()] ?? 0) || 0;
}

export const componentKey = (c: MarkComponent, index: number) => String(c.key ?? c.id ?? index);

/** YYYY-MM (local). */
export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** "10:30" + "11:15" -> "10:30 – 11:15" (digits localized by the caller). */
export const timeRange = (start?: string | null, end?: string | null) => [start, end].filter(Boolean).join(" – ");
