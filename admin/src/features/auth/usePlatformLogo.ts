import { useEffect, useState } from "react";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { brandIconUrl, platformIconBase } from "@madrasha/shared-ui/src/pwa/brandIcons";

// Same cache key platformBrand.ts writes, so the login page paints the logo
// instantly on a returning device instead of waiting for /platform-brand.
const CACHE_KEY = "platform-brand-icon:v1";

const readCache = () => {
  try {
    return localStorage.getItem(CACHE_KEY) || null;
  } catch {
    return null;
  }
};

/** The platform (EMS) logo the Super Admin set - never a madrasa's logo.
 * null while unknown or when no logo is set. */
export function usePlatformLogo(): string | null {
  const [version, setVersion] = useState<string | null>(readCache);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/platform-brand`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!active || !body) return;
        const next = typeof body?.data?.version === "string" && body.data.version ? body.data.version : null;
        setVersion(next);
      })
      .catch(() => {
        /* keep the cached logo */
      });
    return () => {
      active = false;
    };
  }, []);

  return version ? brandIconUrl({ base: platformIconBase(), version }, "icon-512.png") : null;
}
