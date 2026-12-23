// DTOs of the অনলাইন ক্লাস API - mirrors .design-scratch/online-class/API.md
// (snake_case on purpose: admin, guardian portal and backend share it).

export type Platform = "GOOGLE_MEET" | "ZOOM" | "OTHER";

/** SOON = starts within 60 minutes; LIVE = now in [starts_at - 10min, ends_at]. */
export type ClassState = "LIVE" | "SOON" | "SCHEDULED" | "ENDED" | "CANCELLED";

export type OnlineClassTab = "today" | "upcoming" | "past" | "cancelled";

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
  status: "SCHEDULED" | "CANCELLED";
  state: ClassState;
  recording_url: string | null;
  sms_reminder: boolean;
  push_reminder: boolean;
  auto_attendance: boolean;
  purdah_notice: boolean;
  attendance: { joined: number; total: number };
  material_count: number;
  /** Set when a teacher created the class from the teacher portal (createdById stays null then). */
  created_by_teacher_id?: number | null;
  created_by_teacher_name?: string | null;
  createdByTeacherId?: number | null;
  createdByTeacherName?: string | null;
}

export type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT" | "PENDING";
export type MarkableStatus = Exclude<AttendanceStatus, "PENDING">;

export interface AttendanceRow {
  student_id: number;
  roll: string | null;
  name: string;
  photo_url: string | null;
  registration_no: string | null;
  status: AttendanceStatus;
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

export interface AttendanceResponse {
  summary: AttendanceSummary;
  rows: AttendanceRow[];
}

export type MaterialKind = "FILE" | "LINK" | "TEXT";

export interface MaterialDTO {
  id: number;
  kind: MaterialKind;
  title: string;
  url: string | null;
  body: string | null;
  file_size: number | null;
  created_at: string;
}

export type OnlineClassDetail = OnlineClassDTO & { materials: MaterialDTO[] };

export interface FormOptions {
  classes: {
    id: number;
    name: string;
    sections: { id: number; name: string }[];
    books: { id: number; name: string }[];
  }[];
  teachers: { id: number; name: string }[];
}

export interface OnlineClassStats {
  today: number;
  live_now: number;
  this_week: number;
  avg_attendance_30d: number | null;
}

export interface OnlineClassListResponse {
  items: OnlineClassDTO[];
  counts: Record<OnlineClassTab, number>;
  total: number;
  page: number;
  limit: number;
}

export interface CreateBody {
  class_id: number;
  section_id?: number | null;
  book_id?: number | null;
  teacher_id?: number | null;
  title?: string | null;
  platform: Platform;
  meeting_url: string;
  meeting_password?: string | null;
  duration_minutes: number;
  mode: "ONCE" | "WEEKLY";
  date?: string;
  weekdays?: number[];
  start_date?: string;
  end_date?: string;
  start_time: string;
  sms_reminder: boolean;
  push_reminder: boolean;
  auto_attendance: boolean;
  purdah_notice: boolean;
}

export type UpdateBody = Partial<Omit<CreateBody, "mode" | "weekdays" | "start_date" | "end_date">> & {
  apply_to_series?: boolean;
};

export interface PreviewResponse {
  count: number;
  dates: string[];
  conflicts: { starts_at: string; title: string | null; class_name: string; teacher_name: string | null }[];
}

export interface CreateResponse {
  created: number;
  series_id: string | null;
  ids: number[];
}

export interface RecordingsResponse {
  items: OnlineClassDetail[];
  total: number;
}

export interface ReportResponse {
  by_class: {
    class_id: number;
    class_name: string;
    section_name: string | null;
    held: number;
    cancelled: number;
    avg_attendance: number | null;
  }[];
  by_teacher: { teacher_id: number; teacher_name: string; held: number; avg_attendance: number | null }[];
  by_student?: {
    student_id: number;
    name: string;
    roll: string | null;
    attended: number;
    total: number;
    percent: number | null;
  }[];
}
