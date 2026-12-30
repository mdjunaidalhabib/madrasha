import { DATA_RETENTION_WARNING_DAYS, retentionNotice, customDomainPricesFor, SUBSCRIPTION_INCLUDES, SUBSCRIPTION_EXCLUDES } from "../../shared/subscription/subscription.constants";
import { getServicePackage } from "../../shared/subscription/service-package";
import { studentCapacityState } from "../../shared/subscription/student-limit";
import { recommendOverLimitAction, pickPlanForStudents, priceForCycle, termBaseFee, isRefundEligible, REFUND_DAYS, daysRemainingInTerm } from "../../shared/subscription/subscription-pricing";
import { Prisma } from "@prisma/client";
import { vendorPromoService } from "../super-admin/vendor-promo.service";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { storageProvider } from "../../shared/storage";
import { logActivity } from "../../shared/utils/activity.util";
import { settingsRepository, SettingsRepository } from "./settings.repository";
import {
  BrandingData,
  BrandLayoutData,
  DocumentTemplatesData,
  IdCardDesignData,
  AdmitCardDesignData,
  LetterDesignData,
  BookLabelDesignData,
  IdCardBackData,
  MarksheetFieldItem,
  AdmitCardFieldItem,
  SocialLinkItem,
  MyPlanData,
  SectionTogglesData,
  DisplaySettingsData,
  ReportSignaturesData,
  ReportSignatureRole,
  REPORT_SIGNATURE_ROLES,
  REPORT_SIGNATURE_LABEL_KEYS,
  ReportSignatureLabelKey,
  REPORT_SIGNATURE_SIZE_KEYS,
  REPORT_SIGNATURE_SIZE_LIMITS,
  ReportSignatureSizeKey,
} from "./settings.types";
import {
  UpdateBrandingRequestDto,
  UpdateBrandLayoutRequestDto,
  UpdateDocumentTemplatesRequestDto,
  UpdateIdCardDesignRequestDto,
  UpdateAdmitCardDesignRequestDto,
  UpdateLetterDesignRequestDto,
  UpdateBookLabelDesignRequestDto,
  UpdateIdCardBackRequestDto,
  UpdateSectionToggleRequestDto,
  UpdateDisplaySettingsRequestDto,
} from "./settings.dto";
import {
  TEMPLATE_TOKENS,
  MAX_TEMPLATE_LENGTH,
  MAX_MADRASA_NAME_LENGTH,
  MAX_MADRASA_ADDRESS_LENGTH,
  MAX_BRANDING_PHONE_LENGTH,
  MAX_BRANDING_EMAIL_LENGTH,
  MAX_BRANDING_CONTACT_ITEMS,
  SOCIAL_LINK_TYPES,
  MAX_SOCIAL_LINKS,
  MAX_SOCIAL_LINK_VALUE_LENGTH,
  MAX_SOCIAL_LINK_LABEL_LENGTH,
  BRANDING_IMAGE_FIELDS,
  DOCUMENT_DESIGNS,
  DEFAULT_DOCUMENT_DESIGN,
  REPORT_PRINT_MODES,
  DEFAULT_REPORT_PRINT_MODE,
  SETTINGS_SECTION_KEYS,
  ADMISSION_FORM_DESIGN_LABELS_BN,
  BRAND_LAYOUT_DEFAULTS,
  BRAND_LOGO_POSITIONS,
  BRAND_LAYOUT_LIMITS,
  MAX_BRAND_FOOTER_TEXT_LENGTH,
  MARKSHEET_FIELD_KEYS,
  ADMIT_CARD_FIELD_KEYS,
  MAX_ID_CARD_BACK_LOST_TEXT_LENGTH,
} from "./settings.constants";
import { linkName } from "../../shared/utils/tenant-name.util";
import { t } from "../../shared/i18n";
import { buildInstitutionInfo, parseLanguage, parseUiTheme } from "../../shared/utils/institution.util";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value);
}

/** Clamped number-or-undefined: returns undefined (leave untouched) when the
 * input itself is undefined, throws on anything that isn't a finite number
 * in range, otherwise the parsed number. */
function parseBoundedNumber(
  value: number | string | undefined,
  limits: { min: number; max: number },
  label: string,
): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < limits.min || n > limits.max) {
    throw new BadRequestError(t({ bn: `${label} সঠিক নয় (প্রত্যাশিত ${limits.min}-${limits.max})`, en: `Invalid ${label} (expected ${limits.min}-${limits.max})` }));
  }
  return n;
}

/** Merges a partial UpdateBrandLayoutRequestDto onto the madrasa's existing
 * (already-defaults-filled) brand layout, validating each provided field.
 * Returns undefined when the caller sent no report_brand_layout at all, so
 * the surrounding updateBranding() call can skip touching the column. */
function mergeBrandLayoutPatch(
  existing: BrandLayoutData,
  patch: UpdateBrandLayoutRequestDto | undefined,
): BrandLayoutData | undefined {
  if (!patch) return undefined;

  const next: BrandLayoutData = { ...existing };

  const nameFontSize = parseBoundedNumber(
    patch.name_font_size,
    BRAND_LAYOUT_LIMITS.name_font_size,
    "name_font_size",
  );
  if (nameFontSize !== undefined) next.name_font_size = nameFontSize;

  if (patch.name_color !== undefined) {
    if (patch.name_color !== null && !isValidHexColor(patch.name_color)) {
      throw new BadRequestError(t({ bn: "নামের রং সঠিক নয়", en: "Invalid name_color" }));
    }
    next.name_color = patch.name_color || BRAND_LAYOUT_DEFAULTS.name_color;
  }

  const addressFontSize = parseBoundedNumber(
    patch.address_font_size,
    BRAND_LAYOUT_LIMITS.address_font_size,
    "address_font_size",
  );
  if (addressFontSize !== undefined) next.address_font_size = addressFontSize;

  if (patch.address_color !== undefined) {
    if (patch.address_color !== null && !isValidHexColor(patch.address_color)) {
      throw new BadRequestError(t({ bn: "ঠিকানার রং সঠিক নয়", en: "Invalid address_color" }));
    }
    next.address_color = patch.address_color || BRAND_LAYOUT_DEFAULTS.address_color;
  }

  const logoSize = parseBoundedNumber(patch.logo_size, BRAND_LAYOUT_LIMITS.logo_size, "logo_size");
  if (logoSize !== undefined) next.logo_size = logoSize;

  if (patch.logo_position !== undefined) {
    if (!(BRAND_LOGO_POSITIONS as readonly string[]).includes(patch.logo_position)) {
      throw new BadRequestError(t({ bn: "লোগোর অবস্থান সঠিক নয়", en: "Invalid logo_position" }));
    }
    next.logo_position = patch.logo_position as BrandLayoutData["logo_position"];
  }

  const logoOffsetX = parseBoundedNumber(
    patch.logo_offset_x,
    BRAND_LAYOUT_LIMITS.logo_offset_x,
    "logo_offset_x",
  );
  if (logoOffsetX !== undefined) next.logo_offset_x = logoOffsetX;

  const logoOffsetY = parseBoundedNumber(
    patch.logo_offset_y,
    BRAND_LAYOUT_LIMITS.logo_offset_y,
    "logo_offset_y",
  );
  if (logoOffsetY !== undefined) next.logo_offset_y = logoOffsetY;

  if (patch.header_height !== undefined) {
    if (patch.header_height === null || patch.header_height === "") {
      next.header_height = null; // back to auto
    } else {
      next.header_height = parseBoundedNumber(
        patch.header_height,
        BRAND_LAYOUT_LIMITS.header_height,
        "header_height",
      )!;
    }
  }

  if (patch.footer_text !== undefined) {
    if (patch.footer_text !== null && typeof patch.footer_text !== "string") {
      throw new BadRequestError(t({ bn: "ফুটার লেখা সঠিক নয়", en: "Invalid footer_text" }));
    }
    if (typeof patch.footer_text === "string" && patch.footer_text.length > MAX_BRAND_FOOTER_TEXT_LENGTH) {
      throw new BadRequestError(t({ bn: "ফুটার লেখা অনেক বড়", en: "footer_text is too long" }));
    }
    next.footer_text = patch.footer_text?.trim() || null;
  }

  if (patch.signature_text !== undefined) {
    if (patch.signature_text !== null && typeof patch.signature_text !== "string") {
      throw new BadRequestError(t({ bn: "স্বাক্ষরের লেখা সঠিক নয়", en: "Invalid signature_text" }));
    }
    if (typeof patch.signature_text === "string" && patch.signature_text.length > 150) {
      throw new BadRequestError(t({ bn: "স্বাক্ষরের লেখা সর্বোচ্চ ১৫০ অক্ষরের হতে পারবে", en: "signature_text must be at most 150 characters" }));
    }
    next.signature_text = patch.signature_text?.trim() || null;
  }

  if (patch.admission_form_design !== undefined) {
    const design = patch.admission_form_design;
    if (design !== null && (typeof design !== "number" || !(design in ADMISSION_FORM_DESIGN_LABELS_BN))) {
      throw new BadRequestError(t({ bn: "ভর্তি ফরমের ডিজাইন সঠিক নয়", en: "Invalid admission_form_design" }));
    }
    next.admission_form_design = design;
  }

  for (const key of ["id_card_name_scale", "admit_card_name_scale"] as const) {
    const scale = parseBoundedNumber(patch[key], BRAND_LAYOUT_LIMITS[key], key);
    if (scale !== undefined) next[key] = scale;
  }

  const footerFontSize = parseBoundedNumber(
    patch.footer_font_size,
    BRAND_LAYOUT_LIMITS.footer_font_size,
    "footer_font_size",
  );
  if (footerFontSize !== undefined) next.footer_font_size = footerFontSize;

  if (patch.footer_color !== undefined) {
    if (patch.footer_color !== null && !isValidHexColor(patch.footer_color)) {
      throw new BadRequestError(t({ bn: "ফুটারের রং সঠিক নয়", en: "Invalid footer_color" }));
    }
    next.footer_color = patch.footer_color || BRAND_LAYOUT_DEFAULTS.footer_color;
  }

  const footerHeight = parseBoundedNumber(
    patch.footer_height,
    BRAND_LAYOUT_LIMITS.footer_height,
    "footer_height",
  );
  if (footerHeight !== undefined) next.footer_height = footerHeight;

  return next;
}

