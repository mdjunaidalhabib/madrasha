/**
 * Lead funnel analytics + CSV export.
 *
 * Analytics load the (small) set of leads created in the range and aggregate
 * in memory with one pure function, so every number shares one definition of
 * "contacted / demo / converted" and is unit-testable. Days are Asia/Dhaka
 * (UTC+6, no DST).
 */
import { prisma } from "../../shared/database/prisma";
import type { LeadJson } from "./lead.service";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_ANALYTICS_DAYS = 90;
export const MAX_ANALYTICS_DAYS = 3 * 366;

/** YYYY-MM-DD of an instant in Dhaka. */
export const dhakaDate = (value: Date) => new Date(value.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
/** Midnight (Dhaka) of a YYYY-MM-DD, as a UTC instant. */
export const dhakaMidnight = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - DHAKA_OFFSET_MS);
const addDays = (ymd: string, days: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** Monday (YYYY-MM-DD) of the week containing a YYYY-MM-DD. */
export const mondayOf = (ymd: string) => {
  const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((weekday + 6) % 7));
};

export class AnalyticsRangeError extends Error {}

export function resolveAnalyticsRange(from?: string, to?: string, now = new Date()) {
  const end = to ?? dhakaDate(now);
  const start = from ?? addDays(end, -(DEFAULT_ANALYTICS_DAYS - 1));
  if (start > end) throw new AnalyticsRangeError("from > to");
  if ((Date.parse(end) - Date.parse(start)) / DAY_MS + 1 > MAX_ANALYTICS_DAYS) throw new AnalyticsRangeError("range too long");
  return { from: start, to: end, gte: dhakaMidnight(start), lt: dhakaMidnight(addDays(end, 1)) };
}

export interface AnalyticsLead {
  id: number;
  status: string;
  source: string;
  utmSource: string | null;
  utmCampaign: string | null;
  fbclid: string | null;
  lostReason: string | null;
  firstContactedAt: Date | null;
  convertedAt: Date | null;
  createdAt: Date;
  assignedToId: number | null;
  assignedTo: { id: number; name: string } | null;
}

type Counter = { leads: number; contacted: number; demo: number; converted: number };
const emptyCounter = (): Counter => ({ leads: 0, contacted: 0, demo: 0, converted: 0 });
const rate = (converted: number, leads: number) => (leads ? Math.round((converted / leads) * 10000) / 10000 : 0);
const round1 = (value: number) => Math.round(value * 10) / 10;

export const leadSourceKey = (lead: Pick<AnalyticsLead, "utmSource" | "fbclid" | "source">) =>
  lead.utmSource?.trim().toLowerCase() || (lead.fbclid ? "facebook" : lead.source.toLowerCase());

