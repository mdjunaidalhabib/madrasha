import { z } from "zod";
import { vmsg } from "../../shared/validators/messages";
import { dayStr, id, monthStr, nullableText, optionalId, positiveAmount, requiredText, text } from "./donor-member.dto";
import { DONOR_FREQUENCIES } from "./donor-member.rules";

/** Account rows one apply request may link (all items together). */
export const MAX_IMPORT_ACCOUNT_IDS = 5000;
/** Items (donor groups) one apply request may carry. */
export const MAX_IMPORT_ITEMS = 1000;

const optionalDay = dayStr.optional().or(z.literal("").transform(() => undefined));

export const candidatesQuerySchema = z.object({
  from: optionalDay,
  to: optionalDay,
  fund: text,
  search: text,
  minCount: z.coerce.number().int().min(1).max(100_000).default(1).or(z.literal("").transform(() => 1)),
});
export type CandidatesQuery = z.infer<typeof candidatesQuerySchema>;

const frequency = z.enum(DONOR_FREQUENCIES, {
  errorMap: () => ({ message: vmsg({ bn: "চাঁদার মেয়াদ নির্বাচন করুন", en: "Select a frequency" }) }),
});

const createSchema = z.object({
  name: requiredText(200, { bn: "সদস্যের নাম দিন", en: "Member name is required" }),
  phone: nullableText(30),
  address: nullableText(255),
  typeId: optionalId,
  areaId: optionalId,
  collectorId: optionalId,
  /** Omitted / null = no pledge (old donors are history only until a pledge is set). */
  pledge: z
    .union([
      z.object({
        amount: positiveAmount,
        frequency: frequency.optional(),
        startMonth: monthStr.optional(),
      }),
      z.null(),
    ])
    .optional(),
});
export type ImportCreateInput = z.infer<typeof createSchema>;

const itemSchema = z
  .object({
    accountIds: z
      .array(id)
      .min(1, vmsg({ bn: "অন্তত একটি এন্ট্রি দিন", en: "Give at least one entry" }))
      .max(MAX_IMPORT_ACCOUNT_IDS),
    memberNo: z.coerce.number().int().positive().max(2_000_000_000).optional(),
    create: createSchema.optional(),
  })
  .refine((item) => (item.memberNo ? 1 : 0) + (item.create ? 1 : 0) === 1, {
    message: vmsg({ bn: "প্রতিটি দাতার জন্য হয় বিদ্যমান সদস্য নং, নয়তো নতুন সদস্যের তথ্য দিন", en: "Give either memberNo or create for every item" }),
  });

export const applyBodySchema = z.object({
  items: z
    .array(itemSchema)
    .min(1, vmsg({ bn: "কোনো দাতা নির্বাচন করা হয়নি", en: "No donor selected" }))
    .max(MAX_IMPORT_ITEMS),
});
export type ApplyBody = z.infer<typeof applyBodySchema>;
export type ApplyItem = ApplyBody["items"][number];
