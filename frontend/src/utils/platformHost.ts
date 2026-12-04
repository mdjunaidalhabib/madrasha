import { embeddedTenantSlug, getResolvedDomainSlugSync } from "../services/domainResolve";

// The platform's own domain (where the landing/marketing page lives) - any
// other hostname this app is served from is treated as a tenant's connected
// custom domain. Dev/local hosts are always treated as the platform root so
// local development is unaffected by this env var being unset.
// The frontend server embeds its runtime PLATFORM_ROOT_HOST as a meta tag
// (frontend/server/index.mjs) - preferred over the build-time value so a
// missing build arg can be fixed with an env change alone.
function embeddedPlatformHost() {
  if (typeof document === "undefined") return "";
  return document.querySelector('meta[name="ems-platform-host"]')?.getAttribute("content")?.trim().toLowerCase() || "";
}
export const PLATFORM_ROOT_HOST = embeddedPlatformHost() || import.meta.env.VITE_PLATFORM_ROOT_HOST || "";

const DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isPlatformRootHost(hostname = window.location.hostname) {
  if (DEV_HOSTS.has(hostname)) return true;
  if (PLATFORM_ROOT_HOST && hostname === PLATFORM_ROOT_HOST) return true;
  // A host known to belong to an institution is never the platform, even
  // when the platform host is not configured.
  if (embeddedTenantSlug() || getResolvedDomainSlugSync()) return false;
  return !PLATFORM_ROOT_HOST;
}

/** True when we cannot tell from config whether this host is the platform:
 * no platform host configured and the server did not mark it as an
 * institution domain. Callers must ask the API before showing EMS pages. */
export function isPlatformHostUnknown(hostname = window.location.hostname) {
  return !DEV_HOSTS.has(hostname) && !PLATFORM_ROOT_HOST && !embeddedTenantSlug() && !getResolvedDomainSlugSync();
}
