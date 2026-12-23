import api from "./api";

// প্রশ্নপত্র জমা: teachers upload question papers from the teacher portal,
// the office reviews them here. Files are confidential - they are only ever
// fetched as blobs through this authenticated axios instance (never a plain
// href / public URL).

export type QpStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "APPROVED" | "RETURNED";

export type QpTeacher = { id: number; name: string; photo?: string | null; phone?: string | null };

export type QpRow = {
  examId: number;
  classId: number;
  className: string;
  divisionName?: string | null;
  bookId: number;
  bookName: string;
  teacher: QpTeacher;
  submissionId: number | null;
  status: QpStatus;
  fileCount: number;
  submittedAt: string | null;
  overdue: boolean;
  reviewComment?: string | null;
  reviewedAt?: string | null;
  reviewedByName?: string | null;
};

export type QpSummary = {
  total: number;
  notStarted: number;
  draft: number;
  submitted: number;
  approved: number;
  returned: number;
  overdue: number;
};

export type QpListResponse = {
  exam: { id: number; name: string; deadline: string | null };
  rows: QpRow[];
  summary: QpSummary;
};

export type QpFile = { id: string; name: string; size: number; mime: string; uploadedAt?: string | null };

export type QpDetail = {
  id: number;
  status: QpStatus;
  files: QpFile[];
  note?: string | null;
  reviewComment?: string | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewedByName?: string | null;
  overdue?: boolean;
  teacher?: QpTeacher | null;
  className?: string | null;
  divisionName?: string | null;
  bookName?: string | null;
  examName?: string | null;
};

const unwrap = <T>(payload: any): T => (payload?.data?.data ?? payload?.data) as T;

export const questionPaperSubmissionApi = {
  list: async (params: { exam_id: number; class_id?: number; status?: string }, signal?: AbortSignal) =>
    unwrap<QpListResponse>(await api.get("/question-paper-submissions", { params, signal })),
  detail: async (id: number) => unwrap<QpDetail>(await api.get(`/question-paper-submissions/${id}`)),
  approve: async (id: number, comment?: string) =>
    unwrap<QpDetail>(await api.post(`/question-paper-submissions/${id}/approve`, { comment: comment || undefined })),
  returnBack: async (id: number, comment: string) =>
    unwrap<QpDetail>(await api.post(`/question-paper-submissions/${id}/return`, { comment })),
  /** Streams one file as a Blob (auth header goes with it). */
  downloadFile: async (id: number, fileId: string) => {
    const res = await api.get(
      `/question-paper-submissions/${id}/files/${encodeURIComponent(fileId)}/download`,
      { responseType: "blob", timeout: 120_000 },
    );
    return res.data as Blob;
  },
  setDeadline: async (examId: number, deadline: string | null) =>
    unwrap<{ id: number; questionPaperDeadline: string | null }>(
      await api.put(`/exams/${examId}/question-paper-deadline`, { deadline }),
    ),
  /** Optional backend feature - callers treat a 404 as "not available". */
  remind: async (examId: number) =>
    unwrap<any>(await api.post("/question-paper-submissions/remind", { exam_id: examId }, { silent: true })),
};
