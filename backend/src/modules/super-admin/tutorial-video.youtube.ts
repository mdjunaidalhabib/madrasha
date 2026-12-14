import { logger } from "../../shared/logger/logger";

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be",
]);

/**
 * Any common YouTube link (watch, youtu.be, shorts, embed, live, with or
 * without extra query params) or a bare 11-char id -> the video id, else null.
 */
export function parseYoutubeId(input: unknown): string | null {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  if (ID_RE.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const segments = url.pathname.split("/").filter(Boolean);
  let candidate: string | null | undefined;
  if (host.endsWith("youtu.be")) candidate = segments[0];
  else if (segments[0] === "watch") candidate = url.searchParams.get("v");
  else if (["shorts", "embed", "live", "v", "e"].includes(segments[0] ?? "")) candidate = segments[1];
  else candidate = url.searchParams.get("v");

  return candidate && ID_RE.test(candidate) ? candidate : null;
}

export type YoutubeLookup = {
  youtube_id: string;
  title: string | null;
  channel: string | null;
  duration_sec: number | null;
};

const FETCH_TIMEOUT_MS = 8000;
const PAGE_TIMEOUT_MS = 15000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
// Skips the EU cookie-consent interstitial that servers in some regions get
// instead of the real watch page.
const CONSENT_COOKIE = "CONSENT=YES+cb; SOCS=CAI";

const positiveSeconds = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** ISO-8601 "PT1H2M5S" -> seconds. */
const isoDurationSeconds = (iso: string): number | null => {
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  return positiveSeconds(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0));
};

/** Duration from any of the places YouTube puts it in a watch/embed page. */
export function durationFromHtml(html: string): number | null {
  const length = html.match(/"lengthSeconds"\s*:\s*"?(\d+)"?/);
  if (length) return positiveSeconds(length[1]);
  const approx = html.match(/"approxDurationMs"\s*:\s*"?(\d+)"?/);
  if (approx) return positiveSeconds(Number(approx[1]) / 1000);
  const iso = html.match(/itemprop="duration"\s+content="(PT[^"]+)"/);
  if (iso) return isoDurationSeconds(iso[1]);
  return null;
}

/**
 * YouTube's own player endpoint (what the web player calls). Small JSON
 * response, so it works on slow servers where the 1.5 MB watch page times out.
 * videoDetails.lengthSeconds is present even when playback itself is refused.
 */
async function durationFromPlayerApi(youtubeId: string): Promise<number | null> {
  const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "Content-Type": "application/json", "User-Agent": BROWSER_UA, Cookie: CONSENT_COOKIE },
    body: JSON.stringify({
      videoId: youtubeId,
      context: { client: { clientName: "WEB", clientVersion: "2.20241201.00.00", hl: "en" } },
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { videoDetails?: { lengthSeconds?: unknown } };
  return positiveSeconds(data.videoDetails?.lengthSeconds);
}

async function durationFromWatchPage(youtubeId: string): Promise<number | null> {
  const res = await fetch(`https://www.youtube.com/watch?v=${youtubeId}&hl=en`, {
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    headers: { "Accept-Language": "en", "User-Agent": BROWSER_UA, Cookie: CONSENT_COOKIE },
  });
  if (!res.ok) return null;
  return durationFromHtml(await res.text());
}

async function lookupDuration(youtubeId: string): Promise<number | null> {
  for (const [name, attempt] of [
    ["player API", durationFromPlayerApi],
    ["watch page", durationFromWatchPage],
  ] as const) {
    try {
      const seconds = await attempt(youtubeId);
      if (seconds) return seconds;
    } catch (err) {
      logger.warn(`YouTube duration via ${name} failed`, err);
    }
  }
  return null;
}

/**
 * Best-effort details for the super-admin form: title/channel from YouTube's
 * public oEmbed endpoint (no API key), duration from the player API with the
 * watch page as fallback. Any failure just leaves that field null - the super
 * admin can still type it, so this never blocks saving.
 */
export async function lookupYoutubeVideo(youtubeId: string): Promise<YoutubeLookup> {
  const watchUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const result: YoutubeLookup = { youtube_id: youtubeId, title: null, channel: null, duration_sec: null };

  const [oembed, duration] = await Promise.allSettled([
    fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }),
    lookupDuration(youtubeId),
  ]);

  try {
    if (oembed.status === "fulfilled" && oembed.value.ok) {
      const data = (await oembed.value.json()) as { title?: unknown; author_name?: unknown };
      if (typeof data.title === "string") result.title = data.title.trim().slice(0, 200) || null;
      if (typeof data.author_name === "string") result.channel = data.author_name.trim() || null;
    }
  } catch (err) {
    logger.warn("YouTube oEmbed parse failed", err);
  }

  if (duration.status === "fulfilled") result.duration_sec = duration.value;

  return result;
}
