// Whitelist of tokens allowed inside each document template. Anything else
// typed in curly braces is left as plain text (harmless) rather than
// treated as a data field, so admins cannot invent a fake "data" token.
export const TEMPLATE_TOKENS: Record<string, string[]> = {
  sanad_template: [
    "student_name",
    "father_name",
    "mother_name",
    "division_name",
    "class_name",
    "academic_year",
    "result_summary",
  ],
  testimonial_template: ["student_name", "father_name", "class_name", "division_name"],
  transfer_letter_template: [
    "student_name",
    "father_name",
    "id",
    "class_name",
    "division_name",
    "academic_year",
  ],
  admit_card_rules: ["exam_name", "academic_year"],
  custom_notice_template: [],
};

export const MAX_TEMPLATE_LENGTH = 4000;
export const MAX_MADRASA_NAME_LENGTH = 200;
export const MAX_MADRASA_ADDRESS_LENGTH = 255;
export const DEFAULT_WATERMARK_OPACITY = 0.08;

export const MAX_BRANDING_PHONE_LENGTH = 20;
export const MAX_BRANDING_EMAIL_LENGTH = 120;
export const MAX_BRANDING_CONTACT_ITEMS = 5;

// Branding social links - "whatsapp" stores a phone number, every other type
// a full http(s) URL. Keep in sync with admin/src/services/brandingApi.ts's
// SOCIAL_LINK_TYPES.
export const SOCIAL_LINK_TYPES = [
  "whatsapp",
  "facebook_page",
  "facebook_profile",
  "facebook_group",
  "youtube",
  "instagram",
  "telegram",
  "tiktok",
  "x",
  "linkedin",
  "website",
  "other",
] as const;
export const MAX_SOCIAL_LINKS = 20;
export const MAX_SOCIAL_LINK_VALUE_LENGTH = 500;
export const MAX_SOCIAL_LINK_LABEL_LENGTH = 80;

export const BRANDING_IMAGE_FIELDS: Record<
  string,
  "reportLogo" | "reportBanner" | "reportWatermark" | "reportHeaderImage" | "reportFooterImage"
> = {
  report_logo: "reportLogo",
  report_banner: "reportBanner",
  report_watermark: "reportWatermark",
  report_header_image: "reportHeaderImage",
  report_footer_image: "reportFooterImage",
};

// Shared by id-card, admit-card and letter (sanad/testimonial/transfer)
// design settings — all three use the same 4-way preset/custom choice.
export const DOCUMENT_DESIGNS = ["classic", "minimal", "arch", "custom"] as const;
export const DEFAULT_DOCUMENT_DESIGN = "classic";

// "normal": header/footer + logo/background/watermark print as configured.
// "letterhead": the physical paper is already pre-printed at a press, so
// only the main content text prints - no logo/background/watermark/header/
// footer at all.
export const REPORT_PRINT_MODES = ["normal", "letterhead"] as const;
export const DEFAULT_REPORT_PRINT_MODE = "normal";

// Default logo+name+address header / default text footer layout knobs (see
// BrandLayoutData) - these are the exact values the old hardcoded CSS used,
// so an untouched madrasa's reports render pixel-identical to before this
// feature existed.
export const BRAND_LAYOUT_DEFAULTS = {
  name_font_size: 27,
  name_color: "#000000",
  address_font_size: 16,
  address_color: "#000000",
  logo_size: 95,
  logo_position: "left" as const,
  logo_offset_x: 0,
  logo_offset_y: 0,
  header_height: null as number | null,
  footer_text: null as string | null,
  signature_text: null as string | null,
  admission_form_design: null as number | null,
  id_card_name_scale: 100,
  admit_card_name_scale: 100,
  footer_font_size: 10,
  footer_color: "#334155",
  footer_height: 12,
};

// ভর্তি ফরমের রেডিমেড ডিজাইন - mirrors shared-ui DocumentDesigner/builtin/admissionFormDesigns.ts.
export const ADMISSION_FORM_DESIGN_LABELS_BN: Record<number, string> = {
  [-801]: "নীল লেটারহেড",
  [-802]: "সাদাকালো",
  [-804]: "আধুনিক",
  [-805]: "ছক (টেবিল)",
  [-806]: "নেভি ক্লাসিক",
};

