import { useEffect } from "react";
import { create } from "zustand";
import { getLogoBadge } from "../services/brandingApi";
import { useBrandingStore } from "./brandingStore";

type State = {
  /** যে লোগোর জন্য আনা হয়েছে/হচ্ছে - লোগো বদলালে আবার আনা হয়। */
  logo: string | null;
  src: string | null;
  loaded: boolean;
  fetchFor: (logo: string) => Promise<void>;
};

/** কার্ডের গোল ঘর ভরার মতো ছাঁটা লোগো। আনা না গেলে আসল লোগোই থাকে। */
const useLogoBadgeStore = create<State>((set, get) => ({
  logo: null,
  src: null,
  loaded: false,
  fetchFor: async (logo) => {
    if (get().logo === logo) return;
    set({ logo, src: null, loaded: false });
    let src: string | null = null;
    try {
      src = await getLogoBadge();
    } catch {
      // আসল লোগো দিয়েই ছাপা হবে।
    }
    if (get().logo === logo) set({ src: src || logo, loaded: true });
  },
}));

const isSettled = (brandingLoaded: boolean, logo: string | null, state: State) =>
  brandingLoaded && (!logo || (state.logo === logo && state.loaded));

export const isLogoBadgeSettled = () => {
  const { loaded, branding } = useBrandingStore.getState();
  return isSettled(loaded, branding?.report_logo || null, useLogoBadgeStore.getState());
};

/** `settled` = PDF ছাপা যায় - লোগো নেই, বা ছাঁটা লোগো এসে গেছে। */
export const useLogoBadge = () => {
  const brandingLoaded = useBrandingStore((s) => s.loaded);
  const logo = useBrandingStore((s) => s.branding?.report_logo) || null;
  const state = useLogoBadgeStore();
  const { fetchFor } = state;

  useEffect(() => {
    void useBrandingStore.getState().fetchBranding();
  }, []);
  useEffect(() => {
    if (logo) void fetchFor(logo);
  }, [logo, fetchFor]);

  return {
    src: logo && state.logo === logo ? state.src : null,
    settled: isSettled(brandingLoaded, logo, state),
  };
};
