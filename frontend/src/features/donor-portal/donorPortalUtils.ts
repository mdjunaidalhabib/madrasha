import { formatCurrency, formatDate, type Lang } from "@madrasha/shared-ui/src/i18n";
import { getTenantDonorBase } from "../../utils/tenantSlug";

export const donorBase = (slug: string) => getTenantDonorBase(slug);

/** Bangla digits → ASCII, strip spaces/dashes/brackets (like the guardian login). */
export function normalizeDonorPhone(value: string) {
  return value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6)).replace(/[\s()-]/g, "");
}

export function validateDonorLogin(phone: string, password: string) {
  const normalized = normalizeDonorPhone(phone);
  return {
    phone: !normalized ? "phoneRequired" : !/^\+?\d{7,15}$/.test(normalized) ? "phoneInvalid" : null,
    password: !password.trim() ? "passwordRequired" : null,
  } as const;
}

/** Last 4 digits of a phone - the default first-login password. */
export const lastFour = (phone: string | null | undefined) => normalizeDonorPhone(phone || "").replace(/\D/g, "").slice(-4);

/** Retry seconds for a locked/rate-limited login (DONOR_LOGIN_LOCKED or any *_LOGIN_LOCKED, or 429). */
export function getDonorLoginRetrySeconds(response: { status?: number; data?: any; headers?: any } | undefined) {
  const code = String(response?.data?.code || "");
  if (!response || (!code.endsWith("LOGIN_LOCKED") && response.status !== 429)) return 0;
  const seconds = Number(response.data?.retryAfterSeconds ?? response.headers?.["retry-after"]);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const deadline = Date.parse(response.data?.lockedUntil || "");
  return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
}

/** Today in Asia/Dhaka as "YYYY-MM-DD". */
export function dhakaToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export const money = (value: number | string | null | undefined, lang: Lang) => formatCurrency(Number(value) || 0, lang);

/** "YYYY-MM-DD" → localized long date (no timezone shift). */
export const day = (value: string | null | undefined, lang: Lang) =>
  value ? formatDate(`${value.slice(0, 10)}T00:00:00`, lang, { day: "numeric", month: "long", year: "numeric" }) : "";

/** "YYYY-MM" → localized "month year". */
export const monthLabel = (value: string, lang: Lang) =>
  formatDate(`${value.slice(0, 7)}-01T00:00:00`, lang, { month: "short", year: "numeric" });
