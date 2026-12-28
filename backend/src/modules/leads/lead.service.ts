/**
 * Lead CRM business logic (super-admin panel + public demo form).
 *
 * Every multi-write operation runs in one transaction and appends to the
 * append-only PlatformLeadActivity timeline, so the history of stage changes,
 * assignments and follow-ups can't be lost or rewritten.
 */
import { Prisma, PrismaClient, PlatformLeadActivity, LeadActivityType, LeadStatus } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import {
  closedLeadStatuses, leadStatuses, normalizeLeadPhone, outboundActivityTypes,
  type AddActivityInput, type LeadFilters, type ManualLeadInput, type PublicLeadInput, type UpdateLeadInput,
} from "./lead.validation";
import { dhakaMidnight } from "./lead.analytics";

type Db = PrismaClient | Prisma.TransactionClient;

/** Thrown for expected failures; the route sends `status` with `body` verbatim. */
export class LeadHttpError extends Error {
  constructor(public readonly status: number, public readonly body: { message: string } & Record<string, unknown>) {
    super(body.message);
    this.name = "LeadHttpError";
  }
}
export const leadNotFound = () => new LeadHttpError(404, { message: "লিড পাওয়া যায়নি। / Lead not found." });

export const RE_ENQUIRY_RETRY_WINDOW_MS = 10 * 60 * 1000;
export const UNCONTACTED_OVERDUE_MS = 15 * 60 * 1000;
export const HOT_STUDENT_COUNT = 300;
const HOT_BANDS = ["301-500", "501-1000", "1000+"];

const activityInclude = { actor: { select: { id: true, name: true } } } satisfies Prisma.PlatformLeadActivityInclude;
const newestFirst = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.PlatformLeadActivityOrderByWithRelationInput[];

/** Entries whose body is something the team wrote (an SMS body is only the template name). */
const noteTypes: LeadActivityType[] = ["NOTE", "CALL", "MEETING", "DEMO"];

export const leadInclude = {
  assignedTo: { select: { id: true, name: true } },
  convertedMadrasa: { select: { id: true, name: true, slug: true } },
  // Only the latest note, shown on the lead card.
  activities: { where: { type: { in: noteTypes }, body: { not: null } }, orderBy: newestFirst, take: 1, include: activityInclude },
} satisfies Prisma.PlatformLeadInclude;
export type LeadRecord = Prisma.PlatformLeadGetPayload<{ include: typeof leadInclude }>;

type ActivityRecord = PlatformLeadActivity & { actor?: { id: number; name: string } | null };

/* ======================= hot + serializers ======================= */

export function studentCountIsLarge(studentCount: string | null | undefined): boolean {
  if (!studentCount) return false;
  const value = studentCount.trim();
  if (HOT_BANDS.includes(value)) return true;
  return /^\d{1,9}$/.test(value) && Number(value) >= HOT_STUDENT_COUNT;
}

export function isHotLead(lead: { status: LeadStatus | string; enquiryCount: number; studentCount: string | null }): boolean {
  if ((closedLeadStatuses as readonly string[]).includes(lead.status)) return false;
  return lead.enquiryCount >= 2 || studentCountIsLarge(lead.studentCount);
}

/** Same rule as isHotLead, in SQL (for filtering/counting). */
const HOT_SQL = Prisma.sql`"status" NOT IN ('CONVERTED', 'LOST') AND (
  "enquiry_count" >= 2
  OR "student_count" IN (${Prisma.join(HOT_BANDS)})
  OR (CASE WHEN "student_count" ~ '^[0-9]{1,9}$' THEN "student_count"::bigint >= ${HOT_STUDENT_COUNT} ELSE false END)
)`;

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);

export function toLeadJson(lead: LeadRecord) {
  // Filtered again because the detail view loads the whole timeline.
  const lastNote = lead.activities.find((a) => a.body && noteTypes.includes(a.type));
  return {
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    institution: lead.institution,
    institutionType: lead.institutionType,
    studentCount: lead.studentCount,
    district: lead.district,
    message: lead.message,
    status: lead.status,
    notes: lead.notes,
    followUpAt: iso(lead.followUpAt),
    utmSource: lead.utmSource,
    utmMedium: lead.utmMedium,
    utmCampaign: lead.utmCampaign,
    utmContent: lead.utmContent,
    utmTerm: lead.utmTerm,
    fbclid: lead.fbclid,
    landingPath: lead.landingPath,
    source: lead.source,
    lostReason: lead.lostReason,
    lostNote: lead.lostNote,
    enquiryCount: lead.enquiryCount,
    lastEnquiryAt: iso(lead.lastEnquiryAt),
    firstContactedAt: iso(lead.firstContactedAt),
    convertedAt: iso(lead.convertedAt),
    assignedTo: lead.assignedTo ? { id: lead.assignedTo.id, name: lead.assignedTo.name } : null,
    convertedMadrasa: lead.convertedMadrasa ? { id: lead.convertedMadrasa.id, name: lead.convertedMadrasa.name, slug: lead.convertedMadrasa.slug } : null,
    hot: isHotLead(lead),
    lastNote: lastNote ? toActivityJson(lastNote) : null,
    createdAt: iso(lead.createdAt),
    updatedAt: iso(lead.updatedAt),
  };
}
export type LeadJson = ReturnType<typeof toLeadJson>;