export function computeLeadAnalytics(leads: AnalyticsLead[], demoLeadIds: Set<number>, range: { from: string; to: string }) {
  const funnel = { total: leads.length, contacted: 0, demo: 0, converted: 0, lost: 0 };
  const bySource = new Map<string, Counter>();
  const byCampaign = new Map<string, Counter & { key: string; source: string }>();
  const lost = new Map<string | null, number>();
  const assignees = new Map<number | null, { id: number | null; name: string | null; leads: number; contacted: number; converted: number }>();
  const weeks = new Map<string, { weekStart: string; leads: number; converted: number }>();
  for (let week = mondayOf(range.from); week <= range.to; week = addDays(week, 7)) weeks.set(week, { weekStart: week, leads: 0, converted: 0 });
  const responseMinutes: number[] = [];
  const convertDays: number[] = [];

  for (const lead of leads) {
    const contacted = !!lead.firstContactedAt || lead.status !== "NEW";
    const converted = lead.status === "CONVERTED";
    const demo = lead.status === "DEMO_SCHEDULED" || converted || demoLeadIds.has(lead.id);
    if (contacted) funnel.contacted += 1;
    if (demo) funnel.demo += 1;
    if (converted) funnel.converted += 1;
    if (lead.status === "LOST") {
      funnel.lost += 1;
      lost.set(lead.lostReason, (lost.get(lead.lostReason) ?? 0) + 1);
    }
    const bump = (counter: Counter) => {
      counter.leads += 1;
      if (contacted) counter.contacted += 1;
      if (demo) counter.demo += 1;
      if (converted) counter.converted += 1;
    };

    const source = leadSourceKey(lead);
    if (!bySource.has(source)) bySource.set(source, emptyCounter());
    bump(bySource.get(source)!);

    const campaign = lead.utmCampaign?.trim() || "—";
    const campaignId = `${campaign}\u0000${source}`;
    if (!byCampaign.has(campaignId)) byCampaign.set(campaignId, { key: campaign, source, ...emptyCounter() });
    bump(byCampaign.get(campaignId)!);

    const assigneeId = lead.assignedToId ?? null;
    if (!assignees.has(assigneeId)) assignees.set(assigneeId, { id: assigneeId, name: lead.assignedTo?.name ?? null, leads: 0, contacted: 0, converted: 0 });
    const assignee = assignees.get(assigneeId)!;
    assignee.leads += 1;
    if (contacted) assignee.contacted += 1;
    if (converted) assignee.converted += 1;

    const week = weeks.get(mondayOf(dhakaDate(lead.createdAt)));
    if (week) {
      week.leads += 1;
      if (converted) week.converted += 1;
    }

    if (lead.firstContactedAt) responseMinutes.push(Math.max(0, (lead.firstContactedAt.getTime() - lead.createdAt.getTime()) / 60000));
    if (converted && lead.convertedAt) convertDays.push(Math.max(0, (lead.convertedAt.getTime() - lead.createdAt.getTime()) / DAY_MS));
  }

  const sorted = [...responseMinutes].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = !sorted.length ? null : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const average = (values: number[]) => (values.length ? round1(values.reduce((sum, v) => sum + v, 0) / values.length) : null);

  return {
    range: { from: range.from, to: range.to },
    funnel,
    bySource: [...bySource.entries()]
      .map(([key, c]) => ({ key, ...c, conversionRate: rate(c.converted, c.leads) }))
      .sort((a, b) => b.leads - a.leads || a.key.localeCompare(b.key)),
    byCampaign: [...byCampaign.values()]
      .map((c) => ({ key: c.key, source: c.source, leads: c.leads, contacted: c.contacted, demo: c.demo, converted: c.converted, conversionRate: rate(c.converted, c.leads) }))
      .sort((a, b) => b.leads - a.leads || a.key.localeCompare(b.key))
      .slice(0, 30),
    lostReasons: [...lost.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    speed: {
      avgFirstResponseMinutes: average(responseMinutes),
      medianFirstResponseMinutes: median === null ? null : round1(median),
      within5Min: responseMinutes.length ? rate(responseMinutes.filter((m) => m <= 5).length, responseMinutes.length) : 0,
      avgDaysToConvert: average(convertDays),
    },
    byAssignee: [...assignees.values()].sort((a, b) => b.leads - a.leads || (a.name ?? "").localeCompare(b.name ?? "")),
    trend: [...weeks.values()],
  };
}

export async function getLeadAnalytics(from?: string, to?: string) {
  const range = resolveAnalyticsRange(from, to);
  const createdAt = { gte: range.gte, lt: range.lt };
  const [leads, demoRows] = await Promise.all([
    prisma.platformLead.findMany({
      where: { createdAt },
      select: {
        id: true, status: true, source: true, utmSource: true, utmCampaign: true, fbclid: true, lostReason: true,
        firstContactedAt: true, convertedAt: true, createdAt: true, assignedToId: true,
        assignedTo: { select: { id: true, name: true } },
      },
    }),
    prisma.platformLeadActivity.findMany({ where: { type: "DEMO", lead: { createdAt } }, select: { leadId: true }, distinct: ["leadId"] }),
  ]);
  return computeLeadAnalytics(leads, new Set(demoRows.map((row) => row.leadId)), range);
}

/* ======================= CSV ======================= */

const STATUS_LABELS: Record<string, string> = { NEW: "নতুন", CONTACTED: "যোগাযোগ হয়েছে", DEMO_SCHEDULED: "ডেমো নির্ধারিত", CONVERTED: "গ্রাহক হয়েছে", LOST: "হারানো" };
const SOURCE_LABELS: Record<string, string> = { WEBSITE: "ওয়েবসাইট", PHONE: "ফোন", REFERRAL: "রেফারেল", EVENT: "ইভেন্ট", SOCIAL: "সোশ্যাল মিডিয়া", OTHER: "অন্যান্য" };
const LOST_LABELS: Record<string, string> = { PRICE: "মূল্য", COMPETITOR: "প্রতিযোগী", UNREACHABLE: "যোগাযোগ করা যায়নি", NOT_NOW: "এখন নয়", NO_NEED: "প্রয়োজন নেই", OTHER: "অন্যান্য" };

/** Quote when needed and neutralise spreadsheet formulas (=, +, -, @ ...). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** "YYYY-MM-DD HH:mm" in Dhaka. */
const dhakaDateTime = (value: string | null) => {
  if (!value) return "";
  const shifted = new Date(Date.parse(value) + DHAKA_OFFSET_MS).toISOString();
  return `${shifted.slice(0, 10)} ${shifted.slice(11, 16)}`;
};

const CSV_COLUMNS: [string, (lead: LeadJson) => unknown][] = [
  ["আইডি", (l) => l.id],
  ["নাম", (l) => l.name],
  ["মোবাইল", (l) => l.phone],
  ["প্রতিষ্ঠান", (l) => l.institution],
  ["প্রতিষ্ঠানের ধরন", (l) => l.institutionType],
  ["শিক্ষার্থী সংখ্যা", (l) => l.studentCount],
  ["জেলা", (l) => l.district],
  ["অবস্থা", (l) => STATUS_LABELS[l.status] ?? l.status],
  ["উৎস", (l) => SOURCE_LABELS[l.source] ?? l.source],
  ["দায়িত্বপ্রাপ্ত", (l) => l.assignedTo?.name],
  ["হট লিড", (l) => (l.hot ? "হ্যাঁ" : "না")],
  ["অনুসন্ধানের সংখ্যা", (l) => l.enquiryCount],
  ["শেষ অনুসন্ধান", (l) => dhakaDateTime(l.lastEnquiryAt)],
  ["প্রথম যোগাযোগ", (l) => dhakaDateTime(l.firstContactedAt)],
  ["পরবর্তী যোগাযোগ", (l) => dhakaDateTime(l.followUpAt)],
  ["হারানোর কারণ", (l) => (l.lostReason ? LOST_LABELS[l.lostReason] ?? l.lostReason : "")],
  ["হারানোর নোট", (l) => l.lostNote],
  ["গ্রাহক প্রতিষ্ঠান", (l) => l.convertedMadrasa?.name],
  ["গ্রাহক হওয়ার তারিখ", (l) => dhakaDateTime(l.convertedAt)],
  ["বার্তা", (l) => l.message],
  ["UTM Source", (l) => l.utmSource],
  ["UTM Medium", (l) => l.utmMedium],
  ["UTM Campaign", (l) => l.utmCampaign],
  ["UTM Content", (l) => l.utmContent],
  ["UTM Term", (l) => l.utmTerm],
  ["fbclid", (l) => l.fbclid],
  ["ল্যান্ডিং পেজ", (l) => l.landingPath],
  ["তৈরির তারিখ", (l) => dhakaDateTime(l.createdAt)],
];

/** UTF-8 CSV with BOM (so Excel shows Bangla correctly), CRLF rows. */
export function leadsToCsv(leads: LeadJson[]): string {
  const lines = [CSV_COLUMNS.map(([header]) => csvCell(header)).join(",")];
  for (const lead of leads) lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(lead))).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export const leadsCsvFilename = (now = new Date()) => `leads-${dhakaDate(now)}.csv`;
