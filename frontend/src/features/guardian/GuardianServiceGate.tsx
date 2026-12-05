import { Outlet, useLocation } from "react-router-dom";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { brandKnowsFeatures, resolvePublicFeatures } from "../../services/publicWebsiteApi";
import { getTenantGuardianBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import ServiceUnavailableNotice from "../website/ServiceUnavailableNotice";
import { websiteText } from "../website/website.text";
import { useGuardianBrand } from "./useGuardianBrand";
import { useGuardianLightTheme } from "./useGuardianLightTheme";

/**
 * Guardian routes of an institution whose package has no guardian portal
 * (website-only) show a friendly notice instead of the login/portal. Uses the
 * cheap public brand (already fetched by the guardian pages anyway), which
 * also remembers the service flags from the full website response. While the
 * flags are unknown the portal renders as usual - the backend still refuses.
 */
export default function GuardianServiceGate() {
  const slug = useTenantSlug();
  const brand = useGuardianBrand(slug);
  const { pathname } = useLocation();

  if (!brandKnowsFeatures(brand)) return <Outlet />;
  const features = resolvePublicFeatures(brand?.features, brand?.service_package);
  const base = getTenantGuardianBase(slug);
  const resultsPath = pathname.startsWith(`${base}/results`) || pathname.startsWith(`${base}/exam-routine`);

  if (!features.guardian_portal) return <Unavailable brand={brand} base={base} kind="guardian" />;
  if (!features.results && resultsPath) return <Unavailable brand={brand} base={base} kind="results" />;
  return <Outlet />;
}

function Unavailable({
  brand,
  base,
  kind,
}: {
  brand: ReturnType<typeof useGuardianBrand>;
  base: string;
  kind: "guardian" | "results";
}) {
  useGuardianLightTheme();
  const t = useText(websiteText);
  // "/slug/guardian" -> "/slug"; on a custom domain "/guardian" -> "/".
  const homePath = base.replace(/\/guardian$/, "") || "/";
  return (
    <ServiceUnavailableNotice
      title={t.serviceUnavailableTitle}
      body={kind === "guardian" ? t.guardianUnavailableBody : t.resultsUnavailableBody}
      icon={kind}
      homePath={kind === "guardian" ? homePath : `${base}/dashboard`}
      contactPath={homePath === "/" ? "/contact" : `${homePath}/contact`}
      brand={brand ?? null}
    />
  );
}
