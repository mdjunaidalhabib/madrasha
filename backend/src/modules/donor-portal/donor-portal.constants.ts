/**
 * দাতা সদস্য পোর্টাল - login works exactly like the guardian portal (phone +
 * password, default password = last 4 digits of the phone, must change after
 * the first login, admin can reset). Lockout values are the guardian ones.
 */
export {
  ACCOUNT_LOCKOUT_DURATION_MS,
  DEFAULT_PASSWORD_SUFFIX_LENGTH,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from "../guardian/guardian.constants";

export const DONOR_TOKEN_TYPE = "donor";
export const DONOR_PORTAL_TOKEN_EXPIRY = "30d";

/** New password rules (change-password). */
export const DONOR_MIN_PASSWORD_LENGTH = 6;
export const DONOR_MAX_PASSWORD_LENGTH = 100;

/* ================= online claims ================= */

export const CLAIM_METHODS = ["bkash", "nagad", "rocket", "bank", "other"] as const;
export type ClaimMethod = (typeof CLAIM_METHODS)[number];
/** paidOn may be at most this many days in the past. */
export const CLAIM_MAX_AGE_DAYS = 60;
/** At most this many PENDING claims per member at a time. */
export const CLAIM_MAX_PENDING_PER_MEMBER = 5;
export const CLAIM_MAX_AMOUNT = 10_000_000;

export const CLAIM_DEFAULT_PAGE_SIZE = 50;
export const CLAIM_MAX_PAGE_SIZE = 200;

/** Activity log entities - all in the "donor-members" family, so the
 * auto-logger skips its generic fallback row (sameActivityModule). */
export const DONOR_PORTAL_ACTIVITY = {
  CLAIM_APPROVE: "donor-members/claims/approve",
  CLAIM_REJECT: "donor-members/claims/reject",
  PORTAL_SETTINGS: "donor-members/portal/settings",
  PORTAL_RESET: "donor-members/portal/reset-password",
} as const;

/** Error codes the portal frontend reacts to. */
export const DONOR_PORTAL_CODES = {
  PORTAL_DISABLED: "PORTAL_DISABLED",
  PASSWORD_CHANGE_REQUIRED: "DONOR_PASSWORD_CHANGE_REQUIRED",
  LOGIN_INVALID: "DONOR_LOGIN_INVALID",
  LOGIN_LOCKED: "DONOR_LOGIN_LOCKED",
  LOGIN_RATE_LIMITED: "DONOR_LOGIN_RATE_LIMITED",
  CLAIM_DISABLED: "CLAIM_DISABLED",
  DUPLICATE_TRX: "DUPLICATE_TRX",
  TOO_MANY_PENDING: "TOO_MANY_PENDING_CLAIMS",
  CLAIM_NOT_PENDING: "CLAIM_NOT_PENDING",
} as const;
