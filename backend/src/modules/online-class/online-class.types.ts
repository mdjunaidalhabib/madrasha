/** Wire DTOs - must match .design-scratch/online-class/API.md exactly (snake_case). */

export type Platform = "GOOGLE_MEET" | "ZOOM" | "OTHER";
export type StoredStatus = "SCHEDULED" | "CANCELLED";
export type ClassState = "LIVE" | "SOON" | "SCHEDULED" | "ENDED" | "CANCELLED";

export interface OnlineClassDTO {
  id: number;
  series_id: string | null;
  class_id: number;
  class_name: string;
  section_id: number | null;
  section_name: string | null;
  book_id: number | null;
  book_name: string | null;
  teacher_id: number | null;
  teacher_name: string | null;
  title: string | null;
  platform: Platform;
  meeting_url: string;
  meeting_password: string | null;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  status: StoredStatus;
  state: ClassState;
  recording_url: string | null;
  sms_reminder: boolean;
  push_reminder: boolean;
  auto_attendance: boolean;
  purdah_notice: boolean;
  attendance: { joined: number; total: number };
  material_count: number;
  /** Set when a teacher scheduled the class from the শিক্ষক পোর্টাল (created_by stays null then). */
  created_by_teacher_id: number | null;
  created_by_teacher_name: string | null;
  /** camelCase aliases of the two fields above (teacher-portal contract). */
  createdByTeacherId: number | null;
  createdByTeacherName: string | null;
}

export interface AttendanceRow {
  student_id: number;
  roll: string | null;
  name: string;
  photo_url: string | null;
  registration_no: string | null;
  status: "PRESENT" | "LATE" | "ABSENT" | "PENDING";
  joined_at: string | null;
  source: "AUTO" | "MANUAL" | null;
}

export interface AttendanceSummary {
  total: number;
  present: number;
  late: number;
  absent: number;
  pending: number;
}

export interface MaterialDTO {
  id: number;
  kind: "FILE" | "LINK" | "TEXT";
  title: string;
  url: string | null;
  body: string | null;
  file_size: number | null;
  created_at: string;
}

export interface GuardianClassDTO {
  id: number;
  title: string | null;
  book_name: string | null;
  teacher_name: string | null;
  class_name: string;
  section_name: string | null;
  platform: Platform;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  state: ClassState;
  can_join: boolean;
  join_opens_at: string;
  purdah_notice: boolean;
  my_attendance: "PRESENT" | "LATE" | "ABSENT" | null;
  recording_url: string | null;
  materials: MaterialDTO[];
}

/** Restricts lists/details to one teacher's classes (teacher-linked user without manage). */
export interface ActorScope {
  userId: number | null;
  teacherId: number | null;
  /**
   * Set only for শিক্ষক পোর্টাল calls (userId null): the teacher may act on
   * classes they teach OR created, and activity rows are written as
   * "teacher-portal/online-class/..." with teacherId/teacherName JSON details.
   * Absent = admin behaviour, unchanged.
   */
  teacherActor?: TeacherActor;
}

export interface TeacherActor {
  teacherId: number;
  name: string | null;
}
