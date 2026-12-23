import { z } from "zod";
import { vmsg } from "../../shared/validators/messages";
import { TEACHER_MAX_PASSWORD_LENGTH, TEACHER_MIN_PASSWORD_LENGTH } from "./teacher-portal.constants";

export const teacherLoginSchema = z.object({
  body: z.object({
    phone: z.string().trim().min(1, vmsg({ bn: "মোবাইল নম্বর আবশ্যক", en: "Mobile number is required" })),
    password: z.string().min(1, vmsg({ bn: "পাসওয়ার্ড আবশ্যক", en: "Password is required" })),
  }),
});

export const teacherChangePasswordSchema = z.object({
  body: z.object({
    new_password: z
      .string()
      .min(TEACHER_MIN_PASSWORD_LENGTH, vmsg({ bn: "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে", en: "Password must be at least 6 characters" }))
      .max(TEACHER_MAX_PASSWORD_LENGTH, vmsg({ bn: "পাসওয়ার্ড সর্বোচ্চ ১০০ অক্ষরের হতে পারে", en: "Password can be at most 100 characters" })),
  }),
});

const id = z.coerce.number().int().positive();

export const attendanceQuerySchema = z.object({
  month: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, vmsg({ bn: "মাস YYYY-MM ফরম্যাটে দিন", en: "Month must be YYYY-MM" }))
    .optional(),
});

export const marksSheetQuerySchema = z.object({
  exam_id: id,
  class_id: id,
  book_id: id,
});

const markValue = z.union([z.number(), z.string(), z.null()]).optional();

export const marksSaveSchema = z.object({
  exam_id: id,
  class_id: id,
  book_id: id,
  rows: z
    .array(
      z.object({
        student_id: id,
        mark: markValue,
        is_absent: z.boolean().optional(),
        is_exempted: z.boolean().optional(),
        note: z.string().max(255).nullable().optional(),
        // Record keyed by the sheet's component `key` (e.g. { WRITTEN: 40, MCQ: 25 });
        // the admin-style array form is accepted too.
        components: z
          .union([
            z.record(z.string(), markValue),
            z.array(z.object({ component: z.string().trim().min(1), value: markValue })),
          ])
          .nullable()
          .optional(),
      }),
    )
    .min(1, vmsg({ bn: "নম্বরের তথ্য আবশ্যক", en: "Marks data is required" }))
    .max(2000),
});
export type MarksSaveBody = z.infer<typeof marksSaveSchema>;

export const marksSubmitSchema = z.object({ exam_id: id, class_id: id, book_id: id });

/* ================= ক্লাস শিক্ষক হাজিরা ================= */

const ymdDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, vmsg({ bn: "তারিখ YYYY-MM-DD ফরম্যাটে দিন", en: "Date must be YYYY-MM-DD" }));

export const classSheetQuerySchema = z.object({
  class_id: id,
  date: ymdDate.optional(),
});

export const classSheetSaveSchema = z.object({
  class_id: id,
  date: ymdDate,
  entries: z
    .array(
      z.object({
        student_id: id,
        status: z.preprocess(
          (v) => (typeof v === "string" ? v.toUpperCase() : v),
          z.enum(["PRESENT", "ABSENT", "LATE", "LEAVE"]),
        ),
        remarks: z.string().max(255).nullable().optional(),
      }),
    )
    .min(1, vmsg({ bn: "হাজিরার তথ্য আবশ্যক", en: "Attendance entries are required" }))
    .max(2000),
  reason: z.string().trim().max(255).nullable().optional(),
});
export type ClassSheetSaveBody = z.infer<typeof classSheetSaveSchema>;

export const classReportQuerySchema = z.object({
  class_id: id,
  month: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, vmsg({ bn: "মাস YYYY-MM ফরম্যাটে দিন", en: "Month must be YYYY-MM" }))
    .optional(),
});

/* ================= গার্ড ডিউটি / প্রশ্নপত্র জমা ================= */

export const dutyListQuerySchema = z.object({ scope: z.enum(["upcoming", "past"]).optional().default("upcoming") });

/** exam_id + class_id + book_id - query (sheet) or body (upload/submit). */
export const questionPaperTargetSchema = z.object({ exam_id: id, class_id: id, book_id: id });

export const questionPaperNoteSchema = questionPaperTargetSchema.extend({
  note: z.string().max(2000).nullable().optional().default(null),
});

/* ================= অনলাইন ক্লাস ================= */

const optionalNullableId = z
  .union([id, z.null(), z.literal("")])
  .optional()
  .transform((v) => (v === "" ? null : v));

