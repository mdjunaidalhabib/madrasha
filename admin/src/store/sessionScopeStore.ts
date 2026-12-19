import { create } from "zustand";
import { cachedGet } from "../services/api";
import type { Session } from "../services/sessionApi";
import { useAuthStore } from "./authStore";

/**
 * Which academic session the admin is looking at - picked from the topbar's
 * session switcher (always visible) and read by the dashboard. Values:
 * "active" (the running session(s) - default), "all", or a session id.
 *
 * Remembered per browser tab (sessionStorage) and per madrasa, so moving
 * between menus, Back, or a refresh keeps it, while a new tab / a different
 * madrasa starts from the running session.
 */
export type SessionSelection = string;

const storageKey = (slug?: string | null) => `ems:session-scope:${slug ?? useAuthStore.getState().madrasaSlug ?? ""}`;

function readStored(slug?: string | null): SessionSelection {
  try {
    return sessionStorage.getItem(storageKey(slug)) || "active";
  } catch {
    return "active";
  }
}

function writeStored(value: SessionSelection) {
  try {
    if (value === "active") sessionStorage.removeItem(storageKey());
    else sessionStorage.setItem(storageKey(), value);
  } catch {
    /* storage blocked - selection still works for this page view */
  }
}

const toSessionList = (payload: any): Session[] => {
  const data = payload?.data?.data ?? payload?.data ?? [];
  return Array.isArray(data) ? data : [];
};

type SessionScopeState = {
  selection: SessionSelection;
  sessions: Session[];
  loaded: boolean;
  setSelection: (value: SessionSelection) => void;
  /** Fetches the madrasa's sessions (cached GET); `fresh` bypasses the cache. */
  loadSessions: (fresh?: boolean) => Promise<void>;
};

export const useSessionScopeStore = create<SessionScopeState>((set, get) => ({
  selection: readStored(),
  sessions: [],
  loaded: false,
  setSelection: (value) => {
    writeStored(value);
    set({ selection: value });
  },
  loadSessions: async (fresh = false) => {
    try {
      const res = await cachedGet("/sessions", undefined, fresh ? 0 : undefined);
      const sessions = toSessionList(res);
      set({ sessions, loaded: true });
      // A remembered session that no longer exists falls back to the running one.
      const { selection } = get();
      if (selection !== "active" && selection !== "all" && !sessions.some((s) => String(s.id) === selection)) {
        get().setSelection("active");
      }
    } catch {
      set({ loaded: true });
    }
  },
}));

// Switching madrasa (super admin) or logging out/in: re-read that madrasa's
// own remembered selection and drop the previous madrasa's session list.
useAuthStore.subscribe((state, prev) => {
  if (state.madrasaSlug === prev.madrasaSlug && state.token === prev.token) return;
  useSessionScopeStore.setState({ selection: readStored(state.madrasaSlug), sessions: [], loaded: false });
});

/** "সেশন ২০২৬ · নূরানী, নাজেরা" - name plus বিভাগ for division-scoped sessions. */
export const sessionDisplayName = (session: Session) => {
  const divisions = (session.divisions ?? []).map((d) => d.nameBn || d.name).filter(Boolean);
  return divisions.length ? `${session.name} · ${divisions.join(", ")}` : session.name;
};
