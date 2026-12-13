import api, { cachedGet } from "./api";
import type { WebsiteSocialLink } from "@madrasha/shared-ui/src/website/socialLinks";
export async function getDonationSettings(): Promise<{ allowed: boolean }> {
  const res = await api.get("/website/admin/donations", { silent: true });
  return res.data.data;
}

export async function resetOwnWebsite(password: string) {
  const res = await api.post("/website/admin/reset", { password }, { silent: true, timeout: 45_000 });
  return res.data;
}

export type WebsiteSettingsPayload = {
  madrasa_id?: number;
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  logo_url?: string;
  hero_title?: string;
  hero_subtitle?: string;
  theme_color?: string;
  theme_key?: string;
  show_notices?: 0 | 1;
  show_gallery?: 0 | 1;
  show_teachers?: 0 | 1;
  show_admission?: 0 | 1;
  show_about?: 0 | 1;
  show_contact?: 0 | 1;
  show_slider?: 0 | 1;
  show_muhtamim?: 0 | 1;
  show_committee?: 0 | 1;
  show_notice_bar?: 0 | 1;
  notice_bar_text?: string;
  notice_bar_speed?: number;
  is_published?: 0 | 1;
  muhtamim_name?: string;
  muhtamim_designation?: string;
  muhtamim_photo?: string;
  muhtamim_message?: string;
  show_sovapoti?: 0 | 1;
  sovapoti_name?: string;
  sovapoti_designation?: string;
  sovapoti_photo?: string;
  sovapoti_message?: string;
  show_video_gallery?: 0 | 1;
  /** Homepage section layout { main, sidebar, bottom } (legacy: string[]); null = default. */
  section_order?: Record<string, string[]> | string[] | null;
  footer_links?: WebsiteFooterLinks | null;
  /** পাবলিক মেনুর নিজস্ব নাম (হেডার, মোবাইল মেনু, ফুটার); null = ডিফল্ট। */
  nav_labels?: Partial<Record<string, string>> | null;
  facebook_url?: string;
  youtube_url?: string;
  instagram_url?: string;
  whatsapp_channel_url?: string;
  social_links?: WebsiteSocialLink[] | null;
  map_url?: string;
};

export type WebsiteSlidePayload = {
  id?: number;
  image_url: string;
  button_link?: string;
  is_published?: 0 | 1;
  sort_order?: number;
};

export type WebsiteCommitteeMemberPayload = {
  id?: number;
  name: string;
  designation?: string;
  photo_url?: string;
  phone?: string;
  is_published?: 0 | 1;
  sort_order?: number;
};

/** ফুটারের "প্রয়োজনীয় লিংক"। null = ডিফল্ট (সাইটের সেকশন লিংক, ডিফল্ট শিরোনাম)। */
export type WebsiteFooterLinks = {
  title?: string | null;
  show_sections?: boolean;
  links?: Array<{ label: string; url: string }>;
};

export type WebsiteMessageSection = "muhtamim" | "sovapoti";

/** বাণী — each section (মুহতামিম/পরিচালক, সভাপতি) can list several people. */
export type WebsiteMessagePayload = {
  id?: number;
  section: WebsiteMessageSection;
  name: string;
  designation?: string | null;
  photo_url?: string | null;
  message?: string | null;
  is_published?: 0 | 1;
  sort_order?: number;
};

export type WebsiteAdmissionApplicationPayload = {
  student_name: string;
  father_name?: string;
  mother_name?: string;
  gender?: string;
  date_of_birth?: string;
  class_applied?: string;
  guardian_phone: string;
  address?: string;
  note?: string;
};

