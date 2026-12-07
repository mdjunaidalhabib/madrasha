import { create } from "zustand";

/** Tenant-defined name per language (সেটিংস -> মেনুর নাম); absent = default. */
export type CustomMenuLabel = { bn?: string; en?: string };

export type SidebarChildItem = {
  key: string;
  label: string;
  custom_label?: CustomMenuLabel;
  disabled?: boolean;
  count?: number;
};

export type SidebarItem = {
  key: string;
  label: string;
  group: string;
  custom_label?: CustomMenuLabel;
  disabled?: boolean;
  children: SidebarChildItem[];
};

type SidebarState = {
  items: SidebarItem[];
  /** True once the server's /sidebar answer has arrived (not just the cache). */
  loaded: boolean;
  setItems: (items: SidebarItem[]) => void;
  /** Shows the last known menu for this tenant+user instantly on reload, so the
   * sidebar does not go skeleton -> blank -> menu while /sidebar is in flight.
   * Display only: the server answer replaces it moments later, and every route
   * and API call still enforces permissions on its own. */
  hydrateFromCache: (slug: string | null | undefined, userId: unknown) => void;
  reset: () => void;
};

const cacheKey = (slug: string | null | undefined, userId: unknown) =>
  slug && userId != null ? `ems.sidebar.${slug}.${userId}` : null;

export function writeSidebarCache(slug: string | null | undefined, userId: unknown, items: SidebarItem[]) {
  const key = cacheKey(slug, userId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* storage full / blocked: the cache is optional */
  }
}

function readSidebarCache(slug: string | null | undefined, userId: unknown): SidebarItem[] | null {
  const key = cacheKey(slug, userId);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    const data = raw ? JSON.parse(raw) : null;
    return Array.isArray(data) && data.length > 0 ? (data as SidebarItem[]) : null;
  } catch {
    return null;
  }
}

export const useSidebarStore = create<SidebarState>((set, get) => ({
  items: [],
  loaded: false,
  setItems: (items) => set({ items, loaded: true }),
  hydrateFromCache: (slug, userId) => {
    if (get().loaded || get().items.length > 0) return;
    const cached = readSidebarCache(slug, userId);
    if (cached) set({ items: cached });
  },
  reset: () => set({ items: [], loaded: false }),
}));
