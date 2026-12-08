// Guardian-side online class contract - mirrors GuardianClassDTO in
// .design-scratch/online-class/API.md exactly (snake_case on purpose).

export type OnlinePlatform = "GOOGLE_MEET" | "ZOOM" | "OTHER";
export type OnlineClassState = "LIVE" | "SOON" | "SCHEDULED" | "ENDED" | "CANCELLED";
export type OnlineAttendance = "PRESENT" | "LATE" | "ABSENT";

export interface OnlineClassMaterial {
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
  platform: OnlinePlatform;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  state: OnlineClassState;
  can_join: boolean;
  join_opens_at: string;
  purdah_notice: boolean;
  my_attendance: OnlineAttendance | null;
  /** Only filled for ENDED classes. */
  recording_url: string | null;
  /** Only present in the recordings endpoint. */
  materials: OnlineClassMaterial[];
}

export interface GuardianClassesResponse {
  live: GuardianClassDTO[];
  today: GuardianClassDTO[];
  upcoming: GuardianClassDTO[];
}

export interface GuardianRecordingsResponse {
  items: GuardianClassDTO[];
  total: number;
}

export interface GuardianJoinResponse {
  meeting_url: string;
  meeting_password: string | null;
  purdah_notice: boolean;
}
