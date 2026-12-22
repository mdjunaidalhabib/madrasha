import { createHash } from "crypto";
import { DEFAULT_PASSWORD_SUFFIX_LENGTH, DONOR_TOKEN_TYPE } from "./donor-portal.constants";

/** JWT payload of a donor portal session. */
export interface DonorPortalToken {
  type: typeof DONOR_TOKEN_TYPE;
  accountId: number;
  madrasaId: number;
  credentialVersion: string;
}

/** Authenticated donor session (set on res.locals.donorPortal by donorPortalAuth). */
export interface DonorPortalSession {
  accountId: number;
  madrasaId: number;
  phone: string;
}

// Bind sessions to the current credential so changing/resetting the password
// revokes older tokens (same scheme as guardian-session.ts).
export const donorCredentialVersion = (passwordHash: string) => createHash("sha256").update(passwordHash).digest("hex");

/** 01XXXXXXXXX, or null when it is not a valid Bangladeshi mobile number.
 * Accepts +880 / 880 prefixes, spaces, dashes and a missing leading 0. */
export function normalizeBdMobile(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("880")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

/** First password of a portal account = last 4 digits of its phone. */
export const defaultDonorPassword = (phone: string) => phone.slice(-DEFAULT_PASSWORD_SUFFIX_LENGTH);
