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

const FETCH_TIMEOUT_MS = 6000;

/**
 * Best-effort details for the super-admin form: title/channel from YouTube's
 * public oEmbed endpoint (no API key), duration from the watch page's
 * "lengthSeconds". Any failure just leaves that field null - the super admin
 * can still type it, so this never blocks saving.
 */
export async function lookupYoutubeVideo(youtubeId: string): Promise<YoutubeLookup> {
  const watchUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const result: YoutubeLookup = { youtube_id: youtubeId, title: null, channel: null, duration_sec: null };

  const [oembed, page] = await Promise.allSettled([
    fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }),
    fetch(watchUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "Accept-Language": "en", "User-Agent": "Mozilla/5.0 (compatible; EMS-Tutorials/1.0)" },
    }),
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

  try {
    if (page.status === "fulfilled" && page.value.ok) {
      const html = await page.value.text();
      const match = html.match(/"lengthSeconds":"(\d+)"/);
      const seconds = match ? Number(match[1]) : NaN;
      if (Number.isFinite(seconds) && seconds > 0) result.duration_sec = seconds;
    }
  } catch (err) {
    logger.warn("YouTube watch page parse failed", err);
  }

  return result;
}
