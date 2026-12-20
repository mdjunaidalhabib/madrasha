import { formatNumber, type Lang } from "@madrasha/shared-ui/src/i18n";

/** GET /super/leads/analytics -> data */
export type LostReason = "PRICE" | "COMPETITOR" | "UNREACHABLE" | "NOT_NOW" | "NO_NEED" | "OTHER";

export type BreakdownRow = {
  key: string;
  source?: string;
  leads: number;
  contacted: number;
  demo: number;
  converted: number;
  conversionRate: number;
};

export type LeadAnalytics = {
  range: { from: string; to: string };
  funnel: { total: number; contacted: number; demo: number; converted: number; lost: number };
  bySource: BreakdownRow[];
  byCampaign: BreakdownRow[];
  lostReasons: { reason: LostReason | null; count: number }[];
  speed: {
    avgFirstResponseMinutes: number | null;
    medianFirstResponseMinutes: number | null;
    within5Min: number;
    avgDaysToConvert: number | null;
  };
  byAssignee: { id: number | null; name: string | null; leads: number; contacted: number; converted: number }[];
  trend: { weekStart: string; leads: number; converted: number }[];
};

export const lostReasonLabels: Record<LostReason, [string, string]> = {
  PRICE: ["দাম বেশি", "Price too high"],
  COMPETITOR: ["অন্য সফটওয়্যার", "Chose another software"],
  UNREACHABLE: ["যোগাযোগ করা যায়নি", "Unreachable"],
  NOT_NOW: ["এখন নয়", "Not now"],
  NO_NEED: ["প্রয়োজন নেই", "No need"],
  OTHER: ["অন্যান্য", "Other"],
};

/** Source keys are utm_source / "facebook" / LeadSource in lowercase. */
const sourceLabels: Record<string, [string, string]> = {
  website: ["ওয়েবসাইট", "Website"],
  phone: ["ফোন", "Phone"],
  referral: ["রেফারেল", "Referral"],
  event: ["ইভেন্ট", "Event"],
  social: ["সোশ্যাল মিডিয়া", "Social media"],
  other: ["অন্যান্য", "Other"],
  facebook: ["Facebook", "Facebook"],
};
export const LEAD_SOURCE_KEYS = ["website", "phone", "referral", "event", "social", "other"];
export const sourceLabel = (key: string, lang: Lang) => sourceLabels[key.toLowerCase()]?.[lang === "bn" ? 0 : 1] ?? key;

/* ---------- formatting ---------- */
export const fmtNum = (n: number, lang: Lang) => formatNumber(n, lang);
export const fmtDec = (n: number, lang: Lang, digits = 1) =>
  Number(n.toFixed(digits)).toLocaleString(lang === "bn" ? "bn-BD" : "en-US", { maximumFractionDigits: digits });
/** 0..1 share -> "42.5%" in the UI language's digits. */
export const fmtPct = (share: number, lang: Lang) => `${fmtDec(share * 100, lang, share * 100 >= 10 ? 0 : 1)}%`;
export const rate = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

/* ---------- Asia/Dhaka calendar days (YYYY-MM-DD) ---------- */
export const dhakaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const addDays = (ymd: string, days: number) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
export const isYmd = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const fmtDay = (ymd: string, lang: Lang, withYear = false) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, d)));
};

/** Shared card chrome for every analytics panel. */
export const cardCls = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";
