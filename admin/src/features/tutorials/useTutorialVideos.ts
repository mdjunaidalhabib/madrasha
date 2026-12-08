import { useCallback, useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import { getTutorialVideos, type TutorialVideo } from "../../services/tutorialApi";

type TutorialState = {
  videos: TutorialVideo[];
  loaded: boolean;
  loading: boolean;
  load: () => Promise<void>;
};

/**
 * One shared list for the টিউটোরিয়াল page and every page's "ভিডিও গাইড" button.
 * cachedGet (5 min) de-duplicates requests; the global Refresh clears that cache.
 */
const useTutorialStore = create<TutorialState>((set, get) => ({
  videos: [],
  loaded: false,
  loading: false,
  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      set({ videos: await getTutorialVideos(), loaded: true });
    } catch {
      // Tutorials are a helper - a failed request just shows no videos.
      set({ loaded: true });
    } finally {
      set({ loading: false });
    }
  },
}));

export function useTutorialVideos() {
  const videos = useTutorialStore((s) => s.videos);
  const loaded = useTutorialStore((s) => s.loaded);
  const load = useTutorialStore((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  return { videos, loading: !loaded };
}

/** Title/description in the UI language (English only when provided). */
export function useTutorialLocalizer() {
  const lang = useLang();
  return useCallback(
    (video: TutorialVideo) => ({
      title: (lang === "en" && video.title_en) || video.title,
      description: (lang === "en" && video.description_en) || video.description || "",
    }),
    [lang],
  );
}

const NEW_DAYS = 14;
export const isNewTutorial = (video: TutorialVideo) => {
  const created = Date.parse(video.created_at);
  return Number.isFinite(created) && Date.now() - created < NEW_DAYS * 24 * 60 * 60 * 1000;
};

/* ---------- "দেখা হয়েছে" (per device, localStorage) ---------- */

const WATCHED_KEY = "ems:tutorials:watched";
const listeners = new Set<() => void>();
let watchedSnapshot: ReadonlySet<number> = readWatched();

function readWatched(): ReadonlySet<number> {
  try {
    const raw = JSON.parse(localStorage.getItem(WATCHED_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw.map(Number).filter(Number.isFinite) : []);
  } catch {
    return new Set();
  }
}

export function markTutorialWatched(id: number) {
  if (watchedSnapshot.has(id)) return;
  const next = new Set(watchedSnapshot);
  next.add(id);
  watchedSnapshot = next;
  try {
    localStorage.setItem(WATCHED_KEY, JSON.stringify([...next]));
  } catch {
    /* storage full / private mode - keep it in memory only */
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== WATCHED_KEY) return;
    watchedSnapshot = readWatched();
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
};

export function useWatchedTutorials(): ReadonlySet<number> {
  return useSyncExternalStore(subscribe, () => watchedSnapshot);
}
