import api from "./api";

/**
 * Phase 4 API bindings: SMS/Email Notification System.
 */

export type NotificationChannel = "SMS" | "EMAIL";
export type NotificationStatus = "PENDING" | "SENT" | "FAILED";

export interface NotificationLogItem {
  id: number;
  channel: NotificationChannel;
  recipient: string;
  subject?: string | null;
  message: string;
  status: NotificationStatus;
  provider?: string | null;
  errorMessage?: string | null;
  sentAt?: string | null;
  createdAt: string;
}

export type NotificationRecipient = string | { to: string; vars?: Record<string, string | number> };

export interface AudienceStudent {
  id: number;
  name: string;
  roll: number;
  phone: string;
}

export interface AudienceTeacher {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface AudienceResult {
  studentId: number;
  name: string;
  roll: number | string;
  phone: string;
  gpa: string;
  grade: string;
  status: string;
}

export type NotificationEventKey =
  | "ADMISSION"
  | "INFO_UPDATE"
  | "FEE_PAYMENT"
  | "SALARY_PAYMENT"
  | "RESULT_PUBLISHED"
  | "EXAM_FEE_ACTIVATED"
  | "ATTENDANCE_PRESENT"
  | "ATTENDANCE_ABSENT"
  | "ATTENDANCE_CHECKOUT"
  | "ATTENDANCE_CONSECUTIVE_ABSENT";

export interface NotificationSettingItem {
  eventKey: NotificationEventKey;
  /** The built-in short text (fits one SMS). */
  defaultTemplate?: string;
  isEnabled: boolean;
  template: string;
}

export type SmsQueueStatus = "PENDING" | "PROCESSING" | "SENT" | "FAILED";

/** One SMS sent from the একক পাঠান page (background queue). */
export interface SmsQueueItem {
  id: number;
  recipient: string;
  recipientName: string | null;
  message: string;
  status: SmsQueueStatus;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface SmsTemplateItem {
  id: number;
  title: string;
  message: string;
}

export interface SmsContactItem {
  id: number;
  name: string;
  phone: string;
}

export interface FailedSmsSummary {
  ids: number[];
  /** Only the newest failed rows were counted. */
  hasMore: boolean;
  /** Billed SMS parts (a long text costs more than one). */
  smsCount: number;
  pricePerSms: number;
  totalCost: number;
  balance: number;
  isFrozen: boolean;
}

export const notificationApi = {
  /** Queues one SMS and returns at once. Reusing `clientRequestId` never sends twice. */
  queueSms: (payload: { recipient: string; recipientName?: string; message: string; clientRequestId: string }) =>
    api.post<{ data: SmsQueueItem }>("/notifications/queue", payload),

  listQueue: (limit = 10) => api.get<{ data: SmsQueueItem[] }>("/notifications/queue", { params: { limit } }),

  retryQueued: (id: number) => api.post<{ data: SmsQueueItem }>(`/notifications/queue/${id}/retry`),

  listTemplates: () => api.get<{ data: SmsTemplateItem[] }>("/notifications/templates"),
  createTemplate: (payload: { title: string; message: string }) => api.post("/notifications/templates", payload),
  updateTemplate: (id: number, payload: { title: string; message: string }) =>
    api.put(`/notifications/templates/${id}`, payload),
  deleteTemplate: (id: number) => api.delete(`/notifications/templates/${id}`),

  listContacts: () => api.get<{ data: SmsContactItem[] }>("/notifications/contacts"),
  createContact: (payload: { name: string; phone: string }) => api.post("/notifications/contacts", payload),
  updateContact: (id: number, payload: { name: string; phone: string }) =>
    api.put(`/notifications/contacts/${id}`, payload),
  deleteContact: (id: number) => api.delete(`/notifications/contacts/${id}`),

  send: (payload: {
    channel: NotificationChannel;
    recipients: NotificationRecipient[];
    subject?: string;
    message: string;
  }) => api.post("/notifications/send", payload),

  /** Sends a failed history message again; rejects with the reason when it fails. */
  resend: (id: number) => api.post(`/notifications/${id}/resend`),

  /** Cost preview of resending every failed SMS of the last `days` days. */
  failedSummary: (days: number) =>
    api.get<{ data: FailedSmsSummary }>("/notifications/failed-summary", { params: { days } }),

  /** One batch (max 20). `batchTotal` only on the first: it writes the activity log row. */
  resendFailed: (ids: number[], batchTotal?: number) =>
    api.post<{ data: { sent: number; failed: number; skipped: number; error: string | null } }>(
      "/notifications/resend-failed",
      { ids, batchTotal },
      { timeout: 120_000 },
    ),

  /** How many failed SMS "delete all" would remove. */
  failedSmsCount: (period: number | "all") =>
    api.get<{ data: { count: number; upToId: number | null } }>("/notifications/failed-sms", { params: { period } }),
  deleteFailedSms: (period: number | "all", upToId: number) =>
    api.delete<{ data: { deleted: number } }>("/notifications/failed-sms", { params: { period, upToId } }),

  list: (params?: { channel?: NotificationChannel; status?: NotificationStatus; limit?: number }) =>
    api.get("/notifications", { params }),

  audienceStudents: (params?: { sessionId?: number; classId?: number }) =>
    api.get<{ data: AudienceStudent[] }>("/notifications/audience/students", { params }),

  audienceTeachers: () => api.get<{ data: AudienceTeacher[] }>("/notifications/audience/teachers"),

  audienceResults: (params: { examId: number; classId: number }) =>
    api.get<{ data: AudienceResult[] }>("/notifications/audience/results", { params }),

  getSettings: () =>
    api.get<{ data: { masterEnabled: boolean; items: NotificationSettingItem[] } }>(
      "/notifications/settings",
    ),

  updateSetting: (eventKey: NotificationEventKey, payload: { isEnabled?: boolean; template?: string }) =>
    api.put(`/notifications/settings/${eventKey}`, payload),

  updateMasterSetting: (enabled: boolean) =>
    api.put<{ data: { masterEnabled: boolean } }>("/notifications/settings/master", { enabled }),

};

/* ================= IMAGE / FILE STORAGE (Cloudflare R2) ================= */

export type UploadFolder =
  | "students"
  | "teachers"
  | "staff"
  | "branding"
  | "gallery"
  | "certificates"
  | "profile"
  | "misc";

export interface UploadImageResponse {
  uploaded: boolean;
  configured: boolean;
  url: string | null;
  public_id: string | null;
  bytes: number;
  max_bytes: number;
}

export const uploadApi = {
  /** Uploads a base64 data-URI image (server resizes it to WebP and stores
   * it in R2 under this madrasa's folder). Failures must never be saved
   * as inline base64 images. */
  uploadImage: (image: string, folder: UploadFolder = "misc") =>
    api.post<{ success: boolean; data: UploadImageResponse }>("/uploads/image", { image, folder }),

  deleteImage: (publicId: string) =>
    api.delete("/uploads/image", { data: { public_id: publicId } }),

  /** আগে আপলোড করা নিজের ছবি data URI হিসেবে - ব্রাউজারে আবার এডিট করার জন্য
   * (R2-তে CORS নেই, তাই সরাসরি canvas-এ আঁকা যায় না)। data: URI হলে সেটাই ফেরত। */
  imageSource: async (url: string): Promise<string> => {
    if (url.startsWith("data:image/")) return url;
    const res = await api.post<{ success: boolean; data: { data_uri: string } }>("/uploads/image/source", { url });
    return res.data.data.data_uri;
  },
};
