import { BadRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";

const invalidPhone = () =>
  new BadRequestError(t({ bn: "সঠিক মোবাইল নম্বর দিন", en: "Enter a valid mobile number" }));

/** Bangladeshi numbers -> 01XXXXXXXXX (so one person is always one number);
 * other countries' numbers -> 8-15 plain digits. Anything else is rejected. */
export const normalizeSmsPhone = (raw: unknown): string => {
  const digits = String(raw ?? "")
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/[\s()+-]/g, "");
  const bd = /^(?:(?:00)?88)?(01[3-9]\d{8})$/.exec(digits);
  if (bd) return bd[1];
  if (/^(?:(?:00)?88)?01/.test(digits) || !/^\d{8,15}$/.test(digits)) throw invalidPhone();
  return digits;
};
