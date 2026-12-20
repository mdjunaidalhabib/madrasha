import type { FeeFrequency } from "../../services/phase2Api";
import type { Session } from "../../services/sessionApi";
import { feeKey, type FeeStructureRow } from "./feeStructure.types";
import { isSharedSession, sessionCoversDivision } from "@madrasha/shared-ui/src/utils/sessionScope";

/* ফি ম্যাট্রিক্সের ডেটা মডেল - কোনো UI নেই, শুধু হিসাব।
 *
 * বিলিং-এর নিয়ম (backend fee-override.util.ts) হুবহু মানা হয়: একই সেশনে একই
 * ফি-র (নাম + ফি ধরণ) চালু নিজস্ব-শ্রেণি সারি থাকলে সেটাই বিল হয়, নাহলে চালু
 * সাধারণ সারি। নিজস্ব সারির পরিমাণ ৳০ = "প্রযোজ্য নয়"।
 *
 * বিভাগভিত্তিক সেশন: কোনো বিভাগের নিজস্ব সেশন (একই নামের) থাকলে সেই বিভাগের
 * ছাত্ররা সেই সেশনে থাকে, তাই তাদের "সাধারণ" ফি-ও সেই সেশনের - এজন্য
 * ম্যাট্রিক্স সেশন-বাকেট ধরে সাজানো (সাধারণত একটাই বাকেট থাকে)। */

export type MatrixClass = { classId: number; name: string };
export type MatrixDivision = { id: number; name: string; classes: MatrixClass[] };
export type MatrixBucket = {
  session: Session;
  /** true = the shared (divisionId null) session; false = one বিভাগ's own. */
  shared: boolean;
  divisions: MatrixDivision[];
};

export type MatrixColumn = { key: string; name: string; feeType: string; frequency: FeeFrequency };

export type CellState = "own" | "exempt" | "inherited" | "none";
export type MatrixCell = {
  state: CellState;
  /** The row that bills (own or general), null when nothing bills. */
  effective: FeeStructureRow | null;
  own?: FeeStructureRow;
  general?: FeeStructureRow;
};

/** Distinct session names, newest first (one name can exist in several
 * বিভাগ buckets). */
