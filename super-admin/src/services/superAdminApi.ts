import type { PlanDisplayFields } from "./subscriptionApi";
import type { SmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import api, { cachedGet } from "./adminApi";
import type { InstitutionType, Lang } from "@madrasha/shared-ui/src/i18n";
import type { ActivityLogParams, ActivityRow } from "@madrasha/shared-ui/src/activity/ActivityLogView";

/** What the institution bought: the whole management software (+ website) or only the public website. */
export type ServicePackage = "FULL" | "WEBSITE_ONLY";
export const SERVICE_PACKAGES: ServicePackage[] = ["FULL", "WEBSITE_ONLY"];

/** Missing / unknown values (older API responses) mean FULL. */
export function normalizeServicePackage(value: unknown): ServicePackage {
  return value === "WEBSITE_ONLY" ? "WEBSITE_ONLY" : "FULL";
}

export type MadrasaListItem = {
  id: number;
  name: string;
  slug: string;
  is_active: number;
  website_status?: string;
  plan_id?: number | null;
  plan_name?: string | null;
  student_limit?: number;
  user_limit?: number;
  address?: string | null;
  phone?: string | null;
  institution_type?: InstitutionType;
  /** Effective (resolved) default language - never null in list rows. */
  default_language?: Lang;
  service_package?: ServicePackage;
};

/* =========================
   MADRASAS
========================= */

export async function listMadrasas(params?: {
  q?: string;
  page?: number;
  limit?: number;
  institution_type?: InstitutionType;
  service_package?: ServicePackage;
}) {
  const res = await cachedGet("/super/madrasas", { params });
  return res.data;
}

export type MadrasaNavItem = {
  id: number;
  madrasa_no: string | number | null;
  name: string;
  slug: string;
  phone: string | null;
  is_active: number;
};

/** Every institution (names only), in the order of the list page. */
export async function listMadrasaNav(): Promise<MadrasaNavItem[]> {
  const res = await cachedGet<{ data: MadrasaNavItem[] }>("/super/madrasas/nav");
  return res.data.data;
}

export async function getMadrasa(id: number) {
  const res = await cachedGet(`/super/madrasas/${id}`);
  return res.data;
}

export async function getMadrasaAdminOverview(id: number) {
  const res = await cachedGet(`/super/madrasas/${id}/admin-overview`);
  return res.data?.data;
}

/** The institution's own activity log, exactly as its admin panel shows it. */
export async function getMadrasaActivity(id: number, params: ActivityLogParams, signal: AbortSignal) {
  const res = await cachedGet<{ rows?: ActivityRow[]; total?: number }>(`/super/madrasas/${id}/activity`, { params, signal });
  return res.data;
}

/* =========================
   PLANS
========================= */

export async function listPlans() {
  const res = await cachedGet("/super/plans", {
    params: { active: "1" },
  });
  return res.data;
}

export async function listPlansAdmin(params?: { q?: string; active?: "all" | "1" | "0"; service_package?: ServicePackage }) {
  const res = await cachedGet("/super/plans", { params });
  return res.data;
}

export async function listTrashPlans() {
  const res = await cachedGet("/super/plans/trash");
  return res.data;
}

/** Per-বিভাগ student registration-number block size for each class. */
export type PlanRegBlockSizePayload = { division_id: number; block_size: number };

export async function createPlan(payload: Partial<PlanDisplayFields> & {
  name: string;
  student_limit: number;
  user_limit: number;
  duration_days: number;
  price: number;
  is_active?: 0 | 1;
  service_package?: ServicePackage;
  group_id?: number | null;
  reg_block_sizes?: PlanRegBlockSizePayload[];
}) {
  const res = await api.post("/super/plans", payload);
  return res.data;
}

export async function updatePlan(
  planId: number,
  payload: Partial<PlanDisplayFields> & {
    name: string;
    student_limit: number;
    user_limit: number;
    duration_days: number;
    price: number;
    is_active?: 0 | 1;
    service_package?: ServicePackage;
    group_id?: number | null;
    reg_block_sizes?: PlanRegBlockSizePayload[];
  },
) {
  const res = await api.put(`/super/plans/${planId}`, payload);
  return res.data;
}

export async function togglePlan(planId: number) {
  const res = await api.patch(`/super/plans/${planId}/toggle`);
  return res.data;
}

export async function deletePlan(planId: number) {
  const res = await api.delete(`/super/plans/${planId}`);
  return res.data;
}

export async function restorePlan(planId: number) {
  const res = await api.post(`/super/plans/${planId}/restore`);
  return res.data;
}

export async function permanentDeletePlan(planId: number) {
  const res = await api.delete(`/super/plans/${planId}/permanent`);
  return res.data;
}

/* =========================
   PLAN GROUPS (display bundles: Starter … Max)
========================= */

export type PlanGroup = {
  id: number;
  name: string;
  nameBn: string | null;
  tagline: string | null;
  taglineBn: string | null;
  accentColor: string | null;
  sortOrder: number;
  servicePackage: ServicePackage;
  /** Non-trashed plans in the group. */
  planCount?: number;
};

export type PlanGroupPayload = {
  name: string;
  nameBn?: string | null;
  tagline?: string | null;
  taglineBn?: string | null;
  accentColor?: string | null;
  sortOrder?: number;
  servicePackage?: ServicePackage;
};

export async function listPlanGroups(): Promise<PlanGroup[]> {
  const res = await cachedGet("/super/plan-groups");
  return (res.data?.data || []) as PlanGroup[];
}

export async function createPlanGroup(payload: PlanGroupPayload) {
  const res = await api.post("/super/plan-groups", payload);
  return res.data;
}

export async function updatePlanGroup(id: number, payload: PlanGroupPayload) {
  const res = await api.put(`/super/plan-groups/${id}`, payload);
  return res.data;
}

/** Its plans stay, only ungrouped. */
export async function deletePlanGroup(id: number) {
  const res = await api.delete(`/super/plan-groups/${id}`);
  return res.data;
}

/* =========================
   ASSIGN PLAN
========================= */

export async function assignPlan(madrasaId: number, planId: number) {
  const res = await api.post(`/super/madrasas/${madrasaId}/assign-plan`, {
    plan_id: planId,
  });
  return res.data;
}

/* =========================
   ACTIVATE / SUSPEND
========================= */

export async function activateMadrasa(id: number) {
  const res = await api.post(`/super/madrasas/${id}/activate`);
  return res.data;
}

export type SuspensionReason = "PAYMENT_DUE" | "OWNER_REQUEST" | "POLICY_VIOLATION" | "OTHER";
export const SUSPENSION_REASONS: SuspensionReason[] = ["PAYMENT_DUE", "OWNER_REQUEST", "POLICY_VIOLATION", "OTHER"];

/** reason + optional note (shown only to the institution's account owner). */
export async function suspendMadrasa(id: number, input: { reason: SuspensionReason; note?: string }) {
  const res = await api.post(`/super/madrasas/${id}/suspend`, input);
  return res.data;
}

/** Temporary student-limit exemption: admissions allowed past the limit for
 * `days` days; 0 removes it (limit enforced again). */
export async function setStudentLimitExemption(id: number, days: number) {
  const res = await api.post(`/super/madrasas/${id}/student-limit-exemption`, { days });
  return res.data as { message: string; data: { exempt_until: string | null } };
}

/* =========================
   CREATE MADRASA
========================= */

export async function createMadrasa(payload: any) {
  const res = await api.post(`/super/madrasas`, payload);
  return res.data;
}

export async function updateMadrasa(id: number, payload: any) {
  const res = await api.put(`/super/madrasas/${id}`, payload);
  return res.data;
}


/* =========================
   PLATFORM SETTINGS (Super Admin's own account-level config,
   not tied to any one madrasa - e.g. the Cloudflare R2 bucket every
   upload goes to)
========================= */

/** Read-only: R2 is configured through the server's R2_* env vars. */
export type PlatformStorageConfig =
  | { configured: false; missing: string[] }
  | {
      configured: true;
      provider: "cloudflare-r2";
      bucket: string;
      public_url: string;
    };

export async function getPlatformStorageConfig() {
  const res = await cachedGet("/super/platform-settings/storage");
  return res.data.data as PlatformStorageConfig;
}

export async function testPlatformStorageConnection() {
  const res = await api.post("/super/platform-settings/storage/test");
  return res.data.data as { ok: boolean; message?: string };
}

/* =========================
   PLATFORM SMS GATEWAY (Super Admin controlled - shared by every madrasa)
========================= */

export type PlatformSmsConfig = {
  configured: boolean;
  provider?: string | null;
  api_url?: string | null;
  sender_id?: string | null;
  http_method?: string | null;
  param_api_key?: string | null;
  param_sender_id?: string | null;
  param_number?: string | null;
  param_message?: string | null;
  balance_url?: string | null;
  balance_http_method?: string | null;
  balance_param_api_key?: string | null;
  balance_response_path?: string | null;
};

export async function getPlatformSmsConfig() {
  const res = await cachedGet("/super/platform-settings/sms");
  return res.data.data as PlatformSmsConfig;
}

export async function savePlatformSmsConfig(payload: {
  provider?: string;
  api_url: string;
  /** Leave out to keep the saved key. */
  api_key?: string;
  sender_id?: string;
  http_method?: string;
  param_api_key?: string;
  param_sender_id?: string;
  param_number?: string;
  param_message?: string;
  balance_url?: string;
  balance_http_method?: string;
  balance_param_api_key?: string;
  balance_response_path?: string;
}) {
  const res = await api.put("/super/platform-settings/sms", payload);
  return res.data;
}

/** Characters per SMS, for every institution's charge and counters. */
export async function getPlatformSmsLimits() {
  const res = await api.get("/super/platform-settings/sms/limits");
  return res.data.data as { limits: SmsLimits; defaults: SmsLimits };
}

export async function savePlatformSmsLimits(limits: SmsLimits) {
  const res = await api.put("/super/platform-settings/sms/limits", limits);
  return res.data.data as SmsLimits;
}

export async function checkPlatformSmsBalance() {
  const res = await api.get("/super/platform-settings/sms/balance");
  return res.data.data as {
    success: boolean;
    balance?: number | string;
    raw?: string;
    errorMessage?: string;
  };
}

/* =========================
   ADMIN PANEL LOGO (Super Admin controlled)
   Becomes the main admin panel's favicon + PWA app icon. Independent of any
   madrasa's Branding Settings logo.
========================= */

export type PlatformAdminLogo =
  | { configured: false }
  | { configured: true; logo: string; version: string; updated_at: string };

export async function getPlatformAdminLogo() {
  // Plain api.get (not cachedGet): the preview must always show what is stored.
  const res = await api.get("/super/platform-settings/logo");
  return res.data.data as PlatformAdminLogo;
}

/** `image` is a base64 data URI (data:image/...;base64,...). */
export async function savePlatformAdminLogo(image: string) {
  const res = await api.put("/super/platform-settings/logo", { image });
  return res.data.data as PlatformAdminLogo;
}

export type PlatformLogoIconPreview = { file: string; size: number; kind: string; src: string };

/** Every icon the (not yet saved) logo would generate - nothing is stored. */
export async function previewPlatformAdminLogo(image: string) {
  const res = await api.post("/super/platform-settings/logo/preview", { image });
  return (res.data?.data?.icons ?? []) as PlatformLogoIconPreview[];
}

export async function deletePlatformAdminLogo() {
  const res = await api.delete("/super/platform-settings/logo");
  return res.data;
}

/* =========================
   PLATFORM EMAIL / SMTP (Super Admin controlled - shared by every madrasa)
========================= */

export type PlatformEmailConfig = {
  configured: boolean;
  host?: string | null;
  port?: number | null;
  secure?: boolean | null;
  user?: string | null;
  from_name?: string | null;
  from_email?: string | null;
};

export async function getPlatformEmailConfig() {
  const res = await cachedGet("/super/platform-settings/email");
  return res.data.data as PlatformEmailConfig;
}

export async function savePlatformEmailConfig(payload: {
  host: string;
  port?: number;
  secure?: boolean;
  user: string;
  pass: string;
  from_name?: string;
  from_email: string;
}) {
  const res = await api.put("/super/platform-settings/email", payload);
  return res.data;
}

export async function deletePlatformEmailConfig() {
  const res = await api.delete("/super/platform-settings/email");
  return res.data;
}

export async function checkPlatformEmailConnection() {
  const res = await api.get("/super/platform-settings/email/test");
  return res.data.data as { success: boolean; errorMessage?: string };
}

/* =========================
   VENDOR PROMO CARD (Dashboard sidebar - Hikmah IT services + founder)
========================= */

export type VendorPromoConfig = {
  is_enabled: boolean;
  company_name: string;
  tagline: string;
  teaser_text: string;
  hero_title: string;
  hero_text: string;
  founder_name: string;
  founder_title: string;
  founder_location: string;
  founder_bio: string;
  founder_skills: string;
  founder_photo_url: string;
  founder_facebook_url: string;
  phone_display: string;
  phone_intl: string;
  email: string;
  website: string;
  portfolio_url: string;
  address: string;
};

export async function getVendorPromoConfig() {
  const res = await cachedGet("/super/vendor-promo");
  return res.data.data as VendorPromoConfig;
}

export async function saveVendorPromoConfig(payload: Partial<VendorPromoConfig>) {
  const res = await api.put("/super/vendor-promo", payload);
  return res.data;
}

/* =========================
   TRASH MADRASAS
========================= */

export async function trashMadrasa(id: number) {
  const res = await api.delete(`/super/madrasas/${id}`);
  return res.data;
}

export async function listTrashMadrasas() {
  const res = await cachedGet(`/super/madrasas/trash`);
  return res.data;
}

export async function restoreMadrasa(id: number) {
  const res = await api.post(`/super/madrasas/${id}/restore`);
  return res.data;
}

export async function permanentDeleteMadrasa(id: number) {
  const res = await api.delete(`/super/madrasas/${id}/permanent`);
  return res.data;
}

/* =========================
   MADRASA DATA CLEAN (password-verified, double-confirmed wipe)
========================= */

export type MadrasaCleanStats = {
  students: number;
  invoices: number;
  exams: number;
  attendanceRecords: number;
  users: number;
  staff: number;
  teachers: number;
};

export const MADRASA_CLEAN_SECTIONS = [
  "students", "fees", "accounts", "exams", "attendance", "personnel", "library", "routines", "structure", "logs",
] as const;
export type MadrasaCleanSection = typeof MADRASA_CLEAN_SECTIONS[number];
export type MadrasaCleanPayload = {
  mode: "operational" | "full";
  confirm_name: string;
  password: string;
  sections?: MadrasaCleanSection[];
};

export function resolveCleanSections(sections: readonly MadrasaCleanSection[]): MadrasaCleanSection[] {
  const selected = new Set(sections);
  return MADRASA_CLEAN_SECTIONS.filter((section) => selected.has(section));
}

export async function getMadrasaCleanStats(id: number) {
  const res = await api.get(`/super/madrasas/${id}/clean-stats`);
  return res.data.data as MadrasaCleanStats;
}

export async function cleanMadrasaData(
  id: number,
  payload: MadrasaCleanPayload,
) {
  const res = await api.post(`/super/madrasas/${id}/clean`, payload);
  return res.data;
}

/* =========================
   MADRASA USERS (Super Admin setup)
========================= */

export type MadrasaUserItem = {
  id: number;
  name: string;
  email: string;
  is_active: number;
  role_id: number;
  role_key: string | null;
  role_name: string | null;
  created_at?: string;
};

export type MadrasaRoleItem = {
  id: number;
  key: string | null;
  name: string | null;
};

export async function listMadrasaRoles(madrasaId: number) {
  const res = await cachedGet(`/super/madrasas/${madrasaId}/roles`);
  return res.data;
}

export async function listMadrasaUsers(madrasaId: number) {
  const res = await cachedGet(`/super/madrasas/${madrasaId}/users`);
  return res.data;
}

export async function createMadrasaUser(
  madrasaId: number,
  payload: { name: string; email: string; password: string; role_id: number },
) {
  const res = await api.post(`/super/madrasas/${madrasaId}/users`, payload);
  return res.data;
}

export async function deleteMadrasaUser(madrasaId: number, userId: number) {
  const res = await api.delete(`/super/madrasas/${madrasaId}/users/${userId}`);
  return res.data;
}

export async function updateMadrasaUserCredentials(
  madrasaId: number,
  userId: number,
  payload: { name?: string; email?: string; password?: string },
) {
  const res = await api.patch(`/super/madrasas/${madrasaId}/users/${userId}/credentials`, payload);
  return res.data;
}

export async function updateMadrasaUserRoleStatus(
  madrasaId: number,
  userId: number,
  payload: { role_id?: number; is_active?: boolean },
) {
  const res = await api.patch(`/super/madrasas/${madrasaId}/users/${userId}/role-status`, payload);
  return res.data;
}

/* ================= MADRASA ROLES & PERMISSIONS (full control) ================= */

export type PermissionCatalogItem = {
  id: number;
  keyName: string | null;
  name: string | null;
};

export type MadrasaRolePermissionItem = {
  id: number;
  key_name: string | null;
  name_bn: string | null;
  is_protected: boolean;
  user_count: number;
  permission_keys: string[];
};

export async function listMadrasaPermissionCatalog(madrasaId: number) {
  const res = await cachedGet(`/super/madrasas/${madrasaId}/permission-catalog`);
  return res.data;
}

export async function listMadrasaRolePermissions(madrasaId: number) {
  const res = await api.get(`/super/madrasas/${madrasaId}/role-permissions`);
  return res.data;
}

export async function createMadrasaRole(
  madrasaId: number,
  payload: { name_bn: string; permission_keys?: string[] },
) {
  const res = await api.post(`/super/madrasas/${madrasaId}/role-permissions`, payload);
  return res.data;
}

export async function updateMadrasaRole(
  madrasaId: number,
  roleId: number,
  payload: { name_bn?: string; permission_keys?: string[] },
) {
  const res = await api.put(`/super/madrasas/${madrasaId}/role-permissions/${roleId}`, payload);
  return res.data;
}

export async function deleteMadrasaRole(madrasaId: number, roleId: number) {
  const res = await api.delete(`/super/madrasas/${madrasaId}/role-permissions/${roleId}`);
  return res.data;
}

/* ================= SUPER ADMIN ACCOUNTS ================= */

export type SuperAdminAccountItem = {
  id: number;
  name: string;
  email: string;
  is_active: number;
  created_at: string;
};

export async function listSuperAdmins() {
  const res = await api.get(`/super/admins`);
  return res.data;
}

export async function createSuperAdmin(payload: { name: string; email: string; password: string }) {
  const res = await api.post(`/super/admins`, payload);
  return res.data;
}

export async function deactivateSuperAdmin(id: number) {
  const res = await api.patch(`/super/admins/${id}/deactivate`);
  return res.data;
}

export async function reactivateSuperAdmin(id: number) {
  const res = await api.patch(`/super/admins/${id}/reactivate`);
  return res.data;
}
