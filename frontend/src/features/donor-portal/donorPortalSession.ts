import { create } from "zustand";
import type { DonorMemberCard, DonorPortalConfig } from "./donorPortal.types";

/**
 * Donor portal session, kept per institution slug and fully separate from the
 * guardian/admin sessions. The bearer token lives in localStorage under
 * `donorPortalToken:<madrasaSlug>` (spec); phone + mustChangePassword sit next
 * to it so a reload keeps the forced password-change redirect.
 */
export type DonorSession = {
  token: string | null;
  phone: string | null;
  mustChangePassword: boolean;
};

const tokenKey = (slug: string) => `donorPortalToken:${slug}`;
const metaKey = (slug: string) => `donorPortalSession:${slug}`;
const EMPTY: DonorSession = { token: null, phone: null, mustChangePassword: false };

const storedCache = new Map<string, DonorSession>();

function readStored(slug: string): DonorSession {
  const cached = storedCache.get(slug);
  if (cached) return cached;
  let session = EMPTY;
  try {
    const token = localStorage.getItem(tokenKey(slug));
    const meta = JSON.parse(localStorage.getItem(metaKey(slug)) || "null");
    if (token) {
      session = {
        token,
        phone: typeof meta?.phone === "string" ? meta.phone : null,
        mustChangePassword: meta?.mustChangePassword === true,
      };
    }
  } catch {
    // Storage is optional (private mode) - stay logged out.
  }
  storedCache.set(slug, session);
  return session;
}

function writeStored(slug: string, session: DonorSession) {
  storedCache.set(slug, session);
  try {
    if (session.token) {
      localStorage.setItem(tokenKey(slug), session.token);
      localStorage.setItem(
        metaKey(slug),
        JSON.stringify({ phone: session.phone, mustChangePassword: session.mustChangePassword }),
      );
    } else {
      localStorage.removeItem(tokenKey(slug));
      localStorage.removeItem(metaKey(slug));
    }
  } catch {
    // ignore storage errors
  }
}

/** "loading" until /config answered; "disabled" = portal off / not available. */
export type DonorConfigState =
  | { status: "loading" }
  | { status: "ready"; config: DonorPortalConfig }
  | { status: "disabled" };

type State = {
  sessions: Record<string, DonorSession>;
  members: Record<string, DonorMemberCard[] | undefined>;
  configs: Record<string, DonorConfigState | undefined>;
  setSession: (slug: string, session: DonorSession) => void;
  setMembers: (slug: string, members: DonorMemberCard[]) => void;
  setConfig: (slug: string, state: DonorConfigState) => void;
  logout: (slug: string) => void;
};

export const useDonorSessionStore = create<State>()((set) => ({
  sessions: {},
  members: {},
  configs: {},
  setSession: (slug, session) => {
    writeStored(slug, session);
    set((s) => ({ sessions: { ...s.sessions, [slug]: session } }));
  },
  setMembers: (slug, members) => set((s) => ({ members: { ...s.members, [slug]: members } })),
  setConfig: (slug, state) => set((s) => ({ configs: { ...s.configs, [slug]: state } })),
  logout: (slug) => {
    writeStored(slug, EMPTY);
    loginPasswordMemory.delete(slug);
    set((s) => ({
      sessions: { ...s.sessions, [slug]: EMPTY },
      members: { ...s.members, [slug]: undefined },
    }));
  },
}));

export function getDonorSession(slug: string): DonorSession {
  return useDonorSessionStore.getState().sessions[slug] ?? readStored(slug);
}

export function useDonorSession(slug: string): DonorSession {
  const session = useDonorSessionStore((s) => s.sessions[slug]);
  return session ?? readStored(slug);
}

export function markDonorMustChange(slug: string, value: boolean, token?: string) {
  const current = getDonorSession(slug);
  if (!current.token && !token) return;
  useDonorSessionStore.getState().setSession(slug, {
    ...current,
    token: token ?? current.token,
    mustChangePassword: value,
  });
}

/**
 * The password typed at login, kept in memory only (never stored), so the
 * forced first-login password change doesn't ask for the default password a
 * second time. Gone after a reload - the form then asks for it.
 */
export const loginPasswordMemory = new Map<string, string>();
