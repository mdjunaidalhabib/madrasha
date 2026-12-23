/** The authenticated teacher a portal call acts for (from req.teacher). */
export interface TeacherPortalActor {
  teacherId: number;
  madrasaId: number;
  /** Live teacher name, for activity-log details. */
  name?: string | null;
}

export interface TeacherLoginResult {
  token: string;
  teacher: {
    id: number;
    name: string;
    phone: string;
    photo: string | null;
    designation: string | null;
    mustChangePassword: boolean;
  };
}

export type SubmissionStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "VERIFIED" | "REJECTED";

export interface MarksTask {
  examId: number;
  examName: string;
  examYear: string;
  classId: number;
  className: string | null;
  divisionName: string | null;
  bookId: number;
  bookName: string | null;
  fullMark: number;
  resultMasterId: number | null;
  resultStatus: string | null;
  submissionStatus: SubmissionStatus;
  rejectComment: string | null;
  enteredCount: number;
  studentCount: number;
  editable: boolean;
  lockReason: string | null;
}