export const BRAND_LOGO_POSITIONS = ["left", "center", "right"] as const;

// Marksheet info-field grid (see MarksheetList.tsx's INFO_FIELDS on the
// frontend, which this key list mirrors exactly) - MARKSHEET_FIELD_KEYS is
// the allow-list a saved marksheet_fields patch is validated against, and
// DEFAULT_MARKSHEET_FIELDS is the original hardcoded order/visibility (every
// field visible) an untouched madrasa's marksheet already prints.
export const MARKSHEET_FIELD_KEYS = [
  "student_name",
  "father_name",
  "roll",
  "registration_no",
  "date_of_birth",
  "madrasa_grade",
  "general_grade",
  "status",
  "rank_no",
  // Signature-line toggles (visibility only, never part of the info grid) -
  // stored in the same list so no extra DB column is needed. Filled in at the
  // end, visible by default, for tenants that saved their list before these existed.
  "sig_teacher",
  "sig_principal",
  // Watermark on/off (same list, no extra column) - missing = shown.
  "watermark",
  // মডার্ন মার্কশিটের "নম্বর সীমা / গ্রেড" টেবিল on/off - একই তালিকা, missing = দেখাবে।
  "grade_scale",
] as const;

export const DEFAULT_MARKSHEET_FIELDS: { key: string; visible: boolean }[] = MARKSHEET_FIELD_KEYS.map(
  (key) => ({ key, visible: true }),
);

// Admit-card "ডিফল্ট (সাধারণ)" design's info-field grid (see
// packages/shared-ui/.../admitCardDesigns.ts's PLAIN_FIELD_ROW_DEFS and
// admin/src/services/brandingApi.ts's ADMIT_CARD_FIELD_LABELS_BN, which
// mirror this key list exactly) - same allow-list/defaults pattern as
// MARKSHEET_FIELD_KEYS above. The Muhtamim's signature on that design is
// fixed (not part of this list) - only these info fields are togglable.
export const ADMIT_CARD_FIELD_KEYS = [
  "student_name",
  "father_name",
  "class_name",
  "roll",
  "registration_no",
  "academic_year",
] as const;

export const DEFAULT_ADMIT_CARD_FIELDS: { key: string; visible: boolean }[] = ADMIT_CARD_FIELD_KEYS.map(
  (key) => ({ key, visible: true }),
);

export const MAX_BRAND_FOOTER_TEXT_LENGTH = 300;
export const BRAND_LAYOUT_LIMITS = {
  name_font_size: { min: 12, max: 48 },
  address_font_size: { min: 10, max: 28 },
  logo_size: { min: 40, max: 160 },
  // Fine nudge range, independent of logo_position - lets the logo be
  // shifted a little from its base spot (left/center/right) instead of
  // only jumping between the three presets.
  logo_offset_x: { min: -80, max: 80 }, // px
  logo_offset_y: { min: -40, max: 40 }, // px
  header_height: { min: 20, max: 80 }, // mm
  footer_font_size: { min: 8, max: 20 },
  footer_height: { min: 8, max: 40 }, // mm
  id_card_name_scale: { min: 40, max: 160 }, // %
  admit_card_name_scale: { min: 40, max: 160 }, // %
};

// Allow-list of SectionCard keys that can be toggled enabled/disabled from
// AdminWebsiteSettingsPage (website builder settings) - prevents an
// arbitrary string being stored in settingsSectionToggles.
export const SETTINGS_SECTION_KEYS = [
  "website_section_visibility",
  "website_institution_info",
  "website_theme_color",
  "website_theme_key",
  "website_hero_banner",
  "website_notice_bar",
  "website_muhtamim_message",
  "website_social_links",
  "website_page_content",
  "website_notice_add",
  "website_notice_list",
  "website_gallery_add",
  "website_gallery_list",
  "website_slider_add",
  "website_slider_list",
  "website_committee_add",
  "website_committee_list",
] as const;

export const MAX_ID_CARD_BACK_LOST_TEXT_LENGTH = 400;
