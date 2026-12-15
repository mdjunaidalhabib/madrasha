import { Request } from "express";
import { websiteSocialLinksSchema } from "./website-social-links";
import { publicDonationConfig } from "./website-donation.service";
import { createHash } from "crypto";
import { publicDemoTeachers } from "./website-demo-teachers";
import { Prisma, WebsiteAdmissionStatus, WebsiteStatus } from "@prisma/client";
import { ApiError, BadRequestError, ForbiddenError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { publicInstitutionContact } from "../../shared/subscription/suspension";
import { websiteRepository, WebsiteRepository } from "./website.repository";
import { studentService } from "../students/student.service";
import { uploadService } from "../uploads/upload.service";
import { classPanelService } from "../classPanal/class-panel.service";
import {
  SaveWebsiteCommitteeMemberRequestDto,
  SaveWebsiteMessageRequestDto,
  SaveWebsiteGalleryItemRequestDto,
  SaveWebsiteNoticeRequestDto,
  SaveWebsiteSlideRequestDto,
  SaveWebsiteTeacherRequestDto,
  SaveWebsiteVideoRequestDto,
  SubmitFullAdmissionRequestDto,
  SubmitWebsiteAdmissionApplicationRequestDto,
  UpsertWebsitePageRequestDto,
  UpsertWebsiteSettingsRequestDto,
} from "./website.dto";
import {
  DEFAULT_THEME_COLOR,
  DEFAULT_WEBSITE_THEME,
  VALID_ADMISSION_STATUSES,
  VALID_WEBSITE_STATUSES,
  WEBSITE_THEME_KEYS,
} from "./website.constants";
import {
  toMadrasaApiDto,
  toPublicMadrasaApiDto,
  toWebsiteAdmissionApplicationApiDto,
  toWebsiteCommitteeMemberApiDto,
  toWebsiteMessageApiDto,
  toWebsiteGalleryApiDto,
  toWebsiteNoticeApiDto,
  toWebsitePageApiDto,
  toWebsiteSettingsApiDto,
  toWebsiteSlideApiDto,
  toWebsiteTeacherApiDto,
  toPublicWebsiteTeacherDto,
  toWebsiteVideoApiDto,
} from "./website.mapper";
import { isWebsiteOnly, normalizeServicePackage } from "../../shared/subscription/service-package";
import { t } from "../../shared/i18n";
import { env } from "../../shared/config/env";
import { getSubscriptionState } from "../../shared/subscription/subscription-state";

export const resolveTenantId = (req: Request): number =>
  Number((req as any).tenant?.madrasa_id || req.body.madrasa_id || req.query.madrasa_id);

/** Pages the site has its own places for (about section, admission, contact). */
const BUILTIN_PAGE_KEYS = new Set(["about", "admission", "contact"]);
const CUSTOM_PAGE_KEY = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

const boolValue = (value: unknown, fallback = 1) => {
  if (value === undefined || value === null || value === "") return fallback;
  return Number(value) ? 1 : 0;
};

// Seconds for one full marquee loop - lower is faster. Clamped so a bad/
// missing value can't produce an unusably fast or frozen-looking scroll.
const NOTICE_BAR_SPEED_MIN = 5;
const NOTICE_BAR_SPEED_MAX = 60;
const NOTICE_BAR_SPEED_DEFAULT = 20;

const noticeBarSpeedValue = (value: unknown) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return NOTICE_BAR_SPEED_DEFAULT;
  return Math.min(NOTICE_BAR_SPEED_MAX, Math.max(NOTICE_BAR_SPEED_MIN, Math.round(num)));
};

// Homepage section layout: { main, sidebar, bottom } key lists. "about" stays
// in main, admission/donation in bottom; the rest may sit in main or sidebar.
// Mirrors packages/shared-ui/src/website/sectionLayout.ts.
type SectionAreaKey = "main" | "sidebar" | "bottom";
const SECTION_DEFAULT_AREAS: Record<SectionAreaKey, string[]> = {
  main: ["about", "gallery", "video", "teachers"],
  sidebar: ["notices", "muhtamim", "sovapoti", "committee"],
  bottom: ["admission", "donation"],
};
const SECTION_MOVABLE = new Set(["gallery", "video", "teachers", "notices", "muhtamim", "sovapoti", "committee"]);
const SECTION_AREAS = Object.keys(SECTION_DEFAULT_AREAS) as SectionAreaKey[];
const sectionDefaultArea = (key: string) => SECTION_AREAS.find((area) => SECTION_DEFAULT_AREAS[area].includes(key));

