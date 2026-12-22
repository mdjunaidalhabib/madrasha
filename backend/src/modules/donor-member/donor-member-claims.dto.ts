import { z } from "zod";
import { CLAIM_DEFAULT_PAGE_SIZE, CLAIM_MAX_PAGE_SIZE } from "../donor-portal/donor-portal.constants";
import { dayStr, nullableText, positiveAmount, requiredText } from "./donor-member.dto";

export const claimListQuerySchema = z.object({
  status: z
    .enum(["PENDING", "APPROVED", "REJECTED"])
    .optional()
    .or(z.literal("").transform(() => undefined)),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(CLAIM_MAX_PAGE_SIZE).optional().default(CLAIM_DEFAULT_PAGE_SIZE),
});
export type ClaimListQuery = z.infer<typeof claimListQuerySchema>;

/** Approve: every field optional - defaults come from the claim / member type. */
export const approveClaimSchema = z.object({
  amount: positiveAmount.optional(),
  paidOn: dayStr.optional(),
  fundName: nullableText(120),
  categoryName: nullableText(120),
  sendSms: z.boolean().optional().default(false),
});
export type ApproveClaimBody = z.infer<typeof approveClaimSchema>;

export const rejectClaimSchema = z.object({
  reason: requiredText(255, { bn: "বাতিলের কারণ লিখুন", en: "Enter the reason" }),
  sendSms: z.boolean().optional().default(false),
});
export type RejectClaimBody = z.infer<typeof rejectClaimSchema>;
