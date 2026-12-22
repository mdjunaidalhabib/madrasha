import axios, { type AxiosResponse } from "axios";
import { attachLanguageHeader, commonText, getLang, getText, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { tenantBlockFromError } from "@madrasha/shared-ui/src/components/ui/TenantBlockedScreen";
import { appText } from "../../app/app.text";
import { getTenantDonorBase, getTenantSlugFromPath } from "../../utils/tenantSlug";
import { getDonorSession, markDonorMustChange, useDonorSessionStore } from "./donorPortalSession";
import type {
  DonorClaim,
  DonorClaimBody,
  DonorLoginResult,
  DonorMe,
  DonorPortalConfig,
  DonorPortalStatement,
  DonorReceipt,
} from "./donorPortal.types";

// Own axios instance (like guardianApi.ts): the donor bearer token must never
// leak into guardian/admin requests, and a donor 401 must only end the donor
// session.
const donorApi = axios.create({ baseURL: API_BASE_URL });
attachLanguageHeader(donorApi);

/** sessionStorage key DonorLoginPage reads to show TenantBlockedScreen after a
 * mid-session 410/423 redirect (same idea as the guardian portal). */
export const DONOR_TENANT_BLOCK_STORAGE_KEY = "ems:donor-tenant-block";

donorApi.interceptors.request.use((config) => {
  const slug = getTenantSlugFromPath();
  const token = slug ? getDonorSession(slug).token : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (slug) config.headers["X-Madrasa-Slug"] = slug;
  return config;
});

donorApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (axios.isCancel(err)) return Promise.reject(err);
    const status = err?.response?.status;
    const code = err?.response?.data?.code;
    const slug = getTenantSlugFromPath();
    const isLogin = String(err?.config?.url || "").endsWith("/login");

    if (status === 401 || status === 410 || status === 423) {
      const wasLoggedIn = !!(slug && getDonorSession(slug).token);
      if (slug) useDonorSessionStore.getState().logout(slug);
      if (wasLoggedIn && !isLogin && typeof window !== "undefined") {
        if ((status === 410 && code !== "TENANT_NOT_FOUND") || status === 423) {
          try {
            window.sessionStorage.setItem(DONOR_TENANT_BLOCK_STORAGE_KEY, JSON.stringify(tenantBlockFromError(err)));
          } catch {
            // ignore storage errors
          }
        }
        window.location.href = `${getTenantDonorBase(slug)}/login`;
        return Promise.reject(err);
      }
    }

    // Forced first-login password change: the auth guard redirects as soon
    // as the session flag flips - no toast.
    if (status === 403 && code === "DONOR_PASSWORD_CHANGE_REQUIRED") {
      if (slug) markDonorMustChange(slug, true);
      return Promise.reject(err);
    }

    // Portal switched off (or institution without the module): the gate
    // shows the friendly notice instead.
    if (status === 403 && code === "PORTAL_DISABLED") {
      if (slug) useDonorSessionStore.getState().setConfig(slug, { status: "disabled" });
      return Promise.reject(err);
    }

    if (err?.config?.silent) return Promise.reject(err);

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

/** Envelope {success, data} - also tolerates top-level payloads (the guardian
 * login answers {success, token, ...} without `data`). */
function unwrap<T>(res: AxiosResponse): T {
  const body = res.data;
  if (body && typeof body === "object" && "data" in body && body.data !== undefined) return body.data as T;
  return body as T;
}

const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const donorPortalApi = {
  getConfig: async () => {
    const config = unwrap<DonorPortalConfig>(await donorApi.get("/donor-portal/config", { silent: true }));
    return {
      enabled: config?.enabled === true,
      allowOnlineClaim: config?.allowOnlineClaim !== false,
      payInstructions: config?.payInstructions || null,
      madrasa: config?.madrasa ?? null,
      methods: Array.isArray(config?.methods) ? config.methods : [],
    } satisfies DonorPortalConfig;
  },
  login: async (phone: string, password: string) =>
    unwrap<DonorLoginResult>(await donorApi.post("/donor-portal/login", { phone, password })),
  changePassword: async (currentPassword: string, newPassword: string) =>
    unwrap<{ token: string }>(
      await donorApi.post("/donor-portal/change-password", { currentPassword, newPassword }),
    ),
  me: async () => unwrap<DonorMe>(await donorApi.get("/donor-portal/me")),
  statement: async (memberNo: number) => {
    const data = unwrap<DonorPortalStatement>(await donorApi.get(`/donor-portal/members/${memberNo}/statement`));
    return {
      ...data,
      periods: data?.periods ?? [],
      payments: (data?.payments ?? []).map((p) => ({ ...p, amount: num(p.amount) })),
      waivers: data?.waivers ?? [],
      totals: {
        pledged: num(data?.totals?.pledged),
        paid: num(data?.totals?.paid),
        waived: num(data?.totals?.waived),
        totalDue: num(data?.totals?.totalDue),
        advanceBalance: num(data?.totals?.advanceBalance),
        legacyPaid: num(data?.totals?.legacyPaid),
      },
    } satisfies DonorPortalStatement;
  },
  receipt: async (paymentId: number) =>
    unwrap<DonorReceipt>(await donorApi.get(`/donor-portal/payments/${paymentId}/receipt`)),
  claims: async () => {
    const data = unwrap<DonorClaim[] | { items: DonorClaim[] }>(await donorApi.get("/donor-portal/claims"));
    return Array.isArray(data) ? data : data?.items ?? [];
  },
  submitClaim: async (memberNo: number, body: DonorClaimBody) =>
    unwrap<DonorClaim>(await donorApi.post(`/donor-portal/members/${memberNo}/claims`, body, { silent: true })),
  logout: async () => {
    await donorApi.post("/donor-portal/logout", undefined, { silent: true });
  },
};

export default donorApi;
