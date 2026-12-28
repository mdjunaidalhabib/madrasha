import { districts } from "@madrasha/shared-ui/src/data/bdGeo";

export const leadStatuses = ["NEW", "CONTACTED", "DEMO_SCHEDULED", "CONVERTED", "LOST"] as const;
export type LeadStatus = typeof leadStatuses[number];
/**
 * Stages offered in pickers/board. DEMO_SCHEDULED is retired (the demo login is
 * emailed automatically) but stays in the enum so older leads still display.
 */
export const activeLeadStatuses = ["NEW", "CONTACTED", "CONVERTED", "LOST"] as const satisfies readonly LeadStatus[];
/** Picker options for a lead: the active stages, plus its current one if retired. */
export const stageOptions = (current: LeadStatus): readonly LeadStatus[] =>
  (activeLeadStatuses as readonly LeadStatus[]).includes(current) ? activeLeadStatuses : [current, ...activeLeadStatuses];
/** One-click "next stage" target; none for closed leads. */
export const nextStage: Partial<Record<LeadStatus, LeadStatus>> = { NEW: "CONTACTED", CONTACTED: "CONVERTED", DEMO_SCHEDULED: "CONVERTED" };

export const leadLostReasons = ["PRICE", "COMPETITOR", "UNREACHABLE", "NOT_NOW", "NO_NEED", "OTHER"] as const;
export type LeadLostReason = typeof leadLostReasons[number];

export const leadSources = ["WEBSITE", "PHONE", "REFERRAL", "EVENT", "SOCIAL", "OTHER"] as const;
export type LeadSource = typeof leadSources[number];
/** Sources a person can pick when adding a lead by hand (WEBSITE is form-only). */
export const manualLeadSources = ["PHONE", "REFERRAL", "EVENT", "SOCIAL", "OTHER"] as const satisfies readonly LeadSource[];

export const activityTypes = ["CREATED", "NOTE", "CALL", "WHATSAPP", "SMS", "MEETING", "DEMO", "STATUS_CHANGE", "ASSIGNED", "FOLLOW_UP_SET", "RE_ENQUIRY", "CONVERTED"] as const;
export type ActivityType = typeof activityTypes[number];
export type LoggableActivityType = "NOTE" | "CALL" | "WHATSAPP" | "SMS" | "MEETING" | "DEMO";

export const institutionTypes = ["madrasa", "school", "college", "kindergarten", "other"] as const;
export type InstitutionType = typeof institutionTypes[number];

export type PersonRef = { id: number; name: string };

export type Lead = {
  id: number; name: string; phone: string;
  /** Where the demo details go (public form). Null for older / hand-added leads. */
  email: string | null;
  /** Null for short demo-form leads (the form no longer asks for the type). */
  institution: string; institutionType: string | null;
  studentCount: string | null;
  /** Bangla district name from the demo form ("ঢাকা"); null when not given. */
  district: string | null;
  message: string | null; status: LeadStatus;
  /** Legacy free-text notes, read-only now (shown once in the timeline). */
  notes: string | null; followUpAt: string | null;
  utmSource: string | null; utmMedium: string | null; utmCampaign: string | null;
  utmContent: string | null; utmTerm: string | null; fbclid: string | null; landingPath: string | null;
  source: LeadSource; lostReason: LeadLostReason | null; lostNote: string | null;
  enquiryCount: number; lastEnquiryAt: string | null; firstContactedAt: string | null; convertedAt: string | null;
  assignedTo: PersonRef | null;
  convertedMadrasa: { id: number; name: string; slug: string } | null;
  hot: boolean;
  /** Newest hand-written entry (note, or a call / meeting with a summary). */
  lastNote?: Activity | null;
  createdAt: string; updatedAt: string;
};

export type Activity = {
  id: number; leadId: number; type: ActivityType; body: string | null;
  meta: Record<string, unknown> | null; actor: PersonRef | null; createdAt: string;
};

export type LeadDetail = Lead & { activities: Activity[] };

export type LeadSummaryData = {
  total: number; today: number; due: number; counts: Record<LeadStatus, number>; recent: Lead[];
  uncontacted: number; uncontactedOverdue: number; mine: number; hot: number;
};

export type LeadBoardData = { data: Record<LeadStatus, Lead[]>; counts: Record<LeadStatus, number> };

