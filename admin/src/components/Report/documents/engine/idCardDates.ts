import type { IdCardSession } from "../../../../services/idCardBackApi";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const normalizeName = (value: unknown) =>
  String(value ?? "")
    .replace(/[০-৯]/g, (digit) => String(BN_DIGITS.indexOf(digit)))
    .trim();

/** ইস্যু তারিখের ডিফল্ট: আজ (Asia/Dhaka), "YYYY-MM-DD" - সার্ভারে PDF বানালেও দেশের তারিখই থাকে। */
export const defaultIssueDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

/**
 * মেয়াদ শেষের ডিফল্ট: যার কার্ড তার শিক্ষাবর্ষের শেষ তারিখ। শিক্ষাবর্ষ বিভাগভিত্তিক হতে পারে, তাই আগে
 * নাম + বিভাগ মেলে এমনটা; না পেলে (শিক্ষক/স্টাফ/দাতা) চলতি শিক্ষাবর্ষ।
 */
export const defaultExpiryDate = (
  sessions: IdCardSession[] | undefined,
  person: { academic_year?: unknown; division_id?: unknown } = {},
): string | null => {
  if (!sessions?.length) return null;
  const year = normalizeName(person.academic_year);
  const divisionId = Number(person.division_id) || null;
  const covers = (s: IdCardSession) => !s.division_ids.length || (!!divisionId && s.division_ids.includes(divisionId));
  const match =
    sessions.find((s) => !!year && normalizeName(s.name) === year && covers(s)) ??
    sessions.find((s) => s.is_active && covers(s)) ??
    sessions.find((s) => s.is_active);
  return match?.end_date ?? null;
};
