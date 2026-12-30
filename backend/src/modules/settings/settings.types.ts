// Layout knobs for the DEFAULT logo+name+address header and the default
// text footer (only used while report_header_footer_enabled is off - the
// custom header/footer IMAGE path has its own fixed band size). Every field
// optional so a partial save only touches the knobs the user actually
// changed; getBranding always fills in BRAND_LAYOUT_DEFAULTS for anything
// missing before returning to the client.
export interface BrandLayoutData {
  name_font_size: number; // px
  name_color: string; // hex
  address_font_size: number; // px
  address_color: string; // hex
  logo_size: number; // px (square)
  logo_position: "left" | "center" | "right";
  logo_offset_x: number; // px, fine nudge on top of logo_position, +right/-left
  logo_offset_y: number; // px, fine nudge, +down/-up
  header_height: number | null; // mm, null = auto (content-driven, old behaviour)
  footer_text: string | null; // default text footer, null/empty = off
  signature_text: string | null;
  admission_form_design: number | null; // builtin design id, null = default (blue)
  id_card_name_scale: number; // %, institution name on ID cards, 100 = the design's own size
  admit_card_name_scale: number; // %, same for admit cards
  footer_font_size: number; // px
  footer_color: string; // hex
  footer_height: number; // mm
}

// One row of the marksheet's info-field grid (রোল নম্বর/রেজিস্ট্রেশন নম্বর/
// শিক্ষার্থীর নাম/etc, see MARKSHEET_FIELD_KEYS in settings.constants.ts) -
// `visible` toggles it off the print, and the array's own order IS the
// display order (no separate position number needed).
export type MarksheetSignaturePosition = "left" | "center" | "right";

export interface MarksheetFieldItem {
  key: string;
  visible: boolean;
  // Only meaningful for the sig_* keys: which side of the marksheet the
  // signature line sits on (defaults: teacher left, principal right).
  position?: MarksheetSignaturePosition;
}

// One row of the admit-card "ডিফল্ট (সাধারণ)" design's info-field grid (see
// ADMIT_CARD_FIELD_KEYS in settings.constants.ts) - same visible/order shape
// as MarksheetFieldItem but no `position` (only one fixed signature line on
// this design, not user-configurable).
export interface AdmitCardFieldItem {
  key: string;
  visible: boolean;
}

export interface SocialLinkItem {
  type: string;
  label: string | null;
  value: string;
}

export interface BrandingData {
  name: string | null;
  address: string | null;
  phones: string[];
  emails: string[];
  social_links: SocialLinkItem[];
  report_logo: string | null;
  report_banner: string | null;
  report_watermark: string | null;
  report_watermark_opacity: number | null;
  report_header_footer_enabled: boolean;
  report_header_image: string | null;
  report_footer_image: string | null;
  report_print_mode: string;
  report_brand_layout: BrandLayoutData;
  marksheet_fields: MarksheetFieldItem[];
  admit_card_fields: AdmitCardFieldItem[];
  report_signatures: ReportSignaturesData;
}

/** রিপোর্টে ছাপা স্বাক্ষরের ছবি (Madrasa.reportSignatures JSON)। প্রতিটি মান R2-র https URL। */
export const REPORT_SIGNATURE_ROLES = ["head", "exam_controller", "education_secretary", "authority"] as const;
export type ReportSignatureRole = (typeof REPORT_SIGNATURE_ROLES)[number];
export type ReportSignaturesData = Record<ReportSignatureRole, string | null> & {
  /** শ্রেণি শিক্ষকের স্বাক্ষর, শ্রেণির id অনুযায়ী। */
  class_teachers: Record<string, string>;
  /** স্বাক্ষরের নিচের লেখা (কাস্টম); না থাকলে ভাষা অনুযায়ী ডিফল্ট। প্রধানের লেখা report_brand_layout.signature_text-এ। */
  labels: Partial<Record<ReportSignatureLabelKey, string>>;
  /** ছাপার মাপ, শতাংশে (১০০ = রিপোর্টের নিজস্ব মাপ)। শুধু ১০০ ছাড়া মানগুলো রাখা হয়। */
  sizes: Partial<Record<ReportSignatureSizeKey, number>>;
};
export const REPORT_SIGNATURE_SIZE_KEYS = [...REPORT_SIGNATURE_ROLES, "class_teacher"] as const;
export type ReportSignatureSizeKey = (typeof REPORT_SIGNATURE_SIZE_KEYS)[number];
export const REPORT_SIGNATURE_SIZE_LIMITS = { min: 50, max: 250 } as const;
export const REPORT_SIGNATURE_LABEL_KEYS = ["exam_controller", "education_secretary", "authority", "class_teacher"] as const;
export type ReportSignatureLabelKey = (typeof REPORT_SIGNATURE_LABEL_KEYS)[number];

