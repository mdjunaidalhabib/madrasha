import { useEffect } from "react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import DemoCtaBand from "./DemoCtaBand";
import PlatformSiteLayout from "./PlatformSiteLayout";
import PricingSection from "./PricingSection";
import { useDocumentTitle } from "./useDocumentTitle";
import { BRAND_NAME, landingText } from "./landing.text";

/** /pricing: plans & prices on their own page, with the site header/footer. */
export default function PlatformPricingPage() {
  const t = useText(landingText);
  useDocumentTitle(`${t.nav.pricing} — ${BRAND_NAME}`);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <PlatformSiteLayout>
      <PricingSection asPage />
      <DemoCtaBand />
    </PlatformSiteLayout>
  );
}