const nullableTrimmed = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === null ? null : v.trim() || null))
    .refine((v) => v == null || v.length <= max, vmsg({ bn: `সর্বোচ্চ ${max} অক্ষর`, en: `At most ${max} characters` }));

const ymd = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, vmsg({ bn: "তারিখ YYYY-MM-DD ফরম্যাটে দিন", en: "Date must be YYYY-MM-DD" }));
const hhmm = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, vmsg({ bn: "সময় HH:mm (২৪ ঘণ্টা) ফরম্যাটে দিন", en: "Time must be HH:mm (24h)" }));
const isoInstant = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), vmsg({ bn: "শুরুর সময় সঠিক নয়", en: "starts_at is not a valid date-time" }));

/** Shape only; ranges/URLs/platform rules are OnlineClassService's (admin) rules. */
const onlineClassFields = {
  book_id: optionalNullableId,
  title: nullableTrimmed(200),
  platform: z.enum(["GOOGLE_MEET", "ZOOM", "OTHER"]),
  meeting_url: z.string().trim().min(1, vmsg({ bn: "মিটিং লিংক দিন", en: "Meeting link is required" })).max(500),
  meeting_password: nullableTrimmed(100),
  /** ISO instant; or date + start_time (Asia/Dhaka wall clock) - either is accepted. */
  starts_at: isoInstant.optional(),
  date: ymd.optional(),
  start_time: hhmm.optional(),
  duration_minutes: z.coerce.number().int(),
  sms_reminder: z.boolean().optional(),
};

export const teacherOnlineClassListQuerySchema = z.object({ scope: z.enum(["upcoming", "past"]).default("upcoming") });

export const teacherOnlineClassCreateSchema = z
  .object({
    class_id: id,
    ...onlineClassFields,
    repeat: z
      .union([z.object({ weekly: z.boolean().optional(), until: ymd.optional() }), z.null()])
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.starts_at && !(v.date && v.start_time)) {
      ctx.addIssue({ code: "custom", path: ["starts_at"], message: vmsg({ bn: "ক্লাসের তারিখ ও সময় দিন", en: "Date and time are required" }) });
    }
    if (v.repeat?.weekly && !v.repeat.until) {
      ctx.addIssue({ code: "custom", path: ["repeat", "until"], message: vmsg({ bn: "সাপ্তাহিক ক্লাসের শেষ তারিখ দিন", en: "End date is required for a weekly class" }) });
    }
  });
export type TeacherOnlineClassCreateInput = z.infer<typeof teacherOnlineClassCreateSchema>;

export const teacherOnlineClassUpdateSchema = z.object({
  class_id: id.optional(),
  book_id: optionalNullableId,
  title: nullableTrimmed(200),
  platform: onlineClassFields.platform.optional(),
  meeting_url: onlineClassFields.meeting_url.optional(),
  meeting_password: nullableTrimmed(100),
  starts_at: isoInstant.optional(),
  date: ymd.optional(),
  start_time: hhmm.optional(),
  duration_minutes: z.coerce.number().int().optional(),
  sms_reminder: z.boolean().optional(),
  apply_to_series: z.boolean().optional(),
});
export type TeacherOnlineClassUpdateInput = z.infer<typeof teacherOnlineClassUpdateSchema>;

export const teacherOnlineClassCancelSchema = z.object({
  reason: nullableTrimmed(500),
  apply_to_series: z.boolean().optional(),
});

export const teacherOnlineClassRecordingSchema = z.object({
  recording_url: z
    .union([z.string().trim().max(500), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
});

export const teacherOnlineClassAttendanceSchema = z.object({
  entries: z
    .array(z.object({ student_id: id, status: z.enum(["PRESENT", "LATE", "ABSENT"]) }))
    .min(1, vmsg({ bn: "অন্তত একজন শিক্ষার্থীর হাজিরা দিন", en: "Provide at least one entry" }))
    .max(1000),
});

/* ================= অভিভাবককে বার্তা ================= */

export const teacherMessageStudentsQuerySchema = z.object({ class_id: id });

export const teacherMessageListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const teacherMessageSendSchema = z.object({
  class_id: id,
  audience: z.enum(["CLASS", "STUDENTS"]).default("CLASS"),
  student_ids: z.array(id).max(1000).optional(),
  title: nullableTrimmed(200),
  body: z
    .string()
    .trim()
    .min(1, vmsg({ bn: "বার্তা লিখুন", en: "Message is required" }))
    .max(1000, vmsg({ bn: "বার্তা সর্বোচ্চ ১০০০ অক্ষর", en: "Message can be at most 1000 characters" })),
  send_sms: z.boolean().optional().default(false),
});
export type TeacherMessageSendInput = z.infer<typeof teacherMessageSendSchema>;
