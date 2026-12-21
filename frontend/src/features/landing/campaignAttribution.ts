/** Ad-link attribution (utm_* and fbclid) for the demo form. Remembered for
 * the browser tab on whichever EMS page the visitor lands on (home, pricing or
 * demo), so it is still sent when they reach the form by clicking around. */
const STORAGE_KEY = "ems-lead-attribution";
const PARAMS = {
  utm_source: "utmSource",
  utm_medium: "utmMedium",
  utm_campaign: "utmCampaign",
  utm_content: "utmContent",
  utm_term: "utmTerm",
  fbclid: "fbclid",
} as const;

type Attribution = Record<string, string>;

function fromUrl(): Attribution {
  const params = new URLSearchParams(window.location.search);
  const current: Attribution = {};
  for (const [key, field] of Object.entries(PARAMS)) {
    const value = params.get(key);
    if (value) current[field] = value.slice(0, field === "fbclid" ? 500 : 200);
  }
  return current;
}

/** Saves the ad-link parameters of the current URL, if it has any. */
export function rememberCampaign(): Attribution {
  const current = fromUrl();
  if (!Object.keys(current).length) return current;
  current.landingPath = window.location.pathname.slice(0, 300);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* Forms still work when browser storage is disabled. */
  }
  return current;
}

/** What the demo form submits: this URL's parameters, else the remembered ones. */
export function campaignAttribution(): Attribution {
  let current = rememberCampaign();
  if (!Object.keys(current).length) {
    try {
      current = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      current = {};
    }
  }
  return { ...current, landingPath: (current.landingPath || window.location.pathname).slice(0, 300) };
}
