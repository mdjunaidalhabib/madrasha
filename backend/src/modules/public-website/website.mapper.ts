import { buildInstitutionInfo } from "../../shared/utils/institution.util";
/**
 * Prisma returns website module rows in camelCase (themeColor, heroTitle,
 * isPublished, websiteStatus, ...), but every consumer - PublicWebsitePage
 * and AdminWebsiteSettingsPage - reads snake_case fields (theme_color,
 * hero_title, is_published, website_status, ...), matching the rest of the
 * API. Returning raw Prisma rows left every custom setting (theme color,
 * hero text, section toggles, publish state) silently undefined on both the
 * public site and the admin settings form after reload. Mirrors
 * teacher.mapper.ts / student.mapper.ts.
 */

import { normalizeServicePackage } from "../../shared/subscription/service-package";
import { DEFAULT_WEBSITE_THEME, WEBSITE_THEME_KEYS } from "./website.constants";

const toThemeKey = (value: unknown): string =>
  typeof value === "string" && (WEBSITE_THEME_KEYS as readonly string[]).includes(value)
    ? value
    : DEFAULT_WEBSITE_THEME;

export const toMadrasaApiDto = (row: Record<string, any> | null | undefined) => {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name ?? null,
    slug: row.slug ?? null,
    phone: row.phone ?? null,
    email: row.email ?? null,
    phones: row.brandingPhones ?? [],
    emails: row.brandingEmails ?? [],
    social_links: toBrandingSocialLinks(row.brandingSocialLinks),
    address: row.address ?? null,
    website_status: row.websiteStatus ?? "active",
    // The public site's logo comes from branding settings (report_logo),
    // not the old website-settings logo_url field - see BrandingSettingsPage.
    logo_url: row.reportLogo ?? null,
    custom_domain: row.customDomain ?? null,
    service_package: normalizeServicePackage(row.servicePackage),
    institution: buildInstitutionInfo(row),
  };
};

/** Public website payload: the institution's own phone/email columns are
 * the super admin's private contact - only branding's lists (phones/emails)
 * are public, so the single columns are left out of the response entirely. */
export const toPublicMadrasaApiDto = (row: Record<string, any> | null | undefined) => {
  const dto = toMadrasaApiDto(row);
  if (!dto) return null;
  const { phone: _phone, email: _email, ...rest } = dto;
  return rest;
};

// Branding stores WhatsApp numbers and Facebook subtypes; the public site's
// social renderer uses URLs and a single Facebook platform.
function toBrandingSocialLinks(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((link) => {
    if (!link || typeof link.value !== "string" || !link.value.trim()) return [];
    const platform = link.type?.startsWith("facebook_") ? "facebook" : link.type;
    const digits = link.value.replace(/\D/g, "");
    const url = platform === "whatsapp" ? (digits ? `https://wa.me/${digits}` : "") : link.value;
    return url ? [{ platform, label: link.label || undefined, url }] : [];
  });
}