// Known keys only, each once, in an allowed area. Also accepts the first
// release's flat string[] (order only). Nothing valid = default layout (NULL).
// Optional `mobile`: one phone/tablet list of main + sidebar keys.
const sectionOrderValue = (value: unknown): (Record<SectionAreaKey, string[]> & { mobile?: string[] }) | typeof Prisma.DbNull => {
  const layout: Record<SectionAreaKey, string[]> & { mobile?: string[] } = { main: [], sidebar: [], bottom: [] };
  const placed = new Set<string>();
  const place = (key: unknown, area: SectionAreaKey | undefined) => {
    if (typeof key !== "string" || !area || placed.has(key)) return;
    const home = sectionDefaultArea(key);
    if (!home || (home !== area && !(area !== "bottom" && SECTION_MOVABLE.has(key)))) return;
    layout[area].push(key);
    placed.add(key);
  };
  if (Array.isArray(value)) {
    value.forEach((key) => place(key, typeof key === "string" ? sectionDefaultArea(key) : undefined));
  } else if (value && typeof value === "object") {
    for (const area of SECTION_AREAS) {
      const list = (value as Record<string, unknown>)[area];
      if (Array.isArray(list)) list.forEach((key) => place(key, area));
    }
    const mobile = (value as Record<string, unknown>).mobile;
    if (Array.isArray(mobile)) {
      const allowed = new Set([...SECTION_DEFAULT_AREAS.main, ...SECTION_DEFAULT_AREAS.sidebar]);
      const list = [...new Set(mobile.filter((key): key is string => typeof key === "string" && allowed.has(key)))];
      if (list.length) layout.mobile = list;
    }
  }
  return placed.size || layout.mobile ? layout : Prisma.DbNull;
};

// Slide click-through link. Only site-relative paths ("/admission", "#about")
// and http(s) URLs are kept - anything with another scheme (javascript:,
// data:, ...) is rejected since it's rendered as an href on the public site.
// A bare domain ("www.example.com/x") gets https:// prepended.
export const normalizeSlideLink = (value: unknown): string | null => {
  const link = typeof value === "string" ? value.trim() : "";
  if (!link) return null;
  if (link.length > 255) throw new BadRequestError(t({ bn: "স্লাইড লিংক অনেক বড়", en: "Slide link too long" }));
  if ((link.startsWith("/") && !link.startsWith("//")) || link.startsWith("#")) return link;
  if (/^https?:\/\//i.test(link)) return link;
  // "name:" not followed by a port digit = a URL scheme.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(link) || link.startsWith("//")) {
    throw new BadRequestError(t({ bn: "স্লাইড লিংক অবশ্যই http(s) URL বা সাইটের পাথ হতে হবে", en: "Slide link must be an http(s) URL or a site path" }));
  }
  const withScheme = `https://${link}`;
  if (withScheme.length > 255) throw new BadRequestError(t({ bn: "স্লাইড লিংক অনেক বড়", en: "Slide link too long" }));
  return withScheme;
};

const FOOTER_LINKS_MAX = 20;

/** Footer "প্রয়োজনীয় লিংক": optional heading, whether the site's own section
 * links are listed, and extra links. Every URL goes through the slide-link
 * rules (http(s) or a site path only). Nothing set = default footer (NULL). */
export const footerLinksValue = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return Prisma.DbNull;
  const raw = value as Record<string, unknown>;
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 80) : "";
  const showSections = raw.show_sections !== false && raw.show_sections !== 0;
  const list = Array.isArray(raw.links) ? raw.links : [];
  if (list.length > FOOTER_LINKS_MAX) {
    throw new BadRequestError(t({ bn: `সর্বোচ্চ ${FOOTER_LINKS_MAX}টি লিংক দেওয়া যায়`, en: `At most ${FOOTER_LINKS_MAX} links are allowed` }));
  }
  const links = list
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const label = typeof (item as any).label === "string" ? (item as any).label.trim().slice(0, 80) : "";
      let url: string | null;
      try {
        url = normalizeSlideLink((item as any).url);
      } catch {
        throw new BadRequestError(t({ bn: `"${label || "লিংক"}"-এর ঠিকানা সঠিক নয়। https:// দিয়ে শুরু হওয়া লিংক দিন।`, en: `The address of "${label || "link"}" is invalid. Use a link starting with https://.` }));
      }
      return label && url ? { label, url } : null;
    })
    .filter((item): item is { label: string; url: string } => !!item);
  if (!title && showSections && !links.length) return Prisma.DbNull;
  return { title: title || null, show_sections: showSections, links };
};

const NAV_LABEL_KEYS = [
  "home", "about", "muhtamim", "sovapoti", "admission", "teachers", "committee",
  "gallery", "video", "notices", "donation", "contact", "more", "results",
] as const;

/** Admin's own names for the public site's menu items (header, mobile menu,
 * footer). Known keys only, trimmed to 40 chars; nothing set = defaults (NULL). */
export const navLabelsValue = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return Prisma.DbNull;
  const titles: Record<string, string> = {};
  for (const key of NAV_LABEL_KEYS) {
    const title = (value as Record<string, unknown>)[key];
    if (typeof title === "string" && title.trim()) titles[key] = title.trim().slice(0, 40);
  }
  return Object.keys(titles).length ? titles : Prisma.DbNull;
};

/** Which software-backed features the public site may offer. WEBSITE_ONLY
 * institutions have no students/results/guardians, so everything is off. */
export const publicWebsiteFeatures = (servicePackage: unknown, settings: { showAdmission?: number | null } | null | undefined) =>
  isWebsiteOnly(servicePackage)
    ? { online_admission: false, guardian_portal: false, results: false }
    : { online_admission: (settings?.showAdmission ?? 1) !== 0, guardian_portal: true, results: true };

