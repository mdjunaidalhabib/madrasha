import { trackMetaEvent } from "./metaPixel";

/** Ad-platform conversion hooks for the demo funnel. The Meta Pixel is loaded
 * by metaPixel.ts from the Super Admin setting (events wait for it, and are
 * dropped when it is off). A Google tag (gtag) or Tag Manager (dataLayer)
 * receives the event when one has been added to the page, otherwise no-op. */
type AdWindow = Window & {
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
};

function send(fbEvent: string, gaEvent: string) {
  const w = window as AdWindow;
  trackMetaEvent(fbEvent);
  try {
    w.gtag?.("event", gaEvent);
    w.dataLayer?.push({ event: gaEvent });
  } catch {
    /* A broken third-party tag must never break the page. */
  }
}

/** Visitor opened the demo booking page. */
export const trackDemoView = () => send("ViewContent", "view_demo_page");

/** A demo request was saved (shown once, on the thank-you page). */
export const trackDemoLead = () => send("Lead", "generate_lead");

/** A WhatsApp button was tapped (Meta "Contact", never "Lead"). Fires on the
 * click only; nothing the visitor typed is sent. Opening WhatsApp never
 * waits for it, so a blocked Pixel changes nothing. */
export const trackWhatsAppContact = () => send("Contact", "contact_whatsapp");