export type Pair = [string, string];

export const statusLabels: Record<LeadStatus, Pair> = {
  NEW: ["নতুন", "New"], CONTACTED: ["যোগাযোগ হয়েছে", "Contacted"],
  DEMO_SCHEDULED: ["ডেমো নির্ধারিত", "Demo scheduled"], CONVERTED: ["গ্রাহক হয়েছেন", "Converted"], LOST: ["আগ্রহী নন", "Lost"],
};
export const statusColors: Record<LeadStatus, string> = {
  NEW: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  CONTACTED: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  DEMO_SCHEDULED: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  CONVERTED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  LOST: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};
/** Accent used for the board column header stripe / dot. */
export const statusAccent: Record<LeadStatus, string> = {
  NEW: "bg-blue-500", CONTACTED: "bg-amber-500", DEMO_SCHEDULED: "bg-violet-500", CONVERTED: "bg-emerald-500", LOST: "bg-slate-400",
};

export const lostReasonLabels: Record<LeadLostReason, Pair> = {
  PRICE: ["দাম বেশি মনে হয়েছে", "Price too high"],
  COMPETITOR: ["অন্য সফটওয়্যার নিয়েছেন", "Chose a competitor"],
  UNREACHABLE: ["যোগাযোগ করা যায়নি", "Unreachable"],
  NOT_NOW: ["এখন নয়, পরে", "Not now"],
  NO_NEED: ["প্রয়োজন নেই", "No need"],
  OTHER: ["অন্যান্য", "Other"],
};

export const sourceLabels: Record<LeadSource, Pair> = {
  WEBSITE: ["ওয়েবসাইট", "Website"], PHONE: ["ফোন কল", "Phone call"], REFERRAL: ["রেফারেল", "Referral"],
  EVENT: ["ইভেন্ট / সেমিনার", "Event"], SOCIAL: ["সোশ্যাল মিডিয়া", "Social media"], OTHER: ["অন্যান্য", "Other"],
};

export const activityLabels: Record<ActivityType, Pair> = {
  CREATED: ["লিড তৈরি", "Lead created"], NOTE: ["নোট", "Note"], CALL: ["কল", "Call"], WHATSAPP: ["WhatsApp", "WhatsApp"],
  SMS: ["SMS", "SMS"], MEETING: ["মিটিং", "Meeting"], DEMO: ["ডেমো", "Demo"], STATUS_CHANGE: ["ধাপ পরিবর্তন", "Stage changed"],
  ASSIGNED: ["দায়িত্ব", "Assignment"], FOLLOW_UP_SET: ["ফলোআপ", "Follow-up"], RE_ENQUIRY: ["আবার অনুরোধ", "Re-enquiry"],
  CONVERTED: ["গ্রাহক হয়েছেন", "Converted"],
};
export const activityColors: Record<ActivityType, string> = {
  CREATED: "bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300",
  NOTE: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  CALL: "bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-300",
  WHATSAPP: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300",
  SMS: "bg-teal-100 text-teal-600 dark:bg-teal-950 dark:text-teal-300",
  MEETING: "bg-orange-100 text-orange-600 dark:bg-orange-950 dark:text-orange-300",
  DEMO: "bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300",
  STATUS_CHANGE: "bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-300",
  ASSIGNED: "bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-950 dark:text-fuchsia-300",
  FOLLOW_UP_SET: "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300",
  RE_ENQUIRY: "bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300",
  CONVERTED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
};

export const institutionTypeLabels: Record<InstitutionType, Pair> = {
  madrasa: ["মাদ্রাসা", "Madrasa"], school: ["স্কুল", "School"], college: ["কলেজ", "College"],
  kindergarten: ["কিন্ডারগার্টেন", "Kindergarten"], other: ["অন্যান্য", "Other"],
};
/** "—" when the lead has no type (short demo form). */
export const institutionTypeLabel = (type: string | null | undefined, bn: boolean) =>
  !type ? "—" : (institutionTypeLabels as Record<string, Pair>)[type]?.[bn ? 0 : 1] ?? type;

export const pick = (pair: Pair, bn: boolean) => pair[bn ? 0 : 1];

