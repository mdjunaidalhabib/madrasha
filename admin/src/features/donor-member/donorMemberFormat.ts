import { formatNumber, localizeDigits, type Lang } from "@madrasha/shared-ui/src/i18n";
import type { DonorMemberText } from "./donorMember.text";

/** Today in Asia/Dhaka as "YYYY-MM-DD" (en-CA formats ISO-like). */
export const todayDhaka = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Current month in Asia/Dhaka as "YYYY-MM". */
export const currentMonthDhaka = () => todayDhaka().slice(0, 7);

export const taka = (value: number, lang: Lang) => `৳ ${formatNumber(value || 0, lang)}`;

/** "YYYY-MM" -> "জানুয়ারি ২০২৬" */
export const monthLabel = (month: string | null | undefined, t: DonorMemberText, lang: Lang) => {
  const [y, m] = String(month || "").split("-");
  const name = t.common.months[Number(m) - 1];
  return name && y ? `${name} ${localizeDigits(y, lang)}` : month ? localizeDigits(month, lang) : "";
};

/** "YYYY-MM-DD" -> "DD-MM-YYYY" in the given digits. */
export const displayDate = (iso: string | null | undefined, lang: Lang) => {
  const d = String(iso || "").slice(0, 10);
  const [y, m, day] = d.split("-");
  return y && m && day ? localizeDigits(`${day}-${m}-${y}`, lang) : "";
};

/** Compact list of covered months: consecutive months of one year collapse to "জানু–মার্চ ২০২৬". */
export const periodsText = (months: string[], t: DonorMemberText, lang: Lang) => {
  const sorted = [...new Set(months.map((m) => m.slice(0, 7)))].sort();
  if (!sorted.length) return "";
  const groups: { year: string; from: number; to: number }[] = [];
  for (const month of sorted) {
    const [y, mm] = month.split("-");
    const m = Number(mm);
    const last = groups[groups.length - 1];
    if (last && last.year === y && last.to === m - 1) last.to = m;
    else groups.push({ year: y, from: m, to: m });
  }
  return groups
    .map((g) => {
      const year = localizeDigits(g.year, lang);
      const from = t.common.monthsShort[g.from - 1];
      const to = t.common.monthsShort[g.to - 1];
      return g.from === g.to ? `${from} ${year}` : `${from}–${to} ${year}`;
    })
    .join(", ");
};

/** Loose BD mobile check: 10-15 digits after stripping spaces/dashes/+ (Bangla digits allowed). */
export const isValidPhone = (value: string) => {
  const digits = localizeDigits(value, "en").replace(/[\s\-+()]/g, "");
  return /^\d{10,15}$/.test(digits);
};

export const toAsciiNumber = (value: string) => Number(localizeDigits(value, "en").replace(/,/g, "").trim());

export const collectorPath = (id: number) => `/donor-members/collectors/${id}`;
export const receiptBookPath = (id: number) => `/donor-members/receipt-books/${id}`;

/** Rough SMS segment count: Bangla (UCS-2) 70/67 chars, Latin (GSM) 160/153. */
export const smsSegments = (text: string) => {
  const len = [...text].length;
  if (!len) return 0;
  // eslint-disable-next-line no-control-regex
  const unicode = /[^\u0000-\u007f]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return len <= single ? 1 : Math.ceil(len / multi);
};
