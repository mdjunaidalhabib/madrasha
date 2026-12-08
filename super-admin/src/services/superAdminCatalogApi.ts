import api, { cachedGet } from "./adminApi";
import type { InstitutionType } from "@madrasha/shared-ui/src/i18n";

// Global (platform-wide, not per-tenant) academic catalog — Division/Class/
// Book — plus the Default Fee Structure templates copied into a new
// madrasa's own fee structures at creation time. See backend
// meta.*.ts / default-fee-structure.*.ts (mounted under /super).

export interface CatalogDivisionDto {
  id: number;
  key_name: string | null;
  name: string | null;
  label: string | null;
  /** Which institution type's catalogue this division belongs to. */
  institution_type: InstitutionType;
}

export interface CatalogClassDto {
  id: number;
  name: string | null;
  label: string | null;
  division_id: number | null;
  is_active: boolean;
}

export interface CatalogBookDto {
  id: number;
  name: string | null;
  label: string | null;
  class_id: number | null;
}

export type DefaultFeeFrequency = "ONE_TIME" | "MONTHLY" | "YEARLY";

export interface DefaultFeeStructureDto {
  id: number;
  class_id: number | null;
  class_label: string | null;
  division_label: string | null;
  class_name: string | null;
  name: string;
  amount: string | number;
  frequency: DefaultFeeFrequency;
  is_active: boolean;
}

/* ================= DIVISIONS ================= */

export const catalogDivisionApi = {
  list: () => cachedGet<{ data: CatalogDivisionDto[] }>("/super/divisions"),
  create: (payload: { name_bn: string; institution_type?: InstitutionType }) => api.post("/super/divisions", payload),
  update: (id: number, payload: { name_bn: string; institution_type?: InstitutionType }) =>
    api.put(`/super/divisions/${id}`, payload),
  remove: (id: number) => api.delete(`/super/divisions/${id}`),
  reorder: (divisionIds: number[]) => api.put("/super/divisions/reorder", { division_ids: divisionIds }),
};

/* ================= CLASSES ================= */

export const catalogClassApi = {
  list: (divisionId?: number, includeInactive = true) =>
    cachedGet<{ data: CatalogClassDto[] }>("/super/classes", {
      params: { division_id: divisionId, include_inactive: includeInactive ? "true" : undefined },
    }),
  create: (payload: { division_id: number; name_bn: string }) => api.post("/super/classes", payload),
  update: (id: number, payload: { name_bn: string }) => api.put(`/super/classes/${id}`, payload),
  toggleActive: (id: number, isActive: boolean) =>
    api.patch(`/super/classes/${id}/toggle`, { is_active: isActive }),
  remove: (id: number) => api.delete(`/super/classes/${id}`),
  reorder: (divisionId: number, classIds: number[]) =>
    api.put("/super/classes/reorder", { division_id: divisionId, class_ids: classIds }),
};

/* ================= BOOKS ================= */

export const catalogBookApi = {
  list: (classId?: number) => cachedGet<{ data: CatalogBookDto[] }>("/super/books", { params: { class_id: classId } }),
  create: (payload: { class_id: number; name_bn: string }) => api.post("/super/books", payload),
  update: (id: number, payload: { name_bn: string }) => api.put(`/super/books/${id}`, payload),
  remove: (id: number) => api.delete(`/super/books/${id}`),
  reorder: (classId: number, bookIds: number[]) => api.put("/super/books/reorder", { class_id: classId, book_ids: bookIds }),
};

/* ================= DEFAULT FEE STRUCTURE TEMPLATES ================= */

export const defaultFeeStructureApi = {
  list: (classId?: number) =>
    cachedGet<{ data: DefaultFeeStructureDto[] }>("/super/default-fee-structures", {
      params: { class_id: classId },
    }),
  create: (payload: { class_id?: number | null; name: string; amount: number; frequency: DefaultFeeFrequency }) =>
    api.post("/super/default-fee-structures", payload),
  update: (
    id: number,
    payload: Partial<{ class_id: number | null; name: string; amount: number; frequency: DefaultFeeFrequency; is_active: boolean }>,
  ) => api.put(`/super/default-fee-structures/${id}`, payload),
  remove: (id: number) => api.delete(`/super/default-fee-structures/${id}`),
};

/* ================= IMPORTANT LINKS (Dashboard "গুরুত্বপূর্ণ লিংক") ================= */

export interface ImportantLinkDto {
  id: number;
  label: string;
  sub_label: string | null;
  url: string;
  is_active: boolean;
}

export const importantLinkApi = {
  list: () => cachedGet<{ data: ImportantLinkDto[] }>("/super/important-links"),
  create: (payload: { label: string; sub_label?: string | null; url: string }) =>
    api.post("/super/important-links", payload),
  update: (id: number, payload: Partial<{ label: string; sub_label: string | null; url: string; is_active: boolean }>) =>
    api.put(`/super/important-links/${id}`, payload),
  remove: (id: number) => api.delete(`/super/important-links/${id}`),
  reorder: (linkIds: number[]) => api.put("/super/important-links/reorder", { link_ids: linkIds }),
};

/* ================= TUTORIAL VIDEOS (admin panel "টিউটোরিয়াল ভিডিও", YouTube) ================= */

export interface TutorialVideoDto {
  id: number;
  youtube_id: string;
  title: string;
  title_en: string | null;
  description: string | null;
  description_en: string | null;
  module: string;
  page_keys: string[];
  institution_types: InstitutionType[];
  duration_sec: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TutorialVideoPayload {
  youtube_url: string;
  title: string;
  title_en: string | null;
  description: string | null;
  description_en: string | null;
  module: string;
  page_keys: string[];
  institution_types: InstitutionType[];
  duration_sec: number | null;
  is_active: boolean;
}

export interface TutorialVideoLookupDto {
  youtube_id: string;
  title: string | null;
  channel: string | null;
  duration_sec: number | null;
}

export const tutorialVideoApi = {
  list: () => cachedGet<{ data: TutorialVideoDto[] }>("/super/tutorial-videos"),
  create: (payload: TutorialVideoPayload) => api.post("/super/tutorial-videos", payload),
  update: (id: number, payload: Partial<TutorialVideoPayload>) => api.put(`/super/tutorial-videos/${id}`, payload),
  remove: (id: number) => api.delete(`/super/tutorial-videos/${id}`),
  reorder: (videoIds: number[]) => api.put("/super/tutorial-videos/reorder", { video_ids: videoIds }),
  lookup: (url: string) => api.post<{ data: TutorialVideoLookupDto }>("/super/tutorial-videos/lookup", { url }),
};

/* ================= VENDOR PROMO SERVICES (Hikmah IT card/page "সেবাসমূহ") ================= */

export interface VendorServiceDto {
  id: number;
  label: string;
  desc: string | null;
  icon_key: string;
  is_current: boolean;
  is_active: boolean;
}

export const vendorServiceApi = {
  list: () => cachedGet<{ data: VendorServiceDto[] }>("/super/vendor-promo/services"),
  create: (payload: { label: string; desc?: string | null; icon_key?: string; is_current?: boolean }) =>
    api.post("/super/vendor-promo/services", payload),
  update: (
    id: number,
    payload: Partial<{ label: string; desc: string | null; icon_key: string; is_current: boolean; is_active: boolean }>,
  ) => api.put(`/super/vendor-promo/services/${id}`, payload),
  remove: (id: number) => api.delete(`/super/vendor-promo/services/${id}`),
  reorder: (serviceIds: number[]) =>
    api.put("/super/vendor-promo/services/reorder", { service_ids: serviceIds }),
};