export const sessionNames = (sessions: Session[]) => {
  const seen = new Map<string, number>();
  for (const s of sessions) {
    const t = new Date(s.startDate).getTime() || 0;
    seen.set(s.name, Math.max(seen.get(s.name) ?? 0, t));
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
};

export const defaultSessionName = (sessions: Session[]) =>
  sessions.find((s) => s.isActive && isSharedSession(s))?.name ??
  sessions.find((s) => s.isActive)?.name ??
  sessionNames(sessions)[0] ??
  "";

export function buildBuckets(
  sessionName: string,
  sessions: Session[],
  divisions: Array<{ id: number; name: string; classes: MatrixClass[] }>,
): MatrixBucket[] {
  const named = sessions.filter((s) => s.name === sessionName);
  const shared = named.find(isSharedSession);
  const buckets = new Map<number, MatrixBucket>();
  for (const d of divisions) {
    const session = named.find((s) => sessionCoversDivision(s, d.id)) ?? shared;
    if (!session) continue;
    if (!buckets.has(session.id)) buckets.set(session.id, { session, shared: isSharedSession(session), divisions: [] });
    buckets.get(session.id)!.divisions.push(d);
  }
  // A shared session with no division yet still gets its সাধারণ row.
  if (shared && !buckets.has(shared.id)) buckets.set(shared.id, { session: shared, shared: true, divisions: [] });
  return [...buckets.values()].sort((a, b) => Number(b.shared) - Number(a.shared));
}

/** Columns = every fee that has a row in these sessions, plus any the user
 * added (ফি ধরণ names). Ordered like the ফি ধরণ settings list. */
export function buildColumns(
  rows: FeeStructureRow[],
  sessionIds: Set<number>,
  extraFeeTypes: string[],
  categoryOrder: string[],
): MatrixColumn[] {
  const byKey = new Map<string, { name: string; feeType: string; freq: Map<FeeFrequency, number> }>();
  for (const row of rows) {
    if (row.sessionId == null || !sessionIds.has(row.sessionId)) continue;
    const key = feeKey(row);
    const col = byKey.get(key) ?? { name: row.name, feeType: row.feeType ?? row.name, freq: new Map() };
    // The general row decides the column's frequency when there is one.
    col.freq.set(row.frequency, (col.freq.get(row.frequency) ?? 0) + (row.classId == null ? 100 : 1));
    byKey.set(key, col);
  }
  for (const type of extraFeeTypes) {
    const key = feeKey({ name: type, feeType: type });
    if (!byKey.has(key)) byKey.set(key, { name: type, feeType: type, freq: new Map([["MONTHLY", 0]]) });
  }
  const order = (c: { feeType: string }) => {
    const i = categoryOrder.indexOf(c.feeType);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...byKey.entries()]
    .map(([key, c]) => ({
      key,
      name: c.name,
      feeType: c.feeType,
      frequency: [...c.freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "MONTHLY",
    }))
    .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

/** Indexes rows for O(1) cell lookups: `${sessionId}|${classId | d<divisionId> | "all"}|${key}`. */
export function indexRows(rows: FeeStructureRow[]) {
  const map = new Map<string, FeeStructureRow>();
  for (const row of rows) {
    if (row.sessionId == null) continue;
    const scope = row.classId ?? (row.divisionId != null ? `d${row.divisionId}` : "all");
    const k = `${row.sessionId}|${scope}|${feeKey(row)}`;
    // Prefer an active row if (legacy) duplicates exist.
    const prev = map.get(k);
    if (!prev || (!prev.isActive && row.isActive)) map.set(k, row);
  }
  return map;
}

export function resolveCell(
  index: Map<string, FeeStructureRow>,
  sessionId: number,
  classId: number | null,
  key: string,
  /** The class's বিভাগ: its active বিভাগ-wide row stands in for the general one. */
  divisionId?: number | null,
): MatrixCell {
  const allRow = index.get(`${sessionId}|all|${key}`);
  const divisionRow = classId != null && divisionId != null ? index.get(`${sessionId}|d${divisionId}|${key}`) : undefined;
  const general = divisionRow?.isActive ? divisionRow : allRow;
  if (classId != null && divisionRow && general === divisionRow && Number(divisionRow.amount) <= 0) {
    // বিভাগে "প্রযোজ্য নয়" - unless the class has its own active fee.
    const own = index.get(`${sessionId}|${classId}|${key}`);
    if (!own?.isActive) return { state: "exempt", effective: null, own, general };
  }
  if (classId == null) {
    return general?.isActive
      ? { state: "own", effective: general, general }
      : { state: "none", effective: null, general };
  }
  const own = index.get(`${sessionId}|${classId}|${key}`);
  if (own?.isActive) {
    return Number(own.amount) > 0
      ? { state: "own", effective: own, own, general }
      : { state: "exempt", effective: null, own, general };
  }
  if (general?.isActive) return { state: "inherited", effective: general, own, general };
  return { state: "none", effective: null, own, general };
}

/** What one student of this class is billed per month, and once a session
 * (one-time + yearly) - before the per-student rules (ভর্তি ফি only for new
 * admissions, সেশন চার্জ only for promoted) and personal discounts. */
export function rowTotals(cells: MatrixCell[]) {
  let monthly = 0;
  let once = 0;
  for (const cell of cells) {
    if (!cell.effective) continue;
    const amount = Number(cell.effective.amount) || 0;
    if (cell.effective.frequency === "MONTHLY") monthly += amount;
    else once += amount;
  }
  return { monthly, once };
}

/** Billing months of a session up to this month, for "কোন মাস থেকে". */
export function sessionMonths(session: Pick<Session, "startDate" | "endDate">, today = new Date()) {
  const start = new Date(session.startDate);
  const end = new Date(session.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const last = end < today ? end : today;
  const out: string[] = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  while (y < last.getUTCFullYear() || (y === last.getUTCFullYear() && m <= last.getUTCMonth())) {
    out.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (out.length > 36) break;
  }
  return out;
}
