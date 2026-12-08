import { InstitutionType, Prisma, TutorialVideo } from "@prisma/client";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { prisma } from "../../shared/database/prisma";
import { isWebsiteOnly } from "../../shared/subscription/service-package";
import { t } from "../../shared/i18n";
import { tutorialVideoRepository, TutorialVideoRepository } from "./tutorial-video.repository";
import { TenantTutorialVideoDto, TutorialVideoDto, TutorialVideoInputDto } from "./tutorial-video.dto";
import { lookupYoutubeVideo, parseYoutubeId } from "./tutorial-video.youtube";

/**
 * Mirrors TUTORIAL_MODULE_KEYS in packages/shared-ui/src/tutorials/tutorialCatalog.ts
 * (the backend is a separate npm project and can't import shared-ui).
 */
export const TUTORIAL_MODULES = [
  "getting_started",
  "dashboard",
  "students",
  "ihtemam",
  "teacher_staff",
  "talimat",
  "fee",
  "accounts",
  "attendance",
  "communication",
  "library",
  "reports",
  "settings",
  "website",
] as const;

/** Modules a WEBSITE_ONLY institution can use - only these videos reach it. */
const WEBSITE_ONLY_TUTORIAL_MODULES = new Set(["getting_started", "dashboard", "settings", "website"]);

const PAGE_KEY_RE = /^[a-z_]+\.[a-z_]+$/;
const MAX_PAGE_KEYS = 40;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 3000;
const MAX_DURATION_SEC = 6 * 60 * 60;
const INSTITUTION_TYPES = Object.values(InstitutionType) as string[];

const isBlank = (value: unknown) => value === undefined || value === null || String(value).trim() === "";

const optionalText = (value: unknown, max: number, label: string) => {
  if (isBlank(value)) return null;
  const text = String(value).trim();
  if (text.length > max) {
    throw new BadRequestError(t({ bn: `${label} সর্বোচ্চ ${max} অক্ষর হতে পারে`, en: `${label} can be at most ${max} characters` }));
  }
  return text;
};

const requireYoutubeId = (value: unknown) => {
  const id = parseYoutubeId(value);
  if (!id) throw new BadRequestError(t({ bn: "সঠিক YouTube ভিডিও লিংক দিন", en: "Enter a valid YouTube video link" }));
  return id;
};

const requireTitle = (value: unknown) => {
  if (isBlank(value)) throw new BadRequestError(t({ bn: "ভিডিওর শিরোনাম দিন", en: "Enter the video title" }));
  return optionalText(value, MAX_TITLE, "শিরোনাম") as string;
};

const requireModule = (value: unknown) => {
  const key = String(value ?? "").trim();
  if (!(TUTORIAL_MODULES as readonly string[]).includes(key)) {
    throw new BadRequestError(t({ bn: "ভিডিওর বিষয় (মডিউল) বাছাই করুন", en: "Choose the video's topic (module)" }));
  }
  return key;
};

const cleanPageKeys = (value: unknown) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new BadRequestError(t({ bn: "page_keys অবশ্যই তালিকা হতে হবে", en: "page_keys must be a list" }));
  const keys = [...new Set(value.map((key) => String(key).trim()).filter(Boolean))];
  if (keys.length > MAX_PAGE_KEYS || keys.some((key) => key.length > 60 || !PAGE_KEY_RE.test(key))) {
    throw new BadRequestError(t({ bn: "পেজ তালিকা সঠিক নয়", en: "Invalid page list" }));
  }
  return keys;
};

const cleanInstitutionTypes = (value: unknown) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new BadRequestError(t({ bn: "institution_types অবশ্যই তালিকা হতে হবে", en: "institution_types must be a list" }));
  const types = [...new Set(value.map((type) => String(type).trim().toUpperCase()))];
  if (types.some((type) => !INSTITUTION_TYPES.includes(type))) {
    throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের ধরন সঠিক নয়", en: "Invalid institution type" }));
  }
  // Every type ticked = no restriction.
  return types.length === INSTITUTION_TYPES.length ? [] : types;
};

const cleanDuration = (value: unknown) => {
  if (isBlank(value)) return null;
  const seconds = Number(value);
  if (!Number.isInteger(seconds) || seconds <= 0 || seconds > MAX_DURATION_SEC) {
    throw new BadRequestError(t({ bn: "ভিডিওর সময়কাল সঠিক নয়", en: "Invalid video duration" }));
  }
  return seconds;
};

export const toTutorialVideoDto = (row: TutorialVideo): TutorialVideoDto => ({
  id: row.id,
  youtube_id: row.youtubeId,
  title: row.title,
  title_en: row.titleEn,
  description: row.description,
  description_en: row.descriptionEn,
  module: row.module,
  page_keys: row.pageKeys ?? [],
  institution_types: row.institutionTypes ?? [],
  duration_sec: row.durationSec,
  is_active: row.isActive,
  created_at: row.createdAt.toISOString(),
  updated_at: row.updatedAt.toISOString(),
});

