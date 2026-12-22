import { z } from "zod";
import { vmsg } from "../../shared/validators/messages";
import {
  dayStr,
  id as idSchema,
  monthStr,
  nullableDay,
  nullableText,
  optionalId,
  requiredText,
} from "./donor-member.dto";
import { MAX_BOOK_LEAVES, RECEIPT_BOOK_STATUSES } from "./donor-member-ops.rules";

const memberNoList = z
  .array(z.coerce.number().int().positive())
  .min(1, vmsg({ bn: "অন্তত একজন সদস্য নির্বাচন করুন", en: "Select at least one member" }))
  .max(5000);

const emptyToUndefined = z.literal("").transform(() => undefined);

/* ================= areas ================= */

export const areaBodySchema = z.object({
  name: requiredText(120, { bn: "এলাকার নাম দিন", en: "Area name is required" }),
  defaultCollectorId: optionalId,
  isActive: z.boolean().optional(),
});
export type AreaBody = z.infer<typeof areaBodySchema>;

export const idOrderSchema = z.object({
  ids: z.array(idSchema).min(1, vmsg({ bn: "ক্রম দিন", en: "Order is required" })).max(1000),
});

export const assignAreaCollectorSchema = z.object({
  /** null = remove the collector from the area's members. */
  collectorId: z.union([idSchema, z.null()]),
  onlyUnassigned: z.boolean().optional().default(false),
});
export type AssignAreaCollectorBody = z.infer<typeof assignAreaCollectorSchema>;

/* ================= collectors ================= */

export const collectorBodySchema = z.object({
  name: requiredText(200, { bn: "আদায়কারীর নাম দিন", en: "Collector name is required" }),
  phone: nullableText(30),
  userId: optionalId,
  isActive: z.boolean().optional(),
  note: nullableText(255),
});
export type CollectorBody = z.infer<typeof collectorBodySchema>;

export const assignMembersSchema = z.object({ memberNos: memberNoList });

export const handoverBodySchema = z.object({
  paymentIds: z
    .array(idSchema)
    .min(1, vmsg({ bn: "অন্তত একটি রসিদ নির্বাচন করুন", en: "Select at least one payment" }))
    .max(5000),
  handedOn: dayStr.optional(),
  note: nullableText(255),
});
export type HandoverBody = z.infer<typeof handoverBodySchema>;

/* ================= receipt books ================= */

const leafNo = (dict: { bn: string; en: string }) =>
  z.coerce.number({ invalid_type_error: vmsg(dict) }).int(vmsg(dict)).positive(vmsg(dict)).max(2_000_000_000, vmsg(dict));

export const receiptBookBodySchema = z
  .object({
    bookNo: requiredText(40, { bn: "বই নং দিন", en: "Book no is required" }),
    startNo: leafNo({ bn: "শুরুর পাতা নং সঠিক নয়", en: "Invalid start no" }),
    endNo: leafNo({ bn: "শেষ পাতা নং সঠিক নয়", en: "Invalid end no" }),
    collectorId: optionalId,
    issuedOn: nullableDay,
    status: z
      .enum(RECEIPT_BOOK_STATUSES, { errorMap: () => ({ message: vmsg({ bn: "বইয়ের অবস্থা সঠিক নয়", en: "Invalid book status" }) }) })
      .optional(),
    note: nullableText(255),
  })
  .refine((b) => b.endNo >= b.startNo, {
    path: ["endNo"],
    message: vmsg({ bn: "শেষ পাতা নং শুরুর পাতা নং-এর চেয়ে ছোট হতে পারে না", en: "End no must not be below start no" }),
  })
  .refine((b) => b.endNo - b.startNo + 1 <= MAX_BOOK_LEAVES, {
    path: ["endNo"],
    message: vmsg({ bn: `একটি বইয়ে সর্বোচ্চ ${MAX_BOOK_LEAVES} পাতা`, en: `At most ${MAX_BOOK_LEAVES} leaves per book` }),
  });
export type ReceiptBookBody = z.infer<typeof receiptBookBodySchema>;

export const voidBodySchema = z.object({
  leafNo: leafNo({ bn: "পাতা নং সঠিক নয়", en: "Invalid leaf no" }),
  reason: requiredText(255, { bn: "বাতিলের কারণ লিখুন", en: "Reason is required" }),
});
export type VoidBody = z.infer<typeof voidBodySchema>;

/* ================= reminders ================= */

export const reminderSettingsSchema = z.object({
  autoEnabled: z.boolean(),
  dayOfMonth: z.coerce
    .number()
    .int()
    .min(1, vmsg({ bn: "দিন ১ থেকে ২৮-এর মধ্যে দিন", en: "Day must be 1-28" }))
    .max(28, vmsg({ bn: "দিন ১ থেকে ২৮-এর মধ্যে দিন", en: "Day must be 1-28" })),
  minDueMonths: z.coerce
    .number()
    .int()
    .min(1, vmsg({ bn: "অন্তত ১ মাস", en: "At least 1" }))
    .max(120, vmsg({ bn: "সর্বোচ্চ ১২০", en: "At most 120" })),
  /** null/"" = default text. */
  template: nullableText(1000),
});
export type ReminderSettingsBody = z.infer<typeof reminderSettingsSchema>;

export const reminderTargetSchema = z.object({
  /** Omitted = every eligible member (after the filters). */
  memberNos: z.array(z.coerce.number().int().positive()).max(5000).optional(),
  minDueMonths: z.coerce.number().int().min(1).max(120).optional(),
  areaId: optionalId,
  collectorId: optionalId,
  /** Preview a template that is not saved yet. */
  template: nullableText(1000),
});
export type ReminderTargetBody = z.infer<typeof reminderTargetSchema>;

export const reminderLogsQuerySchema = z.object({
  month: monthStr.optional().or(emptyToUndefined),
  status: z.enum(["SENT", "FAILED", "SKIPPED"]).optional().or(emptyToUndefined),
  kind: z.enum(["AUTO", "MANUAL"]).optional().or(emptyToUndefined),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});
export type ReminderLogsQuery = z.infer<typeof reminderLogsQuerySchema>;

/* ================= reports ================= */

export const collectorsReportQuerySchema = z.object({
  from: dayStr.optional().or(emptyToUndefined),
  to: dayStr.optional().or(emptyToUndefined),
});
export type CollectorsReportQuery = z.infer<typeof collectorsReportQuerySchema>;