export function toActivityJson(activity: ActivityRecord) {
  return {
    id: activity.id,
    leadId: activity.leadId,
    type: activity.type,
    body: activity.body,
    meta: activity.meta ?? null,
    actor: activity.actor ? { id: activity.actor.id, name: activity.actor.name } : null,
    createdAt: iso(activity.createdAt),
  };
}

/* ======================= filters ======================= */

export function leadOrderBy(sort: LeadFilters["sort"]): Prisma.PlatformLeadOrderByWithRelationInput[] {
  if (sort === "followup") return [{ followUpAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }];
  if (sort === "lastEnquiry") return [{ lastEnquiryAt: "desc" }, { id: "desc" }];
  // "নতুন আগে" = newest request: a lead that asked again comes back to the top.
  return [{ lastEnquiryAt: "desc" }, { id: "desc" }];
}

export async function hotLeadIds(db: Db = prisma): Promise<number[]> {
  const rows = await db.$queryRaw<{ id: number }[]>`SELECT "id" FROM "platform_leads" WHERE ${HOT_SQL}`;
  return rows.map((row) => Number(row.id));
}

export async function buildLeadWhere(filters: Partial<LeadFilters>, currentAdminId: number, db: Db = prisma): Promise<Prisma.PlatformLeadWhereInput> {
  const and: Prisma.PlatformLeadWhereInput[] = [];
  if (filters.status) and.push({ status: filters.status });
  if (filters.due) and.push({ followUpAt: { lte: new Date() }, status: { notIn: [...closedLeadStatuses] } });
  if (filters.source) and.push({ source: filters.source });
  if (filters.district) and.push({ district: filters.district });
  if (filters.from) and.push({ createdAt: { gte: dhakaMidnight(filters.from) } });
  if (filters.to) and.push({ createdAt: { lt: new Date(dhakaMidnight(filters.to).getTime() + 24 * 60 * 60 * 1000) } });
  if (filters.assigned === "me") and.push({ assignedToId: currentAdminId });
  else if (filters.assigned === "none") and.push({ assignedToId: null });
  else if (filters.assigned) and.push({ assignedToId: Number(filters.assigned) });
  if (filters.search) {
    const fields = ["name", "phone", "email", "institution", "district", "utmCampaign", "utmSource"] as const;
    const or: Prisma.PlatformLeadWhereInput[] = fields.map((field) => ({ [field]: { contains: filters.search, mode: "insensitive" } }));
    const phone = normalizeLeadPhone(filters.search);
    if (phone && phone !== filters.search && /^\d+$/.test(phone)) or.push({ phone: { contains: phone } });
    and.push({ OR: or });
  }
  if (filters.hot) and.push({ id: { in: await hotLeadIds(db) } });
  return and.length ? { AND: and } : {};
}

/* ======================= helpers ======================= */