export class TutorialVideoService {
  constructor(private readonly repository: TutorialVideoRepository = tutorialVideoRepository) {}

  async list() {
    return (await this.repository.findMany()).map(toTutorialVideoDto);
  }

  /** Active videos for one institution: its type, and its service package's modules. */
  async listForTenant(madrasaId: number): Promise<TenantTutorialVideoDto[]> {
    const [madrasa, rows] = await Promise.all([
      prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { institutionType: true, servicePackage: true } }),
      this.repository.findActive(),
    ]);
    const type = madrasa?.institutionType ?? "MADRASA";
    const websiteOnly = isWebsiteOnly(madrasa?.servicePackage);
    return rows
      .filter((row) => !row.institutionTypes?.length || row.institutionTypes.includes(type))
      .filter((row) => !websiteOnly || WEBSITE_ONLY_TUTORIAL_MODULES.has(row.module))
      .map((row) => {
        const { is_active: _active, institution_types: _types, updated_at: _updated, ...dto } = toTutorialVideoDto(row);
        return dto;
      });
  }

  async create(dto: TutorialVideoInputDto) {
    const youtubeId = requireYoutubeId(dto.youtube_url);
    const maxOrder = await this.repository.findMaxSortOrder();
    const row = await this.repository.create({
      youtubeId,
      title: requireTitle(dto.title),
      titleEn: optionalText(dto.title_en, MAX_TITLE, "ইংরেজি শিরোনাম"),
      description: optionalText(dto.description, MAX_DESCRIPTION, "বিবরণ"),
      descriptionEn: optionalText(dto.description_en, MAX_DESCRIPTION, "ইংরেজি বিবরণ"),
      module: requireModule(dto.module),
      pageKeys: cleanPageKeys(dto.page_keys),
      institutionTypes: cleanInstitutionTypes(dto.institution_types),
      durationSec: cleanDuration(dto.duration_sec),
      isActive: dto.is_active === undefined ? true : Boolean(dto.is_active),
      sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
    });
    return toTutorialVideoDto(row);
  }

  async update(id: number, dto: TutorialVideoInputDto) {
    const existing = await this.repository.findById(id);
    if (!existing) throw new NotFoundError(t({ bn: "ভিডিও পাওয়া যায়নি", en: "Video not found" }));

    const data: Prisma.TutorialVideoUpdateInput = {};
    if (dto.youtube_url !== undefined) data.youtubeId = requireYoutubeId(dto.youtube_url);
    if (dto.title !== undefined) data.title = requireTitle(dto.title);
    if (dto.title_en !== undefined) data.titleEn = optionalText(dto.title_en, MAX_TITLE, "ইংরেজি শিরোনাম");
    if (dto.description !== undefined) data.description = optionalText(dto.description, MAX_DESCRIPTION, "বিবরণ");
    if (dto.description_en !== undefined) data.descriptionEn = optionalText(dto.description_en, MAX_DESCRIPTION, "ইংরেজি বিবরণ");
    if (dto.module !== undefined) data.module = requireModule(dto.module);
    if (dto.page_keys !== undefined) data.pageKeys = cleanPageKeys(dto.page_keys);
    if (dto.institution_types !== undefined) data.institutionTypes = cleanInstitutionTypes(dto.institution_types);
    if (dto.duration_sec !== undefined) data.durationSec = cleanDuration(dto.duration_sec);
    if (dto.is_active !== undefined) data.isActive = Boolean(dto.is_active);
    if (!Object.keys(data).length) {
      throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));
    }

    return toTutorialVideoDto(await this.repository.update(id, data));
  }

  async delete(id: number) {
    try {
      await this.repository.delete(id);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new NotFoundError(t({ bn: "ভিডিও পাওয়া যায়নি", en: "Video not found" }));
      }
      throw err;
    }
  }

  async reorder(orderedIds: number[]) {
    const allIds = (await this.repository.findAllIds()).map((row) => row.id);
    const sameSet =
      allIds.length === orderedIds.length &&
      new Set(orderedIds).size === orderedIds.length &&
      allIds.every((id) => orderedIds.includes(id));
    if (!sameSet) {
      throw new BadRequestError(t({ bn: "video_ids অবশ্যই বিদ্যমান সব ভিডিওর সাথে হুবহু মিলতে হবে", en: "video_ids must match every existing video exactly" }));
    }
    await this.repository.reorder(orderedIds);
  }

  async lookup(url: unknown) {
    return lookupYoutubeVideo(requireYoutubeId(url));
  }
}

export const tutorialVideoService = new TutorialVideoService();
