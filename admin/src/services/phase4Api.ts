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
  isEnabled: boolean;
  template: string;
}

export const notificationApi = {
  send: (payload: {
    channel: NotificationChannel;
    recipients: NotificationRecipient[];
    subject?: string;
    message: string;
  }) => api.post("/notifications/send", payload),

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
