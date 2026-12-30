// Partial patch of BrandLayoutData - every key optional so the client can
// save a single changed knob (e.g. just name_font_size) without resending
// the rest, same "real partial update" pattern as UpdateBrandingRequestDto.
export interface UpdateBrandLayoutRequestDto {
  name_font_size?: number | string;
  name_color?: string | null;
  address_font_size?: number | string;
  address_color?: string | null;
  logo_size?: number | string;
  logo_position?: string;
  logo_offset_x?: number | string;
  logo_offset_y?: number | string;
  header_height?: number | string | null;
  footer_text?: string | null;
  signature_text?: string | null;
  admission_form_design?: number | null;
  id_card_name_scale?: number | string;
  admit_card_name_scale?: number | string;
  footer_font_size?: number | string;
  footer_color?: string | null;
  footer_height?: number | string;
}

export interface UpdateBrandingRequestDto {
  name?: string;
  address?: string;
  phones?: string[];
  emails?: string[];
  // Full replacement list (display order), same pattern as marksheet_fields.
  social_links?: { type?: unknown; label?: unknown; value?: unknown }[];
  report_logo?: string | null;
  report_banner?: string | null;
  report_watermark?: string | null;
  report_watermark_opacity?: number | string | null;
  report_header_footer_enabled?: unknown;
  report_header_image?: string | null;
  report_footer_image?: string | null;
  report_print_mode?: string;
  report_brand_layout?: UpdateBrandLayoutRequestDto;
  // Full replacement list (not a partial patch) - the client always sends
  // every field it knows about, in the order it wants them displayed, same
  // "resend the whole thing" pattern the designer's layer arrays use.
  marksheet_fields?: { key?: unknown; visible?: unknown; position?: unknown }[];
  // Same full-replacement pattern, for the admit-card "ডিফল্ট (সাধারণ)"
  // design's info fields.
  admit_card_fields?: { key?: unknown; visible?: unknown }[];
  // Partial patch: only the roles sent change; null/"" removes that image.
  // class_teachers is also a partial patch keyed by class id.
  report_signatures?: {
    head?: unknown;
    exam_controller?: unknown;
    education_secretary?: unknown;
    authority?: unknown;
    class_teachers?: Record<string, unknown>;
    labels?: Record<string, unknown>;
    sizes?: Record<string, unknown>;
  };
}

export interface UpdateSectionToggleRequestDto {
  key?: string;
  enabled?: unknown;
}

export interface UpdateDocumentTemplatesRequestDto {
  sanad_template?: string | null;
  testimonial_template?: string | null;
  transfer_letter_template?: string | null;
  admit_card_rules?: string | null;
  custom_notice_template?: string | null;
}

export interface UpdateIdCardDesignRequestDto {
  id_card_design?: string;
  id_card_background_image?: string | null;
}

export interface UpdateAdmitCardDesignRequestDto {
  admit_card_design?: string;
  admit_card_background_image?: string | null;
}

export interface UpdateLetterDesignRequestDto {
  letter_design?: string;
  letter_background_image?: string | null;
}

export interface UpdateBookLabelDesignRequestDto {
  book_label_design?: string;
  book_label_background_image?: string | null;
}

export interface UpdateIdCardBackRequestDto {
  issue_date?: string | null;
  expiry_date?: string | null;
  /** পিছনের পাতায় প্রতিষ্ঠান প্রধানের স্বাক্ষর (ছবি ও পদবি - ব্র্যান্ডিং সেটিং থেকে) দেখাবে কি না। */
  show_signature?: boolean;
  lost_return_text?: string | null;
  default_design_id?: number | null;
}

export interface UpdateDisplaySettingsRequestDto {
  ui_language?: unknown;
  ui_theme?: unknown;
}