const SIGNATURE_POSITIONS = ["left", "center", "right"] as const;

/** Keeps a valid `position` on the sig_* keys only (info fields ignore it). */
function withSignaturePosition(item: MarksheetFieldItem, position: unknown): MarksheetFieldItem {
  if (!item.key.startsWith("sig_")) return item;
  if (!(SIGNATURE_POSITIONS as readonly unknown[]).includes(position)) return item;
  return { ...item, position: position as MarksheetFieldItem["position"] };
}

/** Validates + normalizes a full marksheet_fields replacement (not a partial
 * patch - the client always resends the whole ordered list, same as the
 * document designer's layer arrays). Drops nothing silently on a malformed
 * shape (throws instead, same strictness as sanitizeContactList below) but
 * DOES silently append any known field key the caller's list left out, at
 * the end, visible by default - so a field added to MARKSHEET_FIELD_KEYS
 * after a tenant already customized their order never just disappears from
 * the print. Returns undefined when the caller sent nothing at all. */
function sanitizeMarksheetFields(
  value: UpdateBrandingRequestDto["marksheet_fields"],
): MarksheetFieldItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new BadRequestError(t({ bn: "মার্কশিটের ক্ষেত্রগুলো সঠিক নয়", en: "Invalid marksheet_fields" }));

  const seen = new Set<string>();
  const cleaned: MarksheetFieldItem[] = [];
  for (const item of value) {
    const key = item && typeof item === "object" ? (item as { key?: unknown }).key : undefined;
    if (typeof key !== "string" || !(MARKSHEET_FIELD_KEYS as readonly string[]).includes(key)) {
      throw new BadRequestError(t({ bn: "মার্কশিটের ক্ষেত্রের কী সঠিক নয়", en: "Invalid marksheet field key" }));
    }
    if (seen.has(key)) throw new BadRequestError(t({ bn: "মার্কশিটের ক্ষেত্রের কী একাধিকবার আছে", en: "Duplicate marksheet field key" }));
    seen.add(key);
    cleaned.push(
      withSignaturePosition(
        { key, visible: !!(item as { visible?: unknown }).visible },
        (item as { position?: unknown }).position,
      ),
    );
  }

  for (const key of MARKSHEET_FIELD_KEYS) {
    if (!seen.has(key)) cleaned.push({ key, visible: true });
  }

  return cleaned;
}

/** Read-side counterpart: fills in any known field missing from what's
 * stored (same reasoning as sanitizeMarksheetFields' own fill-in) without
 * throwing, since this runs against our own DB data on every getBranding()
 * call rather than fresh user input. */
function fillMarksheetFields(stored: unknown): MarksheetFieldItem[] {
  const list = Array.isArray(stored) ? (stored as Partial<MarksheetFieldItem>[]) : [];
  const seen = new Set<string>();
  const cleaned: MarksheetFieldItem[] = [];
  for (const item of list) {
    const key = item?.key;
    if (typeof key !== "string" || seen.has(key) || !(MARKSHEET_FIELD_KEYS as readonly string[]).includes(key)) {
      continue;
    }
    seen.add(key);
    cleaned.push(withSignaturePosition({ key, visible: !!item?.visible }, item?.position));
  }
  for (const key of MARKSHEET_FIELD_KEYS) {
    if (!seen.has(key)) cleaned.push({ key, visible: true });
  }
  return cleaned;
}

/** Validates + normalizes a full admit_card_fields replacement - same
 * "always resend the whole ordered list" contract as sanitizeMarksheetFields,
 * minus the signature-position handling (this design has one fixed
 * signature line, not user-togglable). Returns undefined when the caller
 * sent nothing at all. */
function sanitizeAdmitCardFields(
  value: UpdateBrandingRequestDto["admit_card_fields"],
): AdmitCardFieldItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new BadRequestError(t({ bn: "প্রবেশপত্রের ক্ষেত্রগুলো সঠিক নয়", en: "Invalid admit_card_fields" }));

  const seen = new Set<string>();
  const cleaned: AdmitCardFieldItem[] = [];
  for (const item of value) {
    const key = item && typeof item === "object" ? (item as { key?: unknown }).key : undefined;
    if (typeof key !== "string" || !(ADMIT_CARD_FIELD_KEYS as readonly string[]).includes(key)) {
      throw new BadRequestError(t({ bn: "প্রবেশপত্রের ক্ষেত্রের কী সঠিক নয়", en: "Invalid admit card field key" }));
    }
    if (seen.has(key)) throw new BadRequestError(t({ bn: "প্রবেশপত্রের ক্ষেত্রের কী একাধিকবার আছে", en: "Duplicate admit card field key" }));
    seen.add(key);
    cleaned.push({ key, visible: !!(item as { visible?: unknown }).visible });
  }

  for (const key of ADMIT_CARD_FIELD_KEYS) {
    if (!seen.has(key)) cleaned.push({ key, visible: true });
  }

  return cleaned;
}

/** Read-side counterpart: fills in any known field missing from what's
 * stored, without throwing (same reasoning as fillMarksheetFields). */
function fillAdmitCardFields(stored: unknown): AdmitCardFieldItem[] {
  const list = Array.isArray(stored) ? (stored as Partial<AdmitCardFieldItem>[]) : [];
  const seen = new Set<string>();
  const cleaned: AdmitCardFieldItem[] = [];
  for (const item of list) {
    const key = item?.key;
    if (typeof key !== "string" || seen.has(key) || !(ADMIT_CARD_FIELD_KEYS as readonly string[]).includes(key)) {
      continue;
    }
    seen.add(key);
    cleaned.push({ key, visible: !!item?.visible });
  }
  for (const key of ADMIT_CARD_FIELD_KEYS) {
    if (!seen.has(key)) cleaned.push({ key, visible: true });
  }
  return cleaned;
}

// ---- Activity-log diff helpers for updateBranding (Bangla, human-readable) ----

const POSITION_LABELS_BN: Record<string, string> = { left: "বামে", center: "মাঝে", right: "ডানে" };
const BRANDING_IMAGE_LABELS_BN: Record<string, string> = {
  report_logo: "লোগো",
  report_banner: "ব্যানার",
  report_watermark: "ওয়াটারমার্ক",
  report_header_image: "কাস্টম হেডার ছবি",
  report_footer_image: "কাস্টম ফুটার ছবি",
};
const PRINT_MODE_LABELS_BN:Record<string, string> = { normal: "সাধারণ", letterhead: "লেটারহেড (প্রি-প্রিন্টেড কাগজ)" };

