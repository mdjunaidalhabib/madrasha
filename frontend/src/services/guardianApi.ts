import axios from "axios";
import { attachLanguageHeader, commonText, getLang, getText, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import { appText } from "../app/app.text";
import { useGuardianAuthStore } from "../store/guardianAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { getTenantSlugFromPath, getTenantGuardianBase } from "../utils/tenantSlug";
import { tenantBlockFromError } from "@madrasha/shared-ui/src/components/ui/TenantBlockedScreen";

declare module "axios" {
  interface AxiosRequestConfig {
    /** Skip the generic error toast below - for calls whose caller shows the
     * error inline itself, or hides an optional feature on 403/404. */
    silent?: boolean;
  }
}

// Separate axios instance from services/api.ts on purpose: that instance's
// interceptors are hard-wired to the tenant-admin auth store, so reusing it
// here would attach the admin's token (or none) to guardian requests, and a
// guardian-side 401 would wipe the admin session and redirect to the admin
// login page instead of the guardian one.
const guardianApi = axios.create({ baseURL: API_BASE_URL });
attachLanguageHeader(guardianApi);

guardianApi.interceptors.request.use((config) => {
  const token = useGuardianAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const tenantSlug = getTenantSlugFromPath();
  if (tenantSlug) {
    config.headers["X-Madrasa-Slug"] = tenantSlug;
  }

  return config;
});

// sessionStorage key GuardianLoginPage reads on mount to show
// TenantBlockedScreen after a mid-session 410/423 redirect below.
export const GUARDIAN_TENANT_BLOCK_STORAGE_KEY = "ems:guardian-tenant-block";

guardianApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (axios.isCancel(err)) return Promise.reject(err);
    const status = err?.response?.status;

    if (status === 401 || status === 410 || status === 423) {
      const wasLoggedIn = !!useGuardianAuthStore.getState().token;
      useGuardianAuthStore.getState().logout();

      if (wasLoggedIn && typeof window !== "undefined") {
        // 410/423 mid-session (madrasa suspended/deleted from the
        // super-admin panel while this guardian was browsing) needs to
        // explain itself, not just bounce silently to a bare login form -
        // see GuardianLoginPage, which reads this on mount and renders
        // TenantBlockedScreen instead of the login form. A plain 401
        // (expired token) skips this - that's routine, not an account block.
        if ((status === 410 && err?.response?.data?.code !== "TENANT_NOT_FOUND") || status === 423) {
          try {
            window.sessionStorage.setItem(
              GUARDIAN_TENANT_BLOCK_STORAGE_KEY,
              JSON.stringify(tenantBlockFromError(err)),
            );
          } catch {
            // ignore storage errors (e.g. private browsing mode)
          }
        }

        const tenantSlug = getTenantSlugFromPath();
        window.location.href = `${getTenantGuardianBase(tenantSlug)}/login`;
        // The redirect above is all the feedback a mid-session 410/423
        // needs - skip the generic toast below so it doesn't flash right
        // before the page unloads.
        return Promise.reject(err);
      }
    }

    if (err?.config?.silent) return Promise.reject(err);

    // 429 = rate-limited (see backend/src/core/app.ts's global limiter, or
    // guardian.routes.ts's own loginLimiter). express-rate-limit always sets
    // Retry-After (seconds) when standardHeaders is on - surface that
    // instead of a generic message, and never auto-retry a 429.
    if (status === 429) {
      const retrySeconds = Number(err?.response?.headers?.["retry-after"]);
      const baseMsg = err?.response?.data?.message || getText(appText).tooManyRequests;
      const msg =
        Number.isFinite(retrySeconds) && retrySeconds > 0
          ? `${baseMsg} ${getText(appText).retryAfter(localizeDigits(retrySeconds, getLang()))}`
          : baseMsg;
      useToastStore.getState().push("error", msg);
      return Promise.reject(err);
    }

    const msg = err?.response?.data?.message || err?.message || getText(commonText).somethingWentWrong;
    useToastStore.getState().push("error", msg);

    return Promise.reject(err);
  },
);

export default guardianApi;
