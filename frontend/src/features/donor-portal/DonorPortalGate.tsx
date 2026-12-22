import { useCallback, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import ServiceUnavailableNotice from "../website/ServiceUnavailableNotice";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { donorPortalApi } from "./donorPortalApi";
import { useDonorSessionStore } from "./donorPortalSession";
import { donorPortalText } from "./donorPortal.text";

/**
 * Layout route around every /donor page: loads the public /config once per
 * institution and shows a friendly notice when the portal is switched off,
 * the module isn't part of the package (403 PORTAL_DISABLED) or the API
 * doesn't exist (404). Any later 403 PORTAL_DISABLED flips the same state.
 */
export default function DonorPortalGate() {
  useGuardianLightTheme();
  const slug = useTenantSlug();
  const t = useText(donorPortalText);
  const brand = useGuardianBrand(slug);
  const state = useDonorSessionStore((s) => s.configs[slug]);
  const setConfig = useDonorSessionStore((s) => s.setConfig);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    donorPortalApi
      .getConfig()
      .then((config) => setConfig(slug, config.enabled ? { status: "ready", config } : { status: "disabled" }))
      .catch((err) => {
        const status = err?.response?.status;
        if (status === 403 || status === 404 || status === 410) setConfig(slug, { status: "disabled" });
        else setFailed(true);
      });
  }, [setConfig, slug]);

  useEffect(() => {
    if (!state || state.status === "loading") load();
    // Only on first visit per slug; later disabled answers come from the interceptor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  if (failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
        <p className="text-base text-slate-700">{t.loadError}</p>
        <Button onClick={load}>{t.retry}</Button>
      </div>
    );
  }
  if (!state || state.status === "loading") return <PageLoader />;
  if (state.status === "disabled") {
    const homePath = slug && window.location.pathname.startsWith(`/${slug}/`) ? `/${slug}` : "/";
    return (
      <ServiceUnavailableNotice
        title={t.unavailableTitle}
        body={t.unavailableBody}
        icon="guardian"
        homePath={homePath}
        contactPath={homePath === "/" ? "/contact" : `${homePath}/contact`}
        brand={brand ?? null}
      />
    );
  }
  return <Outlet />;
}