const BRAND_LAYOUT_LABELS_BN: Record<keyof BrandLayoutData, { label: string; unit?: string }> = {
  name_font_size: { label: "প্রতিষ্ঠানের নামের ফন্ট সাইজ", unit: "px" },
  name_color: { label: "প্রতিষ্ঠানের নামের রং" },
  address_font_size: { label: "ঠিকানার ফন্ট সাইজ", unit: "px" },
  address_color: { label: "ঠিকানার রং" },
  logo_size: { label: "লোগোর সাইজ", unit: "px" },
  logo_position: { label: "লোগোর অবস্থান" },
  logo_offset_x: { label: "লোগো আনুভূমিক সরানো (ডান+/বাম−)", unit: "px" },
  logo_offset_y: { label: "লোগো উল্লম্ব সরানো (নিচে+/উপরে−)", unit: "px" },
  header_height: { label: "হেডারের উচ্চতা", unit: "mm" },
  footer_text: { label: "ফুটারের লেখা" },
  signature_text: { label: "স্বাক্ষরের লেখা" },
  admission_form_design: { label: "ভর্তি ফরমের ডিজাইন" },
  id_card_name_scale: { label: "আইডি কার্ডে প্রতিষ্ঠানের নামের মাপ", unit: "%" },
  admit_card_name_scale: { label: "প্রবেশপত্রে প্রতিষ্ঠানের নামের মাপ", unit: "%" },
  footer_font_size: { label: "ফুটারের ফন্ট সাইজ", unit: "px" },
  footer_color: { label: "ফুটারের রং" },
  footer_height: { label: "ফুটারের উচ্চতা", unit: "mm" },
};

const MARKSHEET_FIELD_LABELS_BN: Record<string, string> = {
  roll: "রোল নম্বর",
  registration_no: "রেজিস্ট্রেশন নম্বর",
  date_of_birth: "জন্ম তারিখ",
  student_name: "শিক্ষার্থীর নাম",
  father_name: "পিতার নাম",
  madrasa_grade: "ফলাফল বিভাগ",
  general_grade: "গ্রেড",
  status: "ফলাফল",
  rank_no: "মেধাস্থান",
  watermark: "ওয়াটারমার্ক",
  grade_scale: "গ্রেড তালিকা",
  sig_teacher: "শ্রেণি শিক্ষকের স্বাক্ষর",
  sig_principal: "মুহতামিমের স্বাক্ষর",
};

const ADMIT_CARD_FIELD_LABELS_BN: Record<string, string> = {
  student_name: "পরীক্ষার্থীর নাম",
  father_name: "পিতার নাম",
  class_name: "শ্রেণি",
  roll: "রোল নম্বর",
  registration_no: "রেজিস্ট্রেশন নম্বর",
  academic_year: "শিক্ষাবর্ষ",
};

function formatBrandLayoutValue(key: keyof BrandLayoutData, value: unknown): string {
  if (key === "admission_form_design") return ADMISSION_FORM_DESIGN_LABELS_BN[Number(value ?? -801)] ?? String(value);
  if (value === null || value === undefined || value === "") {
    if (key === "header_height") return "স্বয়ংক্রিয়";
    if (key === "footer_text") return "বন্ধ";
    return "—";
  }
  if (key === "logo_position") return POSITION_LABELS_BN[String(value)] ?? String(value);
  if (key === "footer_text") return `"${value}"`;
  const unit = BRAND_LAYOUT_LABELS_BN[key].unit;
  return unit ? `${value}${unit}` : String(value);
}

/** One line per brand-layout knob whose value actually changed. */
function diffBrandLayout(before: BrandLayoutData, after: BrandLayoutData): string[] {
  const lines: string[] = [];
  for (const key of Object.keys(BRAND_LAYOUT_LABELS_BN) as (keyof BrandLayoutData)[]) {
    const a = before[key];
    const b = after[key];
    const same =
      typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : a === b;
    if (same) continue;
    lines.push(
      `${BRAND_LAYOUT_LABELS_BN[key].label}: ${formatBrandLayoutValue(key, a)} → ${formatBrandLayoutValue(key, b)}`,
    );
  }
  return lines;
}

/** Visibility, signature-position and order changes between two field lists. */
function diffFieldList(
  title: string,
  labels: Record<string, string>,
  before: MarksheetFieldItem[],
  after: MarksheetFieldItem[],
): string[] {
  const lines: string[] = [];
  const label = (key: string) => labels[key] ?? key;
  const beforeMap = new Map(before.map((f) => [f.key, f]));

  const shown: string[] = [];
  const hidden: string[] = [];
  for (const item of after) {
    const prev = beforeMap.get(item.key);
    if (!prev) continue;
    if (prev.visible !== item.visible) (item.visible ? shown : hidden).push(label(item.key));
    if (item.key.startsWith("sig_") && (prev.position ?? null) !== (item.position ?? null)) {
      const fmt = (p?: string) => (p ? POSITION_LABELS_BN[p] ?? p : "ডিফল্ট");
      lines.push(`${title} — ${label(item.key)}-এর অবস্থান: ${fmt(prev.position)} → ${fmt(item.position)}`);
    }
  }
  if (shown.length) lines.push(`${title} — দেখানো হবে: ${shown.join(", ")}`);
  if (hidden.length) lines.push(`${title} — লুকানো হয়েছে: ${hidden.join(", ")}`);

  // Order only matters among the info fields (sig_* aren't part of the grid).
  const order = (list: MarksheetFieldItem[]) => list.filter((f) => !f.key.startsWith("sig_")).map((f) => f.key);
  const beforeOrder = order(before);
  const afterOrder = order(after);
  if (beforeOrder.join(",") !== afterOrder.join(",")) {
    lines.push(
      `${title} — ক্রম পরিবর্তন: ${beforeOrder.map(label).join(" › ")} → ${afterOrder.map(label).join(" › ")}`,
    );
  }
  return lines;
}

function isValidDesignKey(value: unknown): value is (typeof DOCUMENT_DESIGNS)[number] {
  return typeof value === "string" && (DOCUMENT_DESIGNS as readonly string[]).includes(value);
}

function isValidTextValue(value: unknown, maxLength: number): value is string | null {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value !== "string") return false;
  if (value.length > maxLength) return false;
  return true;
}

function isValidTemplateValue(value: unknown): value is string | null {
  return isValidTextValue(value, MAX_TEMPLATE_LENGTH);
}

/** Trims/drops blank entries and enforces per-item length + item count caps.
 * Returns null (instead of throwing) on a malformed shape so callers can
 * turn that into a single BadRequestError. */
function sanitizeContactList(value: unknown, maxLength: number): string[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > MAX_BRANDING_CONTACT_ITEMS) return null;

  const cleaned: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxLength) return null;
    cleaned.push(trimmed);
  }
  return cleaned;
}

const WHATSAPP_NUMBER_RE = /^\+?[0-9০-৯][0-9০-৯\s-]{5,19}$/;
const HTTP_URL_RE = /^https?:\/\/[^\s]+$/i;

/** Validates + normalizes a full social_links replacement list. WhatsApp
 * entries hold a phone number, every other type an http(s) URL (a bare
 * "facebook.com/..." gets https:// prepended). Blank rows are dropped;
 * anything else malformed throws. Returns undefined when nothing was sent. */
function sanitizeSocialLinks(value: UpdateBrandingRequestDto["social_links"]): SocialLinkItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new BadRequestError(t({ bn: "সোশ্যাল লিংক সঠিক নয়", en: "Invalid social_links" }));
  if (value.length > MAX_SOCIAL_LINKS) throw new BadRequestError(t({ bn: `সর্বোচ্চ ${MAX_SOCIAL_LINKS}টি সোশ্যাল লিংক দেওয়া যাবে`, en: `At most ${MAX_SOCIAL_LINKS} social links allowed` }));

  const cleaned: SocialLinkItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") throw new BadRequestError(t({ bn: "সোশ্যাল লিংক সঠিক নয়", en: "Invalid social link" }));
    const { type, label, value: raw } = item;
    if (typeof type !== "string" || !(SOCIAL_LINK_TYPES as readonly string[]).includes(type)) {
      throw new BadRequestError(t({ bn: "সোশ্যাল লিংকের ধরন সঠিক নয়", en: "Invalid social link type" }));
    }
    if (raw !== undefined && raw !== null && typeof raw !== "string") throw new BadRequestError(t({ bn: "সোশ্যাল লিংক সঠিক নয়", en: "Invalid social link" }));
    if (label !== undefined && label !== null && typeof label !== "string") {
      throw new BadRequestError(t({ bn: "সোশ্যাল লিংকের লেবেল সঠিক নয়", en: "Invalid social link label" }));
    }

    let link = (raw ?? "").trim();
    if (!link) continue;
    if (link.length > MAX_SOCIAL_LINK_VALUE_LENGTH) throw new BadRequestError(t({ bn: "সোশ্যাল লিংক অনেক বড়", en: "Social link is too long" }));

    if (type === "whatsapp") {
      if (!WHATSAPP_NUMBER_RE.test(link)) throw new BadRequestError(t({ bn: "হোয়াটসঅ্যাপ নম্বর সঠিক নয়", en: "Invalid WhatsApp number" }));
    } else {
      if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
      if (!HTTP_URL_RE.test(link)) throw new BadRequestError(t({ bn: "সোশ্যাল লিংকের URL সঠিক নয়", en: "Invalid social link URL" }));
    }

    const cleanLabel = (label ?? "").trim();
    if (cleanLabel.length > MAX_SOCIAL_LINK_LABEL_LENGTH) throw new BadRequestError(t({ bn: "সোশ্যাল লিংকের লেবেল অনেক বড়", en: "Social link label is too long" }));
    cleaned.push({ type, label: cleanLabel || null, value: link });
  }
  return cleaned;
}

