/** Demo form rules — the same checks the server makes in
 * backend/src/modules/leads/lead.validation.ts (createLeadSchema). Keep the
 * two in step: name 2–100, institution 2–180, phone = BD mobile, email
 * optional (≤ 200, valid format when given), consent required. */

export const NAME_MAX = 100;
export const INSTITUTION_MAX = 180;
export const EMAIL_MAX = 200;

/** Bangla or English digits, +880 / 880 / 00880, spaces, hyphens and
 * brackets → 01XXXXXXXXX (what is saved). */
export function normalizeBdPhone(value: string): string {
  const digits = value
    .replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/[\s()+-]/g, "");
  return digits.replace(/^(?:0088|88)(01)/, "$1");
}

export const isValidBdPhone = (value: string) => /^01[3-9]\d{8}$/.test(normalizeBdPhone(value));

export const isValidEmail = (value: string) =>
  value.length <= EMAIL_MAX && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
