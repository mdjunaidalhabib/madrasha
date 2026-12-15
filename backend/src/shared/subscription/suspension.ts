import { BadRequestError } from "../errors";
import { t } from "../i18n";

/**
 * Why a super admin suspended an institution. The reason (and the optional
 * note) is shown ONLY to the institution's account owner - staff, guardians
 * and website visitors always get a neutral "temporarily unavailable" message,
 * so a billing/policy matter never becomes public.
 */
export const SUSPENSION_REASONS = ["PAYMENT_DUE", "OWNER_REQUEST", "POLICY_VIOLATION", "OTHER"] as const;
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number];

export const SUSPENSION_NOTE_MAX = 500;

export const isSuspensionReason = (value: unknown): value is SuspensionReason =>
  (SUSPENSION_REASONS as readonly string[]).includes(String(value));

export interface SuspendInput {
  reason: SuspensionReason;
  note: string | null;
}

/** Validates the super admin's suspend form. An old client that sends no body
 * still works: reason falls back to OTHER. */
export function parseSuspendInput(body: unknown): SuspendInput {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const reason = raw.reason == null || raw.reason === "" ? "OTHER" : String(raw.reason).toUpperCase();
  if (!isSuspensionReason(reason)) {
    throw new BadRequestError(t({ bn: "স্থগিতের কারণ সঠিক নয়", en: "Invalid suspension reason" }));
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > SUSPENSION_NOTE_MAX) {
    throw new BadRequestError(
      t({
        bn: `নোট সর্বোচ্চ ${SUSPENSION_NOTE_MAX} অক্ষরের হতে পারে`,
        en: `The note can be at most ${SUSPENSION_NOTE_MAX} characters`,
      }),
    );
  }
  return { reason: reason as SuspensionReason, note: note || null };
}

export const PUBLIC_CONTACT_SELECT = {
  name: true,
  address: true,
  reportLogo: true,
  brandingPhones: true,
  brandingEmails: true,
} as const;

/** Public contact of an institution, safe for any visitor: exactly what its own
 * website already shows (branding phones/emails - never the private `phone`/
 * `email` columns, which are the super admin's contact). Used on block and
 * maintenance screens so people know whom to call, without saying why. */
export function publicInstitutionContact(m: {
  name?: string | null;
  address?: string | null;
  reportLogo?: string | null;
  brandingPhones?: string[] | null;
  brandingEmails?: string[] | null;
}) {
  return {
    name: m.name || null,
    address: m.address || null,
    logo_url: m.reportLogo || null,
    phones: (m.brandingPhones ?? []).filter(Boolean).slice(0, 3),
    emails: (m.brandingEmails ?? []).filter(Boolean).slice(0, 2),
  };
}
