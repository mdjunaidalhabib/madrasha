/**
 * হোমপেজ সেকশনের বিন্যাস (website_settings.section_order)।
 *
 * পাবলিক সাইটের তিনটি অংশ: মূল অংশ (বড় কলাম), সাইডবার, নিচের ব্যান্ড।
 * - "about" (আমাদের সম্পর্কে) শুধু মূল অংশে থাকে - লম্বা লেখা সাইডবারে পড়া যায় না।
 * - গ্যালারি/ভিডিও/শিক্ষক এবং নোটিশ/বাণী/কমিটি মূল অংশ ↔ সাইডবারে নেওয়া যায়।
 * - ভর্তি ও অনুদান পুরো চওড়া ব্যান্ড, তাই শুধু নিচের অংশে।
 *
 * Stored shape: { main: string[], sidebar: string[], bottom: string[], mobile?: string[] }.
 * mobile = one top-to-bottom list of the main + sidebar sections for phones /
 * tablets (single column, no sidebar); absent = main then sidebar (PC order).
 * The first release stored a flat string[] (order only, default areas); it is
 * still read here. Keep the key lists in sync with the backend's sanitizer
 * (backend/src/modules/public-website/website.service.ts).
 */
export type SectionArea = "main" | "sidebar" | "bottom";
export type SectionLayout = Record<SectionArea, string[]> & {
  /** Custom phone/tablet order (main + sidebar keys); absent = PC order. */
  mobile?: string[];
};

export const SECTION_AREA_KEYS: readonly SectionArea[] = ["main", "sidebar", "bottom"];

export const DEFAULT_SECTION_LAYOUT: Readonly<Record<SectionArea, readonly string[]>> = {
  main: ["about", "gallery", "video", "teachers"],
  sidebar: ["notices", "muhtamim", "sovapoti", "committee"],
  bottom: ["admission", "donation"],
};

/** Sections that may sit in either the main column or the sidebar. */
export const MOVABLE_SECTIONS: readonly string[] = [
  "gallery", "video", "teachers",
  "notices", "muhtamim", "sovapoti", "committee",
];

const defaultAreaOf = (key: string): SectionArea | null =>
  SECTION_AREA_KEYS.find((area) => DEFAULT_SECTION_LAYOUT[area].includes(key)) ?? null;

export const canPlaceSection = (key: string, area: SectionArea): boolean =>
  defaultAreaOf(key) === area || (area !== "bottom" && MOVABLE_SECTIONS.includes(key));

/**
 * Turns whatever is stored (object, legacy array, null, junk) into a full
 * layout: every known section exactly once, each in an allowed area. Keys the
 * saved value lacks go to the end of their default area.
 */
export function resolveSectionLayout(saved: unknown): SectionLayout {
  const layout: SectionLayout = { main: [], sidebar: [], bottom: [] };
  const placed = new Set<string>();
  const place = (key: unknown, area: SectionArea) => {
    if (typeof key !== "string" || placed.has(key) || !canPlaceSection(key, area)) return;
    layout[area].push(key);
    placed.add(key);
  };

  if (Array.isArray(saved)) {
    // Legacy flat order: each key stays in its default area.
    for (const key of saved) {
      const area = typeof key === "string" ? defaultAreaOf(key) : null;
      if (area) place(key, area);
    }
  } else if (saved && typeof saved === "object") {
    for (const area of SECTION_AREA_KEYS) {
      const list = (saved as Record<string, unknown>)[area];
      if (Array.isArray(list)) list.forEach((key) => place(key, area));
    }
  }

  for (const area of SECTION_AREA_KEYS) {
    DEFAULT_SECTION_LAYOUT[area].forEach((key) => place(key, area));
  }

  const mobile = saved && typeof saved === "object" && !Array.isArray(saved)
    ? (saved as Record<string, unknown>).mobile
    : undefined;
  if (Array.isArray(mobile)) {
    const allowed = new Set([...layout.main, ...layout.sidebar]);
    const list = [...new Set(mobile.filter((key): key is string => typeof key === "string" && allowed.has(key)))];
    if (list.length) {
      // Sections missing from the saved list keep their PC position at the end.
      [...layout.main, ...layout.sidebar].forEach((key) => { if (!list.includes(key)) list.push(key); });
      layout.mobile = list;
    }
  }
  return layout;
}

/** Phone/tablet order: the custom list, or main then sidebar (PC order). */
export const mobileSectionOrder = (layout: SectionLayout): string[] =>
  layout.mobile ?? [...layout.main, ...layout.sidebar];

/** True when the layout equals the default (so it can be stored as null). */
export function isDefaultSectionLayout(layout: SectionLayout): boolean {
  return !layout.mobile && SECTION_AREA_KEYS.every(
    (area) =>
      layout[area].length === DEFAULT_SECTION_LAYOUT[area].length &&
      layout[area].every((key, index) => key === DEFAULT_SECTION_LAYOUT[area][index]),
  );
}