/** 64 districts, Bangla A→Z. Leads store the Bangla name. */
export const districtOptions = [...districts].sort((a, b) => a.bn_name.localeCompare(b.bn_name, "bn"));
export const districtLabel = (value: string | null | undefined, bn: boolean) =>
  !value ? "" : bn ? value : districts.find((d) => d.bn_name === value)?.name ?? value;

export const leadDate = (date: string, bn: boolean) => new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date(date));

export const formatNumber = (value: number, bn: boolean) => value.toLocaleString(bn ? "bn-BD" : "en-GB");

/** "১২ মিনিট আগে" / "in 3 days" style relative time. */
export function relativeTime(date: string, bn: boolean, now = Date.now()) {
  const diff = new Date(date).getTime() - now;
  const abs = Math.abs(diff);
  if (abs < 60_000) return bn ? "এইমাত্র" : "just now";
  const rtf = new Intl.RelativeTimeFormat(bn ? "bn-BD" : "en-GB", { numeric: "always" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31_536_000_000], ["month", 2_592_000_000], ["week", 604_800_000], ["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]];
  for (const [unit, ms] of units) if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  return rtf.format(Math.round(diff / 60_000), "minute");
}

/** Human campaign source: utm → facebook click → manual source. */
export const leadSourceText = (lead: Lead, bn: boolean) =>
  lead.utmSource || (lead.fbclid ? "Facebook" : pick(sourceLabels[lead.source] ?? sourceLabels.WEBSITE, bn));

export const isOpen = (lead: Pick<Lead, "status">) => lead.status !== "CONVERTED" && lead.status !== "LOST";
export const UNCONTACTED_SLA_MS = 15 * 60_000;
/** NEW, never contacted and older than the 15-minute response SLA. */
export const isUncontactedOverdue = (lead: Lead, now = Date.now()) =>
  lead.status === "NEW" && !lead.firstContactedAt && now - new Date(lead.createdAt).getTime() > UNCONTACTED_SLA_MS;
export const isFollowUpOverdue = (lead: Lead, now = Date.now()) =>
  !!lead.followUpAt && isOpen(lead) && new Date(lead.followUpAt).getTime() < now;

// ---- Bangladesh-time <input type="datetime-local"> helpers (UTC+6, no DST) ----
const DHAKA_OFFSET_MS = 6 * 3_600_000;
export const toDhakaInput = (iso: string | null) => iso ? new Date(new Date(iso).getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 16) : "";
export const fromDhakaInput = (value: string) => value ? new Date(`${value}:00+06:00`).toISOString() : null;

export type FollowUpPreset = { key: string; label: Pair; at: () => string };
/** Builds an ISO time for "Dhaka day + offset" at a given Dhaka hour. */
function dhakaAt(dayOffset: number, hour: number) {
  const dhakaNow = new Date(Date.now() + DHAKA_OFFSET_MS);
  const y = dhakaNow.getUTCFullYear(), m = dhakaNow.getUTCMonth(), d = dhakaNow.getUTCDate() + dayOffset;
  return new Date(Date.UTC(y, m, d, hour, 0) - DHAKA_OFFSET_MS).toISOString();
}
export const followUpPresets: FollowUpPreset[] = [
  { key: "tonight", label: ["আজ সন্ধ্যা", "This evening"], at: () => { const t = dhakaAt(0, 19); return new Date(t).getTime() > Date.now() ? t : new Date(Date.now() + 3_600_000).toISOString(); } },
  { key: "tomorrow", label: ["আগামীকাল", "Tomorrow"], at: () => dhakaAt(1, 10) },
  { key: "3days", label: ["৩ দিন পর", "In 3 days"], at: () => dhakaAt(3, 10) },
  { key: "week", label: ["আগামী সপ্তাহ", "Next week"], at: () => dhakaAt(7, 10) },
];

/** Current super admin id: store first, then the JWT payload (store is empty after reload). */
export function currentAdminId(storeId: number | undefined, token: string | null): number | null {
  if (storeId) return storeId;
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    const id = Number(json?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch { return null; }
}

/** Bangladesh mobile: accepts Bangla digits, +88/0088, spaces and dashes. */
export function normalizeBdPhone(value: string) {
  const digits = value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s()+-]/g, "");
  return digits.replace(/^(?:0088|88)(01)/, "$1");
}
export const isValidBdPhone = (value: string) => /^01[3-9]\d{8}$/.test(normalizeBdPhone(value));

export const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