const websiteOnlyForbidden = () =>
  new ForbiddenError(t({ bn: "এই সেবাটি আপনার প্যাকেজে নেই", en: "This service is not included in your package" }));

export class WebsiteService {
  constructor(private readonly repository: WebsiteRepository = websiteRepository) {}

  async getPublicBrand(slug: string) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError("Institution not found");
    await this.assertWebsiteAvailable(madrasa);
    const settings = await this.repository.findSettings(madrasa.id);
    if (settings?.isPublished === 0) throw new ForbiddenError("This website is not published yet");
    const brand = toMadrasaApiDto(madrasa)!;
    return {
      slug: brand.slug,
      name: brand.name,
      address: brand.address,
      logo_url: brand.logo_url,
      institution: brand.institution,
      service_package: brand.service_package,
      features: publicWebsiteFeatures(madrasa.servicePackage, settings),
    };
  }

  /** Public result lookup gate: site available + published, and the package
   * includes results (WEBSITE_ONLY has no students/results). Returns the
   * madrasa id for the result queries. */
  async resolvePublicResultsMadrasa(slug: string) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    await this.assertWebsiteAvailable(madrasa);
    const settings = await this.repository.findSettings(madrasa.id);
    if (settings?.isPublished === 0) throw new ForbiddenError("This website is not published yet");
    if (!publicWebsiteFeatures(madrasa.servicePackage, settings).results) throw websiteOnlyForbidden();
    return madrasa.id;
  }

  async getPublicShareMetadata(slug: string) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError("Institution not found");
    await this.assertWebsiteAvailable(madrasa);
    const settings = await this.repository.findSettings(madrasa.id);
    if (settings?.isPublished === 0) throw new ForbiddenError("This website is not published yet");
    return {
      name: madrasa.name,
      slug: madrasa.slug,
      description: settings?.heroSubtitle || madrasa.address || madrasa.name,
      logoVersion: madrasa.reportLogo
        ? createHash("sha256").update(madrasa.reportLogo).digest("hex").slice(0, 16)
        : null,
    };
  }

  /** Public site is down when the madrasa is suspended, its website is disabled,
   * or its subscription has lapsed (auto-suspension). */
  private async assertWebsiteAvailable(
    madrasa: { id: number; isActive: unknown; websiteStatus: unknown } & Parameters<typeof publicInstitutionContact>[0],
  ) {
    const blocked =
      !madrasa.isActive ||
      madrasa.websiteStatus === "disabled" ||
      (env.subscriptionEnforcement && (await getSubscriptionState(madrasa.id)) !== "ACTIVE");
    if (blocked) {
      // Visitors never learn WHY (suspension, unpaid plan, switched off): one
      // neutral "temporarily unavailable" page with the institution's own
      // public name/logo/contact, so it reads like maintenance, not a fault.
      throw new ApiError(
        t({ bn: "ওয়েবসাইটটি সাময়িকভাবে বন্ধ আছে", en: "This website is temporarily unavailable" }),
        HttpStatus.FORBIDDEN,
        { code: "WEBSITE_UNAVAILABLE", institution: publicInstitutionContact(madrasa) },
      );
    }
  }

  async getPublicWebsite(slug: string) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    await this.assertWebsiteAvailable(madrasa);
    const websiteOnly = isWebsiteOnly(madrasa.servicePackage);

    // Everything is fetched in one parallel round - the DB is remote, so each
    // sequential await used to add a full network round-trip to page load.
    const [
      settings,
      pages,
      notices,
      teachers,
      gallery,
      slides,
      committee,
      videos,
      divisionsWithClasses,
      sessions,
      messages,
    ] = await Promise.all([
      this.repository.findSettings(madrasa.id),
      this.repository.findPublishedPages(madrasa.id),
      this.repository.findPublishedNotices(madrasa.id),
      // WEBSITE_ONLY has no teacher module - its manual website teachers are shown instead.
      websiteOnly
        ? this.repository.findPublishedManualTeachers(madrasa.id).then((rows) => rows.map(toPublicWebsiteTeacherDto))
        : this.repository.findTeachersOptional(madrasa.id),
      this.repository.findPublishedGallery(madrasa.id),
      this.repository.findPublishedSlides(madrasa.id),
      this.repository.findPublishedCommittee(madrasa.id),
      this.repository.findPublishedVideos(madrasa.id),
      // Reused as-is from the admin class panel - madrasaId is passed
      // directly so no tenant-header auth is needed for this public route.
      websiteOnly
        ? Promise.resolve({ divisions: [] as any[], classes: [] as any[] })
        : classPanelService.listDivisions(madrasa.id).then(async (divisions) => ({
        divisions,
        classes: (
          await Promise.all(
            divisions.map((division) =>
              classPanelService.listClasses(madrasa.id, division.division_id),
            ),
          )
        ).flat(),
      })),
      websiteOnly ? Promise.resolve([]) : this.repository.findPublicAdmissionSessions(madrasa.id),
      this.repository.findPublishedMessages(madrasa.id),
    ]);

    if (settings?.isPublished === 0) {
      throw new ForbiddenError(t({ bn: "এই ওয়েবসাইটটি এখনো প্রকাশিত হয়নি", en: "This website is not published yet" }));
    }
    const { divisions, classes } = divisionsWithClasses;

    const settingsDto: Record<string, unknown> = toWebsiteSettingsApiDto(settings);
    if (websiteOnly) settingsDto.show_admission = 0;

    return {
      madrasa: toPublicMadrasaApiDto(madrasa),
      features: publicWebsiteFeatures(madrasa.servicePackage, settings),
      donation: publicDonationConfig(madrasa.websiteDonations ?? null),
      settings: settingsDto,
      pages: pages.map(toWebsitePageApiDto),
      notices: notices.map(toWebsiteNoticeApiDto),
      teachers: teachers.length ? teachers : publicDemoTeachers(settings?.demoTeachers),
      gallery: gallery.map(toWebsiteGalleryApiDto),
      slides: slides.map(toWebsiteSlideApiDto),
      committee: committee.map(toWebsiteCommitteeMemberApiDto),
      messages: messages.map(toWebsiteMessageApiDto),
      videos: videos.map(toWebsiteVideoApiDto),
      divisions,
      classes,
      sessions,
    };
  }

  /** Resolves the tenant slug for a visitor arriving on a madrasa's own
   * custom domain (root `/`, no slug in the URL) - the frontend calls this
   * once per page load when the hostname isn't the platform's own domain. */
  async resolveDomainToSlug(host: string) {
    const madrasa = await this.repository.findSlugByCustomDomain(host);
    if (!madrasa) throw new NotFoundError(t({ bn: "এই ডোমেইনের সাথে কোনো প্রতিষ্ঠান যুক্ত নেই", en: "No institution is connected to this domain" }));
    return { slug: madrasa.slug };
  }

  async getWebsiteSettings(madrasaId: number) {
    const [madrasa, settings, pages, notices, gallery, slides, committee, videos, admissions, manualTeachers, messages] =
      await Promise.all([
        this.repository.findMadrasaForAdmin(madrasaId),
        this.repository.findSettings(madrasaId),
        this.repository.findAllPages(madrasaId),
        this.repository.findAllNotices(madrasaId),
        this.repository.findAllGallery(madrasaId),
        this.repository.findAllSlides(madrasaId),
        this.repository.findAllCommittee(madrasaId),
        this.repository.findAllVideos(madrasaId),
        this.repository.findAllAdmissionApplications(madrasaId),
        this.repository.findAllManualTeachers(madrasaId),
        this.repository.findAllMessages(madrasaId),
      ]);

    return {
      madrasa: toMadrasaApiDto(madrasa),
      settings: settings ? toWebsiteSettingsApiDto(settings) : null,
      pages: pages.map(toWebsitePageApiDto),
      notices: notices.map(toWebsiteNoticeApiDto),
      gallery: gallery.map(toWebsiteGalleryApiDto),
      slides: slides.map(toWebsiteSlideApiDto),
      committee: committee.map(toWebsiteCommitteeMemberApiDto),
      messages: messages.map(toWebsiteMessageApiDto),
      videos: videos.map(toWebsiteVideoApiDto),
      admissions: admissions.map(toWebsiteAdmissionApplicationApiDto),
      manual_teachers: manualTeachers.map(toWebsiteTeacherApiDto),
    };
  }

  async upsertWebsiteSettings(madrasaId: number, body: UpsertWebsiteSettingsRequestDto) {
    // null = "no custom list stored yet" (what GET returns for a fresh row).
    // Admin pages echo the whole settings object back on every toggle, so
    // treating null as invalid made every website setting save fail with 400.
    const socialResult = body.social_links === undefined || body.social_links === null
      ? undefined
      : websiteSocialLinksSchema.safeParse(body.social_links);
    if (socialResult && !socialResult.success) {
      throw new BadRequestError(t({ bn: "সোশ্যাল মিডিয়া প্ল্যাটফর্ম বা লিংক সঠিক নয়", en: "Invalid social media platform or link" }));
    }
    const socialLinks = socialResult?.success ? socialResult.data : undefined;
    const {
      name,
      phone,
      email,
      address,
      logo_url,
      hero_title,
      hero_subtitle,
      theme_color,
      theme_key,
      show_notices,
      show_gallery,
      show_teachers,
      show_admission,
      show_about,
      show_contact,
      show_slider,
      show_muhtamim,
      show_committee,
      show_notice_bar,
      notice_bar_text,
      notice_bar_speed,
      is_published,
      muhtamim_name,
      muhtamim_designation,
      muhtamim_photo,
      muhtamim_message,
      show_sovapoti,
      sovapoti_name,
      sovapoti_designation,
      sovapoti_photo,
      sovapoti_message,
      show_video_gallery,
      section_order,
      footer_links,
      nav_labels,
      facebook_url,
      youtube_url,
      instagram_url,
      whatsapp_channel_url,
      map_url,
    } = body;

    const themeKey =
      theme_key === undefined || theme_key === null || theme_key === ""
        ? DEFAULT_WEBSITE_THEME
        : theme_key;
    if (
      typeof themeKey !== "string" ||
      !(WEBSITE_THEME_KEYS as readonly string[]).includes(themeKey)
    ) {
      throw new BadRequestError(t({ bn: "থিম সঠিক নয়", en: "Invalid theme" }));
    }

    // Institution contact info is owned by branding settings. Only touch a
    // field the client actually sent - a website toggle that omits them must
    // not wipe the institution's phone/email/address.
    const contactUpdate = {
      ...(name ? { name } : {}),
      ...(phone !== undefined ? { phone: phone || null } : {}),
      ...(email !== undefined ? { email: email || null } : {}),
      ...(address !== undefined ? { address: address || null } : {}),
    };
    if (Object.keys(contactUpdate).length) {
      await this.repository.updateMadrasaContactInfo(madrasaId, contactUpdate);
    }

    const shared = {
      logoUrl: logo_url || null,
      heroTitle: hero_title || null,
      heroSubtitle: hero_subtitle || null,
      themeColor: theme_color || DEFAULT_THEME_COLOR,
      themeKey,
      showNotices: boolValue(show_notices),
      showGallery: boolValue(show_gallery),
      showTeachers: boolValue(show_teachers),
      showAdmission: boolValue(show_admission),
      showAbout: boolValue(show_about),
      showContact: boolValue(show_contact),
      showSlider: boolValue(show_slider),
      showMuhtamim: boolValue(show_muhtamim),
      showCommittee: boolValue(show_committee),
      showNoticeBar: boolValue(show_notice_bar),
      noticeBarText: notice_bar_text || null,
      noticeBarSpeed: noticeBarSpeedValue(notice_bar_speed),
      isPublished: boolValue(is_published),
      muhtamimName: muhtamim_name || null,
      muhtamimDesignation: muhtamim_designation || null,
      muhtamimPhoto: muhtamim_photo || null,
      muhtamimMessage: muhtamim_message || null,
      showSovapoti: boolValue(show_sovapoti),
      sovapotiName: sovapoti_name || null,
      sovapotiDesignation: sovapoti_designation || null,
      sovapotiPhoto: sovapoti_photo || null,
      sovapotiMessage: sovapoti_message || null,
      showVideoGallery: boolValue(show_video_gallery),
      // Older admin builds never send it: leave the stored order untouched.
      ...(section_order !== undefined ? { sectionOrder: sectionOrderValue(section_order) } : {}),
      ...(footer_links !== undefined ? { footerLinks: footerLinksValue(footer_links) } : {}),
      ...(nav_labels !== undefined ? { navLabels: navLabelsValue(nav_labels) } : {}),
      facebookUrl: facebook_url || null,
      youtubeUrl: youtube_url || null,
      instagramUrl: instagram_url || null,
      whatsappChannelUrl: whatsapp_channel_url || null,
      ...(socialLinks !== undefined ? { socialLinks } : {}),
      mapUrl: map_url || null,
    };

    await this.repository.upsertSettings(madrasaId, shared, { madrasaId, ...shared });
  }

  async upsertWebsitePage(madrasaId: number, body: UpsertWebsitePageRequestDto) {
    const { is_published = 1, sort_order = 0 } = body;
    const page_key = typeof body.page_key === "string" ? body.page_key.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const content = typeof body.content === "string" ? body.content : "";
    if (!page_key || !title) throw new BadRequestError(t({ bn: "page_key ও শিরোনাম আবশ্যক", en: "page_key and title required" }));
    // Built-in pages keep their fixed keys; admin-added pages get a URL-safe
    // key because it becomes the public link (/page/<key>).
    if (!BUILTIN_PAGE_KEYS.has(page_key) && !CUSTOM_PAGE_KEY.test(page_key)) {
      throw new BadRequestError(t({ bn: "পেজের লিংক সঠিক নয়", en: "Invalid page link" }));
    }
    if (title.length > 190) throw new BadRequestError(t({ bn: "শিরোনাম অনেক বড়", en: "Title is too long" }));
    if (content.length > 50000) throw new BadRequestError(t({ bn: "কন্টেন্ট অনেক বড়", en: "Content is too long" }));

    const shared = {
      title,
      content: content.trim() ? content : null,
      isPublished: boolValue(is_published),
      sortOrder: Number(sort_order) || 0,
    };

    await this.repository.upsertPage(madrasaId, page_key, shared, {
      madrasaId,
      pageKey: page_key,
      ...shared,
    });
  }

  async deleteWebsitePage(madrasaId: number, pageKey: string) {
    if (BUILTIN_PAGE_KEYS.has(pageKey)) {
      throw new BadRequestError(t({ bn: "মূল পেজ মুছে ফেলা যায় না, চাইলে লুকিয়ে রাখুন", en: "Built-in pages cannot be deleted; hide them instead" }));
    }
    await this.repository.deletePage(madrasaId, pageKey);
  }

  async saveWebsiteNotice(madrasaId: number, body: SaveWebsiteNoticeRequestDto) {
    const { id, title, content, is_published = 1 } = body;
    if (!title) throw new BadRequestError(t({ bn: "নোটিশের শিরোনাম আবশ্যক", en: "Notice title required" }));

    if (id) {
      const result = await this.repository.updateNotice(Number(id), madrasaId, {
        title,
        content: content || null,
        isPublished: boolValue(is_published),
      });
      if (!result.count) throw new NotFoundError("Notice not found");
      const saved = await this.repository.findNoticeById(Number(id), madrasaId);
      if (!saved) throw new NotFoundError("Notice not found");
      return toWebsiteNoticeApiDto(saved);
    } else {
      const saved = await this.repository.createNotice({
        madrasaId,
        title,
        content: content || null,
        isPublished: boolValue(is_published),
      });
      return toWebsiteNoticeApiDto(saved);
    }
  }

  async deleteWebsiteNotice(madrasaId: number, id: number) {
    await this.repository.deleteNotice(id, madrasaId);
  }

  async saveWebsiteGalleryItem(madrasaId: number, body: SaveWebsiteGalleryItemRequestDto) {
    const { id, title, image_url, is_published = 1, sort_order = 0 } = body;
    if (!image_url) throw new BadRequestError(t({ bn: "ছবির URL আবশ্যক", en: "Image URL required" }));

    if (id) {
      const result = await this.repository.updateGalleryItem(Number(id), madrasaId, {
        title: title || null,
        imageUrl: image_url,
        isPublished: boolValue(is_published),
        sortOrder: Number(sort_order) || 0,
      });
      if (!result.count) throw new NotFoundError("Gallery item not found");
      const saved = await this.repository.findGalleryItem(Number(id), madrasaId);
      if (!saved) throw new NotFoundError("Gallery item not found");
      return toWebsiteGalleryApiDto(saved);
    } else {
      const saved = await this.repository.createGalleryItem({
        madrasaId,
        title: title || null,
        imageUrl: image_url,
        isPublished: boolValue(is_published),
        sortOrder: Number(sort_order) || 0,
      });
      return toWebsiteGalleryApiDto(saved);
    }
  }

  async deleteWebsiteGalleryItem(madrasaId: number, id: number) {
    await this.repository.deleteGalleryItem(id, madrasaId);
  }

  async saveWebsiteVideo(madrasaId: number, body: SaveWebsiteVideoRequestDto) {
    const { id, title, video_url, is_published = 1, sort_order = 0 } = body;
    if (!video_url?.trim()) throw new BadRequestError(t({ bn: "ভিডিওর URL আবশ্যক", en: "Video URL required" }));

    const shared = {
      title: title || null,
      videoUrl: video_url,
      isPublished: boolValue(is_published),
      sortOrder: Number(sort_order) || 0,
    };

    let videoId = Number(id) || 0;
    if (videoId) {
      await this.repository.updateVideo(videoId, madrasaId, shared);
    } else {
      const created = await this.repository.createVideo({ madrasaId, ...shared });
      videoId = created.id;
    }

    const saved = await this.repository.findVideoById(videoId, madrasaId);
    return saved ? toWebsiteVideoApiDto(saved) : null;
  }

  async deleteWebsiteVideo(madrasaId: number, id: number) {
    await this.repository.deleteVideo(id, madrasaId);
  }

  async saveWebsiteSlide(madrasaId: number, body: SaveWebsiteSlideRequestDto) {
    const { id, image_url, button_link, is_published = 1, sort_order = 0 } = body;
    if (!image_url) throw new BadRequestError(t({ bn: "স্লাইডের ছবির URL আবশ্যক", en: "Slide image URL required" }));

    const shared = {
      imageUrl: image_url,
      buttonLink: normalizeSlideLink(button_link),
      isPublished: boolValue(is_published),
      sortOrder: Number(sort_order) || 0,
    };

    let slideId = Number(id) || 0;
    if (slideId) {
      await this.repository.updateSlide(slideId, madrasaId, shared);
    } else {
      const created = await this.repository.createSlide({ madrasaId, ...shared });
      slideId = created.id;
    }

    const saved = await this.repository.findSlideById(slideId, madrasaId);
    return saved ? toWebsiteSlideApiDto(saved) : null;
  }

  async deleteWebsiteSlide(madrasaId: number, id: number) {
    await this.repository.deleteSlide(id, madrasaId);
  }

  async saveWebsiteCommitteeMember(madrasaId: number, body: SaveWebsiteCommitteeMemberRequestDto) {
    const { id, name, designation, photo_url, phone, is_published = 1, sort_order = 0 } = body;
    if (!name?.trim()) throw new BadRequestError(t({ bn: "কমিটি সদস্যের নাম আবশ্যক", en: "Committee member name required" }));

    const shared = {
      name,
      designation: designation || null,
      photoUrl: photo_url || null,
      phone: phone || null,
      isPublished: boolValue(is_published),
      sortOrder: Number(sort_order) || 0,
    };

    let memberId = Number(id) || 0;
    if (memberId) {
      await this.repository.updateCommitteeMember(memberId, madrasaId, shared);
    } else {
      const created = await this.repository.createCommitteeMember({ madrasaId, ...shared });
      memberId = created.id;
    }

    const saved = await this.repository.findCommitteeMemberById(memberId, madrasaId);
    return saved ? toWebsiteCommitteeMemberApiDto(saved) : null;
  }

  async deleteWebsiteCommitteeMember(madrasaId: number, id: number) {
    await this.repository.deleteCommitteeMember(id, madrasaId);
  }

  async saveWebsiteMessage(madrasaId: number, body: SaveWebsiteMessageRequestDto) {
    const section = body?.section;
    if (section !== "muhtamim" && section !== "sovapoti") {
      throw new BadRequestError(t({ bn: "বাণীর সেকশন সঠিক নয়", en: "Invalid message section" }));
    }
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) throw new BadRequestError(t({ bn: "নাম আবশ্যক", en: "Name required" }));
    const clip = (value: unknown, max: number) => {
      const str = typeof value === "string" ? value.trim() : "";
      return str ? str.slice(0, max) : null;
    };
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (message.length > 20000) throw new BadRequestError(t({ bn: "বাণী অনেক বড়", en: "Message is too long" }));

    const shared = {
      section,
      name: name.slice(0, 190),
      designation: clip(body.designation, 190),
      photoUrl: clip(body.photo_url, 255),
      message: message || null,
      isPublished: boolValue(body.is_published),
      sortOrder: Number(body.sort_order) || 0,
    };

    let messageId = Number(body.id) || 0;
    if (messageId) {
      await this.repository.updateMessage(messageId, madrasaId, shared);
    } else {
      if (!shared.sortOrder) shared.sortOrder = (await this.repository.countMessages(madrasaId, section)) + 1;
      const created = await this.repository.createMessage({ madrasaId, ...shared });
      messageId = created.id;
    }

    const saved = await this.repository.findMessageById(messageId, madrasaId);
    if (!saved) throw new NotFoundError(t({ bn: "বাণী পাওয়া যায়নি", en: "Message not found" }));
    return toWebsiteMessageApiDto(saved);
  }

  async deleteWebsiteMessage(madrasaId: number, id: number) {
    await this.repository.deleteMessage(id, madrasaId);
  }

  async saveWebsiteTeacher(madrasaId: number, body: SaveWebsiteTeacherRequestDto) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) throw new BadRequestError(t({ bn: "শিক্ষকের নাম আবশ্যক", en: "Teacher name required" }));
    const text = (value: unknown, max: number, label: { bn: string; en: string }) => {
      const str = typeof value === "string" ? value.trim() : "";
      if (str.length > max) {
        throw new BadRequestError(t({ bn: `${label.bn} অনেক বড়`, en: `${label.en} is too long` }));
      }
      return str || null;
    };
    if (name.length > 190) throw new BadRequestError(t({ bn: "শিক্ষকের নাম অনেক বড়", en: "Teacher name is too long" }));

    const shared = {
      name,
      designation: text(body.designation, 190, { bn: "পদবি", en: "Designation" }),
      subject: text(body.subject, 190, { bn: "বিষয়", en: "Subject" }),
      qualification: text(body.qualification, 255, { bn: "শিক্ষাগত যোগ্যতা", en: "Qualification" }),
      photoUrl: text(body.photo_url, 255, { bn: "ছবির লিংক", en: "Photo URL" }),
      phone: text(body.phone, 20, { bn: "ফোন নম্বর", en: "Phone" }),
      email: text(body.email, 190, { bn: "ইমেইল", en: "Email" }),
      bio: typeof body.bio === "string" && body.bio.trim() ? body.bio.trim() : null,
      isPublished: boolValue(body.is_published),
    };
    const sortOrderInput =
      body.sort_order === undefined || body.sort_order === null || body.sort_order === ""
        ? undefined
        : Number(body.sort_order) || 0;

    let teacherId = Number(body.id) || 0;
    if (teacherId) {
      const result = await this.repository.updateManualTeacher(teacherId, madrasaId, {
        ...shared,
        ...(sortOrderInput !== undefined ? { sortOrder: sortOrderInput } : {}),
      });
      if (!result.count) throw new NotFoundError(t({ bn: "শিক্ষক পাওয়া যায়নি", en: "Teacher not found" }));
    } else {
      const sortOrder = sortOrderInput || (await this.repository.nextManualTeacherSortOrder(madrasaId));
      const created = await this.repository.createManualTeacher({ madrasaId, ...shared, sortOrder });
      teacherId = created.id;
    }

    const saved = await this.repository.findManualTeacherById(teacherId, madrasaId);
    if (!saved) throw new NotFoundError(t({ bn: "শিক্ষক পাওয়া যায়নি", en: "Teacher not found" }));
    return toWebsiteTeacherApiDto(saved);
  }

  async deleteWebsiteTeacher(madrasaId: number, id: number) {
    await this.repository.deleteManualTeacher(id, madrasaId);
  }

  async reorderWebsiteTeachers(madrasaId: number, ids: unknown) {
    if (!Array.isArray(ids) || ids.length > 500) {
      throw new BadRequestError(t({ bn: "ক্রমের তালিকা সঠিক নয়", en: "Invalid order list" }));
    }
    const clean = ids.map(Number);
    if (clean.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(clean).size !== clean.length) {
      throw new BadRequestError(t({ bn: "ক্রমের তালিকা সঠিক নয়", en: "Invalid order list" }));
    }
    await this.repository.reorderManualTeachers(madrasaId, clean);
  }

  async getWebsiteOverview(madrasaId: number) {
    const [madrasa, settings, overview] = await Promise.all([
      this.repository.findMadrasaForAdmin(madrasaId),
      this.repository.findSettings(madrasaId),
      this.repository.getOverviewCounts(madrasaId),
    ]);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    return {
      service_package: normalizeServicePackage(madrasa.servicePackage),
      website_status: madrasa.websiteStatus ?? "active",
      is_published: settings ? (settings.isPublished === 0 ? 0 : 1) : 1,
      slug: madrasa.slug,
      custom_domain: madrasa.customDomain ?? null,
      counts: overview.counts,
      recent_notices: overview.recentNotices.map((row) => ({ id: row.id, title: row.title, created_at: row.createdAt })),
      updated_at: settings?.updatedAt ?? null,
    };
  }

  async submitAdmissionApplication(
    slug: string,
    body: SubmitWebsiteAdmissionApplicationRequestDto,
  ) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    await this.assertWebsiteAvailable(madrasa);
    if (isWebsiteOnly(madrasa.servicePackage)) throw websiteOnlyForbidden();

    const {
      student_name,
      father_name,
      mother_name,
      gender,
      date_of_birth,
      class_applied,
      guardian_phone,
      address,
      note,
    } = body;

    if (!student_name?.trim()) throw new BadRequestError(t({ bn: "শিক্ষার্থীর নাম আবশ্যক", en: "Student name required" }));
    if (!guardian_phone?.trim()) throw new BadRequestError(t({ bn: "অভিভাবকের ফোন নম্বর আবশ্যক", en: "Guardian phone required" }));

    const created = await this.repository.createAdmissionApplication({
      madrasaId: madrasa.id,
      studentName: student_name.trim(),
      fatherName: father_name || null,
      motherName: mother_name || null,
      gender: gender || null,
      dateOfBirth: date_of_birth ? new Date(date_of_birth) : null,
      classApplied: class_applied || null,
      guardianPhone: guardian_phone.trim(),
      address: address || null,
      note: note || null,
    });

    return toWebsiteAdmissionApplicationApiDto(created);
  }

  /**
   * Full admission form submitted from the public website - mirrors the
   * admin admission form field set and creates a real (PENDING) `Student`
   * row via studentService.admitStudent (every admission lands PENDING now,
   * admin panel or public site alike), so a Muhtamim can review/approve it
   * through the same pending-admissions workflow as any other admission.
   */
  async submitFullAdmissionApplication(slug: string, body: SubmitFullAdmissionRequestDto) {
    const madrasa = await this.repository.findPublicMadrasaBySlug(slug);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    await this.assertWebsiteAvailable(madrasa);
    if (isWebsiteOnly(madrasa.servicePackage)) throw websiteOnlyForbidden();

    const payload = { ...body };
    // Anonymous applicants submit the photo with the admission form, rather
    // than receiving access to the authenticated upload endpoint.
    if (typeof payload.image === "string" && payload.image.startsWith("data:image/")) {
      const uploaded = await uploadService.uploadImage({ madrasaId: madrasa.id, slug }, { image: payload.image, folder: "students" });
      payload.image = uploaded.url;
    }
    return studentService.admitStudent(payload as any, madrasa.id, undefined, "WEBSITE");
  }

  async updateAdmissionApplicationStatus(madrasaId: number, id: number, status: string) {
    if (!(VALID_ADMISSION_STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestError(t({ bn: "ভর্তির অবস্থা সঠিক নয়", en: "Invalid admission status" }));
    }
    await this.repository.updateAdmissionApplicationStatus(
      id,
      madrasaId,
      status as WebsiteAdmissionStatus,
    );
    return status;
  }

  async deleteAdmissionApplication(madrasaId: number, id: number) {
    await this.repository.deleteAdmissionApplication(id, madrasaId);
  }

  async updateWebsiteStatusBySuperAdmin(id: number, status: string) {
    if (!(VALID_WEBSITE_STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestError(t({ bn: "ওয়েবসাইটের অবস্থা সঠিক নয়", en: "Invalid website status" }));
    }
    await this.repository.updateWebsiteStatus(id, status as WebsiteStatus);
    return status;
  }

  private async requireWebsiteInstitution(id: number) {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new BadRequestError("Invalid institution ID");
    }
    if (!(await this.repository.findWebsiteInstitution(id))) {
      throw new NotFoundError("Institution not found");
    }
  }

  async getWebsiteThemeBySuperAdmin(id: number) {
    await this.requireWebsiteInstitution(id);
    const settings = await this.repository.findSettings(id);
    return toWebsiteSettingsApiDto(settings ?? {}).theme_key;
  }

  async updateWebsiteThemeBySuperAdmin(id: number, themeKey: unknown) {
    if (typeof themeKey !== "string" || !(WEBSITE_THEME_KEYS as readonly string[]).includes(themeKey)) {
      throw new BadRequestError(t({ bn: "থিম সঠিক নয়", en: "Invalid theme" }));
    }
    await this.requireWebsiteInstitution(id);
    // A theme change must preserve the institution's content and other settings.
    await this.repository.upsertSettings(id, { themeKey }, { madrasaId: id, themeKey });
    return themeKey;
  }
}

export const websiteService = new WebsiteService();
