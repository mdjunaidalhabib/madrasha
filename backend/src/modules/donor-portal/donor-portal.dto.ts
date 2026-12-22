import { z } from "zod";
import { vmsg } from "../../shared/validators/messages";
import { dayStr, positiveAmount } from "../donor-member/donor-member.dto";
import { CLAIM_MAX_AMOUNT, CLAIM_METHODS, DONOR_MAX_PASSWORD_LENGTH, DONOR_MIN_PASSWORD_LENGTH } from "./donor-portal.constants";

export { parseDto } from "../donor-member/donor-member.dto";

export const loginSchema = z.object({
  phone: z.string().trim().min(1, vmsg({ bn: "মোবাইল নম্বর দিন", en: "Enter the mobile number" })).max(40),
  password: z.string().min(1, vmsg({ bn: "পাসওয়ার্ড দিন", en: "Enter the password" })).max(DONOR_MAX_PASSWORD_LENGTH),
});
export type LoginBody = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, vmsg({ bn: "বর্তমান পাসওয়ার্ড দিন", en: "Enter the current password" })).max(DONOR_MAX_PASSWORD_LENGTH),
  newPassword: z
    .string()
    .min(DONOR_MIN_PASSWORD_LENGTH, vmsg({ bn: "নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে", en: "New password must be at least 6 characters" }))
    .max(DONOR_MAX_PASSWORD_LENGTH, vmsg({ bn: "পাসওয়ার্ড অনেক বড়", en: "Password is too long" })),
});
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

const optionalText = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => {
      const s = (v ?? "").trim();
      return s ? s.slice(0, max) : null;
    });

export const claimBodySchema = z
  .object({
    amount: positiveAmount.refine((n) => n <= CLAIM_MAX_AMOUNT, vmsg({ bn: "টাকার পরিমাণ অনেক বেশি", en: "Amount is too large" })),
    method: z.enum(CLAIM_METHODS, { errorMap: () => ({ message: vmsg({ bn: "পেমেন্টের মাধ্যম নির্বাচন করুন", en: "Choose a payment method" }) }) }),
    senderNumber: optionalText(40),
    trxId: z
      .union([z.string(), z.null()])
      .optional()
      .transform((v) => {
        const s = (v ?? "").replace(/\s+/g, "").toUpperCase();
        return s || null;
      })
      .refine((v) => v === null || (v.length <= 80 && /^[A-Z0-9\-_/.#]+$/.test(v)), vmsg({ bn: "ট্রানজেকশন আইডি সঠিক নয়", en: "Invalid transaction ID" })),
    paidOn: dayStr,
    note: optionalText(500),
  })
  .superRefine((body, ctx) => {
    if (body.method !== "other" && !body.trxId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["trxId"], message: vmsg({ bn: "ট্রানজেকশন আইডি (TrxID) দিন", en: "Enter the transaction ID (TrxID)" }) });
    }
  });
export type ClaimBody = z.infer<typeof claimBodySchema>;

/* ================= admin ================= */

export const portalSettingsSchema = z.object({
  enabled: z.boolean(),
  allowOnlineClaim: z.boolean().optional().default(true),
  payInstructions: optionalText(4000),
});
export type PortalSettingsBody = z.infer<typeof portalSettingsSchema>;
