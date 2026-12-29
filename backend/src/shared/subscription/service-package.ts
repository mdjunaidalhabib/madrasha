import { prisma } from "../database/prisma";
import { t } from "../i18n";

/**
 * Purchased service package of an institution (Madrasa.servicePackage).
 *  - FULL: the whole software (default for every existing institution).
 *  - WEBSITE_ONLY: only the public website. Active modules are forced to
 *    WEBSITE_ONLY_MODULES, no academic data is seeded and every authenticated
 *    tenant API call outside WEBSITE_ONLY_ALLOWED_PREFIXES is refused (403).
 * Upgrading = switching to FULL and enabling modules; no data migration.
 */
export const SERVICE_PACKAGES = ["FULL", "WEBSITE_ONLY"] as const;
export type ServicePackage = (typeof SERVICE_PACKAGES)[number];
export const DEFAULT_SERVICE_PACKAGE: ServicePackage = "FULL";

/** The only modules a WEBSITE_ONLY institution can have active. */
export const WEBSITE_ONLY_MODULES = ["dashboard", "settings", "website"] as const;

export const isServicePackage = (value: unknown): value is ServicePackage =>
  typeof value === "string" && (SERVICE_PACKAGES as readonly string[]).includes(value);

export const normalizeServicePackage = (value: unknown): ServicePackage =>
  isServicePackage(value) ? value : DEFAULT_SERVICE_PACKAGE;

export const isWebsiteOnly = (value: unknown) => value === "WEBSITE_ONLY";

/** WEBSITE_ONLY never exposes a module outside the package, even if a stale
 * MadrasaModule row is still active. */
export const modulesForPackage = (keys: string[], servicePackage: unknown) =>
  isWebsiteOnly(servicePackage) ? keys.filter((key) => (WEBSITE_ONLY_MODULES as readonly string[]).includes(key)) : keys;

/**
 * API path prefixes (relative to /api) a WEBSITE_ONLY tenant user may call.
 * A prefix matches the exact path or the path followed by "/".
 */
export const WEBSITE_ONLY_ALLOWED_PREFIXES = [
  "/auth", // login/refresh/logout, /auth/me, devices (/auth/sessions), unlock, password
  "/dashboard",
  "/sidebar", // sidebar tree, live events, menu labels (/sidebar/labels)
  "/website", // website builder (/website/admin/*) + public routes
  "/uploads", // image upload/delete for website + branding
  "/settings/branding",
  "/settings/display",
  "/settings/section-toggles",
  "/settings/plan",
  "/users",
  "/roles",
  "/permissions",
  "/activity",
  "/platform-brand",
  "/sms-limits",
] as const;

/** Read-only paths allowed for GET only (harmless empty lists the shell may still request). */
export const WEBSITE_ONLY_READONLY_PREFIXES = ["/sessions"] as const;

const matchesPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** `originalUrl` -> path relative to /api, without query string or trailing slash. */
export const toApiPath = (originalUrl: string) => {
  let path = (originalUrl || "").split("?")[0].split("#")[0];
  if (path === "/api" || path.startsWith("/api/")) path = path.slice(4) || "/";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
};

export const isWebsiteOnlyPathAllowed = (originalUrl: string, method = "GET") => {
  const path = toApiPath(originalUrl);
  if (WEBSITE_ONLY_ALLOWED_PREFIXES.some((prefix) => matchesPrefix(path, prefix))) return true;
  return method.toUpperCase() === "GET" && WEBSITE_ONLY_READONLY_PREFIXES.some((prefix) => matchesPrefix(path, prefix));
};

export const serviceNotInPackageMessage = () =>
  t({ bn: "এই সেবাটি আপনার প্যাকেজে নেই", en: "This service is not included in your package" });

export const SERVICE_NOT_IN_PACKAGE_CODE = "SERVICE_NOT_IN_PACKAGE";

// Same short-TTL cache idea as subscription-state.ts: runs on every
// authenticated tenant request; super admin create/update clears it at once.
const CACHE_TTL_MS = 30_000;
const cache = new Map<number, { value: ServicePackage; expiresAt: number }>();

export const invalidateServicePackageCache = (madrasaId?: number) => {
  if (madrasaId === undefined) cache.clear();
  else cache.delete(madrasaId);
};

export async function getServicePackage(madrasaId: number): Promise<ServicePackage> {
  const now = Date.now();
  const hit = cache.get(madrasaId);
  if (hit && hit.expiresAt > now) return hit.value;
  const row = await prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { servicePackage: true } });
  const value = normalizeServicePackage(row?.servicePackage);
  cache.set(madrasaId, { value, expiresAt: now + CACHE_TTL_MS });
  return value;
}
