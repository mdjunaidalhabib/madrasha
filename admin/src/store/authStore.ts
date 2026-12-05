import { create } from "zustand";
import { usePlanStore } from "./planStore";
import { persist } from "zustand/middleware";
import { useBrandingStore } from "./brandingStore";
import { useIdCardDesignStore } from "./idCardDesignStore";
import { useIdCardBackStore } from "./idCardBackStore";
import { useLetterDesignStore } from "./letterDesignStore";
import { useAdmitCardDesignStore } from "./admitCardDesignStore";
import { useDocumentTemplateStore } from "./documentTemplateStore";
import { useDocumentTemplateDefaultStore } from "./documentTemplateDefaultStore";
import { useSectionTogglesStore } from "./sectionTogglesStore";
import { useLanguageStore, type InstitutionInfo } from "@madrasha/shared-ui/src/i18n";

export type AuthUser = {
  id: number;
  madrasa_id?: number;
  name: string;
  email?: string;
  role?: string;
  role_key?: string;
  role_label?: string;
  mobile?: string | null;
  photo_url?: string | null;
};

export type AuthPayload = {
  token: string;
  user: AuthUser;
  permissions?: string[];
  modules?: string[];
  /** Madrasa code entered on the login form - there's no slug in the URL
   * anymore, so this is now the only record of which tenant this session
   * belongs to (sent as the X-Madrasa-Slug header on every request). */
  madrasaSlug?: string;
  /** Institution type + language policy (see shared-ui i18n). */
  institution?: InstitutionInfo;
  /** "FULL" (default) or "WEBSITE_ONLY" - institutions that bought only the
   * public-website service (no academic modules). */
  service_package?: string | null;
  madrasa?: { service_package?: string | null } | null;
};

export type ServicePackage = "FULL" | "WEBSITE_ONLY";

export function normalizeServicePackage(value: unknown): ServicePackage {
  return String(value ?? "").toUpperCase() === "WEBSITE_ONLY" ? "WEBSITE_ONLY" : "FULL";
}

type AuthState = {
  token: string | null;
  user: AuthUser | null;
  permissions: string[];
  modules: string[];
  madrasaSlug: string | null;
  servicePackage: ServicePackage;
  setAuth: (data: AuthPayload) => void;
  updateUser: (patch: Partial<AuthUser>) => void;
  setAccess: (permissions: string[], modules: string[]) => void;
  /** Swaps in a freshly-issued access token without touching user/permissions
   * (see api.ts's 401 response interceptor, which calls this after a
   * successful /auth/refresh instead of a full re-login). */
  setToken: (token: string) => void;
  setServicePackage: (value: unknown) => void;
  logout: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      permissions: [],
      modules: [],
      madrasaSlug: null,
      servicePackage: "FULL",

      setAuth: (data) => {
        usePlanStore.getState().reset();
        useLanguageStore.getState().setInstitution(data.institution);
        set({
          token: data.token,
          user: {
            ...data.user,
            role: data.user.role || data.user.role_key,
          },
          permissions: data.permissions || [],
          modules: data.modules || [],
          servicePackage: normalizeServicePackage(data.service_package ?? data.madrasa?.service_package),
          ...(data.madrasaSlug ? { madrasaSlug: data.madrasaSlug } : {}),
        });
      },

      updateUser: (patch) => {
        set((state) => ({ user: state.user ? { ...state.user, ...patch } : state.user }));
      },

      // Re-syncs just permissions/modules against the backend (see
      // DashboardLayout.tsx, called on every app load) without touching
      // token/user - so a module split or a role's permission edit reaches
      // an already-logged-in user without forcing them to log out first.
      setAccess: (permissions, modules) => {
        set({ permissions, modules });
      },

      setToken: (token) => {
        set({ token });
      },

      setServicePackage: (value) => {
        set({ servicePackage: normalizeServicePackage(value) });
      },

      logout: () => {
        usePlanStore.getState().reset();
        set({ token: null, user: null, permissions: [], modules: [], madrasaSlug: null, servicePackage: "FULL" });
        // এই "fetch-once" স্টোরগুলোর `loaded` flag রিসেট না করলে SPA
        // নেভিগেশনে (ফুল রিফ্রেশ ছাড়া) পরের মাদরাসায় লগইন করলেও এরা আগের
        // ট্যানেন্টের ডেটা (নাম/ঠিকানা, আইডি কার্ড/সার্টিফিকেট ডিজাইন
        // ইত্যাদি) সার্ভ করতেই থাকে।
        useBrandingStore.getState().reset();
        useIdCardDesignStore.getState().reset();
        useIdCardBackStore.getState().reset();
        useLetterDesignStore.getState().reset();
        useAdmitCardDesignStore.getState().reset();
        useDocumentTemplateStore.getState().reset();
        useDocumentTemplateDefaultStore.getState().reset();
        useSectionTogglesStore.getState().reset();
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        permissions: state.permissions,
        modules: state.modules,
        madrasaSlug: state.madrasaSlug,
        servicePackage: state.servicePackage,
      }),
    },
  ),
);

/** True when the signed-in institution bought only the public-website service. */
export function useIsWebsiteOnly(): boolean {
  return useAuthStore((s) => s.servicePackage === "WEBSITE_ONLY");
}

/** Non-hook variant for services/stores. */
export function isWebsiteOnlyNow(): boolean {
  return useAuthStore.getState().servicePackage === "WEBSITE_ONLY";
}

/* Keep every open tab (and the installed PWA window) on the same session.
   Without this a tab kept using a token another tab had already replaced or
   logged out, and its next refresh failed and signed everyone out. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== "auth-storage") return;
    let next: { token?: string | null; madrasaSlug?: string | null; user?: { id?: number } | null } | undefined;
    try {
      next = event.newValue ? JSON.parse(event.newValue)?.state : undefined;
    } catch {
      return;
    }
    const current = useAuthStore.getState();
    const nextToken = next?.token ?? null;
    if (nextToken === current.token) return;
    if (!nextToken) {
      if (current.token) current.logout();
      return;
    }
    const sameAccount =
      next?.madrasaSlug === current.madrasaSlug && (next?.user?.id ?? null) === (current.user?.id ?? null);
    if (sameAccount) {
      current.setToken(nextToken);
      return;
    }
    if (!current.token) {
      // This tab was signed out (e.g. sitting on the login page): just pick up the new session.
      void useAuthStore.persist.rehydrate();
      return;
    }
    // Another account signed in from a different tab: reload so this tab
    // never shows one institution's data under another's session.
    window.location.reload();
  });
}