/** Read-side counterpart: silently drops anything malformed in stored data. */
function fillSocialLinks(stored: unknown): SocialLinkItem[] {
  if (!Array.isArray(stored)) return [];
  return (stored as Partial<SocialLinkItem>[])
    .filter(
      (item) =>
        typeof item?.type === "string" &&
        (SOCIAL_LINK_TYPES as readonly string[]).includes(item.type) &&
        typeof item.value === "string" &&
        item.value.trim() !== "",
    )
    .map((item) => ({ type: item.type!, label: item.label ?? null, value: item.value! }));
}

const REPORT_SIGNATURE_LABELS_BN: Record<ReportSignatureRole, string> = {
  head: "প্রতিষ্ঠান প্রধানের স্বাক্ষর",
  exam_controller: "পরীক্ষা নিয়ন্ত্রকের স্বাক্ষর",
  education_secretary: "শিক্ষা সচিবের স্বাক্ষর",
  authority: "কর্তৃপক্ষের (হিসাব) স্বাক্ষর",
};
const MAX_CLASS_TEACHER_SIGNATURES = 300;
const MAX_SIGNATURE_LABEL_LENGTH = 150;
const REPORT_SIGNATURE_LABEL_NAMES_BN: Record<ReportSignatureLabelKey, string> = {
  exam_controller: "পরীক্ষা নিয়ন্ত্রক",
  education_secretary: "শিক্ষা সচিব",
  authority: "কর্তৃপক্ষ (হিসাব)",
  class_teacher: "শ্রেণি শিক্ষক",
};

const isValidSignatureSize = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isInteger(v) &&
  v >= REPORT_SIGNATURE_SIZE_LIMITS.min &&
  v <= REPORT_SIGNATURE_SIZE_LIMITS.max;

/** Read-side: stored JSON → full shape, anything malformed dropped. */
function fillReportSignatures(stored: unknown): ReportSignaturesData {
  const src = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>;
  const out = { class_teachers: {}, labels: {}, sizes: {} } as ReportSignaturesData;
  const sizes = src.sizes;
  if (sizes && typeof sizes === "object" && !Array.isArray(sizes)) {
    for (const key of REPORT_SIGNATURE_SIZE_KEYS) {
      const v = (sizes as Record<string, unknown>)[key];
      if (isValidSignatureSize(v) && v !== 100) out.sizes[key] = v;
    }
  }
  const labels = src.labels;
  if (labels && typeof labels === "object" && !Array.isArray(labels)) {
    for (const key of REPORT_SIGNATURE_LABEL_KEYS) {
      const v = (labels as Record<string, unknown>)[key];
      if (typeof v === "string" && v.trim()) out.labels[key] = v.trim();
    }
  }
  for (const role of REPORT_SIGNATURE_ROLES) {
    const v = src[role];
    out[role] = typeof v === "string" && v ? v : null;
  }
  const ct = src.class_teachers;
  if (ct && typeof ct === "object" && !Array.isArray(ct)) {
    for (const [k, v] of Object.entries(ct as Record<string, unknown>)) {
      if (/^\d+$/.test(k) && typeof v === "string" && v) out.class_teachers[k] = v;
    }
  }
  return out;
}

/** Merges a partial patch into the current signatures; returns the result and
 * Bangla activity-log lines. Throws on an invalid image/class id. */
function mergeReportSignatures(
  current: ReportSignaturesData,
  patch: UpdateBrandingRequestDto["report_signatures"],
): { next: ReportSignaturesData; lines: string[] } {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new BadRequestError(t({ bn: "স্বাক্ষরের তথ্য সঠিক নয়", en: "Invalid report_signatures" }));
  }
  const invalid = () => new BadRequestError(t({ bn: "স্বাক্ষরের ছবি সঠিক নয়", en: "Invalid signature image" }));
  const next: ReportSignaturesData = {
    ...current,
    class_teachers: { ...current.class_teachers },
    labels: { ...current.labels },
    sizes: { ...current.sizes },
  };
  const lines: string[] = [];
  const describe = (label: string, before: string | null | undefined, after: string | null) => {
    if ((before || null) === after) return;
    lines.push(`${label}: ${after ? (before ? "নতুন ছবি দিয়ে পরিবর্তন করা হয়েছে" : "ছবি যোগ করা হয়েছে") : "ছবি মুছে ফেলা হয়েছে"}`);
  };

  for (const role of REPORT_SIGNATURE_ROLES) {
    const value = patch[role];
    if (value === undefined) continue;
    if (!storageProvider.isValidImage(value)) throw invalid();
    const after = value ? storageProvider.persistImage(value) : null;
    describe(REPORT_SIGNATURE_LABELS_BN[role], current[role], after);
    next[role] = after;
  }

  if (patch.class_teachers !== undefined) {
    const ct = patch.class_teachers;
    if (!ct || typeof ct !== "object" || Array.isArray(ct)) throw invalid();
    for (const [classId, value] of Object.entries(ct)) {
      if (!/^\d+$/.test(classId)) throw new BadRequestError(t({ bn: "শ্রেণি সঠিক নয়", en: "Invalid class id" }));
      if (!storageProvider.isValidImage(value)) throw invalid();
      const after = value ? storageProvider.persistImage(value as string) : null;
      describe(`শ্রেণি শিক্ষকের স্বাক্ষর (শ্রেণি #${classId})`, current.class_teachers[classId], after);
      if (after) next.class_teachers[classId] = after;
      else delete next.class_teachers[classId];
    }
    if (Object.keys(next.class_teachers).length > MAX_CLASS_TEACHER_SIGNATURES) throw invalid();
  }

  if (patch.labels !== undefined) {
    const labels = patch.labels;
    const badLabel = () =>
      new BadRequestError(t({ bn: `স্বাক্ষরের লেখা সর্বোচ্চ ${MAX_SIGNATURE_LABEL_LENGTH} অক্ষরের হতে পারবে`, en: "Invalid signature caption" }));
    if (!labels || typeof labels !== "object" || Array.isArray(labels)) throw badLabel();
    for (const [key, value] of Object.entries(labels)) {
      if (!(REPORT_SIGNATURE_LABEL_KEYS as readonly string[]).includes(key)) throw badLabel();
      if (value !== null && typeof value !== "string") throw badLabel();
      const after = typeof value === "string" ? value.trim() : "";
      if (after.length > MAX_SIGNATURE_LABEL_LENGTH) throw badLabel();
      const k = key as ReportSignatureLabelKey;
      const before = current.labels[k] ?? "";
      if (before !== after) {
        lines.push(`${REPORT_SIGNATURE_LABEL_NAMES_BN[k]}-এর স্বাক্ষরের লেখা: ${before ? `"${before}"` : "ডিফল্ট"} → ${after ? `"${after}"` : "ডিফল্ট"}`);
      }
      if (after) next.labels[k] = after;
      else delete next.labels[k];
    }
  }

  if (patch.sizes !== undefined) {
    const sizes = patch.sizes;
    const badSize = () =>
      new BadRequestError(
        t({
          bn: `স্বাক্ষরের মাপ ${REPORT_SIGNATURE_SIZE_LIMITS.min}%–${REPORT_SIGNATURE_SIZE_LIMITS.max}% হতে হবে`,
          en: `Signature size must be ${REPORT_SIGNATURE_SIZE_LIMITS.min}%–${REPORT_SIGNATURE_SIZE_LIMITS.max}%`,
        }),
      );
    if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) throw badSize();
    for (const [key, value] of Object.entries(sizes)) {
      if (!(REPORT_SIGNATURE_SIZE_KEYS as readonly string[]).includes(key)) throw badSize();
      if (value !== null && !isValidSignatureSize(value)) throw badSize();
      const k = key as ReportSignatureSizeKey;
      const before = current.sizes[k] ?? 100;
      const after = value ?? 100;
      if (before !== after) {
        const name = k === "class_teacher" ? REPORT_SIGNATURE_LABEL_NAMES_BN.class_teacher : REPORT_SIGNATURE_LABELS_BN[k];
        lines.push(`${name}-এর স্বাক্ষরের মাপ: ${before}% → ${after}%`);
      }
      if (after === 100) delete next.sizes[k];
      else next.sizes[k] = after;
    }
  }
  return { next, lines };
}

