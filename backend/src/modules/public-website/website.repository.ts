import { Prisma, WebsiteAdmissionStatus, WebsiteStatus } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { TEACHER_DISPLAY_ORDER } from "../teacher/teacher.repository";
import {
  PUBLIC_NOTICES_LIMIT,
  PUBLIC_TEACHERS_LIMIT,
  PUBLIC_GALLERY_LIMIT,
  PUBLIC_SLIDES_LIMIT,
  PUBLIC_COMMITTEE_LIMIT,
  PUBLIC_VIDEOS_LIMIT,
  ADMIN_NOTICES_LIMIT,
  ADMIN_GALLERY_LIMIT,
  ADMIN_SLIDES_LIMIT,
  ADMIN_COMMITTEE_LIMIT,
  ADMIN_VIDEOS_LIMIT,
  ADMIN_ADMISSIONS_LIMIT,
  ADMIN_TEACHERS_LIMIT,
  PUBLIC_MANUAL_TEACHERS_LIMIT,
  WEBSITE_MESSAGES_LIMIT,
} from "./website.constants";

/** website_messages arrives with a migration; until it is applied the public
 * site and admin page must keep loading (an empty বাণী list), not 500. */
const emptyIfTableMissing = (error: unknown): never[] => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return [];
  throw error;
};

export class WebsiteRepository {
  findPublicAdmissionSessions(madrasaId: number) {
    return prisma.session.findMany({
      // Current sessions plus any upcoming session with admissions open -
      // the shared admission form prefers the latter when both exist.
      where: { madrasaId, OR: [{ isActive: true }, { isAdmissionOpen: true }] },
      select: { id: true, name: true, isActive: true, isAdmissionOpen: true, divisions: { select: { divisionId: true } } },
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    }).then((rows) => rows.map(({ divisions, ...row }) => ({ ...row, divisionIds: divisions.map((d) => d.divisionId) })));
  }

  findWebsiteInstitution(id: number) {
    return prisma.madrasa.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
  }

  findPublicMadrasaBySlug(slug: string) {
    return prisma.madrasa.findFirst({
      where: { slug, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        phone: true,
        email: true,
        address: true,
        isActive: true,
        websiteStatus: true,
        websiteDonations: { select: { allowed: true, config: true } },
        institutionType: true,
        defaultLanguage: true,
        reportLogo: true,
        brandingPhones: true,
        brandingEmails: true,
        brandingSocialLinks: true,
        customDomain: true,
        servicePackage: true,
      },
    });
  }

  /** Resolves a tenant's slug from the hostname a visitor arrived on (a
   * madrasa's own custom domain, not the platform's path-based `/:slug`
   * form) - used by the public "which madrasa owns this domain" endpoint. */
  findSlugByCustomDomain(host: string) {
    return prisma.madrasa.findFirst({
      where: { customDomain: host, deletedAt: null, isActive: 1 },
      select: { slug: true },
    });
  }

  findSettings(madrasaId: number) {
    return prisma.websiteSettings.findUnique({ where: { madrasaId } });
  }