/** Row lock so concurrent edits of one lead are applied one after another. */
async function lockLead(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT "id" FROM "platform_leads" WHERE "id" = ${id} FOR UPDATE`;
}

async function assertActiveAdmin(db: Db, id: number) {
  const admin = await db.superAdmin.findFirst({ where: { id, isActive: 1, deletedAt: null }, select: { id: true, name: true } });
  if (!admin) throw new LeadHttpError(400, { message: "দায়িত্বপ্রাপ্ত সুপার অ্যাডমিন সক্রিয় নয়। / Assignee must be an active super admin." });
  return admin;
}

function attributionMeta(data: PublicLeadInput): Prisma.InputJsonObject | undefined {
  const meta: Record<string, string> = {};
  for (const key of ["utmSource", "utmMedium", "utmCampaign", "utmContent", "utmTerm", "fbclid", "landingPath"] as const) {
    if (data[key]) meta[key] = data[key] as string;
  }
  return Object.keys(meta).length ? meta : undefined;
}

async function loadLead(db: Db, id: number): Promise<LeadRecord> {
  const lead = await db.platformLead.findUnique({ where: { id }, include: leadInclude });
  if (!lead) throw leadNotFound();
  return lead;
}

/* ======================= public form ======================= */

export type PublicSubmitResult =
  | { kind: "created"; lead: LeadRecord }
  | { kind: "reenquiry"; leadId: number; reopened: boolean }
  | { kind: "retry"; leadId: number };

/**
 * Same phone already has a lead that isn't a customer yet: count it as a
 * re-enquiry (a LOST one is reopened) instead of a duplicate; a re-submit
 * within 10 minutes is a retry and changes nothing.
 */
export async function submitPublicLead(data: PublicLeadInput, now = new Date()): Promise<PublicSubmitResult> {
  return prisma.$transaction(async (tx) => {
    // Serialize same-phone submissions, including concurrent retries.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.phone}))`;
    const existing = await tx.platformLead.findFirst({
      where: { phone: data.phone, status: { not: "CONVERTED" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (!existing) {
      const lead = await tx.platformLead.create({
        data: { ...data, source: "WEBSITE", lastEnquiryAt: now, activities: { create: [{ type: "CREATED", meta: attributionMeta(data), createdAt: now }] } },
        include: leadInclude,
      });
      return { kind: "created", lead };
    }
    if (now.getTime() - existing.lastEnquiryAt.getTime() < RE_ENQUIRY_RETRY_WINDOW_MS) return { kind: "retry", leadId: existing.id };

    const reopened = existing.status === "LOST";
    await tx.platformLead.update({
      where: { id: existing.id },
      data: {
        enquiryCount: { increment: 1 },
        lastEnquiryAt: now,
        // Keep the newest address the visitor gave for sending the demo
        // (a request without email keeps the one we already have).
        ...(data.email ? { email: data.email } : {}),
        ...(data.district ? { district: data.district } : {}),
        ...(reopened ? { status: "NEW", lostReason: null, lostNote: null } : {}),
      },
    });
    const activities: Prisma.PlatformLeadActivityCreateManyInput[] = [
      { leadId: existing.id, type: "RE_ENQUIRY", body: data.message || null, meta: attributionMeta(data), createdAt: now },
    ];
    if (reopened) activities.push({ leadId: existing.id, type: "STATUS_CHANGE", meta: { from: "LOST", to: "NEW", auto: true }, createdAt: now });
    await tx.platformLeadActivity.createMany({ data: activities });
    return { kind: "reenquiry", leadId: existing.id, reopened };
  });
}

/* ======================= reads ======================= */

export async function getLeadSummary(currentAdminId: number, now = new Date()) {
  const dayStart = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now) + "T00:00:00+06:00");
  const open = { notIn: [...closedLeadStatuses] };
  const [groups, today, due, recent, uncontacted, uncontactedOverdue, mine, hotRows] = await Promise.all([
    prisma.platformLead.groupBy({ by: ["status"], orderBy: { status: "asc" }, _count: { _all: true } }),
    prisma.platformLead.count({ where: { createdAt: { gte: dayStart } } }),
    prisma.platformLead.count({ where: { followUpAt: { lte: now }, status: open } }),
    prisma.platformLead.findMany({ take: 5, orderBy: [{ lastEnquiryAt: "desc" }, { id: "desc" }], include: leadInclude }),
    prisma.platformLead.count({ where: { status: "NEW", firstContactedAt: null } }),
    prisma.platformLead.count({ where: { status: "NEW", firstContactedAt: null, createdAt: { lt: new Date(now.getTime() - UNCONTACTED_OVERDUE_MS) } } }),
    prisma.platformLead.count({ where: { assignedToId: currentAdminId, status: open } }),
    prisma.$queryRaw<{ count: bigint | number }[]>`SELECT COUNT(*)::int AS "count" FROM "platform_leads" WHERE ${HOT_SQL}`,
  ]);
  const counts = Object.fromEntries(leadStatuses.map((status) => [status, groups.find((g) => g.status === status)?._count._all || 0])) as Record<LeadStatus, number>;
  return {
    counts,
    total: groups.reduce((sum, g) => sum + g._count._all, 0),
    today, due,
    recent: recent.map(toLeadJson),
    uncontacted, uncontactedOverdue, mine,
    hot: Number(hotRows[0]?.count ?? 0),
  };
}

