const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Client copy of backend tutorial-video.youtube.ts parseYoutubeId - only for
 * the instant thumbnail preview; the server re-parses and validates on save.
 */
export function parseYoutubeId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (ID_RE.test(raw)) return raw;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  if (!["youtube.com", "youtube-nocookie.com", "youtu.be"].includes(host)) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  let candidate: string | null | undefined;
  if (host === "youtu.be") candidate = segments[0];
  else if (["shorts", "embed", "live", "v", "e"].includes(segments[0] ?? "")) candidate = segments[1];
  else candidate = url.searchParams.get("v");
  return candidate && ID_RE.test(candidate) ? candidate : null;
}
