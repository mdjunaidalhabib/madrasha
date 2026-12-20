/** Ad-platform conversion hooks for the demo funnel. Nothing is loaded here:
 * when a Meta Pixel (fbq), Google tag (gtag) or Tag Manager (dataLayer) has
 * been added to the page they receive the event, otherwise this is a no-op. */
type AdWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
};

function send(fbEvent: string, gaEvent: string) {
  const w = window as AdWindow;
  try {
    w.fbq?.("track", fbEvent);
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
