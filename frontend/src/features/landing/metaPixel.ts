import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";

/** Meta (Facebook) Pixel for the EMS marketing pages only (home, pricing,
 * demo, thank-you), never for an institution's own website. The ID comes from
 * Super Admin → Settings → Facebook / Meta Pixel via /api/public/meta-pixel:
 * switched off or empty means no Pixel code is loaded at all.
 *
 * Only event names are sent. Nothing typed into the demo form (name, email,
 * phone…) is ever passed to the Pixel. */

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: Fbq;
  loaded: boolean;
  version: string;
};
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

let ready: Promise<boolean> | null = null;
let lastPageView: string | null = null;

/** Meta's standard base code (fbevents.js stub + async script). */
function installBaseCode(pixelId: string) {
  const w = window as PixelWindow;
  if (!w.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    w.fbq = fbq;
    if (!w._fbq) w._fbq = fbq;
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(script);
  }
  // No automatic button / page-text collection: only the events we send.
  w.fbq!("set", "autoConfig", false, pixelId);
  w.fbq!("init", pixelId);
}

/** Loads the Pixel once per page load; resolves true when it is on. */
function ensurePixel(): Promise<boolean> {
  if (!ready) {
    ready = fetch(`${API_BASE_URL}/public/meta-pixel`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        const pixelId: unknown = body?.data?.pixelId;
        if (typeof pixelId !== "string" || !/^\d{15,16}$/.test(pixelId)) return false;
        installBaseCode(pixelId);
        return true;
      })
      .catch(() => false);
  }
  return ready;
}

/** PageView for a marketing page; the same path twice in a row (refresh of
 * history state, React re-mount) counts once. */
export function trackMetaPageView(path: string) {
  if (lastPageView === path) return;
  lastPageView = path;
  void ensurePixel().then((on) => {
    if (on) (window as PixelWindow).fbq?.("track", "PageView");
  });
}

/** A standard event (ViewContent, Lead…) — waits for the Pixel to load, and
 * does nothing when it is off. Never throws. */
export function trackMetaEvent(event: string) {
  void ensurePixel().then((on) => {
    if (!on) return;
    try {
      (window as PixelWindow).fbq?.("track", event);
    } catch {
      /* A broken third-party tag must never break the page. */
    }
  });
}
