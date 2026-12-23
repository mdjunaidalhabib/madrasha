/** প্রশ্নপত্র জমা - limits, codes and activity entities shared by the teacher portal and the admin review API. */

export const QP_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const QP_MAX_FILES = 10;
/** R2 folder under `private/madrasa-<id>/`. */
export const QP_STORAGE_FOLDER = "question-papers";

export const QP_CODES = {
  LOCKED: "QP_LOCKED",
  NOT_ASSIGNED: "TEACHER_NOT_ASSIGNED",
  FILE_TYPE: "QP_FILE_TYPE",
  FILE_TOO_LARGE: "QP_FILE_TOO_LARGE",
  TOO_MANY_FILES: "QP_TOO_MANY_FILES",
  INVALID_UPLOAD: "QP_INVALID_UPLOAD",
  NO_FILES: "QP_NO_FILES",
  STORAGE_UNAVAILABLE: "QP_STORAGE_UNAVAILABLE",
  INVALID_STATUS: "QP_INVALID_STATUS",
} as const;

export type QpStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "APPROVED" | "RETURNED";
export const QP_STATUSES: QpStatus[] = ["NOT_STARTED", "DRAFT", "SUBMITTED", "APPROVED", "RETURNED"];
/** The teacher may still change files / note and (re)submit. */
export const QP_EDITABLE: QpStatus[] = ["NOT_STARTED", "DRAFT", "RETURNED"];

export const QP_ACTIVITY = {
  PORTAL_UPLOAD: "teacher-portal/question-paper/upload",
  PORTAL_DELETE_FILE: "teacher-portal/question-paper/delete-file",
  PORTAL_SUBMIT: "teacher-portal/question-paper/submit",
  APPROVE: "question-paper-submissions/approve",
  RETURN: "question-paper-submissions/return",
  REMIND: "question-paper-submissions/remind",
  DEADLINE: "exams/question-paper-deadline",
} as const;

/** One stored file - `key` never leaves the backend. */
export interface QpStoredFile {
  id: string;
  key: string;
  name: string;
  size: number;
  mime: string;
  uploadedAt: string;
}

export const isQpEditable = (status: QpStatus) => QP_EDITABLE.includes(status);

/** Files JSON column → typed list (defensive against bad rows). */
export const qpFiles = (value: unknown): QpStoredFile[] =>
  Array.isArray(value)
    ? (value as QpStoredFile[]).filter((f) => f && typeof f.id === "string" && typeof f.key === "string")
    : [];

/** Public view of a file: no storage key. */
export const qpFileView = (f: QpStoredFile) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, uploadedAt: f.uploadedAt });

/** Past the deadline and the office has nothing (final) yet. */
export const qpOverdue = (deadline: Date | null | undefined, status: QpStatus, now: Date) =>
  !!deadline && now.getTime() > deadline.getTime() && isQpEditable(status);

/** Handed in after the deadline ("দেরিতে জমা"). */
export const qpLate = (deadline: Date | null | undefined, submittedAt: Date | null | undefined) =>
  !!deadline && !!submittedAt && submittedAt.getTime() > deadline.getTime();
