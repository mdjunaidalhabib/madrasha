import { Outlet } from "react-router-dom";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { brandKnowsFeatures, resolvePublicFeatures } from "../../services/publicWebsiteApi";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import ServiceUnavailableNotice from "../website/ServiceUnavailableNotice";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { teacherPortalText } from "./teacherPortal.text";

/**
 * Teacher routes of a website-only institution show a neutral notice instead
 * of the portal (same rule as the guardian portal: FULL package only). While
 * the flags are unknown the portal renders - the backend still refuses.
 */
export default function TeacherServiceGate() {
  const slug = useTenantSlug();
  const brand = useGuardianBrand(slug);
  if (!brandKnowsFeatures(brand)) return <Outlet />;
  const features = resolvePublicFeatures(brand?.features, brand?.service_package);
  if (!features.guardian_portal) return <Unavailable brand={brand} base={getTenantTeacherBase(slug)} />;
  return <Outlet />;
}

function Unavailable({ brand, base }: { brand: ReturnType<typeof useGuardianBrand>; base: string }) {
  useGuardianLightTheme();
  const t = useText(teacherPortalText);
  const homePath = base.replace(/\/teacher$/, "") || "/";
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
