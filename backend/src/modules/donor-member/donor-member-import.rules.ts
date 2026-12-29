/**
 * পুরনো দাতা আমদানি - pure grouping / matching rules (no I/O; unit-tested).
 *
 * Source rows are live INCOME accounts entries with a donor name that are not
 * linked to any DonorPayment yet. They are grouped per donor:
 *   - by the normalised BD mobile (01XXXXXXXXX) when the entry has a valid one,
 *   - else by the normalised name (trim, collapse spaces, case-fold).
 * Each group is then matched to an existing member: same phone / altPhone,
 * else the same exact normalised name.
 */

import { phoneSearchDigits } from "../../shared/utils/person-search.util";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bangla digits → ASCII. */
const asciiDigits = (value: string) => value.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/**
 * Normalised Bangladesh mobile "01XXXXXXXXX", or null when `raw` isn't one.
 * Accepts Bangla digits, spaces/dashes/brackets, +88 / 88 / 0088 prefixes.
 */
export const normaliseBdMobile = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const digits = asciiDigits(String(raw)).replace(/[^\d]/g, "");
  const local = digits.replace(/^(?:0088|88)(?=01)/, "");
  return /^01[3-9]\d{8}$/.test(local) ? local : null;
};

/** Trim, collapse whitespace, case-fold (Unicode NFC first so composed/decomposed Bangla match). */
export const normaliseName = (raw: string | null | undefined): string =>
  String(raw ?? "")
    .normalize("NFC")
    .replace(/[\s\u00a0\u200c\u200d]+/g, " ")
    .trim()
    .toLowerCase();

/** Group key of an entry: "p:<mobile>" or "n:<normalised name>" (null = no usable donor). */
export const groupKeyOf = (donorName: string | null | undefined, mobile: string | null | undefined): string | null => {
  const phone = normaliseBdMobile(mobile);
  if (phone) return `p:${phone}`;
  const name = normaliseName(donorName);
  return name ? `n:${name}` : null;
};

export interface ImportSourceRow {
  id: number;
  /** "YYYY-MM-DD" (null when the entry has no date). */
  entryDate: string | null;
  amount: number;
  fund: string | null;
  category: string | null;
  receiptNo: string | null;
  description: string | null;
  paymentMethod: string | null;
  donorName: string | null;
  mobile: string | null;
  address: string | null;
}

export interface ImportMemberLike {
  memberNo: number;
  name: string;
  phone: string | null;
  altPhone: string | null;
}

export interface CandidateGroup {
  key: string;
  name: string;
  phone: string | null;
  address: string | null;
  count: number;
  total: number;
  firstDate: string | null;
  lastDate: string | null;
  funds: string[];
  accountIds: number[];
  match: { memberNo: number; name: string } | null;
}

/** Match lookups over the live members (built once per request). */
export const buildMemberIndex = (members: ImportMemberLike[]) => {
  const byPhone = new Map<string, ImportMemberLike>();
  const byName = new Map<string, ImportMemberLike>();
  // Lowest memberNo wins a clash (stable, the oldest member).
  const sorted = [...members].sort((a, b) => a.memberNo - b.memberNo);
  for (const m of sorted) {
    for (const raw of [m.phone, m.altPhone]) {
      const phone = normaliseBdMobile(raw);
      if (phone && !byPhone.has(phone)) byPhone.set(phone, m);
    }
    const name = normaliseName(m.name);
    if (name && !byName.has(name)) byName.set(name, m);
  }
  return {
    match(phone: string | null, name: string): { memberNo: number; name: string } | null {
      const hit = (phone ? byPhone.get(phone) : undefined) ?? (name ? byName.get(normaliseName(name)) : undefined);
      return hit ? { memberNo: hit.memberNo, name: hit.name } : null;
    },
  };
};

const cents = (n: number) => Math.round(Number(n || 0) * 100);

/** Most frequent original spelling; ties → the latest entry's spelling. */
const pickDisplay = (values: { value: string; order: number }[]): string | null => {
  const counts = new Map<string, { count: number; order: number }>();
  for (const { value, order } of values) {
    const v = value.replace(/\s+/g, " ").trim();
    if (!v) continue;
    const c = counts.get(v) ?? { count: 0, order: -Infinity };
    c.count++;
    c.order = Math.max(c.order, order);
    counts.set(v, c);
  }
  let best: string | null = null;
  let bestScore = { count: -1, order: -Infinity };
  for (const [v, c] of counts) {
    if (c.count > bestScore.count || (c.count === bestScore.count && c.order > bestScore.order)) {
      best = v;
      bestScore = c;
    }
  }
  return best;
};

/** Groups source rows per donor, oldest entry first inside a group. Rows without a usable donor are dropped. */
export const groupImportRows = (rows: ImportSourceRow[], members: ImportMemberLike[]): CandidateGroup[] => {
  const index = buildMemberIndex(members);
  const groups = new Map<string, ImportSourceRow[]>();
  for (const row of rows) {
    const key = groupKeyOf(row.donorName, row.mobile);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const out: CandidateGroup[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => (a.entryDate ?? "").localeCompare(b.entryDate ?? "") || a.id - b.id);
    const ordered = list.map((r, i) => ({ r, i }));
    const name = pickDisplay(ordered.map(({ r, i }) => ({ value: r.donorName ?? "", order: i }))) ?? "";
    const phone = key.startsWith("p:") ? key.slice(2) : null;
    const address = pickDisplay(ordered.map(({ r, i }) => ({ value: r.address ?? "", order: i })));
    const dates = list.map((r) => r.entryDate).filter((d): d is string => !!d);
    const funds = [...new Set(list.map((r) => (r.fund ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    out.push({
      key,
      name,
      phone,
      address,
      count: list.length,
      total: list.reduce((sum, r) => sum + cents(r.amount), 0) / 100,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      funds,
      accountIds: list.map((r) => r.id),
      match: index.match(phone, name),
    });
  }
  // Most entries first, then the biggest total, then name.
  return out.sort((a, b) => b.count - a.count || b.total - a.total || a.name.localeCompare(b.name));
};

/** `search` over a group: name contains (case-folded), or phone once the query looks like a mobile (01…, 5+ digits). */
export const groupMatchesSearch = (group: CandidateGroup, search: string | undefined): boolean => {
  const q = normaliseName(search);
  if (!q) return true;
  if (normaliseName(group.name).includes(q)) return true;
  const digits = phoneSearchDigits(search);
  return !!digits && !!group.phone && group.phone.includes(digits);
};

/** "I-<accountId>" - receipt no of an imported (legacy) payment, unique per madrasa. */
export const legacyReceiptNo = (accountId: number) => `I-${accountId}`;

export interface ApplyItemPlan {
  accountIds: number[];
}

/**
 * Validates the apply items' account ids: every id at most once across all
 * items. Returns the duplicated ids (empty = fine).
 */
export const duplicateAccountIds = (items: ApplyItemPlan[]): number[] => {
  const seen = new Set<number>();
  const dup = new Set<number>();
  for (const item of items) {
    for (const id of item.accountIds) {
      if (seen.has(id)) dup.add(id);
      seen.add(id);
    }
  }
  return [...dup].sort((a, b) => a - b);
};
