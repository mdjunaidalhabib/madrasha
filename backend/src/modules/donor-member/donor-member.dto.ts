import { z, ZodTypeAny } from "zod";
import { ValidationError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { localizeZodFlatten, vmsg } from "../../shared/validators/messages";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./donor-member.constants";
import { DONOR_FREQUENCIES, DONOR_STATUSES, isValidMonth } from "./donor-member.rules";

export const parseDto = <S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ValidationError(
      t({ bn: "তথ্য যাচাই ব্যর্থ হয়েছে", en: "Validation failed" }),
      localizeZodFlatten(result.error.flatten()),
    );
  }
  return result.data;
};

export const id = z.coerce.number().int().positive();
export const optionalId = z
  .union([id, z.null(), z.literal("")])
  .optional()
  .transform((v) => (v === "" ? null : v));

const isValidDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

export const dayStr = z
  .string()
  .trim()
  .refine(isValidDay, vmsg({ bn: "তারিখ YYYY-MM-DD ফরম্যাটে দিন", en: "Date must be YYYY-MM-DD" }));

export const nullableDay = z
  .union([dayStr, z.null(), z.literal("")])
  .optional()
  .transform((v) => (v === "" ? null : v));

export const monthStr = z
  .string()
  .trim()
  .refine(isValidMonth, vmsg({ bn: "মাস YYYY-MM ফরম্যাটে দিন", en: "Month must be YYYY-MM" }));

/** Trimmed text; "" becomes null. */
export const nullableText = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === null ? null : v.trim() || null))
    .refine((v) => v == null || v.length <= max, vmsg({ bn: `সর্বোচ্চ ${max} অক্ষর`, en: `At most ${max} characters` }));

export const requiredText = (max: number, dict: { bn: string; en: string }) =>
  z
    .string({ required_error: vmsg(dict), invalid_type_error: vmsg(dict) })
    .trim()
    .min(1, vmsg(dict))
    .max(max, vmsg({ bn: `সর্বোচ্চ ${max} অক্ষর`, en: `At most ${max} characters` }));

const frequency = z.enum(DONOR_FREQUENCIES, {
  errorMap: () => ({ message: vmsg({ bn: "চাঁদার মেয়াদ নির্বাচন করুন", en: "Select a frequency" }) }),
});
const status = z.enum(DONOR_STATUSES, {
  errorMap: () => ({ message: vmsg({ bn: "সদস্যের অবস্থা সঠিক নয়", en: "Invalid member status" }) }),
});

const money = (dict: { bn: string; en: string }, min: number) =>
  z.coerce
    .number({ invalid_type_error: vmsg(dict) })
    .refine((v) => Number.isFinite(v) && v >= min, vmsg(dict))
    .refine((v) => v <= 9_999_999_999.99, vmsg({ bn: "পরিমাণ অনেক বড়", en: "Amount is too large" }))
    .transform((v) => Math.round(v * 100) / 100);

export const positiveAmount = money({ bn: "সঠিক টাকার পরিমাণ দিন", en: "Enter a valid amount" }, 0.01);
const nonNegativeAmount = money({ bn: "সঠিক টাকার পরিমাণ দিন", en: "Enter a valid amount" }, 0);

/* ================= types ================= */

export const typeBodySchema = z.object({
  name: requiredText(120, { bn: "ধরণের নাম দিন", en: "Type name is required" }),
  frequency,
  defaultAmount: nonNegativeAmount.default(0),
  fundName: nullableText(120),
  categoryName: nullableText(120),
  isActive: z.boolean().optional(),
});
export type TypeBody = z.infer<typeof typeBodySchema>;

export const typeOrderSchema = z.object({
  ids: z.array(id).min(1, vmsg({ bn: "ক্রম দিন", en: "Order is required" })).max(500),
});

/* ================= members ================= */

const pledgeInputSchema = z.object({
  amount: positiveAmount.optional(),
  frequency: frequency.optional(),
  startMonth: monthStr.optional(),
});
export type PledgeInput = z.infer<typeof pledgeInputSchema>;

