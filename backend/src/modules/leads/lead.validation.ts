import { z } from "zod";

export const leadStatuses = ["NEW", "CONTACTED", "DEMO_SCHEDULED", "CONVERTED", "LOST"] as const;
export const leadLostReasons = ["PRICE", "COMPETITOR", "UNREACHABLE", "NOT_NOW", "NO_NEED", "OTHER"] as const;
export const leadSources = ["WEBSITE", "PHONE", "REFERRAL", "EVENT", "SOCIAL", "OTHER"] as const;
/** Sources the team can pick when adding a lead by hand (WEBSITE = public form only). */
export const manualLeadSources = ["PHONE", "REFERRAL", "EVENT", "SOCIAL", "OTHER"] as const;
/** Timeline entries a super admin may log by hand. */
export const userActivityTypes = ["NOTE", "CALL", "WHATSAPP", "SMS", "MEETING", "DEMO"] as const;
/** Outbound touches - they count as "contacted" (speed-to-lead). */
export const outboundActivityTypes: ReadonlySet<string> = new Set(["CALL", "WHATSAPP", "SMS", "MEETING", "DEMO"]);
/** Stages still being worked on. */
export const closedLeadStatuses = ["CONVERTED", "LOST"] as const;

export type LeadStatusValue = typeof leadStatuses[number];
export type LeadSourceValue = typeof leadSources[number];

/** Bangla or English digits, +880 / 880 / 00880, spaces and hyphens → 01XXXXXXXXX.
 * Keep in step with frontend/src/features/landing/demoFormRules.ts. */
export function normalizeLeadPhone(value: string) {
  const digits = value.replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit))).replace(/[\s()+-]/g, "");
  return digits.replace(/^(?:0088|88)(01)/, "$1");
}
const optionalText = (max: number) => z.string().trim().max(max).optional();

// Shared by the public demo form and the manual "add lead" form.
const leadName = z.string().trim().min(2).max(100);
const leadPhone = z.string().max(40).transform(normalizeLeadPhone).pipe(z.string().regex(/^01[3-9]\d{8}$/, "Enter a valid Bangladesh mobile number"));
const leadEmail = z.string().trim().toLowerCase().email().max(200);
// Hand-added leads may have no email; "" from an empty input means none.
const optionalLeadEmail = z.union([z.literal("").transform(() => null), z.null(), leadEmail]).optional();
const leadInstitution = z.string().trim().min(2).max(180);
const leadInstitutionType = z.enum(["madrasa", "school", "college", "kindergarten", "other"]);
// The short demo form no longer asks for type / student count / district /
// message; older cached pages may still send them, so they stay accepted.
// "" or null = not given.
const blankToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);
const optionalPublicEmail = z.preprocess(blankToUndefined, leadEmail.optional());
const optionalInstitutionType = z.preprocess(blankToUndefined, leadInstitutionType.optional());
// Preserve historical reporting bands while accepting the demo form's exact count.
const leadStudentCount = z.union([z.enum(["1-100", "101-300", "301-500", "501-1000", "1000+"]), z.string().regex(/^[1-9]\d{0,6}$/)]).optional();
// Optional district (Bangla name from the shared 64-district list); "" = not given.
const leadDistrict = z.union([z.literal("").transform(() => undefined), z.string().trim().min(2).max(60)]).optional();
const isoDateTime = z.string().datetime({ offset: true });
const adminId = z.number().int().positive().max(2147483647);

export const createLeadSchema = z.object({
  name: leadName,
  phone: leadPhone,
  // Optional: given → the demo link is emailed; not given → sent by SMS.
  email: optionalPublicEmail,
  institution: leadInstitution,
  institutionType: optionalInstitutionType,
  studentCount: z.preprocess(blankToUndefined, leadStudentCount),
  district: leadDistrict,
  message: optionalText(2000),
  consent: z.literal(true),
  website: z.string().max(0).optional(),
  utmSource: optionalText(200), utmMedium: optionalText(200), utmCampaign: optionalText(200),
  utmContent: optionalText(200), utmTerm: optionalText(200), fbclid: optionalText(500), landingPath: optionalText(300),
});
export type PublicLeadInput = Omit<z.infer<typeof createLeadSchema>, "consent" | "website">;

export const manualLeadSchema = z.object({
  name: leadName,
  phone: leadPhone,
  email: optionalLeadEmail,
  institution: leadInstitution,
  institutionType: leadInstitutionType,
  studentCount: leadStudentCount,
  district: leadDistrict,
  message: optionalText(2000),
  source: z.enum(manualLeadSources),
  assignedToId: adminId.nullable().optional(),
  followUpAt: isoDateTime.nullable().optional(),
});
export type ManualLeadInput = z.infer<typeof manualLeadSchema>;

export const updateLeadSchema = z.object({
  status: z.enum(leadStatuses).optional(),
  lostReason: z.enum(leadLostReasons).nullable().optional(),
  lostNote: z.string().trim().max(500).nullable().optional(),
  followUpAt: isoDateTime.nullable().optional(),
  assignedToId: adminId.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

export const addActivitySchema = z.object({
  type: z.enum(userActivityTypes),
  body: z.string().trim().max(5000).optional(),
}).strict().refine((value) => value.type !== "NOTE" || !!value.body, { path: ["body"], message: "Note text is required" });
export type AddActivityInput = z.infer<typeof addActivitySchema>;

export const convertLeadSchema = z.object({ madrasaId: z.coerce.number().int().positive().max(2147483647) });

const queryText = z.preprocess((value) => (Array.isArray(value) ? value[0] : value), z.string().optional());
const emptyToUndefined = (value: unknown) => (Array.isArray(value) ? value[0] : value) || undefined;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value));
export const leadFilterSchema = z.object({
  search: queryText.transform((value) => (value || "").trim().slice(0, 180)),
  status: z.preprocess(emptyToUndefined, z.enum(leadStatuses).optional()),
  due: queryText.transform((value) => value === "true"),
  assigned: z.preprocess(emptyToUndefined, z.union([z.enum(["me", "none"]), z.string().regex(/^[1-9]\d{0,9}$/)]).optional()),
  source: z.preprocess(emptyToUndefined, z.enum(leadSources).optional()),
  district: queryText.transform((value) => (value || "").trim().slice(0, 60) || undefined),
  hot: queryText.transform((value) => value === "true"),
  // Day the lead came in (Asia/Dhaka, both days included); either end may be open.
  from: z.preprocess(emptyToUndefined, ymd.optional()),
  to: z.preprocess(emptyToUndefined, ymd.optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(["newest", "followup", "lastEnquiry"]).default("newest")),
});
export type LeadFilters = z.infer<typeof leadFilterSchema>;

export const leadListQuerySchema = leadFilterSchema.extend({
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100000).default(1)),
  pageSize: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});

export const analyticsQuerySchema = z.object({
  from: z.preprocess(emptyToUndefined, ymd.optional()),
  to: z.preprocess(emptyToUndefined, ymd.optional()),
});
