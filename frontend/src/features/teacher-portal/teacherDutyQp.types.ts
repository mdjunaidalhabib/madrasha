/** Wire shapes of `/teacher-portal/duties*` and `/teacher-portal/question-papers*`
 * (see exam-duty-qp contract). Optional fields degrade gracefully. */

export type DutyRole = "CHIEF" | "ASSISTANT";
export type DutyStatus = "ASSIGNED" | "CONFIRMED" | "CANCELLED";

export type DutyRoom = {
  name?: string | null;
  code?: string | null;
  floor?: string | number | null;
  location?: string | null;
};

export type Duty = {
  id: number;
  examId: number;
  examName: string;
  date: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  className?: string | null;
  divisionName?: string | null;
  subject?: string | null;
  room?: DutyRoom | null;
  roomNo?: string | null;
  role: DutyRole | string;
  status: DutyStatus | string;
  notes?: string | null;
  instructions?: string | null;
  coInvigilators?: Array<{ name: string; role?: DutyRole | string | null; type?: "TEACHER" | "STAFF" | string }>;
  candidateCount?: number | null;
};

export type DutySeat = {
  seatNo: string | number | null;
  roll: string | number | null;
  registrationNo?: string | number | null;
  nameBn: string;
  className?: string | null;
};

export type DutyDetail = Duty & { seats?: DutySeat[] };

export type QpStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "APPROVED" | "RETURNED";

export type QpTask = {
  examId: number;
  examName: string;
  classId: number;
  className: string;
  divisionName?: string | null;
  bookId: number;
  bookName: string;
  deadline: string | null;
  overdue: boolean;
  submissionId: number | null;
  status: QpStatus;
  fileCount: number;
  reviewComment?: string | null;
  submittedAt?: string | null;
  editable: boolean;
};

export type QpFile = { id: string | number; name: string; size: number; mime?: string | null; uploadedAt?: string | null };

export type QpSheet = {
  submissionId: number | null;
  exam: { id: number; name: string } | null;
  class: { id: number; name: string; divisionName?: string | null } | null;
  book: { id: number; name: string } | null;
  deadline: string | null;
  overdue: boolean;
  status: QpStatus;
  note?: string | null;
  reviewComment?: string | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  editable: boolean;
  files: QpFile[];
};

export type QpDashboardSummary = {
  total?: number;
  notStarted?: number;
  draft?: number;
  submitted?: number;
  approved?: number;
  returned?: number;
  overdue?: number;
  nextDeadline?: string | null;
};

export const QP_MAX_FILES = 10;
export const QP_MAX_BYTES = 10 * 1024 * 1024;
export const QP_ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp";
const QP_EXTENSIONS = ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"];

export const fileExtension = (name: string) => (name.split(".").pop() || "").toLowerCase();
export const isAllowedQpFile = (file: File) => QP_EXTENSIONS.includes(fileExtension(file.name));

/** "YYYY-MM-DD" -> local Date at noon (no UTC day shift). */
export const parseIsoDay = (iso: string) => {
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
};

/** Human file size (digits localized by the caller). */
export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** Remaining time until an ISO deadline: { overdue, days, hours }. */
export const deadlineLeft = (deadline: string | null | undefined, now = Date.now()) => {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return { overdue: true, days: 0, hours: 0 };
  const hours = Math.ceil(ms / 3_600_000);
  return { overdue: false, days: Math.ceil(ms / 86_400_000), hours };
};

/** Escape text for the print window's HTML. */
export const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
