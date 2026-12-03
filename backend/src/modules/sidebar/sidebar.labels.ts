/**
 * Per-tenant custom sidebar menu names (সেটিংস -> মেনুর নাম).
 *
 * Stored on `madrasas.menu_labels` as `{ [key]: { bn?, en? } }` where key is a
 * module key ("students") or "<moduleKey>/<childKey>" ("students/list").
 * Anything missing falls back to the built-in default name, so resetting a
 * name to default simply means the key/language isn't stored at all.
 */

export type MenuLabel = { bn?: string; en?: string };
export type MenuLabels = Record<string, MenuLabel>;

export const MENU_LABEL_MAX_LENGTH = 60;
export const MENU_LABEL_MAX_ENTRIES = 400;
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}(\/[A-Za-z0-9_-]{1,64})?$/;
const LANGS = ["bn", "en"] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Normalizes untrusted input (request body or the stored JSON column) into a
 * clean map: unknown-shaped keys dropped, names trimmed/whitespace-collapsed
 * and length-capped, empty names and empty entries removed.
 */
export function sanitizeMenuLabels(input: unknown): MenuLabels {
  if (!isPlainObject(input)) return {};
  const out: MenuLabels = {};
  let count = 0;
  for (const [key, raw] of Object.entries(input)) {
    if (count >= MENU_LABEL_MAX_ENTRIES) break;
    if (!KEY_PATTERN.test(key) || !isPlainObject(raw)) continue;
    const entry: MenuLabel = {};
    for (const lang of LANGS) {
      const value = raw[lang];
      if (typeof value !== "string") continue;
      const clean = value.replace(/\s+/g, " ").trim().slice(0, MENU_LABEL_MAX_LENGTH);
      if (clean) entry[lang] = clean;
    }
    if (entry.bn || entry.en) {
      out[key] = entry;
      count += 1;
    }
  }
  return out;
}
