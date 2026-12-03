import { setupPlatformBrandIcons } from "@madrasha/shared-ui/src/pwa/platformBrand";
import {
  applyBrandFavicon,
  logoVersion,
  tenantIconBase,
} from "@madrasha/shared-ui/src/pwa/brandIcons";
import { setPwaManifest } from "@madrasha/shared-ui/src/pwa/pwa";
import type { AdminDomain } from "../store/adminDomainStore";
import { useBrandingStore } from "../store/brandingStore";

export const PLATFORM_APP_NAME = "EMS Admin";
const APP_DESCRIPTION =
  "মাদ্রাসা, স্কুল, কলেজ ও কিন্ডারগার্টেনের সম্পূর্ণ ডিজিটাল ম্যানেজমেন্ট সিস্টেম — Powered by Hikmah IT";

/**
 * Browser tab title, favicon, social meta and PWA manifest.
 *
 * - Platform admin host (institution === null): ALWAYS the platform's own
 *   name + the Super Admin's logo - before AND after login. Logging in to a
 *   madrasa never swaps the tab/app branding on our domain.
 * - An institution's own admin domain: that institution's name + logo, kept
 *   in sync with its Branding Settings.
 */
export function setupBrandIcons(institution: AdminDomain | null) {
  if (!institution) {
    document.title = PLATFORM_APP_NAME;
    setupPlatformBrandIcons({
      // Desktop uses name; mobile launchers may use short_name.
      name: PLATFORM_APP_NAME,
      shortName: PLATFORM_APP_NAME,
      description: APP_DESCRIPTION,
    });
    return;
  }

  const render = (slug: string, name: string, logo: string | null) => {
    document.title = name;
    const icons = logo ? { base: tenantIconBase(slug), version: logoVersion(logo) } : null;
    applyBrandFavicon(icons);
    document
      .querySelectorAll<HTMLMetaElement>(
        'meta[property="og:site_name"], meta[property="og:title"], meta[property="og:description"], meta[property="og:image"], meta[property="og:image:alt"], meta[name="twitter:title"], meta[name="twitter:description"], meta[name="twitter:image"], meta[name="twitter:image:alt"], meta[name="description"], meta[name="apple-mobile-web-app-title"]',
      )
      .forEach((meta) => {
        const key = meta.getAttribute("property") || meta.name;
        meta.content = key.endsWith("image") ? logo || "" : name;
      });
    setPwaManifest({
      name,
      shortName: name,
      description: name,
      startUrl: "/",
      scope: "/",
      icons,
      // Desktop installed app windows use the browser's native Back/Reload
      // controls. Phones keep the standalone shell and its in-app controls.
      display: window.matchMedia?.("(hover: hover) and (pointer: fine)").matches
        ? "minimal-ui"
        : "standalone",
    });
  };

  render(institution.slug, institution.name, institution.logo);
  // Keep the browser/PWA branding current after Branding Settings are saved.
  useBrandingStore.subscribe((state) => {
    if (state.branding)
      render(
        institution.slug,
        state.branding.name || institution.name,
        state.branding.report_logo || null,
      );
  });
}