const ISO_DATE_RE =/^d{4}-d{2}-d{2}$/;

const EMPTY_ID_CARD_BACK: IdCardBackData = {
  issue_date: null,
  expiry_date: null,
  show_signature: true,
  lost_return_text: null,
  default_design_id: null,
};

const isValidIsoDate = (value: unknown): value is string =>
  typeof value === "string" && ISO_DATE_RE.test(value) && !Number.isNaN(Date.parse(value));

const toBoolInt = (value: unknown): 0 | 1 => (Number(value) ? 1 : 0);

export class SettingsService {
  constructor(private readonly repository: SettingsRepository = settingsRepository) {}

  async listDivisions(madrasaId: number) {
    const rows = await this.repository.findActiveDivisions(madrasaId);
    return rows.map((r) => ({ id: r.division.id, name_bn: linkName(r, r.division) }));
  }

  async listClassesByDivision(madrasaId: number, divisionId: number) {
    const rows = await this.repository.findActiveClassesByDivision(madrasaId, divisionId);
    return rows.map((r) => ({ id: r.class.id, name_bn: linkName(r, r.class) }));
  }

  async getBranding(madrasaId: number): Promise<BrandingData> {
    const madrasa = await this.repository.findBranding(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      name: madrasa.name,
      address: madrasa.address,
      phones: madrasa.brandingPhones,
      emails: madrasa.brandingEmails,
      social_links: fillSocialLinks(madrasa.brandingSocialLinks),
      report_logo: madrasa.reportLogo,
      report_banner: madrasa.reportBanner,
      report_watermark: madrasa.reportWatermark,
      report_watermark_opacity: Number(madrasa.reportWatermarkOpacity),
      report_header_footer_enabled: !!madrasa.reportHeaderFooterEnabled,
      report_header_image: madrasa.reportHeaderImage,
      report_footer_image: madrasa.reportFooterImage,
      report_print_mode: madrasa.reportPrintMode || DEFAULT_REPORT_PRINT_MODE,
      report_brand_layout: {
        ...BRAND_LAYOUT_DEFAULTS,
        ...((madrasa.reportBrandLayout as Partial<BrandLayoutData> | null) || {}),
      },
      marksheet_fields: fillMarksheetFields(madrasa.marksheetFieldLayout),
      admit_card_fields: fillAdmitCardFields(madrasa.admitCardFieldLayout),
      report_signatures: fillReportSignatures(madrasa.reportSignatures),
    };
  }

  async updateBranding(madrasaId: number, userId: number, body: UpdateBrandingRequestDto) {
    const {
      name,
      address,
      phones,
      emails,
      social_links,
      report_logo,
      report_banner,
      report_watermark,
      report_watermark_opacity,
      report_header_footer_enabled,
      report_header_image,
      report_footer_image,
      report_print_mode,
      report_brand_layout,
      marksheet_fields,
      admit_card_fields,
      report_signatures,
    } = body;

    for (const [key, value] of Object.entries({
      report_logo,
      report_banner,
      report_watermark,
      report_header_image,
      report_footer_image,
    })) {
      if (value !== undefined && !storageProvider.isValidImage(value)) {
        throw new BadRequestError(t({ bn: `${key}-এর ছবি সঠিক নয়`, en: `Invalid image for ${key}` }));
      }
    }

    if (name !== undefined && !isValidTextValue(name, MAX_MADRASA_NAME_LENGTH)) {
      throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের নাম সঠিক নয়", en: "Invalid institution name" }));
    }

    if (address !== undefined && !isValidTextValue(address, MAX_MADRASA_ADDRESS_LENGTH)) {
      throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের ঠিকানা সঠিক নয়", en: "Invalid institution address" }));
    }

    if (name !== undefined && (name === null || String(name).trim() === "")) {
      throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের নাম খালি রাখা যাবে না", en: "Institution name cannot be empty" }));
    }

    let cleanedPhones: string[] | undefined;
    if (phones !== undefined) {
      cleanedPhones = sanitizeContactList(phones, MAX_BRANDING_PHONE_LENGTH) ?? undefined;
      if (!cleanedPhones) throw new BadRequestError(t({ bn: "ফোন নম্বর সঠিক নয়", en: "Invalid phone numbers" }));
    }

    let cleanedEmails: string[] | undefined;
    if (emails !== undefined) {
      cleanedEmails = sanitizeContactList(emails, MAX_BRANDING_EMAIL_LENGTH) ?? undefined;
      if (!cleanedEmails) throw new BadRequestError(t({ bn: "ইমেইল ঠিকানা সঠিক নয়", en: "Invalid email addresses" }));
    }

    const cleanedSocialLinks = sanitizeSocialLinks(social_links);

    let opacity: number | undefined;
    if (report_watermark_opacity !== undefined && report_watermark_opacity !== null) {
      opacity = Number(report_watermark_opacity);
      if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
        throw new BadRequestError(t({ bn: "ওয়াটারমার্কের স্বচ্ছতা অবশ্যই 0 থেকে 1 এর মধ্যে হতে হবে", en: "Watermark opacity must be between 0 and 1" }));
      }
    }

    if (
      report_print_mode !== undefined &&
      !(REPORT_PRINT_MODES as readonly string[]).includes(report_print_mode)
    ) {
      throw new BadRequestError(t({ bn: "রিপোর্ট প্রিন্ট মোড সঠিক নয়", en: "Invalid report print mode" }));
    }

    // Fetched unconditionally (not just for report_brand_layout, as before)
    // so the activity-log diff below always has a "before" snapshot to
    // compare each provided field against.
    const current = await this.repository.findBranding(madrasaId);

    const existingLayout: BrandLayoutData = {
      ...BRAND_LAYOUT_DEFAULTS,
      ...((current?.reportBrandLayout as Partial<BrandLayoutData> | null) || {}),
    };
    let mergedBrandLayout: BrandLayoutData | undefined;
    if (report_brand_layout !== undefined) {
      mergedBrandLayout = mergeBrandLayoutPatch(existingLayout, report_brand_layout);
    }

    const sanitizedMarksheetFields = sanitizeMarksheetFields(marksheet_fields);
    const sanitizedAdmitCardFields = sanitizeAdmitCardFields(admit_card_fields);
    const mergedSignatures =
      report_signatures !== undefined
        ? mergeReportSignatures(fillReportSignatures(current?.reportSignatures), report_signatures)
        : undefined;

    const changes: string[] = [];
    if (name !== undefined && String(name).trim() !== "" && current && name !== current.name) {
      changes.push(`নাম: ${current.name ?? "—"} → ${name}`);
    }
    if (address !== undefined && current && address !== current.address) {
      changes.push(`ঠিকানা: ${current.address ?? "—"} → ${address ?? "—"}`);
    }
    if (cleanedPhones !== undefined && current) {
      const before = (current.brandingPhones || []).join(", ") || "—";
      const after = cleanedPhones.join(", ") || "—";
      if (before !== after) changes.push(`ফোন নম্বর: ${before} → ${after}`);
    }
    if (cleanedEmails !== undefined && current) {
      const before = (current.brandingEmails || []).join(", ") || "—";
      const after = cleanedEmails.join(", ") || "—";
      if (before !== after) changes.push(`ইমেইল: ${before} → ${after}`);
    }
    if (cleanedSocialLinks !== undefined && current) {
      const fmt = (list: SocialLinkItem[]) => list.map((l) => `${l.type}: ${l.value}`).join(", ") || "—";
      const before = fmt(fillSocialLinks(current.brandingSocialLinks));
      const after = fmt(cleanedSocialLinks);
      if (before !== after) changes.push(`সোশ্যাল লিংক: ${before} → ${after}`);
    }
    for (const [key, label] of Object.entries(BRANDING_IMAGE_LABELS_BN)) {
      const value = (body as Record<string, unknown>)[key];
      if (value === undefined || value === null) continue;
      const hadBefore = !!(current as Record<string, unknown> | null)?.[BRANDING_IMAGE_FIELDS[key]];
      changes.push(`${label}: ${hadBefore ? "নতুন ছবি দিয়ে পরিবর্তন করা হয়েছে" : "নতুন ছবি যোগ করা হয়েছে"}`);
    }
    if (opacity !== undefined && current && opacity !== Number(current.reportWatermarkOpacity)) {
      changes.push(`ওয়াটারমার্কের স্বচ্ছতা: ${current.reportWatermarkOpacity} → ${opacity}`);
    }
    if (
      report_header_footer_enabled !== undefined &&
      current &&
      toBoolInt(report_header_footer_enabled) !== toBoolInt(current.reportHeaderFooterEnabled)
    ) {
      changes.push(
        `কাস্টম হেডার/ফুটার: ${current.reportHeaderFooterEnabled ? "চালু" : "বন্ধ"} → ${report_header_footer_enabled ? "চালু" : "বন্ধ"}`,
      );
    }
    if (report_print_mode !== undefined && current && report_print_mode !== current.reportPrintMode) {
      const fmtMode = (m: string) => PRINT_MODE_LABELS_BN[m] ?? m;
      changes.push(
        `প্রিন্ট মোড: ${fmtMode(current.reportPrintMode || DEFAULT_REPORT_PRINT_MODE)} → ${fmtMode(report_print_mode)}`,
      );
    }
    if (mergedBrandLayout !== undefined) {
      changes.push(...diffBrandLayout(existingLayout, mergedBrandLayout).map((l) => `রিপোর্ট লেআউট — ${l}`));
    }
    if (sanitizedMarksheetFields !== undefined && current) {
      changes.push(
        ...diffFieldList(
          "মার্কশিট",
          MARKSHEET_FIELD_LABELS_BN,
          fillMarksheetFields(current.marksheetFieldLayout),
          sanitizedMarksheetFields,
        ),
      );
    }
    if (sanitizedAdmitCardFields !== undefined && current) {
      changes.push(
        ...diffFieldList(
          "প্রবেশপত্র",
          ADMIT_CARD_FIELD_LABELS_BN,
          fillAdmitCardFields(current.admitCardFieldLayout),
          sanitizedAdmitCardFields,
        ),
      );
    }