export async function listLeads(filters: LeadFilters & { page: number; pageSize: number }, currentAdminId: number) {
  const where = await buildLeadWhere(filters, currentAdminId);
  const [rows, total] = await Promise.all([
    prisma.platformLead.findMany({ where, skip: (filters.page - 1) * filters.pageSize, take: filters.pageSize, orderBy: leadOrderBy(filters.sort), include: leadInclude }),
    prisma.platformLead.count({ where }),
  ]);
  return { data: rows.map(toLeadJson), total, page: filters.page, pageSize: filters.pageSize };
}

export const BOARD_COLUMN_LIMIT = 50;
export async function getLeadBoard(filters: Partial<LeadFilters>, currentAdminId: number) {
  const where = await buildLeadWhere({ ...filters, status: undefined, due: false }, currentAdminId);
  const openOrder: Prisma.PlatformLeadOrderByWithRelationInput[] = [{ followUpAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }];
  const closedOrder: Prisma.PlatformLeadOrderByWithRelationInput[] = [{ updatedAt: "desc" }, { id: "desc" }];
  const [groups, ...columns] = await Promise.all([
    prisma.platformLead.groupBy({ by: ["status"], where, orderBy: { status: "asc" }, _count: { _all: true } }),
    ...leadStatuses.map((status) => prisma.platformLead.findMany({
      where: { AND: [where, { status }] },
      orderBy: (closedLeadStatuses as readonly string[]).includes(status) ? closedOrder : openOrder,
      take: BOARD_COLUMN_LIMIT,
      include: leadInclude,
    })),
  ]);
  const data = Object.fromEntries(leadStatuses.map((status, index) => [status, columns[index].map(toLeadJson)])) as Record<LeadStatus, LeadJson[]>;
  const counts = Object.fromEntries(leadStatuses.map((status) => [status, groups.find((g) => g.status === status)?._count._all || 0])) as Record<LeadStatus, number>;
  return { data, counts };
}

