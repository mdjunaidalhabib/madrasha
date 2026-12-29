import type { Prisma } from "@prisma/client";

/**
 * Server-side twin of the admin panel's shared people search
 * (admin/src/utils/personSearch.ts): a person matches ONLY on
 * name, registration no or phone - never roll, class, NID, device id, etc.
 *
 * - text query  -> nameBn / nameEn contains (case-insensitive)
 * - digit query -> registrationNo exact, plus phone contains once the digits
 *   look like a Bangladeshi mobile (01[3-9], at least 5 digits; +880/880 ok)
 * - Bangla digits are accepted.
 *
 * Keep the two files' rules in step.
 */

const PHONE_QUERY_PATTERN = /^01[3-9]/;
const PHONE_QUERY_MIN_DIGITS = 5;

type ParsedQuery =
  | { kind: "text"; text: string }
  | { kind: "digits"; registrationNo: number | null; phone: string | null };

export function parsePersonQuery(raw: string | null | undefined): ParsedQuery | null {
  const trimmed = String(raw ?? "").trim().slice(0, 100);
  if (!trimmed) return null;

  const normalized = trimmed.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const compact = normalized.replace(/[\s+\-()]/g, "");
  if (!/^\d+$/.test(compact)) return { kind: "text", text: trimmed };

  const reg = Number(compact);
  const phoneDigits = compact.startsWith("880") ? compact.slice(2) : compact;
  const phoneLike = phoneDigits.length >= PHONE_QUERY_MIN_DIGITS && PHONE_QUERY_PATTERN.test(phoneDigits);
  return {
    kind: "digits",
    registrationNo: Number.isSafeInteger(reg) && reg <= 2_147_483_647 ? reg : null,
    phone: phoneLike ? phoneDigits : null,
  };
}

/** Digits to look for in a phone column, or null when the query must not match phones (not 01…, or under 5 digits). */
export function phoneSearchDigits(raw: string | null | undefined): string | null {
  const q = parsePersonQuery(raw);
  return q?.kind === "digits" ? q.phone : null;
}

/** `OR` conditions for a student search, or null when the query is empty. */
export function studentSearchOr(raw: string | null | undefined): Prisma.StudentWhereInput[] | null {
  const q = parsePersonQuery(raw);
  if (!q) return null;
  if (q.kind === "text") {
    return [
      { nameBn: { contains: q.text, mode: "insensitive" } },
      { nameEn: { contains: q.text, mode: "insensitive" } },
    ];
  }
  const or: Prisma.StudentWhereInput[] = [];
  if (q.registrationNo !== null) or.push({ registrationNo: q.registrationNo });
  if (q.phone) {
    or.push(
      { guardianPhone: { contains: q.phone } },
      { guardianPhone2: { contains: q.phone } },
      { altGuardianPhone: { contains: q.phone } },
    );
  }
  // nothing matchable (e.g. a 10-digit non-phone number) -> match nobody
  return or.length ? or : [{ id: -1 }];
}

/** `OR` conditions for a teacher/staff search, or null when the query is empty. */
export function teacherSearchOr(raw: string | null | undefined): Prisma.TeacherWhereInput[] | null {
  const q = parsePersonQuery(raw);
  if (!q) return null;
  if (q.kind === "text") {
    return [
      { nameBn: { contains: q.text, mode: "insensitive" } },
      { nameEn: { contains: q.text, mode: "insensitive" } },
    ];
  }
  const or: Prisma.TeacherWhereInput[] = [];
  if (q.registrationNo !== null) or.push({ registrationNo: q.registrationNo });
  if (q.phone) or.push({ phone: { contains: q.phone } }, { parentPhone: { contains: q.phone } });
  return or.length ? or : [{ id: -1 }];
}