export const toWebsiteSettingsApiDto = (row: Record<string, any> | null | undefined) => {
  if (!row) return {};
  return {
    logo_url: row.logoUrl ?? null,
    hero_title: row.heroTitle ?? null,
    hero_subtitle: row.heroSubtitle ?? null,
    theme_color: row.themeColor ?? "#2563eb",
    theme_key: toThemeKey(row.themeKey),
    show_notices: row.showNotices ?? 1,
    show_gallery: row.showGallery ?? 1,
    show_teachers: row.showTeachers ?? 1,
    show_admission: row.showAdmission ?? 1,
    show_about: row.showAbout ?? 1,
    show_contact: row.showContact ?? 1,
    show_slider: row.showSlider ?? 1,
    show_muhtamim: row.showMuhtamim ?? 1,
    show_committee: row.showCommittee ?? 1,
    show_notice_bar: row.showNoticeBar ?? 1,
    notice_bar_text: row.noticeBarText ?? null,
    notice_bar_speed: row.noticeBarSpeed ?? 20,
    is_published: row.isPublished ?? 1,
    muhtamim_name: row.muhtamimName ?? null,
    muhtamim_designation: row.muhtamimDesignation ?? null,
    muhtamim_photo: row.muhtamimPhoto ?? null,
    muhtamim_message: row.muhtamimMessage ?? null,
    show_sovapoti: row.showSovapoti ?? 1,
    sovapoti_name: row.sovapotiName ?? null,
    sovapoti_designation: row.sovapotiDesignation ?? null,
    sovapoti_photo: row.sovapotiPhoto ?? null,
    sovapoti_message: row.sovapotiMessage ?? null,
    show_video_gallery: row.showVideoGallery ?? 1,
    section_order: row.sectionOrder && typeof row.sectionOrder === "object" ? row.sectionOrder : null,
    footer_links: row.footerLinks && typeof row.footerLinks === "object" ? row.footerLinks : null,
    nav_labels: row.navLabels && typeof row.navLabels === "object" ? row.navLabels : null,
    facebook_url: row.facebookUrl ?? null,
    youtube_url: row.youtubeUrl ?? null,
    instagram_url: row.instagramUrl ?? null,
    whatsapp_channel_url: row.whatsappChannelUrl ?? null,
    social_links: row.socialLinks ?? null,
    map_url: row.mapUrl ?? null,
  };
};

export const toWebsitePageApiDto = (row: Record<string, any>) => ({
  page_key: row.pageKey,
  title: row.title,
  content: row.content ?? null,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteNoticeApiDto = (row: Record<string, any>) => ({
  id: row.id,
  title: row.title,
  content: row.content ?? null,
  is_published: row.isPublished ?? 1,
  published_at: row.publishedAt ?? null,
});

export const toWebsiteGalleryApiDto = (row: Record<string, any>) => ({
  id: row.id,
  title: row.title ?? null,
  image_url: row.imageUrl,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteSlideApiDto = (row: Record<string, any>) => ({
  id: row.id,
  image_url: row.imageUrl,
  button_link: row.buttonLink ?? null,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteVideoApiDto = (row: Record<string, any>) => ({
  id: row.id,
  title: row.title ?? null,
  video_url: row.videoUrl,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteCommitteeMemberApiDto = (row: Record<string, any>) => ({
  id: row.id,
  name: row.name,
  designation: row.designation ?? null,
  photo_url: row.photoUrl ?? null,
  phone: row.phone ?? null,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteMessageApiDto = (row: Record<string, any>) => ({
  id: row.id,
  section: row.section,
  name: row.name,
  designation: row.designation ?? null,
  photo_url: row.photoUrl ?? null,
  message: row.message ?? null,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

export const toWebsiteAdmissionApplicationApiDto =(row: Record<string, any>) => ({
  id: row.id,
  student_name: row.studentName,
  father_name: row.fatherName ?? null,
  mother_name: row.motherName ?? null,
  gender: row.gender ?? null,
  date_of_birth: row.dateOfBirth ?? null,
  class_applied: row.classApplied ?? null,
  guardian_phone: row.guardianPhone ?? null,
  address: row.address ?? null,
  note: row.note ?? null,
  status: row.status ?? "pending",
  created_at: row.createdAt ?? null,
});

export const toWebsiteTeacherApiDto = (row: Record<string, any>) => ({
  id: row.id,
  name: row.name,
  designation: row.designation ?? null,
  subject: row.subject ?? null,
  qualification: row.qualification ?? null,
  photo_url: row.photoUrl ?? null,
  phone: row.phone ?? null,
  email: row.email ?? null,
  bio: row.bio ?? null,
  is_published: row.isPublished ?? 1,
  sort_order: row.sortOrder ?? 0,
});

/** Public card shape for a manual website teacher (no phone/email). */
export const toPublicWebsiteTeacherDto = (row: Record<string, any>) => ({
  id: row.id,
  name: row.name,
  designation: row.designation ?? null,
  subject: row.subject ?? null,
  qualification: row.qualification ?? null,
  bio: row.bio ?? null,
  photo_url: row.photoUrl ?? null,
  is_demo: false,
});