export async function listAssignees() {
  return prisma.superAdmin.findMany({ where: { isActive: 1, deletedAt: null }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
}

export async function getLeadDetail(id: number) {
  const lead = await prisma.platformLead.findUnique({
    where: { id },
    include: { ...leadInclude, activities: { orderBy: newestFirst, include: activityInclude } },
  });
  if (!lead) throw leadNotFound();
  return { ...toLeadJson(lead), activities: lead.activities.map(toActivityJson) };
}

/* ======================= writes ======================= */

export async function createManualLead(input: ManualLeadInput, actorId: number) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.phone}))`;
    const existing = await tx.platformLead.findFirst({
      where: { phone: input.phone, status: { notIn: [...closedLeadStatuses] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true },
    });
    if (existing) throw new LeadHttpError(409, { message: "এই মোবাইল নম্বরে একটি চলমান লিড আছে। / An open lead with this phone already exists.", existingId: existing.id });
    if (input.assignedToId) await assertActiveAdmin(tx, input.assignedToId);
    const { followUpAt, assignedToId, ...rest } = input;
    const lead = await tx.platformLead.create({
      data: {
        ...rest,
        followUpAt: followUpAt ? new Date(followUpAt) : null,
        assignedToId: assignedToId ?? null,
        activities: { create: [{ type: "CREATED", actorId, meta: { source: input.source } }] },
      },
      include: leadInclude,
    });
    return toLeadJson(lead);
  });
}

const sameTime = (a: Date | null, b: Date | null) => (a ? a.getTime() : null) === (b ? b.getTime() : null);

export async function updateLead(id: number, input: UpdateLeadInput, actorId: number, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await lockLead(tx, id);
    const lead = await tx.platformLead.findUnique({ where: { id } });
    if (!lead) throw leadNotFound();

    const data: Prisma.PlatformLeadUncheckedUpdateInput = {};
    const activities: Prisma.PlatformLeadActivityCreateManyInput[] = [];
    const nextStatus = input.status ?? lead.status;

    // Lost reason: required on LOST, cleared when the lead leaves LOST.
    let lostReason = lead.lostReason;
    if (nextStatus === "LOST") {
      if (input.lostReason !== undefined) lostReason = input.lostReason;
      if (!lostReason) throw new LeadHttpError(400, { message: "হারানোর কারণ নির্বাচন করুন। / Please choose why the lead was lost.", code: "LOST_REASON_REQUIRED" });
      if (lostReason !== lead.lostReason) data.lostReason = lostReason;
      if (input.lostNote !== undefined && (input.lostNote || null) !== lead.lostNote) data.lostNote = input.lostNote || null;
    } else if (lead.status === "LOST") {
      data.lostReason = null;
      data.lostNote = null;
    }

    if (input.status && input.status !== lead.status) {
      data.status = input.status;
      activities.push({ leadId: id, type: "STATUS_CHANGE", actorId, meta: { from: lead.status, to: input.status, ...(input.status === "LOST" ? { lostReason } : {}) } });
      if (input.status === "CONVERTED" && !lead.convertedAt) data.convertedAt = now;
      if (input.status !== "NEW" && !lead.firstContactedAt) data.firstContactedAt = now;
    }

    if (input.followUpAt !== undefined) {
      const next = input.followUpAt ? new Date(input.followUpAt) : null;
      if (!sameTime(next, lead.followUpAt)) {
        data.followUpAt = next;
        activities.push({ leadId: id, type: "FOLLOW_UP_SET", actorId, meta: { from: iso(lead.followUpAt), to: iso(next) } });
      }
    }

    if (input.assignedToId !== undefined && input.assignedToId !== lead.assignedToId) {
      const assignee = input.assignedToId ? await assertActiveAdmin(tx, input.assignedToId) : null;
      data.assignedToId = input.assignedToId;
      activities.push({ leadId: id, type: "ASSIGNED", actorId, meta: { from: lead.assignedToId, to: input.assignedToId, toName: assignee?.name ?? null } });
    }

    if (Object.keys(data).length) await tx.platformLead.update({ where: { id }, data });
    if (activities.length) await tx.platformLeadActivity.createMany({ data: activities });
    return toLeadJson(await loadLead(tx, id));
  });
}

export async function addLeadActivity(id: number, input: AddActivityInput, actorId: number, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await lockLead(tx, id);
    const lead = await tx.platformLead.findUnique({ where: { id }, select: { id: true, status: true, firstContactedAt: true } });
    if (!lead) throw leadNotFound();
    const activity = await tx.platformLeadActivity.create({
      data: { leadId: id, type: input.type as LeadActivityType, body: input.body || null, actorId, createdAt: now },
      include: activityInclude,
    });
    if (outboundActivityTypes.has(input.type)) {
      const data: Prisma.PlatformLeadUncheckedUpdateInput = {};
      if (!lead.firstContactedAt) data.firstContactedAt = now;
      if (lead.status === "NEW") {
        data.status = "CONTACTED";
        // One millisecond later so the auto stage change sorts above the touch that caused it.
        await tx.platformLeadActivity.create({
          data: { leadId: id, type: "STATUS_CHANGE", actorId, meta: { from: "NEW", to: "CONTACTED", auto: true }, createdAt: new Date(now.getTime() + 1) },
        });
      }
      if (Object.keys(data).length) await tx.platformLead.update({ where: { id }, data });
    }
    return toActivityJson(activity);
  });
}

/** Link the lead to the institution it became. Repeating the same link is a no-op. */
export async function convertLead(id: number, madrasaId: number, actorId: number, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await lockLead(tx, id);
    const lead = await tx.platformLead.findUnique({ where: { id } });
    if (!lead) throw leadNotFound();
    const madrasa = await tx.madrasa.findUnique({ where: { id: madrasaId }, select: { id: true, name: true } });
    if (!madrasa) throw new LeadHttpError(400, { message: "প্রতিষ্ঠান পাওয়া যায়নি। / Institution not found." });
    if (lead.status === "CONVERTED" && lead.convertedMadrasaId === madrasaId) return toLeadJson(await loadLead(tx, id));

    await tx.platformLead.update({
      where: { id },
      data: {
        convertedMadrasaId: madrasaId,
        status: "CONVERTED",
        convertedAt: lead.convertedAt ?? now,
        firstContactedAt: lead.firstContactedAt ?? now,
        lostReason: null,
        lostNote: null,
      },
    });
    await tx.platformLeadActivity.create({ data: { leadId: id, type: "CONVERTED", actorId, meta: { madrasaId, madrasaName: madrasa.name, from: lead.status } } });
    return toLeadJson(await loadLead(tx, id));
  });
}

/** For CSV export: same filters as the list, no paging, capped. */
export const EXPORT_LIMIT = 5000;
export async function findLeadsForExport(filters: LeadFilters, currentAdminId: number) {
  const where = await buildLeadWhere(filters, currentAdminId);
  const rows = await prisma.platformLead.findMany({ where, orderBy: leadOrderBy(filters.sort), take: EXPORT_LIMIT, include: leadInclude });
  return rows.map(toLeadJson);
}
