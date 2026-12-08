import { z, ZodTypeAny } from "zod";
import { ValidationError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { localizeZodFlatten, vmsg } from "../../shared/validators/messages";
import {
  DEFAULT_PAGE_LIMIT,
  LIST_TABS,
  MANUAL_ATTENDANCE_STATUSES,
  MATERIAL_KINDS,
  MAX_DURATION_MINUTES,
  MAX_PAGE_LIMIT,
  MIN_DURATION_MINUTES,
  PLATFORMS,
} from "./online-class.constants";
import { isValidDateString, isValidTimeString } from "./online-class.time";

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

const id = z.coerce.number().int().positive();
const optionalId = z
  .union([id, z.null(), z.literal("")])
  .optional()
  .transform((v) => (v === "" ? null : v));

const dateStr = z
  .string()
  .trim()
  .refine(isValidDateString, vmsg({ bn: "তারিখ YYYY-MM-DD ফরম্যাটে দিন", en: "Date must be YYYY-MM-DD" }));

const timeStr = z
  .string()
  .trim()
  .refine(isValidTimeString, vmsg({ bn: "সময় HH:mm (২৪ ঘণ্টা) ফরম্যাটে দিন", en: "Time must be HH:mm (24h)" }));

/** Trimmed text; "" becomes null. */
const nullableText = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === null ? null : v.trim() || null))
    .refine((v) => v == null || v.length <= max, vmsg({ bn: `সর্বোচ্চ ${max} অক্ষর`, en: `At most ${max} characters` }));

const urlText = z
  .string()
  .trim()
  .min(1, vmsg({ bn: "মিটিং লিংক দিন", en: "Meeting link is required" }))
  .max(500, vmsg({ bn: "লিংক সর্বোচ্চ ৫০০ অক্ষর", en: "Link must be at most 500 characters" }));

const duration = z.coerce
  .number()
  .int()
  .min(MIN_DURATION_MINUTES, vmsg({ bn: "ক্লাসের সময় কমপক্ষে ১৫ মিনিট", en: "Duration must be at least 15 minutes" }))
  .max(MAX_DURATION_MINUTES, vmsg({ bn: "ক্লাসের সময় সর্বোচ্চ ২৪০ মিনিট", en: "Duration must be at most 240 minutes" }));

const bool = z.boolean();

const classFields = {
  class_id: id,
  section_id: optionalId,
  book_id: optionalId,
  teacher_id: optionalId,
  title: nullableText(200),
  platform: z.enum(PLATFORMS, { errorMap: () => ({ message: vmsg({ bn: "প্ল্যাটফর্ম নির্বাচন করুন", en: "Select a platform" }) }) }),
  meeting_url: urlText,
  meeting_password: nullableText(100),
  duration_minutes: duration,
  start_time: timeStr,
  sms_reminder: bool.default(false),
  push_reminder: bool.default(false),
  auto_attendance: bool.default(true),
  purdah_notice: bool.default(false),
};

export const createBodySchema = z
  .object({
    ...classFields,
    mode: z.enum(["ONCE", "WEEKLY"]),
    date: dateStr.optional(),
    weekdays: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
    start_date: dateStr.optional(),
    end_date: dateStr.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "ONCE" && !v.date) {
      ctx.addIssue({ code: "custom", path: ["date"], message: vmsg({ bn: "ক্লাসের তারিখ দিন", en: "Date is required" }) });
    }
    if (v.mode === "WEEKLY") {
      if (!v.weekdays?.length) {
        ctx.addIssue({ code: "custom", path: ["weekdays"], message: vmsg({ bn: "অন্তত একটি বার নির্বাচন করুন", en: "Select at least one weekday" }) });
      }
      if (!v.start_date) {
        ctx.addIssue({ code: "custom", path: ["start_date"], message: vmsg({ bn: "শুরুর তারিখ দিন", en: "Start date is required" }) });
      }
      if (!v.end_date) {
        ctx.addIssue({ code: "custom", path: ["end_date"], message: vmsg({ bn: "শেষের তারিখ দিন", en: "End date is required" }) });
      }
    }
  });
