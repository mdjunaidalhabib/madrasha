import { disablePwaInstall, setPwaManifest } from "@madrasha/shared-ui/src/pwa/pwa";
import {
  applyBrandFavicon,
  logoVersion,
  platformIconBase,
  tenantIconBase,
  type BrandIconSource,
} from "@madrasha/shared-ui/src/pwa/brandIcons";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { resolveDomainToSlug } from "../services/domainResolve";
import { getPublicBrand } from "../services/publicWebsiteApi";
import { isPlatformRootHost } from "./platformHost";
import { getText } from "@madrasha/shared-ui/src/i18n";
import { appText } from "../app/app.text";
import { guardianPwaText } from "../features/guardian/guardianPwa.text";
import { teacherPwaText } from "../features/teacher-portal/teacherPwa.text";

// First path segments that are never an institution slug. EMS marketing
// pages (/demo, /pricing) belong here, or they would be treated as an
// unknown institution and lose the platform favicon.
const RESERVED = new Set(["", "m", "demo", "pricing", "admin", "api", "assets", "login", "super-admin", "guardian", "teacher", "donor", "admission", "contact", "results"]);
const platformTitle = document.title;

/** Both public URL aliases identify the same installed institution app. */
export function getTenantStartUrl(pathname = window.location.pathname) {
  if (!isPlatformRootHost()) return "/";
  const [first = "", second = ""] = pathname.split("/").filter(Boolean);
  const slug = first === "m" ? second : first;
  // /demo redirects to marketing, but /demo/guardian/* (and /demo/teacher/*) is a tenant portal.
  if (first === "demo" && (second === "guardian" || second === "teacher")) return "/demo/";
  return RESERVED.has(slug) ? "/" : `/${slug}/`;
}

let activeSlug: string | null = null;
let routeVersion = 0;
let lastPathname = "";
let brandRequest = 0;
/** Which portal app (own install identity) the current route belongs to. */
let portalMode: "guardian" | "teacher" | null = null;
let activeBrand: { name?: string | null; slug?: string | null; logo?: string | null } | null = null;
// Last verified platform favicon: moving between EMS pages keeps it on screen
// instead of blanking it until /platform-brand answers again.
let platformIcon: BrandIconSource | null | undefined;

/** Apply only the brand belonging to the current route; ignore late responses. */
export function setTenantBrand({ name, slug, logo }: { name?: string | null; slug?: string | null; logo?: string | null }) {
  if (!slug || slug !== activeSlug) return;
  activeBrand = { name, slug, logo };
  const appName =
    portalMode === "guardian" && name
      ? `${name} — ${getText(guardianPwaText).title}`
      : portalMode === "teacher" && name
        ? `${name} ${getText(teacherPwaText).title}`
        : name;
  document.title = appName?.trim() || getText(appText).appName;
  const icons = logo ? { base: tenantIconBase(slug), version: logoVersion(logo) } : null;
  applyBrandFavicon(icons);
  if (!name || !icons) {
    disablePwaInstall();
    return;
  }

  const startUrl = isPlatformRootHost() ? `/${encodeURIComponent(slug)}/` : "/";
  const portalBase = portalMode ? `${startUrl}${portalMode}/` : startUrl;
  setPwaManifest({
    name: appName || name,
    shortName: appName || name,
    // Guardian, teacher and public apps have separate, stable installation identities.
    id: portalMode ? `/${encodeURIComponent(slug)}/${portalMode}` : `/${encodeURIComponent(slug)}`,
    startUrl: portalMode ? `${portalBase}dashboard` : startUrl,
    // The trailing slash keeps similarly named institutions outside this app.
    scope: portalBase,
    description:
      portalMode === "guardian"
        ? getText(guardianPwaText).description
        : portalMode === "teacher"
          ? getText(teacherPwaText).description
          : getText(appText).pwaDescription(name),
    icons,
  });
}

async function applyPlatformIcons(version: number) {
  applyBrandFavicon(platformIcon ?? null);
  try {
    const response = await fetch(`${API_BASE_URL}/platform-brand`, { cache: "no-store" });
    if (!response.ok) return;
    const body = await response.json();
    // A late platform response must never overwrite an institution's own icon.
    if (version !== routeVersion) return;
    const logoVersion = body?.data?.version;
    platformIcon = typeof logoVersion === "string" && logoVersion
      ? { base: platformIconBase(), version: logoVersion }
      : null;
    applyBrandFavicon(platformIcon);
  } catch {
    // Leave the icon blank until the platform's saved logo can be verified.
  }
  // Marketing pages use the saved platform favicon without enabling PWA install.
}

/** Runs before React and on navigation, including direct guardian portal visits. */
export async function setupTenantManifest(pathname = window.location.pathname) {
  if (pathname === lastPathname) return;
  lastPathname = pathname;
  const version = ++routeVersion;
  const platform = isPlatformRootHost();
  const segments = pathname.split("/").filter(Boolean);
  const portalSegment = platform ? segments[1] : segments[0];
  portalMode = portalSegment === "guardian" || portalSegment === "teacher" ? portalSegment : null;
  const startUrl = getTenantStartUrl(pathname);

  if (platform && startUrl === "/") {
    brandRequest++;
    activeSlug = null;
    activeBrand = null;
    document.title = platformTitle;
    disablePwaInstall();
    await applyPlatformIcons(version);
    return;
  }

  // Custom hosts cannot install anything until domain resolution succeeds.
  if (!platform && activeSlug === null) {
    document.title = getText(appText).appName;
    disablePwaInstall();
    applyBrandFavicon(null);
  }
  const slug = platform ? decodeURIComponent(startUrl.split("/")[1]) : await resolveDomainToSlug();
  if (version !== routeVersion) return;
  if (slug === activeSlug) {
    if (activeBrand) setTenantBrand(activeBrand);
    return;
  }
  activeSlug = slug;
  activeBrand = null;
  document.title = getText(appText).appName;
  const request = ++brandRequest;
  disablePwaInstall();
  applyBrandFavicon(null);
  if (!slug) return;

  try {
    const madrasa = await getPublicBrand(slug);
    if (activeSlug !== slug || request !== brandRequest) return;
    if (madrasa?.slug === slug) {
      setTenantBrand({ name: madrasa.name, slug, logo: madrasa.logo_url });
    }
  } catch {
    // Failed, unavailable or unknown institutions must not offer a generic app.
  }
}
