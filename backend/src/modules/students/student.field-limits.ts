import { BadRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";
const toAsciiDigits = (value: string) =>
  value.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));

const PHONE_KEYS = ["guardian_phone", "guardian_phone_2", "alt_guardian_phone", "reference_phone"] as const;

export const splitPhoneCell = (value: unknown): string[] => {
  if (value === undefined || value === null) return [];
  return toAsciiDigits(String(value))
    .trim()
    .split(/\s*(?:[,;/|\n]|অথবা|\bor\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
};

/** Normalize Excel phone cells without silently discarding a second number. */
export const normalizeStudentPhoneFields = <T extends Record<string, any>>(body: T): T => {
  if (!body || typeof body !== "object") return body;

  for (const key of PHONE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const raw = body[key];
    if (raw === undefined || raw === null || String(raw).trim() === "") continue;
    const parts = splitPhoneCell(raw);
    (body as Record<string, any>)[key] = parts.join(", ");
  }

  const primary = splitPhoneCell(body.guardian_phone);
  if (primary.length > 1) {
    const existingSecondary = splitPhoneCell(body.guardian_phone_2);
    (body as Record<string, any>).guardian_phone = primary[0];
    (body as Record<string, any>).guardian_phone_2 = [...existingSecondary, ...primary.slice(1)].join(", ");
  }
  return body;
};

/** Prisma Student field -> maximum stored characters and a user-facing label. */
export const STUDENT_FIELD_LIMITS: Record<string, [number, string]> = {
  academicYear: [10, "শিক্ষাবর্ষ"],
  previousInstitution: [200, "পূর্ববর্তী প্রতিষ্ঠানের নাম"],
  previousResult: [100, "পূর্ববর্তী ফলাফল"],
  nameBn: [200, "বাংলা নাম"],
  arabicName: [200, "আরবি নাম"],
  nameEn: [200, "ইংরেজি নাম"],
  nid: [50, "জন্মনিবন্ধন / NID"],
  bloodGroup: [5, "রক্তের গ্রুপ"],
  fatherName: [200, "পিতার নাম"],
  fatherArabicName: [200, "পিতার আরবি নাম"],
  fatherNameEn: [200, "পিতার ইংরেজি নাম"],
  fatherNid: [50, "পিতার NID"],
  fatherOccupation: [150, "পিতার পেশা"],
  motherName: [200, "মাতার নাম"],
  motherArabicName: [200, "মাতার আরবি নাম"],
  motherNameEn: [200, "মাতার ইংরেজি নাম"],
  motherNid: [50, "মাতার NID"],
  motherOccupation: [150, "মাতার পেশা"],
  guardianPhone: [20, "অভিভাবকের মোবাইল নম্বর"],
  guardianPhone2: [20, "অভিভাবকের বিকল্প মোবাইল নম্বর"],
  altGuardianName: [200, "বিকল্প অভিভাবকের নাম"],
  altGuardianArabicName: [200, "বিকল্প অভিভাবকের আরবি নাম"],
  altGuardianNameEn: [200, "বিকল্প অভিভাবকের ইংরেজি নাম"],
  altGuardianRelation: [100, "বিকল্প অভিভাবকের সম্পর্ক"],
  altGuardianNid: [50, "বিকল্প অভিভাবকের NID"],
  altGuardianAddress: [255, "বিকল্প অভিভাবকের ঠিকানা"],
  altGuardianPhone: [20, "বিকল্প অভিভাবকের মোবাইল নম্বর"],
  referenceName: [200, "রেফারেন্সের নাম"],
  referencePhone: [20, "রেফারেন্সের মোবাইল নম্বর"],
  division: [100, "বিভাগ"],
  district: [100, "জেলা"],
  thana: [100, "থানা"],
  village: [150, "গ্রাম"],
  fingerprintId: [100, "ফিঙ্গারপ্রিন্ট আইডি"],
  admissionSource: [20, "ভর্তির উৎস"],
  rejectionReason: [255, "প্রত্যাখ্যানের কারণ"],
};

export interface TooLongField {
  field: string;
  label: string;
  max: number;
  length: number;
}

export const findTooLongFields = (data: Record<string, any>): TooLongField[] => {
  const errors: TooLongField[] = [];
  for (const [field, [max, label]] of Object.entries(STUDENT_FIELD_LIMITS)) {
    const value = data[field];
    if (value === undefined || value === null) continue;
    const length = [...String(value)].length;
    if (length > max) errors.push({ field, label, max, length });
  }
  return errors;
};

const toBanglaDigits = (value: number) =>
  String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)]);

export const validateStudentFieldLimits = (data: Record<string, any>, row?: number) => {
  const tooLong = findTooLongFields(data);
  if (!tooLong.length) return;
  const prefix = row ? `সারি ${toBanglaDigits(row)}: ` : "";
  const descriptions = tooLong
    .map(({ label, max, length }) => `${label} সর্বোচ্চ ${toBanglaDigits(max)} অক্ষর হতে পারে (বর্তমানে ${toBanglaDigits(length)} অক্ষর)`)
    .join("; ");
  throw new BadRequestError(
    t({
      bn: `${prefix}কিছু তথ্য অনুমোদিত সীমার চেয়ে বড়। ${descriptions}। তথ্য সংশোধন করে আবার চেষ্টা করুন।`,
      en: `${row ? `Row ${row}: ` : ""}Some values exceed their allowed length. ${tooLong.map(({ label, max, length }) => `${label}: maximum ${max}, received ${length}`).join("; ")}.`,
    }),
  );
};
