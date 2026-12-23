// The public madrasa website, admission form, and guardian portal
// moved out of this app into the separate "frontend" app
// (its own domain) - see ARCHITECTURE.md. Links this app builds to those
// pages (dashboard's "view public website" card, the website builder's
// preview link) must point at that app's
// origin, not this app's own window.location.origin.
//
// Named VITE_PUBLIC_SITE_URL (not VITE_FRONTEND_*) on purpose - the backend
// has ADMIN_BASE_URL / INTERNAL_ADMIN_URL env vars that point at THIS
// app (admin) - kept distinct from "frontend" (the public site) on purpose.
const PUBLIC_SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined) || "";

// customDomain (when the madrasa has connected one) is preferred over the
// slug-path form - both still work (the slug-path URL auto-redirects to the
// custom domain, see frontend's useCustomDomainRedirect), this just saves
// that one extra hop for links built here.
export function getPublicSiteUrl(slug: string, customDomain?: string | null) {
  const domain = customDomain?.trim();
  if (domain) return `https://${domain}`;
  const tenantSlug = slug.trim();
  if (!tenantSlug) return undefined;
  // Explicit tenant namespace avoids platform routes such as /demo, which
  // redirects to the EMS landing page instead of displaying that tenant.
  return `${PUBLIC_SITE_URL.replace(/\/+$/, "")}/m/${encodeURIComponent(tenantSlug)}`;
}

// Portal logins live at "/<slug>/teacher/login" (or "/teacher/login" on the
// institution's own domain) - not under the "/m/<slug>" website namespace.
export function getTeacherPortalUrl(slug: string, customDomain?: string | null) {
  const domain = customDomain?.trim();
  if (domain) return `https://${domain}/teacher/login`;
  const tenantSlug = slug.trim();
  if (!tenantSlug) return undefined;
  return `${PUBLIC_SITE_URL.replace(/\/+$/, "")}/${encodeURIComponent(tenantSlug)}/teacher/login`;
}
