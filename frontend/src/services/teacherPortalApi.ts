import axios, { type AxiosResponse } from "axios";
import { attachLanguageHeader, commonText, getLang, getText, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import { appText } from "../app/app.text";
import { useTeacherAuthStore } from "../store/teacherAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { showSmsReport } from "@madrasha/shared-ui/src/utils/smsReportToast";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { getTenantSlugFromPath, getTenantTeacherBase } from "../utils/tenantSlug";
import { tenantBlockFromError } from "@madrasha/shared-ui/src/components/ui/TenantBlockedScreen";

// Own axios instance (see guardianApi.ts for why): the teacher token must
// never go to admin/guardian calls, and a teacher 401 must only end the
// teacher session and send them to the teacher login page.
const teacherPortalApi = axios.create({ baseURL: API_BASE_URL });
attachLanguageHeader(teacherPortalApi);

teacherPortalApi.interceptors.request.use((config) => {
  const token = useTeacherAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const tenantSlug = getTenantSlugFromPath();
  if (tenantSlug) config.headers["X-Madrasa-Slug"] = tenantSlug;
  return config;
});

/** sessionStorage key TeacherLoginPage reads on mount to explain a
 * mid-session 410/423 (institution suspended/deleted). */
export const TEACHER_TENANT_BLOCK_STORAGE_KEY = "ems:teacher-tenant-block";

teacherPortalApi.interceptors.response.use(
  (res) => {
    showSmsReport(res);
    return res;
  },
  (err) => {
    if (axios.isCancel(err)) return Promise.reject(err);
    const status = err?.response?.status;

    if (status === 401 || status === 410 || status === 423) {
      const wasLoggedIn = !!useTeacherAuthStore.getState().token;
      useTeacherAuthStore.getState().logout();
      if (wasLoggedIn && typeof window !== "undefined") {
        if ((status === 410 && err?.response?.data?.code !== "TENANT_NOT_FOUND") || status === 423) {
          try {
            window.sessionStorage.setItem(TEACHER_TENANT_BLOCK_STORAGE_KEY, JSON.stringify(tenantBlockFromError(err)));
          } catch {
            // storage is optional
          }
        }
        window.location.href = `${getTenantTeacherBase(getTenantSlugFromPath())}/login`;
        return Promise.reject(err);
      }
    }

    // Password change still pending: send the teacher to that page.
    if (status === 403 && err?.response?.data?.code === "TEACHER_PASSWORD_CHANGE_REQUIRED") {
      useTeacherAuthStore.getState().updateTeacher({ mustChangePassword: true });
      if (typeof window !== "undefined") {
        window.location.href = `${getTenantTeacherBase(getTenantSlugFromPath())}/change-password`;
      }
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

/** `{ success, data }` -> data (falls back to the body for spread replies). */
export function unwrap<T = any>(res: AxiosResponse): T {
  const body = res?.data;
  return (body && typeof body === "object" && "data" in body ? body.data : body) as T;
}

export default teacherPortalApi;
