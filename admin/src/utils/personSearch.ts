import { normalizeBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";

/**
 * অ্যাডমিন প্যানেলের সব মানুষ-খোঁজার (ছাত্র/শিক্ষক/স্টাফ) একমাত্র নিয়ম।
 *
 * মিলবে শুধু তিনটা জিনিসে — **নাম, রেজি. নং, ফোন**। রোল, শ্রেণি, পদবি,
 * আইডি ইত্যাদিতে মিলবে না। সার্চ বক্সের লেখাও তাই সব জায়গায় একই
 * ("নাম, রেজি. নং, ফোন দিয়ে খুঁজুন" — দেখুন components/common/SearchInput.tsx)।
 *
 * - নাম: অক্ষরের মিল (বড়/ছোট হাতের পার্থক্য নেই)।
 * - রেজি. নং: শুধু সংখ্যা লিখলে। হুবহু মিললে শুধু সেগুলোই দেখায় ("৪" লিখলে
 *   "৪১", "৪২" আসবে না); হুবহু না পেলে আংশিক মিল।
 * - ফোন: সংখ্যাগুলো 01[3-9] দিয়ে শুরু ও অন্তত ৫ অঙ্ক হলে (নাহলে "১৭"-এর মতো
 *   ছোট সংখ্যা প্রায় সব ফোনেই মিলে যেত)। +880 / 880 দিয়ে লিখলেও চলবে।
 * - বাংলা ও ইংরেজি অঙ্ক — দুটোই চলে।
 *
 * নিয়ম বদলাতে হলে শুধু এই ফাইলটা বদলান।
 */

const PHONE_QUERY_PATTERN = /^01[3-9]/;
const PHONE_QUERY_MIN_DIGITS = 5;

type Value = string | number | null | undefined;

export type PersonSearchFields = {
  /** নামের সব রূপ — বাংলা, ইংরেজি ইত্যাদি */
  names?: Value[];
  registrationNo?: Value;
  /** ফোন/মোবাইল — শুধু ফোনের মতো দেখতে কোয়েরিতে মেলে */
  phones?: Value[];
};

// API ভেদে একই তথ্যের কী আলাদা নামে আসে — সবগুলো এখানে এক জায়গায়।
const NAME_KEYS = ["name_bn", "name", "name_en", "nameBn", "nameEn", "studentName", "student_name", "teacher_name", "full_name"];
const REG_KEYS = ["registration_no", "registrationNo", "regNo", "reg_no"];
const PHONE_KEYS = [
  "phone",
  "mobile",
  "guardian_phone",
  "guardian_phone_2",
  "alt_guardian_phone",
  "parent_phone",
  "reference_phone",
  "guardianPhone",
];

/** যেকোনো ছাত্র/শিক্ষক/স্টাফ রেকর্ড থেকে নাম, রেজি. নং ও ফোন বের করে। */
export function personFields(record: object | null | undefined): PersonSearchFields {
  const r = (record ?? {}) as Record<string, unknown>;
  const pick = (keys: string[]) => keys.map((k) => r[k] as Value);
  return {
    names: pick(NAME_KEYS),
    registrationNo: pick(REG_KEYS).find((v) => v !== null && v !== undefined && v !== ""),
    phones: pick(PHONE_KEYS),
  };
}

const present = (v: Value): v is string | number => v !== null && v !== undefined && v !== "";

/**
 * তালিকা থেকে কোয়েরির সাথে মেলে এমন মানুষগুলো ফেরত দেয়। `extract` না দিলে
 * রেকর্ড থেকেই নাম/রেজি./ফোন খুঁজে নেয় (personFields)।
 */
export function filterPeopleBySearch<T>(
  items: T[],
  query: string,
  extract: (item: T) => PersonSearchFields = (item) => personFields(item as object),
): T[] {
  const raw = query.trim();
  if (!raw) return items;

  const keyword = raw.toLowerCase().replace(/\s+/g, " ");
  const compact = normalizeBanglaDigits(raw).replace(/[\s+\-()]/g, "");
  const isNumericQuery = /^\d+$/.test(compact);
  const phoneDigits = compact.startsWith("880") ? compact.slice(2) : compact;
  const looksLikePhone =
    isNumericQuery && phoneDigits.length >= PHONE_QUERY_MIN_DIGITS && PHONE_QUERY_PATTERN.test(phoneDigits);

  const candidates = items.map((item) => {
    const { names = [], registrationNo, phones = [] } = extract(item);

    if (!isNumericQuery) {
      const hit = names.filter(present).some((n) => String(n).toLowerCase().replace(/\s+/g, " ").includes(keyword));
      return { item, exact: false, hit };
    }

    const reg = present(registrationNo) ? normalizeBanglaDigits(String(registrationNo)).trim() : "";
    const exact = reg !== "" && reg === compact;
    const phoneHit =
      looksLikePhone &&
      phones
        .filter(present)
        .map((p) => normalizeBanglaDigits(String(p)).replace(/\D/g, ""))
        .some((digits) => digits.includes(phoneDigits));

    return { item, exact, hit: exact || (reg !== "" && reg.includes(compact)) || phoneHit };
  });

  const hasExact = candidates.some((c) => c.exact);
  return candidates.filter((c) => (hasExact ? c.exact : c.hit)).map((c) => c.item);
}

/** `filterPeopleBySearch`-এর ছোট রূপ — রেকর্ড (বা তার ভেতরের `pick` করা অংশ) থেকে নিজেই ফিল্ড নেয়। */
export function searchPeople<T>(items: T[], query: string, pick?: (item: T) => object | null | undefined): T[] {
  return filterPeopleBySearch(items, query, (item) => personFields(pick ? pick(item) : (item as object)));
}
