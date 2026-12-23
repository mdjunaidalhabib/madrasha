import api from "./api";

// শিক্ষক পোর্টাল (admin side): portal feature switches and the office view of
// messages teachers sent to guardians from the teacher portal.

export type TeacherPortalSettings = {
  /** Teachers may message guardians of their own classes. */
  guardianMessaging: boolean;
  /** Teachers may also send those messages as SMS (charged to the institution's SMS balance). */
  teacherSms: boolean;
  /** Per-teacher SMS cap per day; 0 = no limit. */
  smsDailyLimit: number;
  /** Teachers may schedule online classes themselves. */
  onlineClassCreate: boolean;
};

export type TeacherMessageAudience = "CLASS" | "STUDENTS";
export type TeacherMessageSmsStatus = "SENT" | "FAILED" | "SKIPPED" | null;

export type TeacherMessageItem = {
  id: number;
  classId: number | null;
  className: string | null;
  audience: TeacherMessageAudience;
  title: string | null;
  body: string;
  sendSms: boolean;
  recipientCount: number;
  readCount: number;
  smsSent: number;
  smsFailed: number;
  createdAt: string;
  deletedAt: string | null;
  teacher: { id: number; name: string } | null;
};

export type TeacherMessageRecipient = {
  studentId: number;
  roll?: string | number | null;
  nameBn: string;
  readAt: string | null;
  smsStatus: TeacherMessageSmsStatus;
};

export type TeacherMessageDetail = TeacherMessageItem & { recipients: TeacherMessageRecipient[] };

export type TeacherMessageListParams = {
  teacher_id?: number;
  class_id?: number;
  page?: number;
  limit?: number;
};

const unwrap = <T>(payload: any): T => (payload?.data?.data ?? payload?.data) as T;

const num = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/** Accepts camelCase (contract) and snake_case rows so a backend naming slip can't blank the page. */
function normalizeItem(raw: any): TeacherMessageItem {
  const teacher = raw?.teacher ?? null;
  return {
    id: num(raw?.id),
    classId: raw?.classId ?? raw?.class_id ?? null,
    className: raw?.className ?? raw?.class_name ?? null,
    audience: (raw?.audience === "STUDENTS" ? "STUDENTS" : "CLASS") as TeacherMessageAudience,
    title: raw?.title ?? null,
    body: String(raw?.body ?? ""),
    sendSms: Boolean(raw?.sendSms ?? raw?.send_sms),
    recipientCount: num(raw?.recipientCount ?? raw?.recipient_count),
    readCount: num(raw?.readCount ?? raw?.read_count),
    smsSent: num(raw?.smsSent ?? raw?.sms_sent),
    smsFailed: num(raw?.smsFailed ?? raw?.sms_failed),
    createdAt: raw?.createdAt ?? raw?.created_at ?? "",
    deletedAt: raw?.deletedAt ?? raw?.deleted_at ?? null,
    teacher: teacher
      ? { id: num(teacher.id), name: String(teacher.name ?? teacher.name_bn ?? teacher.nameBn ?? "") }
      : raw?.teacherId || raw?.teacher_id
        ? { id: num(raw.teacherId ?? raw.teacher_id), name: String(raw.teacherName ?? raw.teacher_name ?? "") }
        : null,
  };
}

function normalizeRecipient(raw: any): TeacherMessageRecipient {
  const status = raw?.smsStatus ?? raw?.sms_status ?? null;
  return {
    studentId: num(raw?.studentId ?? raw?.student_id),
    roll: raw?.roll ?? null,
    nameBn: String(raw?.nameBn ?? raw?.name_bn ?? raw?.name ?? ""),
    readAt: raw?.readAt ?? raw?.read_at ?? null,
    smsStatus: status === "SENT" || status === "FAILED" || status === "SKIPPED" ? status : null,
  };
}

function normalizeSettings(raw: any): TeacherPortalSettings {
  return {
    guardianMessaging: Boolean(raw?.guardianMessaging ?? raw?.guardian_messaging ?? true),
    teacherSms: Boolean(raw?.teacherSms ?? raw?.teacher_sms ?? false),
    smsDailyLimit: Math.max(0, Math.trunc(num(raw?.smsDailyLimit ?? raw?.sms_daily_limit, 100))),
    onlineClassCreate: Boolean(raw?.onlineClassCreate ?? raw?.online_class_create ?? true),
  };
}

export const teacherPortalAdminApi = {
  settings: async () => normalizeSettings(unwrap<any>(await api.get("/teacher-portal-settings"))),
  saveSettings: async (body: TeacherPortalSettings) =>
    normalizeSettings(unwrap<any>(await api.put("/teacher-portal-settings", body))),

  messages: async (params: TeacherMessageListParams, signal?: AbortSignal) => {
    const data = unwrap<any>(await api.get("/teacher-messages", { params, signal }));
    const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
    return { items: items.map(normalizeItem) as TeacherMessageItem[], total: num(data?.total, items.length) };
  },
  message: async (id: number): Promise<TeacherMessageDetail> => {
    const data = unwrap<any>(await api.get(`/teacher-messages/${id}`));
    return {
      ...normalizeItem(data),
      recipients: (Array.isArray(data?.recipients) ? data.recipients : []).map(normalizeRecipient),
    };
  },
  removeMessage: async (id: number) => unwrap<any>(await api.delete(`/teacher-messages/${id}`)),
};