export type SectionTogglesData = Record<string, boolean>;

export interface DocumentTemplatesData {
  sanad_template: string | null;
  testimonial_template: string | null;
  transfer_letter_template: string | null;
  admit_card_rules: string | null;
  custom_notice_template: string | null;
  tokens: Record<string, string[]>;
}

export interface IdCardDesignData {
  id_card_design: string;
  id_card_background_image: string | null;
}

export interface AdmitCardDesignData {
  admit_card_design: string;
  admit_card_background_image: string | null;
}

export interface LetterDesignData {
  letter_design: string;
  letter_background_image: string | null;
}

export interface BookLabelDesignData {
  book_label_design: string;
  book_label_background_image: string | null;
}

export interface MyPlanData {
  subscription_id: number | null;
  /** Manual suspension by the super admin; null when not suspended. */
  suspension: { reason: string; note: string | null; since: Date | null } | null;
  over_limit: (ReturnType<typeof import("../../shared/subscription/subscription-pricing").recommendOverLimitAction> & {
    extra_students: number; extra_charge: number;
    upgrade_to: { plan_name: string; charge: number } | null; recommended: "EXTRA" | "UPGRADE";
  }) | null;
  plan_name_bn: string | null;
  cycle: "FIRST" | "RENEWAL" | null;
  renewal_price: number | null;
  price_paid: number | null;
  /** Agreed fee of the current term and what is still unpaid; null when no
   * fee was recorded or the term was refunded. */
  agreed_amount: number | null;
  /** The term's fee before the discount, and the discount (0 = none). */
  base_fee: number | null;
  discount_amount: number;
  due_amount: number | null;
  next_renewal_price: number | null;
  days_since_expiry: number | null;
  retention_warning_days: number;
  retention_notice: string;
  renewal_contact: { phone_display: string; phone_intl: string; email: string };
  refund: { eligible: boolean; until: Date | null; amount: number };
  custom_domain: { domain: string; end_date: Date; is_active: boolean } | null;
  payments: { id: number; subscription_id: number | null; amount: number | null; method: string | null; status: string | null; date: Date }[];
  includes: { bn: string; en: string }[];
  excludes: { bn: string; en: string }[];
  custom_domain_prices: { firstYear: number; renewal: number };
  plan_name: string | null;
  price: number | null;
  duration_days: number | null;
  start_date: Date | null;
  end_date: Date | null;
  days_remaining: number | null;
  plan_status: string;
  has_active_subscription: boolean;
  student_limit: number;
  user_limit: number;
  usage: {
    students: number;
    users: number;
  };
  /** Student-limit alert level + enforcement (shared/subscription/student-limit.ts). */
  student_capacity: {
    limit: number | null;
    used: number;
    remaining: number | null;
    percent: number | null;
    level: "OK" | "WARN_10" | "WARN_5" | "FULL" | "OVER";
    enforced: boolean;
    exempt_until: Date | null;
  };
}

/** আইডি কার্ডের পিছনের পাতার তথ্য (Madrasa.idCardBackSettings JSON)। তারিখ ISO "YYYY-MM-DD"। */
export interface IdCardBackData {
  issue_date: string | null;
  expiry_date: string | null;
  /** পিছনের পাতায় প্রতিষ্ঠান প্রধানের স্বাক্ষর দেখাবে কি না (ছবি ও পদবি ব্র্যান্ডিং সেটিং থেকে)। */
  show_signature: boolean;
  lost_return_text: string | null;
  /** ডিফল্ট পিছনের ডিজাইনের id (বিল্ট-ইন, ঋণাত্মক) - null = "সাধারণ পিছন"। রিপোর্টের "পিছনের পাতা" ড্রপডাউন এটা দিয়েই শুরু হয়। */
  default_design_id: number | null;
}

/** সাধারণ সেটিংস -> প্রদর্শন ও ভাষা: admin-panel UI defaults for the whole
 * tenant. null = no override (language -> print default_language, theme ->
 * the device's OS setting). */
export type DisplaySettingsData = {
  ui_language: "bn" | "en" | null;
  ui_theme: "light" | "dark" | null;
  /** Read-only context for the form: the super-admin controlled print/default language. */
  default_language: "bn" | "en";
  languages: ("bn" | "en")[];
};