    if (mergedSignatures) changes.push(...mergedSignatures.lines);

    await this.repository.updateBranding(madrasaId, {
      // COALESCE(NULLIF(?, ''), name): only overwrite if a non-empty name given
      ...(name !== undefined && String(name).trim() !== "" ? { name } : {}),
      ...(address !== undefined ? { address } : {}),
      ...(cleanedPhones !== undefined ? { brandingPhones: { set: cleanedPhones } } : {}),
      ...(cleanedEmails !== undefined ? { brandingEmails: { set: cleanedEmails } } : {}),
      ...(cleanedSocialLinks !== undefined
        ? { brandingSocialLinks: cleanedSocialLinks as unknown as Prisma.InputJsonValue }
        : {}),
      ...(report_logo !== undefined && report_logo !== null
        ? { reportLogo: storageProvider.persistImage(report_logo) }
        : {}),
      ...(report_banner !== undefined && report_banner !== null
        ? { reportBanner: storageProvider.persistImage(report_banner) }
        : {}),
      ...(report_watermark !== undefined && report_watermark !== null
        ? { reportWatermark: storageProvider.persistImage(report_watermark) }
        : {}),
      ...(report_header_image !== undefined && report_header_image !== null
        ? { reportHeaderImage: storageProvider.persistImage(report_header_image) }
        : {}),
      ...(report_footer_image !== undefined && report_footer_image !== null
        ? { reportFooterImage: storageProvider.persistImage(report_footer_image) }
        : {}),
      // Only touch opacity when the caller actually sent it - each field is
      // now saved independently (inline edit UI), so a save of e.g. just the
      // name must not silently reset this back to DEFAULT_WATERMARK_OPACITY.
      ...(opacity !== undefined ? { reportWatermarkOpacity: opacity } : {}),
      ...(report_header_footer_enabled !== undefined
        ? { reportHeaderFooterEnabled: toBoolInt(report_header_footer_enabled) }
        : {}),
      ...(report_print_mode !== undefined ? { reportPrintMode: report_print_mode } : {}),
      ...(mergedBrandLayout !== undefined
        ? { reportBrandLayout: mergedBrandLayout as unknown as Prisma.InputJsonValue }
        : {}),
      ...(sanitizedMarksheetFields !== undefined
        ? { marksheetFieldLayout: sanitizedMarksheetFields as unknown as Prisma.InputJsonValue }
        : {}),
      ...(sanitizedAdmitCardFields !== undefined
        ? { admitCardFieldLayout: sanitizedAdmitCardFields as unknown as Prisma.InputJsonValue }
        : {}),
      ...(mergedSignatures ? { reportSignatures: mergedSignatures.next as unknown as Prisma.InputJsonValue } : {}),
    });

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: "settings/branding",
      details: `ব্র্যান্ডিং সেটিংস আপডেট করা হয়েছে${changes.length ? `\n${changes.join("\n")}` : " — কোনো পরিবর্তন নেই"}`,
    });
  }

  async deleteBrandingImage(madrasaId: number, userId: number, field: string) {
    const mapped = BRANDING_IMAGE_FIELDS[field];
    if (!mapped) throw new BadRequestError(t({ bn: "ক্ষেত্রটি সঠিক নয়", en: "Invalid field" }));

    await this.repository.updateField(madrasaId, mapped, null);

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: "settings/branding",
      details: `ব্র্যান্ডিং সেটিংসের ছবি মুছে ফেলা হয়েছে — ${BRANDING_IMAGE_LABELS_BN[field] ?? field}`,
    });
  }

  async getDocumentTemplates(madrasaId: number): Promise<DocumentTemplatesData> {
    const madrasa = await this.repository.findDocumentTemplates(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      sanad_template: madrasa.sanadTemplate,
      testimonial_template: madrasa.testimonialTemplate,
      transfer_letter_template: madrasa.transferLetterTemplate,
      admit_card_rules: madrasa.admitCardRules,
      custom_notice_template: madrasa.customNoticeTemplate,
      tokens: TEMPLATE_TOKENS,
    };
  }

  async updateDocumentTemplates(madrasaId: number, body: UpdateDocumentTemplatesRequestDto) {
    const {
      sanad_template,
      testimonial_template,
      transfer_letter_template,
      admit_card_rules,
      custom_notice_template,
    } = body;

    for (const [key, value] of Object.entries({
      sanad_template,
      testimonial_template,
      transfer_letter_template,
      admit_card_rules,
      custom_notice_template,
    })) {
      if (value !== undefined && !isValidTemplateValue(value)) {
        throw new BadRequestError(t({ bn: `${key}-এর লেখা সঠিক নয় (সর্বোচ্চ ${MAX_TEMPLATE_LENGTH} অক্ষর)`, en: `Invalid text for ${key} (max ${MAX_TEMPLATE_LENGTH} characters)` }));
      }
    }

    await this.repository.updateDocumentTemplates(madrasaId, {
      ...(sanad_template !== undefined ? { sanadTemplate: sanad_template } : {}),
      ...(testimonial_template !== undefined ? { testimonialTemplate: testimonial_template } : {}),
      ...(transfer_letter_template !== undefined
        ? { transferLetterTemplate: transfer_letter_template }
        : {}),
      ...(admit_card_rules !== undefined ? { admitCardRules: admit_card_rules } : {}),
      ...(custom_notice_template !== undefined ? { customNoticeTemplate: custom_notice_template } : {}),
    });
  }

  async getIdCardBack(madrasaId: number): Promise<IdCardBackData> {
    const madrasa = await this.repository.findIdCardBack(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    // শুধু জানা key - পুরোনো principal_title/principal_signature (এখন ব্র্যান্ডিং থেকে আসে) বাদ।
    const stored = (madrasa.idCardBackSettings as Partial<IdCardBackData> | null) || {};
    return {
      issue_date: stored.issue_date ?? null,
      expiry_date: stored.expiry_date ?? null,
      show_signature: stored.show_signature !== false,
      lost_return_text: stored.lost_return_text ?? null,
      default_design_id: stored.default_design_id ?? null,
    };
  }

  /** কার্ড সেটিং + শিক্ষাবর্ষের শেষ তারিখ। সেশনের তালিকা JSON-এ সেভ হয় না, তাই getIdCardBack থেকে আলাদা। */
  async getIdCardBackWithSessions(madrasaId: number) {
    const [settings, sessions] = await Promise.all([
      this.getIdCardBack(madrasaId),
      this.repository.findSessionEndDates(madrasaId),
    ]);
    return {
      ...settings,
      sessions: sessions.map((session) => ({
        name: session.name,
        end_date: session.endDate.toISOString().slice(0, 10),
        is_active: session.isActive,
        division_ids: session.divisions.map((d) => d.divisionId),
      })),
    };
  }

  async updateIdCardBack(madrasaId: number, body: UpdateIdCardBackRequestDto) {
    const { issue_date, expiry_date, show_signature, lost_return_text, default_design_id } = body;

    for (const [label, value] of [
      ["issue_date", issue_date],
      ["expiry_date", expiry_date],
    ] as const) {
      if (value !== undefined && value !== null && !isValidIsoDate(value)) {
        throw new BadRequestError(t({ bn: `${label} সঠিক নয় (প্রত্যাশিত YYYY-MM-DD)`, en: `Invalid ${label} (expected YYYY-MM-DD)` }));
      }
    }
    if (show_signature !== undefined && typeof show_signature !== "boolean") {
      throw new BadRequestError(t({ bn: "স্বাক্ষর চালু/বন্ধের মান সঠিক নয়", en: "Invalid show_signature" }));
    }
    if (lost_return_text !== undefined && !isValidTextValue(lost_return_text, MAX_ID_CARD_BACK_LOST_TEXT_LENGTH)) {
      throw new BadRequestError(t({ bn: "হারানো কার্ড ফেরতের লেখা সঠিক নয়", en: "Invalid lost_return_text" }));
    }
    if (default_design_id !== undefined && default_design_id !== null && !Number.isInteger(default_design_id)) {
      throw new BadRequestError(t({ bn: "ডিফল্ট ডিজাইন সঠিক নয়", en: "Invalid default_design_id" }));
    }

    const current = await this.getIdCardBack(madrasaId);
    const next: IdCardBackData = {
      ...current,
      ...(issue_date !== undefined ? { issue_date } : {}),
      ...(expiry_date !== undefined ? { expiry_date } : {}),
      ...(show_signature !== undefined ? { show_signature } : {}),
      ...(lost_return_text !== undefined ? { lost_return_text } : {}),
      ...(default_design_id !== undefined ? { default_design_id } : {}),
    };

    if (next.issue_date && next.expiry_date && next.expiry_date < next.issue_date) {
      throw new BadRequestError(t({ bn: "মেয়াদ শেষের তারিখ ইস্যুর তারিখের আগে হতে পারবে না", en: "expiry_date cannot be before issue_date" }));
    }

    await this.repository.updateIdCardBack(madrasaId, {
      idCardBackSettings: next as unknown as Prisma.InputJsonValue,
    });
  }

  async getIdCardDesign(madrasaId: number): Promise<IdCardDesignData> {
    const madrasa = await this.repository.findIdCardDesign(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      id_card_design: madrasa.idCardDesign || DEFAULT_DOCUMENT_DESIGN,
      id_card_background_image: madrasa.idCardBackgroundImage,
    };
  }

  async updateIdCardDesign(madrasaId: number, body: UpdateIdCardDesignRequestDto) {
    const { id_card_design, id_card_background_image } = body;

    if (id_card_design !== undefined && !isValidDesignKey(id_card_design)) {
      throw new BadRequestError(t({ bn: "আইডি কার্ড ডিজাইন সঠিক নয়", en: "Invalid id card design" }));
    }

    if (id_card_background_image !== undefined && !storageProvider.isValidImage(id_card_background_image)) {
      throw new BadRequestError(t({ bn: "আইডি কার্ডের ব্যাকগ্রাউন্ড ছবি সঠিক নয়", en: "Invalid image for id_card_background_image" }));
    }

    await this.repository.updateIdCardDesign(madrasaId, {
      ...(id_card_design !== undefined ? { idCardDesign: id_card_design } : {}),
      ...(id_card_background_image !== undefined
        ? {
            idCardBackgroundImage:
              id_card_background_image === null
                ? null
                : storageProvider.persistImage(id_card_background_image),
          }
        : {}),
    });
  }

  async getAdmitCardDesign(madrasaId: number): Promise<AdmitCardDesignData> {
    const madrasa = await this.repository.findAdmitCardDesign(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      admit_card_design: madrasa.admitCardDesign || DEFAULT_DOCUMENT_DESIGN,
      admit_card_background_image: madrasa.admitCardBackgroundImage,
    };
  }

  async updateAdmitCardDesign(madrasaId: number, body: UpdateAdmitCardDesignRequestDto) {
    const { admit_card_design, admit_card_background_image } = body;

    if (admit_card_design !== undefined && !isValidDesignKey(admit_card_design)) {
      throw new BadRequestError(t({ bn: "প্রবেশপত্র ডিজাইন সঠিক নয়", en: "Invalid admit card design" }));
    }

    if (
      admit_card_background_image !== undefined &&
      !storageProvider.isValidImage(admit_card_background_image)
    ) {
      throw new BadRequestError(t({ bn: "প্রবেশপত্রের ব্যাকগ্রাউন্ড ছবি সঠিক নয়", en: "Invalid image for admit_card_background_image" }));
    }

    await this.repository.updateAdmitCardDesign(madrasaId, {
      ...(admit_card_design !== undefined ? { admitCardDesign: admit_card_design } : {}),
      ...(admit_card_background_image !== undefined
        ? {
            admitCardBackgroundImage:
              admit_card_background_image === null
                ? null
                : storageProvider.persistImage(admit_card_background_image),
          }
        : {}),
    });
  }

  async getLetterDesign(madrasaId: number): Promise<LetterDesignData> {
    const madrasa = await this.repository.findLetterDesign(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      letter_design: madrasa.letterDesign || DEFAULT_DOCUMENT_DESIGN,
      letter_background_image: madrasa.letterBackgroundImage,
    };
  }

  async updateLetterDesign(madrasaId: number, body: UpdateLetterDesignRequestDto) {
    const { letter_design, letter_background_image } = body;

    if (letter_design !== undefined && !isValidDesignKey(letter_design)) {
      throw new BadRequestError(t({ bn: "চিঠির ডিজাইন সঠিক নয়", en: "Invalid letter design" }));
    }

    if (letter_background_image !== undefined && !storageProvider.isValidImage(letter_background_image)) {
      throw new BadRequestError(t({ bn: "চিঠির ব্যাকগ্রাউন্ড ছবি সঠিক নয়", en: "Invalid image for letter_background_image" }));
    }

    await this.repository.updateLetterDesign(madrasaId, {
      ...(letter_design !== undefined ? { letterDesign: letter_design } : {}),
      ...(letter_background_image !== undefined
        ? {
            letterBackgroundImage:
              letter_background_image === null
                ? null
                : storageProvider.persistImage(letter_background_image),
          }
        : {}),
    });
  }

  async getBookLabelDesign(madrasaId: number): Promise<BookLabelDesignData> {
    const madrasa = await this.repository.findBookLabelDesign(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    return {
      book_label_design: madrasa.bookLabelDesign || DEFAULT_DOCUMENT_DESIGN,
      book_label_background_image: madrasa.bookLabelBackgroundImage,
    };
  }

  async updateBookLabelDesign(madrasaId: number, body: UpdateBookLabelDesignRequestDto) {
    const { book_label_design, book_label_background_image } = body;

    if (book_label_design !== undefined && !isValidDesignKey(book_label_design)) {
      throw new BadRequestError(t({ bn: "বইয়ের লেবেল ডিজাইন সঠিক নয়", en: "Invalid book label design" }));
    }

    if (
      book_label_background_image !== undefined &&
      !storageProvider.isValidImage(book_label_background_image)
    ) {
      throw new BadRequestError(t({ bn: "বইয়ের লেবেলের ব্যাকগ্রাউন্ড ছবি সঠিক নয়", en: "Invalid image for book_label_background_image" }));
    }

    await this.repository.updateBookLabelDesign(madrasaId, {
      ...(book_label_design !== undefined ? { bookLabelDesign: book_label_design } : {}),
      ...(book_label_background_image !== undefined
        ? {
            bookLabelBackgroundImage:
              book_label_background_image === null
                ? null
                : storageProvider.persistImage(book_label_background_image),
          }
        : {}),
    });
  }

  async getMyPlan(madrasaId: number): Promise<MyPlanData> {
    const servicePackagePromise = getServicePackage(madrasaId);
    const [madrasa, subscription, students, users, plans, domain, payments, firstSubscription, contact, servicePackage] = await Promise.all([
      this.repository.findMadrasaLimits(madrasaId),
      this.repository.findActiveSubscription(madrasaId),
      this.repository.countActiveStudents(madrasaId),
      this.repository.countActiveUsers(madrasaId),
      servicePackagePromise.then((pkg) => this.repository.findAvailablePricingPlans(pkg)),
      this.repository.findDomainSubscription(madrasaId),
      this.repository.findSubscriptionPayments(madrasaId),
      this.repository.findFirstSubscription(madrasaId),
      vendorPromoService.getConfig(),
      servicePackagePromise,
    ]);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    const endDate = subscription?.endDate ?? null;
    const daysRemaining = daysRemainingInTerm(endDate);

    const fitting = pickPlanForStudents(plans, students);
    const recommendation = subscription?.plan ? recommendOverLimitAction({
      plan: { ...subscription.plan, studentLimit: madrasa.studentLimit ?? subscription.plan.studentLimit },
      plans, cycle: subscription.cycle, studentCount: students,
      remainingDays: Math.max(0, (daysRemaining ?? -1) + 1),
      durationDays: subscription.plan.durationDays ?? 365,
    }) : null;
    const agreedAmount = subscription?.agreedAmount == null || subscription.refundedAt ? null : Number(subscription.agreedAmount);
    const now = new Date();
    const firstPurchase = subscription?.id === firstSubscription?.id;
    const active = madrasa.isActive !== 0 && !!subscription?.isActive && !subscription.cancelledAt && (daysRemaining === null || daysRemaining >= 0);


    return {
      plan_name: subscription?.plan?.name ?? null,
      subscription_id: subscription?.id ?? null,
      // The plan's own price; what this institution pays is agreed_amount.
      price: subscription?.plan?.price == null ? null : Number(subscription.plan.price),
      duration_days: subscription?.plan?.durationDays ?? null,
      start_date: subscription?.startDate ?? null,
      end_date: endDate,
      days_remaining: daysRemaining,
      plan_status: active ? madrasa.planStatus : "suspended",
      has_active_subscription: active,
      // Manual suspension by the super admin (not plan expiry): renewing does
      // not lift it. The client shows a dedicated screen - reason and note to
      // the account owner only, a neutral message to everyone else.
      suspension: madrasa.isActive === 0
        ? { reason: madrasa.suspensionReason ?? "OTHER", note: madrasa.suspensionNote ?? null, since: madrasa.suspendedAt ?? null }
        : null,
      plan_name_bn: subscription?.plan?.nameBn ?? null,
      cycle: subscription?.cycle ?? null,
      renewal_price: subscription?.plan ? priceForCycle(subscription.plan, "RENEWAL") : null,
      price_paid: subscription?.pricePaid == null ? null : Number(subscription.pricePaid),
      agreed_amount: agreedAmount,
      base_fee: subscription?.plan ? termBaseFee(subscription) : null,
      discount_amount: Number(subscription?.discountAmount ?? 0),
      due_amount: agreedAmount === null ? null : Math.max(0, agreedAmount - Number(subscription?.pricePaid ?? 0)),
      next_renewal_price: fitting === "CUSTOM" ? null : priceForCycle(fitting, "RENEWAL"),
      days_since_expiry: daysRemaining !== null && daysRemaining < 0 ? -daysRemaining : null,
      retention_warning_days: DATA_RETENTION_WARNING_DAYS,
      retention_notice: retentionNotice(),
      renewal_contact: { phone_display: contact.phone_display, phone_intl: contact.phone_intl, email: contact.email },
      refund: {
        amount: subscription?.pricePaid == null ? (subscription?.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0) : Number(subscription.pricePaid),
        eligible: !!(subscription?.startDate && subscription.isActive && !subscription.cancelledAt && !subscription.refundedAt && firstPurchase && isRefundEligible({ startDate: subscription.startDate, now, cycle: subscription.cycle })),
        until: subscription?.startDate && firstPurchase && subscription.cycle === "FIRST" ? new Date(+subscription.startDate + REFUND_DAYS * 86400000) : null,
      },
      custom_domain: domain ? { domain: domain.domain, end_date: domain.endDate, is_active: domain.isActive === 1 && +domain.endDate + 86400000 > +now } : null,
      payments: payments.map((p) => ({ id: p.id, subscription_id: p.subscriptionId, amount: p.amount == null ? null : Number(p.amount), method: p.paymentMethod, status: p.status, date: p.createdAt })),
      includes: SUBSCRIPTION_INCLUDES, excludes: SUBSCRIPTION_EXCLUDES, custom_domain_prices: customDomainPricesFor(servicePackage),
      over_limit: recommendation?.overLimit ? {
        ...recommendation,
        extra_students: Math.max(0, students - recommendation.studentLimit),
        extra_charge: recommendation.extraAmount,
        upgrade_to: recommendation.upgradePlan ? { plan_name: recommendation.upgradePlan.name, charge: recommendation.upgradeAmount! } : null,
        recommended: recommendation.recommendedAction === "UPGRADE" ? "UPGRADE" : "EXTRA",
      } : null,
      // Advisory limits live on the Madrasa row itself, not the Plan -
      // assignPlanToMadrasa copies the plan's limits here but a super admin
      // can also override them per-madrasa afterwards (see
      // updateMadrasaLimitsOnTx in superadmin.service.ts), so this is the
      // source of truth for "what this tenant can actually use".
      student_limit: madrasa.studentLimit ?? 0,
      user_limit: madrasa.userLimit ?? 0,
      usage: { students, users },
      student_capacity: (({ exemptUntil, ...rest }) => ({ ...rest, exempt_until: exemptUntil }))(
        studentCapacityState({ limit: madrasa.studentLimit, used: students, exemptUntil: madrasa.studentLimitExemptUntil }),
      ),
    };
  }

  async getSectionToggles(madrasaId: number): Promise<SectionTogglesData> {
    const madrasa = await this.repository.findSectionToggles(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));

    const stored = (madrasa.settingsSectionToggles as Record<string, boolean> | null) || {};
    const result: SectionTogglesData = {};
    for (const key of SETTINGS_SECTION_KEYS) {
      result[key] = stored[key] !== undefined ? !!stored[key] : true;
    }
    return result;
  }

  async updateSectionToggle(madrasaId: number, body: UpdateSectionToggleRequestDto) {
    const { key, enabled } = body;
    if (!key || !(SETTINGS_SECTION_KEYS as readonly string[]).includes(key)) {
      throw new BadRequestError(t({ bn: "সেকশন কী সঠিক নয়", en: "Invalid section key" }));
    }

    const current = await this.getSectionToggles(madrasaId);
    current[key] = toBoolInt(enabled) === 1;
    await this.repository.updateSectionToggles(madrasaId, current);
    return current;
  }

  async getDisplaySettings(madrasaId: number): Promise<DisplaySettingsData> {
    const madrasa = await this.repository.findDisplaySettings(madrasaId);
    if (!madrasa) throw new NotFoundError(t({ bn: "প্রতিষ্ঠান পাওয়া যায়নি", en: "Institution not found" }));
    const info = buildInstitutionInfo(madrasa);
    return {
      ui_language: info.ui_language ?? null,
      ui_theme: info.ui_theme ?? null,
      default_language: info.default_language,
      languages: info.languages,
    };
  }

  async updateDisplaySettings(madrasaId: number, userId: number, body: UpdateDisplaySettingsRequestDto) {
    const before = await this.getDisplaySettings(madrasaId);
    const data: { uiLanguage?: string | null; uiTheme?: string | null } = {};

    if (body.ui_language !== undefined) {
      const lang = parseLanguage(body.ui_language);
      if (lang === undefined || (lang !== null && !before.languages.includes(lang))) {
        throw new BadRequestError(t({ bn: "ভাষা সঠিক নয়", en: "Invalid language" }));
      }
      data.uiLanguage = lang;
    }
    if (body.ui_theme !== undefined) {
      const theme = parseUiTheme(body.ui_theme);
      if (theme === undefined) throw new BadRequestError(t({ bn: "থিম সঠিক নয়", en: "Invalid theme" }));
      data.uiTheme = theme;
    }

    if (Object.keys(data).length) await this.repository.updateDisplaySettings(madrasaId, data);
    const after = await this.getDisplaySettings(madrasaId);

    const langLabel = (v: string | null) => (v === "bn" ? "বাংলা" : v === "en" ? "English" : "প্রিন্টের ভাষা অনুযায়ী");
    const themeLabel = (v: string | null) => (v === "dark" ? "ডার্ক" : v === "light" ? "লাইট" : "ডিভাইস অনুযায়ী");
    const changes: string[] = [];
    if (before.ui_language !== after.ui_language) changes.push(`ডিফল্ট ভাষা: ${langLabel(before.ui_language)} → ${langLabel(after.ui_language)}`);
    if (before.ui_theme !== after.ui_theme) changes.push(`ডিফল্ট থিম: ${themeLabel(before.ui_theme)} → ${themeLabel(after.ui_theme)}`);

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: "settings/display",
      details: `প্রদর্শন ও ভাষা সেটিংস আপডেট করা হয়েছে${changes.length ? `\n${changes.join("\n")}` : " — কোনো পরিবর্তন নেই"}`,
    });
    return after;
  }
}

export const settingsService = new SettingsService();