  findPublishedPages(madrasaId: number) {
    return prisma.websitePage.findMany({
      where: { madrasaId, isPublished: 1 },
      select: { pageKey: true, title: true, content: true, isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findPublishedNotices(madrasaId: number) {
    return prisma.websiteNotice.findMany({
      where: { madrasaId, isPublished: 1 },
      select: { id: true, title: true, content: true, publishedAt: true },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: PUBLIC_NOTICES_LIMIT,
    });
  }

  // Keep the public response shape while selecting only public profile fields.
  async findTeachersOptional(madrasaId: number): Promise<any[]> {
    try {
      const rows = await prisma.teacher.findMany({
        where: { madrasaId, deletedAt: null },
        select: { id: true, nameBn: true, designation: true, image: true },
        // Same ক্রম the admin sets in শিক্ষক তালিকা → ক্রম সাজান.
        orderBy: TEACHER_DISPLAY_ORDER,
        take: PUBLIC_TEACHERS_LIMIT,
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.nameBn,
        designation: row.designation,
        subject: null,
        // Admin uploads store the public image URL here; the public card reads photo_url.
        photo_url: row.image || null,
      }));
    } catch {
      return [];
    }
  }

  findPublishedGallery(madrasaId: number) {
    return prisma.websiteGallery.findMany({
      where: { madrasaId, isPublished: 1 },
      select: { id: true, title: true, imageUrl: true, isPublished: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: PUBLIC_GALLERY_LIMIT,
    });
  }

  findPublishedSlides(madrasaId: number) {
    return prisma.websiteSlide.findMany({
      where: { madrasaId, isPublished: 1 },
      select: {
        id: true,
        imageUrl: true,
        buttonLink: true,
        isPublished: true,
        sortOrder: true,
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      take: PUBLIC_SLIDES_LIMIT,
    });
  }

  findPublishedVideos(madrasaId: number) {
    return prisma.websiteVideo.findMany({
      where: { madrasaId, isPublished: 1 },
      select: { id: true, title: true, videoUrl: true, isPublished: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: PUBLIC_VIDEOS_LIMIT,
    });
  }

  findPublishedCommittee(madrasaId: number) {
    return prisma.websiteCommitteeMember.findMany({
      where: { madrasaId, isPublished: 1 },
      select: { id: true, name: true, designation: true, photoUrl: true, phone: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      take: PUBLIC_COMMITTEE_LIMIT,
    });
  }

  findMadrasaForAdmin(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: {
        id: true,
        name: true,
        slug: true,
        phone: true,
        email: true,
        address: true,
        websiteStatus: true,
        customDomain: true,
        servicePackage: true,
      },
    });
  }

  findAllPages(madrasaId: number) {
    return prisma.websitePage.findMany({
      where: { madrasaId },
      select: { pageKey: true, title: true, content: true, isPublished: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findAllNotices(madrasaId: number) {
    return prisma.websiteNotice.findMany({
      where: { madrasaId },
      select: { id: true, title: true, content: true, isPublished: true, publishedAt: true },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: ADMIN_NOTICES_LIMIT,
    });
  }

  findAllGallery(madrasaId: number) {
    return prisma.websiteGallery.findMany({
      where: { madrasaId },
      select: { id: true, title: true, imageUrl: true, isPublished: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: ADMIN_GALLERY_LIMIT,
    });
  }

  findAllSlides(madrasaId: number) {
    return prisma.websiteSlide.findMany({
      where: { madrasaId },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: ADMIN_SLIDES_LIMIT,
    });
  }

  findAllVideos(madrasaId: number) {
    return prisma.websiteVideo.findMany({
      where: { madrasaId },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: ADMIN_VIDEOS_LIMIT,
    });
  }

  findPublishedMessages(madrasaId: number) {
    return prisma.websiteMessage
      .findMany({
        where: { madrasaId, isPublished: 1 },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        take: WEBSITE_MESSAGES_LIMIT,
      })
      .catch(emptyIfTableMissing);
  }

  findAllMessages(madrasaId: number) {
    return prisma.websiteMessage
      .findMany({
        where: { madrasaId },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        take: WEBSITE_MESSAGES_LIMIT,
      })
      .catch(emptyIfTableMissing);
  }

  updateMessage(id: number, madrasaId: number, data: Prisma.WebsiteMessageUpdateManyMutationInput) {
    return prisma.websiteMessage.updateMany({ where: { id, madrasaId }, data });
  }

  createMessage(data: Prisma.WebsiteMessageUncheckedCreateInput) {
    return prisma.websiteMessage.create({ data });
  }

  findMessageById(id: number, madrasaId: number) {
    return prisma.websiteMessage.findFirst({ where: { id, madrasaId } });
  }

  countMessages(madrasaId: number, section: string) {
    return prisma.websiteMessage.count({ where: { madrasaId, section } });
  }

  deleteMessage(id: number, madrasaId: number) {
    return prisma.websiteMessage.deleteMany({ where: { id, madrasaId } });
  }

  findAllCommittee(madrasaId: number) {
    return prisma.websiteCommitteeMember.findMany({
      where: { madrasaId },
      orderBy: [{ sortOrder: "asc" }, { id: "desc" }],
      take: ADMIN_COMMITTEE_LIMIT,
    });
  }

  findAllAdmissionApplications(madrasaId: number) {
    return prisma.websiteAdmissionApplication.findMany({
      where: { madrasaId },
      orderBy: { id: "desc" },
      take: ADMIN_ADMISSIONS_LIMIT,
    });
  }

  updateMadrasaContactInfo(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.updateMany({ where: { id: madrasaId, deletedAt: null }, data });
  }

  upsertSettings(
    madrasaId: number,
    update: Prisma.WebsiteSettingsUpdateInput,
    create: Prisma.WebsiteSettingsUncheckedCreateInput,
  ) {
    return prisma.websiteSettings.upsert({ where: { madrasaId }, update, create });
  }

  upsertPage(
    madrasaId: number,
    pageKey: string,
    update: Prisma.WebsitePageUpdateInput,
    create: Prisma.WebsitePageUncheckedCreateInput,
  ) {
    return prisma.websitePage.upsert({
      where: { madrasaId_pageKey: { madrasaId, pageKey } },
      update,
      create,
    });
  }

  deletePage(madrasaId: number, pageKey: string) {
    return prisma.websitePage.deleteMany({ where: { madrasaId, pageKey } });
  }

  updateNotice(id: number, madrasaId: number, data: Prisma.WebsiteNoticeUpdateInput) {
    return prisma.websiteNotice.updateMany({ where: { id, madrasaId }, data });
  }

  createNotice(data: Prisma.WebsiteNoticeUncheckedCreateInput) {
    return prisma.websiteNotice.create({ data });
  }

  findNoticeById(id: number, madrasaId: number) {
    return prisma.websiteNotice.findFirst({ where: { id, madrasaId } });
  }

  findLatestNotice(madrasaId: number) {
    return prisma.websiteNotice.findFirst({
      where: { madrasaId },
      select: { id: true, title: true, content: true, isPublished: true, publishedAt: true },
      orderBy: { id: "desc" },
    });
  }

  deleteNotice(id: number, madrasaId: number) {
    return prisma.websiteNotice.deleteMany({ where: { id, madrasaId } });
  }

  updateGalleryItem(id: number, madrasaId: number, data: Prisma.WebsiteGalleryUpdateInput) {
    return prisma.websiteGallery.updateMany({ where: { id, madrasaId }, data });
  }

  createGalleryItem(data: Prisma.WebsiteGalleryUncheckedCreateInput) {
    return prisma.websiteGallery.create({ data });
  }

  findGalleryItem(id: number, madrasaId: number) {
    return prisma.websiteGallery.findFirst({ where: { id, madrasaId } });
  }

  findLatestGalleryItem(madrasaId: number) {
    return prisma.websiteGallery.findFirst({
      where: { madrasaId },
      select: { id: true, title: true, imageUrl: true, isPublished: true, sortOrder: true },
      orderBy: { id: "desc" },
    });
  }

  deleteGalleryItem(id: number, madrasaId: number) {
    return prisma.websiteGallery.deleteMany({ where: { id, madrasaId } });
  }

  updateSlide(id: number, madrasaId: number, data: Prisma.WebsiteSlideUpdateInput) {
    return prisma.websiteSlide.updateMany({ where: { id, madrasaId }, data });
  }

  createSlide(data: Prisma.WebsiteSlideUncheckedCreateInput) {
    return prisma.websiteSlide.create({ data });
  }

  findSlideById(id: number, madrasaId: number) {
    return prisma.websiteSlide.findFirst({ where: { id, madrasaId } });
  }

  deleteSlide(id: number, madrasaId: number) {
    return prisma.websiteSlide.deleteMany({ where: { id, madrasaId } });
  }

  updateVideo(id: number, madrasaId: number, data: Prisma.WebsiteVideoUpdateInput) {
    return prisma.websiteVideo.updateMany({ where: { id, madrasaId }, data });
  }

  createVideo(data: Prisma.WebsiteVideoUncheckedCreateInput) {
    return prisma.websiteVideo.create({ data });
  }

  findVideoById(id: number, madrasaId: number) {
    return prisma.websiteVideo.findFirst({ where: { id, madrasaId } });
  }

  deleteVideo(id: number, madrasaId: number) {
    return prisma.websiteVideo.deleteMany({ where: { id, madrasaId } });
  }

  updateCommitteeMember(id: number, madrasaId: number, data: Prisma.WebsiteCommitteeMemberUpdateInput) {
    return prisma.websiteCommitteeMember.updateMany({ where: { id, madrasaId }, data });
  }

  createCommitteeMember(data: Prisma.WebsiteCommitteeMemberUncheckedCreateInput) {
    return prisma.websiteCommitteeMember.create({ data });
  }

  findCommitteeMemberById(id: number, madrasaId: number) {
    return prisma.websiteCommitteeMember.findFirst({ where: { id, madrasaId } });
  }

  deleteCommitteeMember(id: number, madrasaId: number) {
    return prisma.websiteCommitteeMember.deleteMany({ where: { id, madrasaId } });
  }

  createAdmissionApplication(data: Prisma.WebsiteAdmissionApplicationUncheckedCreateInput) {
    return prisma.websiteAdmissionApplication.create({ data });
  }

  updateAdmissionApplicationStatus(id: number, madrasaId: number, status: WebsiteAdmissionStatus) {
    return prisma.websiteAdmissionApplication.updateMany({ where: { id, madrasaId }, data: { status } });
  }

  deleteAdmissionApplication(id: number, madrasaId: number) {
    return prisma.websiteAdmissionApplication.deleteMany({ where: { id, madrasaId } });
  }

  updateWebsiteStatus(id: number, status: WebsiteStatus) {
    return prisma.madrasa.updateMany({ where: { id, deletedAt: null }, data: { websiteStatus: status } });
  }
  // ---- Manual website teachers (WEBSITE_ONLY package) ----

  findPublishedManualTeachers(madrasaId: number) {
    return prisma.websiteTeacher.findMany({
      where: { madrasaId, isPublished: 1 },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      take: PUBLIC_MANUAL_TEACHERS_LIMIT,
    });
  }

  findAllManualTeachers(madrasaId: number) {
    return prisma.websiteTeacher.findMany({
      where: { madrasaId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      take: ADMIN_TEACHERS_LIMIT,
    });
  }

  findManualTeacherById(id: number, madrasaId: number) {
    return prisma.websiteTeacher.findFirst({ where: { id, madrasaId } });
  }

  async nextManualTeacherSortOrder(madrasaId: number) {
    const result = await prisma.websiteTeacher.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return (result._max.sortOrder ?? 0) + 1;
  }

  createManualTeacher(data: Prisma.WebsiteTeacherUncheckedCreateInput) {
    return prisma.websiteTeacher.create({ data });
  }

  updateManualTeacher(id: number, madrasaId: number, data: Prisma.WebsiteTeacherUpdateManyMutationInput) {
    return prisma.websiteTeacher.updateMany({ where: { id, madrasaId }, data });
  }

  deleteManualTeacher(id: number, madrasaId: number) {
    return prisma.websiteTeacher.deleteMany({ where: { id, madrasaId } });
  }

  /** Saves sort_order = position in `ids` (1-based); ids of other tenants are ignored. */
  reorderManualTeachers(madrasaId: number, ids: number[]) {
    return prisma.$transaction(
      ids.map((id, index) =>
        prisma.websiteTeacher.updateMany({ where: { id, madrasaId }, data: { sortOrder: index + 1 } }),
      ),
    );
  }

  /** Counts + recent notices for the website-admin overview card. */
  async getOverviewCounts(madrasaId: number) {
    const where = { madrasaId };
    const [notices, gallery, videos, slides, committee, teachers, pages, recentNotices] = await Promise.all([
      prisma.websiteNotice.count({ where }),
      prisma.websiteGallery.count({ where }),
      prisma.websiteVideo.count({ where }),
      prisma.websiteSlide.count({ where }),
      prisma.websiteCommitteeMember.count({ where }),
      prisma.websiteTeacher.count({ where }),
      prisma.websitePage.count({ where }),
      prisma.websiteNotice.findMany({
        where,
        select: { id: true, title: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
      }),
    ]);
    return { counts: { notices, gallery, videos, slides, committee, teachers, pages }, recentNotices };
  }
}

export const websiteRepository = new WebsiteRepository();