export type CreateBody = z.infer<typeof createBodySchema>;

/** Partial CreateBody (no mode/weekdays - unknown keys are stripped). */
export const updateBodySchema = z.object({
  class_id: id.optional(),
  section_id: optionalId,
  book_id: optionalId,
  teacher_id: optionalId,
  title: nullableText(200),
  platform: z.enum(PLATFORMS).optional(),
  meeting_url: urlText.optional(),
  meeting_password: nullableText(100),
  duration_minutes: duration.optional(),
  date: dateStr.optional(),
  start_time: timeStr.optional(),
  sms_reminder: bool.optional(),
  push_reminder: bool.optional(),
  auto_attendance: bool.optional(),
  purdah_notice: bool.optional(),
  apply_to_series: bool.optional().default(false),
});
export type UpdateBody = z.infer<typeof updateBodySchema>;

export const cancelBodySchema = z.object({
  apply_to_series: bool.optional().default(false),
  notify: bool.optional().default(false),
});

export const deleteBodySchema = z.object({ apply_to_series: bool.optional().default(false) });

const sessionScope = z
  .string()
  .trim()
  .regex(/^(active|all|\d+)$/)
  .optional();

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT);
const q = z.string().trim().max(100).optional().transform((v) => v || undefined);

export const listQuerySchema = z.object({
  tab: z.enum(LIST_TABS).default("today"),
  class_id: id.optional(),
  teacher_id: id.optional(),
  q,
  page,
  limit,
  session: sessionScope,
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export const statsQuerySchema = z.object({ session: sessionScope });

export const recordingsQuerySchema = z.object({ class_id: id.optional(), q, page, limit, session: sessionScope });
export type RecordingsQuery = z.infer<typeof recordingsQuerySchema>;

export const reportQuerySchema = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
  class_id: id.optional(),
  session: sessionScope,
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export const attendanceBodySchema = z.object({
  rows: z
    .array(z.object({ student_id: id, status: z.enum(MANUAL_ATTENDANCE_STATUSES) }))
    .min(1, vmsg({ bn: "অন্তত একজন শিক্ষার্থীর হাজিরা দিন", en: "Provide at least one row" }))
    .max(1000),
});
export type AttendanceBody = z.infer<typeof attendanceBodySchema>;

export const recordingBodySchema = z.object({
  recording_url: z
    .union([z.string().trim().max(500, vmsg({ bn: "লিংক সর্বোচ্চ ৫০০ অক্ষর", en: "Link must be at most 500 characters" })), z.null()])
    .transform((v) => (v ? v : null)),
});

export const materialBodySchema = z
  .object({
    kind: z.enum(MATERIAL_KINDS),
    title: z
      .string()
      .trim()
      .min(1, vmsg({ bn: "শিরোনাম দিন", en: "Title is required" }))
      .max(200, vmsg({ bn: "শিরোনাম সর্বোচ্চ ২০০ অক্ষর", en: "Title must be at most 200 characters" })),
    url: z.union([z.string().trim().max(1000), z.null()]).optional().transform((v) => v || null),
    body: z.union([z.string().trim().max(20000), z.null()]).optional().transform((v) => v || null),
    file_size: z.union([z.coerce.number().int().min(0).max(2_000_000_000), z.null()]).optional().transform((v) => v ?? null),
  })
  .superRefine((v, ctx) => {
    if ((v.kind === "FILE" || v.kind === "LINK") && !v.url) {
      ctx.addIssue({ code: "custom", path: ["url"], message: vmsg({ bn: "লিংক/ফাইলের URL দিন", en: "URL is required" }) });
    }
    if (v.kind === "TEXT" && !v.body) {
      ctx.addIssue({ code: "custom", path: ["body"], message: vmsg({ bn: "লেখা দিন", en: "Text is required" }) });
    }
  });
export type MaterialBody = z.infer<typeof materialBodySchema>;

export const guardianRecordingsQuerySchema = z.object({ page, limit });

export const positiveIdParam = (value: unknown): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError(t({ bn: "id সঠিক নয়", en: "id is invalid" }));
  return n;
};