const memberFields = {
  memberNo: z.coerce
    .number()
    .int()
    .positive(vmsg({ bn: "সদস্য নং সঠিক নয়", en: "Invalid member no" }))
    .max(2_000_000_000)
    .optional(),
  typeId: optionalId,
  name: requiredText(200, { bn: "সদস্যের নাম দিন", en: "Member name is required" }),
  phone: nullableText(30),
  altPhone: nullableText(30),
  address: nullableText(255),
  /** Legacy free text - an unknown name auto-creates the area. areaId wins when both are sent. */
  area: nullableText(120),
  areaId: optionalId,
  /** Omitted on create = the area's default collector. */
  collectorId: optionalId,
  photoUrl: nullableText(500),
  referenceName: nullableText(200),
  joinDate: nullableDay,
  status: status.optional(),
  smsOptIn: z.boolean().optional(),
  note: nullableText(500),
};

export const createMemberSchema = z.object({
  ...memberFields,
  /** Omitted = from the type's defaults (if any); null = no pledge. */
  pledge: z.union([pledgeInputSchema, z.null()]).optional(),
});
export type CreateMemberBody = z.infer<typeof createMemberSchema>;

export const updateMemberSchema = z.object(memberFields);
export type UpdateMemberBody = z.infer<typeof updateMemberSchema>;

export const pledgeBodySchema = z.object({
  amount: positiveAmount,
  frequency,
  startMonth: monthStr,
});
export type PledgeBody = z.infer<typeof pledgeBodySchema>;

export const waiverBodySchema = z.object({
  periodStart: monthStr,
  reason: requiredText(255, { bn: "মাফের কারণ লিখুন", en: "Reason is required" }),
});
export type WaiverBody = z.infer<typeof waiverBodySchema>;

export const text = z.string().trim().max(100).optional().transform((v) => v || undefined);

export const listQuerySchema = z.object({
  search: text,
  status: status.optional().or(z.literal("").transform(() => undefined)),
  typeId: id.optional().or(z.literal("").transform(() => undefined)),
  area: text,
  areaId: id.optional().or(z.literal("").transform(() => undefined)),
  collectorId: id.optional().or(z.literal("").transform(() => undefined)),
  due: z.enum(["only"]).optional().or(z.literal("").transform(() => undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

/* ================= payments ================= */

export const paymentBodySchema = z.object({
  amount: positiveAmount,
  paidOn: dayStr.optional(),
  method: nullableText(80),
  note: nullableText(500),
  fundName: nullableText(120),
  categoryName: nullableText(120),
  sendSms: z.boolean().optional().default(false),
  /** আদায়কারী who received the money. Omitted = the member's collector; forced for an own-scoped collector. */
  collectorId: optionalId,
  /** Manual receipt book leaf. bookId omitted = resolved from bookReceiptNo. */
  bookId: optionalId,
  bookReceiptNo: z
    .union([z.coerce.number().int().positive(vmsg({ bn: "রসিদ বইয়ের পাতা নং সঠিক নয়", en: "Invalid receipt leaf no" })).max(2_000_000_000), z.null(), z.literal("")])
    .optional()
    .transform((v) => (v === "" ? null : v)),
  /** Accept a leaf of a book assigned to another collector (donor_member.manage only). */
  force: z.boolean().optional().default(false),
});
export type PaymentBody = z.infer<typeof paymentBodySchema>;

/* ================= reports ================= */

export const duesQuerySchema = z.object({
  area: text,
  areaId: id.optional().or(z.literal("").transform(() => undefined)),
  collectorId: id.optional().or(z.literal("").transform(() => undefined)),
  typeId: id.optional().or(z.literal("").transform(() => undefined)),
  minMonths: z.coerce.number().int().min(1).max(1200).optional().or(z.literal("").transform(() => undefined)),
});
export type DuesQuery = z.infer<typeof duesQuerySchema>;

export const collectionQuerySchema = z.object({
  from: dayStr.optional().or(z.literal("").transform(() => undefined)),
  to: dayStr.optional().or(z.literal("").transform(() => undefined)),
  groupBy: z.enum(["month", "type", "area", "collector"]).default("month"),
  areaId: id.optional().or(z.literal("").transform(() => undefined)),
  collectorId: id.optional().or(z.literal("").transform(() => undefined)),
});
export type CollectionQuery = z.infer<typeof collectionQuerySchema>;

export const positiveIntParam = (value: unknown, label = "id"): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError(t({ bn: `${label} সঠিক নয়`, en: `${label} is invalid` }));
  return n;
};