export type WebsiteAdmissionApplication = WebsiteAdmissionApplicationPayload & {
  id: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export type WebsitePagePayload = {
  page_key: string;
  title: string;
  content?: string;
  is_published?: 0 | 1;
  sort_order?: number;
};

export type WebsiteNoticePayload = {
  id?: number;
  title: string;
  content?: string;
  is_published?: 0 | 1;
};

export type WebsiteGalleryPayload = {
  id?: number;
  title?: string;
  image_url: string;
  is_published?: 0 | 1;
  sort_order?: number;
};

export type WebsiteVideoPayload = {
  id?: number;
  title?: string;
  video_url: string;
  is_published?: 0 | 1;
  sort_order?: number;
};

export async function getWebsiteSettings(madrasaId?: number, fresh = false) {
  const res = await cachedGet("/website/admin/settings", {
    params: madrasaId ? { madrasa_id: madrasaId } : undefined,
  }, fresh ? 0 : undefined);
  return res.data.data;
}

export async function saveWebsiteSettings(payload: WebsiteSettingsPayload) {
  const res = await api.put("/website/admin/settings", payload);
  return res.data;
}

export async function saveWebsitePage(payload: WebsitePagePayload) {
  const res = await api.put("/website/admin/pages", payload);
  return res.data;
}

export async function deleteWebsitePage(pageKey: string) {
  const res = await api.delete(`/website/admin/pages/${encodeURIComponent(pageKey)}`);
  return res.data;
}

export async function saveWebsiteNotice(payload: WebsiteNoticePayload) {
  const res = await api.post("/website/admin/notices", payload);
  return res.data;
}

export async function deleteWebsiteNotice(id: number) {
  const res = await api.delete(`/website/admin/notices/${id}`);
  return res.data;
}

export async function saveWebsiteGalleryItem(payload: WebsiteGalleryPayload) {
  const res = await api.post("/website/admin/gallery", payload);
  return res.data;
}

export async function deleteWebsiteGalleryItem(id: number) {
  const res = await api.delete(`/website/admin/gallery/${id}`);
  return res.data;
}

export async function saveWebsiteSlide(payload: WebsiteSlidePayload) {
  const res = await api.post("/website/admin/slides", payload);
  return res.data;
}

export async function deleteWebsiteSlide(id: number) {
  const res = await api.delete(`/website/admin/slides/${id}`);
  return res.data;
}

export async function saveWebsiteVideo(payload: WebsiteVideoPayload) {
  const res = await api.post("/website/admin/videos", payload);
  return res.data;
}

export async function deleteWebsiteVideo(id: number) {
  const res = await api.delete(`/website/admin/videos/${id}`);
  return res.data;
}

export async function saveWebsiteCommitteeMember(payload: WebsiteCommitteeMemberPayload) {
  const res = await api.post("/website/admin/committee", payload);
  return res.data;
}

export async function deleteWebsiteCommitteeMember(id: number) {
  const res = await api.delete(`/website/admin/committee/${id}`);
  return res.data;
}

export async function saveWebsiteMessage(payload: WebsiteMessagePayload) {
  const res = await api.post("/website/admin/messages", payload);
  return res.data as { data: WebsiteMessagePayload };
}

export async function deleteWebsiteMessage(id: number) {
  const res = await api.delete(`/website/admin/messages/${id}`);
  return res.data;
}

export async function submitAdmissionApplication(
  slug: string,
  payload: WebsiteAdmissionApplicationPayload,
) {
  const res = await api.post(`/website/public/${slug}/admission`, payload);
  return res.data;
}

export async function updateAdmissionApplicationStatus(
  id: number,
  status: "pending" | "approved" | "rejected",
) {
  const res = await api.patch(`/website/admin/admissions/${id}/status`, { status });
  return res.data;
}

export async function deleteAdmissionApplication(id: number) {
  const res = await api.delete(`/website/admin/admissions/${id}`);
  return res.data;
}

/* ---------- Website-only package: manual teachers + overview ---------- */

export type WebsiteTeacher = {
  id: number;
  name: string;
  designation?: string | null;
  subject?: string | null;
  qualification?: string | null;
  photo_url?: string | null;
  phone?: string | null;
  email?: string | null;
  bio?: string | null;
  is_published?: 0 | 1;
  sort_order?: number;
};

export type WebsiteTeacherPayload = Omit<WebsiteTeacher, "id"> & { id?: number };

export async function saveWebsiteTeacher(payload: WebsiteTeacherPayload): Promise<WebsiteTeacher> {
  const res = await api.post("/website/admin/teachers", payload);
  return res.data?.data ?? res.data;
}

export async function deleteWebsiteTeacher(id: number) {
  const res = await api.delete(`/website/admin/teachers/${id}`);
  return res.data;
}

export async function reorderWebsiteTeachers(ids: number[]) {
  const res = await api.put("/website/admin/teachers/order", { ids });
  return res.data;
}

export type WebsiteOverview = {
  service_package: "FULL" | "WEBSITE_ONLY";
  website_status?: string | null;
  is_published: 0 | 1;
  slug: string;
  custom_domain?: string | null;
  counts: {
    notices: number;
    gallery: number;
    videos: number;
    slides: number;
    committee: number;
    teachers: number;
    pages: number;
  };
  recent_notices: { id: number; title: string; created_at: string }[];
  updated_at?: string | null;
};

export async function getWebsiteOverview(): Promise<WebsiteOverview> {
  const res = await api.get("/website/admin/overview", { silent: true });
  return res.data?.data ?? res.data;
}
