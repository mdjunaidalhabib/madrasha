export interface UpsertWebsiteSettingsRequestDto {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  logo_url?: string;
  hero_title?: string;
  hero_subtitle?: string;
  theme_color?: string;
  theme_key?: string;
  show_notices?: unknown;
  show_gallery?: unknown;
  show_teachers?: unknown;
  show_admission?: unknown;
  show_about?: unknown;
  show_contact?: unknown;
  show_slider?: unknown;
  show_muhtamim?: unknown;
  show_committee?: unknown;
  show_notice_bar?: unknown;
  notice_bar_text?: string;
  notice_bar_speed?: number | string;
  is_published?: unknown;
  muhtamim_name?: string;
  muhtamim_designation?: string;
  muhtamim_photo?: string;
  muhtamim_message?: string;
  show_sovapoti?: unknown;
  sovapoti_name?: string;
  sovapoti_designation?: string;
  sovapoti_photo?: string;
  sovapoti_message?: string;
  show_video_gallery?: unknown;
  section_order?: unknown;
  footer_links?: unknown;
  nav_labels?: unknown;
  facebook_url?: string;
  youtube_url?: string;
  instagram_url?: string;
  whatsapp_channel_url?: string;
  social_links?: { platform: string; label?: string; url: string }[];
  map_url?: string;
}

export interface SaveWebsiteSlideRequestDto {
  id?: number;
  image_url: string;
  button_link?: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface SaveWebsiteCommitteeMemberRequestDto {
  id?: number;
  name: string;
  designation?: string;
  photo_url?: string;
  phone?: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export type WebsiteMessageSection = "muhtamim" | "sovapoti";

export interface SaveWebsiteMessageRequestDto {
  id?: number;
  section: WebsiteMessageSection;
  name: string;
  designation?: string;
  photo_url?: string;
  message?: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface SubmitWebsiteAdmissionApplicationRequestDto {
  student_name: string;
  father_name?: string;
  mother_name?: string;
  gender?: string;
  date_of_birth?: string;
  class_applied?: string;
  guardian_phone?: string;
  address?: string;
  note?: string;
}

export interface UpdateWebsiteAdmissionStatusRequestDto {
  status: string;
}

/**
 * Full admission form submitted from the public website - mirrors the
 * admin AdmissionPage field set (see student.dto.ts) so a public applicant
 * fills out exactly the same information office staff would enter. This
 * creates a real (PENDING) `Student` row via `studentService.admitStudent`,
 * unlike `SubmitWebsiteAdmissionApplicationRequestDto` above which only
 * writes a lightweight inquiry row.
 */
export type SubmitFullAdmissionRequestDto = Record<string, unknown>;

export interface UpsertWebsitePageRequestDto {
  page_key: string;
  title: string;
  content?: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface SaveWebsiteNoticeRequestDto {
  id?: number;
  title: string;
  content?: string;
  is_published?: unknown;
}

export interface SaveWebsiteGalleryItemRequestDto {
  id?: number;
  title?: string;
  image_url: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface SaveWebsiteVideoRequestDto {
  id?: number;
  title?: string;
  video_url: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface UpdateWebsiteStatusRequestDto {
  status: string;
}

export interface SaveWebsiteTeacherRequestDto {
  id?: number;
  name: string;
  designation?: string;
  subject?: string;
  qualification?: string;
  photo_url?: string;
  phone?: string;
  email?: string;
  bio?: string;
  is_published?: unknown;
  sort_order?: number | string;
}

export interface ReorderWebsiteTeachersRequestDto {
  ids: number[];
}
