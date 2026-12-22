/**
 * দাতা সদস্য Phase 2 - pure rules (no I/O): আদায়কারী scope, cash detection,
 * রসিদ বই ranges/leaves/audit, জমা selection checks and রিমাইন্ডার SMS
 * template rendering + eligibility + auto-run window. Unit tested in
 * __tests__/donor-member-ops.rules.test.ts.
 */
import { analyzeSmsContent } from "../../shared/utils/sms-segment.util";

/* ================= scope ================= */

/**
 * What a caller may see/touch:
 * - full: every member (donor_member.read, or a collect-only role - Phase 1 behaviour);
 * - own: only members whose collectorId is the collector linked to this user
 *   (donor_member.own without donor_member.read). collectorId null = no
 *   linked collector = nothing visible.
 */
export type DonorScope = { kind: "full" } | { kind: "own"; collectorId: number | null };

export const FULL_SCOPE: DonorScope = { kind: "full" };

export const scopeFromPermissions = (flags: { hasRead: boolean; hasOwn: boolean }, linkedCollectorId: number | null): DonorScope =>
  flags.hasRead || !flags.hasOwn ? FULL_SCOPE : { kind: "own", collectorId: linkedCollectorId };

export const isOwnScope = (scope: DonorScope | undefined): scope is { kind: "own"; collectorId: number | null } =>
  scope?.kind === "own";

/** Whether a member (by its collectorId) is visible within `scope`. */
export const memberInScope = (scope: DonorScope | undefined, memberCollectorId: number | null | undefined): boolean => {
  if (!isOwnScope(scope)) return true;
  return scope.collectorId != null && memberCollectorId === scope.collectorId;
};

/* ================= cash ================= */

const CASH_WORDS = new Set(["নগদ", "cash", "hand cash", "হাতে নগদ", "ক্যাশ"]);

/** method null/empty/"নগদ"/"cash" (any case) → cash; bKash/Nagad/bank/... → not cash. */
export const isCashMethod = (method: string | null | undefined): boolean => {
  const m = (method ?? "").trim().toLowerCase();
  return !m || CASH_WORDS.has(m);
};

/* ================= receipt books ================= */

export type ReceiptBookStatusKey = "ACTIVE" | "RETURNED" | "CLOSED";
export const RECEIPT_BOOK_STATUSES = ["ACTIVE", "RETURNED", "CLOSED"] as const;

/** Max leaves in one book (keeps the leaf grid / audit bounded). */
export const MAX_BOOK_LEAVES = 5000;

export interface BookRange {
  id: number;
  bookNo: string;
  startNo: number;
  endNo: number;
  status: ReceiptBookStatusKey;
  collectorId?: number | null;
}

export const rangesOverlap = (a: { startNo: number; endNo: number }, b: { startNo: number; endNo: number }) =>
  a.startNo <= b.endNo && b.startNo <= a.endNo;

/** Books of ACTIVE/RETURNED status must not overlap; returns the clashing book, if any. */
export const findOverlappingBook = (
  candidate: { id?: number; startNo: number; endNo: number; status: ReceiptBookStatusKey },
  books: BookRange[],
): BookRange | null => {
  if (candidate.status === "CLOSED") return null;
  return (
    books.find(
      (b) => b.id !== candidate.id && b.status !== "CLOSED" && rangesOverlap(candidate, b),
    ) ?? null
  );
};

/**
 * The book a leaf number belongs to when bookId is omitted: among ACTIVE
 * books whose range contains it, prefer the one assigned to `collectorId`,
 * else the only match. Several unassigned matches cannot happen (no overlap).
 */
export const resolveBookForLeaf = <B extends BookRange>(leafNo: number, books: B[], collectorId: number | null | undefined): B | null => {
  const matches = books.filter((b) => b.status === "ACTIVE" && leafNo >= b.startNo && leafNo <= b.endNo);
  if (!matches.length) {
    // A RETURNED/CLOSED book containing the number still resolves so the
    // caller can report "book not active" instead of "outside every range".
    return books.find((b) => leafNo >= b.startNo && leafNo <= b.endNo) ?? null;
  }
  return matches.find((b) => collectorId != null && b.collectorId === collectorId) ?? matches[0];
};

export type LeafProblem =
  | { code: "OUT_OF_RANGE" }
  | { code: "BOOK_NOT_ACTIVE"; status: ReceiptBookStatusKey }
  | { code: "OTHER_COLLECTOR"; bookCollectorId: number }
  | { code: "USED" }
  | { code: "VOID" };

/**
 * Validation of a manual leaf for a payment, in the order the user should
 * see them. OTHER_COLLECTOR is a warning the manager may override (force).
 */
export const checkLeaf = (input: {
  leafNo: number;
  book: BookRange;
  paymentCollectorId: number | null;
  usedLeaves: Set<number>;
  voidLeaves: Set<number>;
}): LeafProblem[] => {
  const { leafNo, book } = input;
  const problems: LeafProblem[] = [];
  if (leafNo < book.startNo || leafNo > book.endNo) problems.push({ code: "OUT_OF_RANGE" });
  if (book.status !== "ACTIVE") problems.push({ code: "BOOK_NOT_ACTIVE", status: book.status });
  if (book.collectorId != null && input.paymentCollectorId !== book.collectorId) {
    problems.push({ code: "OTHER_COLLECTOR", bookCollectorId: book.collectorId });
  }
  if (input.voidLeaves.has(leafNo)) problems.push({ code: "VOID" });
  else if (input.usedLeaves.has(leafNo)) problems.push({ code: "USED" });
  return problems;
};

export type LeafState = "USED" | "VOID" | "UNUSED";

export interface LeafSummary {
  used: number;
  voided: number;
  remaining: number;
  /** Lowest UNUSED leaf above the highest used/voided one, else the lowest UNUSED; null = book full. */
  nextLeaf: number | null;
  /** UNUSED leaves lower than the highest USED leaf (সন্দেহজনক ফাঁকা পাতা). */
  gaps: number[];
  /** Leaves backing more than one live payment. */
  duplicates: number[];
}

/** Leaf numbers of live payments (may repeat) + voided leaves → counts, next, gaps. */
export const summarizeLeaves = (
  book: { startNo: number; endNo: number },
  paymentLeaves: number[],
  voidLeaves: number[],
): LeafSummary => {
  const inRange = (n: number) => n >= book.startNo && n <= book.endNo;
  const counts = new Map<number, number>();
  for (const n of paymentLeaves) if (inRange(n)) counts.set(n, (counts.get(n) ?? 0) + 1);
  const voided = new Set(voidLeaves.filter(inRange));
  const used = new Set([...counts.keys()].filter((n) => !voided.has(n)));
  const duplicates = [...counts.entries()]
    .filter(([n, c]) => c > 1 || voided.has(n))
    .map(([n]) => n)
    .sort((a, b) => a - b);

  const total = book.endNo - book.startNo + 1;
  const highestUsed = used.size ? Math.max(...used) : null;
  const highestTouched = Math.max(highestUsed ?? -Infinity, voided.size ? Math.max(...voided) : -Infinity);
  const gaps: number[] = [];
  let firstFree: number | null = null;
  let nextAfter: number | null = null;
  for (let n = book.startNo; n <= book.endNo; n++) {
    if (used.has(n) || voided.has(n)) continue;
    if (firstFree === null) firstFree = n;
    if (highestUsed !== null && n < highestUsed) gaps.push(n);
    if (nextAfter === null && n > highestTouched) nextAfter = n;
  }
  return {
    used: used.size,
    voided: voided.size,
    remaining: Math.max(0, total - used.size - voided.size),
    nextLeaf: nextAfter ?? firstFree,
    gaps,
    duplicates,
  };
};

export const leafStates = (
  book: { startNo: number; endNo: number },
  usedLeaves: Set<number>,
  voidLeaves: Set<number>,
): { leafNo: number; state: LeafState }[] => {
  const out: { leafNo: number; state: LeafState }[] = [];
  for (let n = book.startNo; n <= book.endNo; n++) {
    out.push({ leafNo: n, state: voidLeaves.has(n) ? "VOID" : usedLeaves.has(n) ? "USED" : "UNUSED" });
  }
  return out;
};

/* ================= handover ================= */

export interface HandoverCandidate {
  id: number;
  collectorId: number | null;
  isCash: boolean;
  handoverId: number | null;
  deletedAt: Date | null;
  amount: number;
}

export type HandoverProblem = "NOT_FOUND" | "OTHER_COLLECTOR" | "NOT_CASH" | "ALREADY_HANDED" | "DELETED";

/** Every requested payment must exist, be live cash of this collector and not yet handed over. */
export const checkHandoverPayments = (
  collectorId: number,
  requestedIds: number[],
  rows: HandoverCandidate[],
): { ok: true; amountCents: number } | { ok: false; problems: { id: number; problem: HandoverProblem }[] } => {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const problems: { id: number; problem: HandoverProblem }[] = [];
  let cents = 0;
  for (const id of new Set(requestedIds)) {
    const row = byId.get(id);
    if (!row) problems.push({ id, problem: "NOT_FOUND" });
    else if (row.deletedAt) problems.push({ id, problem: "DELETED" });
    else if (row.collectorId !== collectorId) problems.push({ id, problem: "OTHER_COLLECTOR" });
    else if (!row.isCash) problems.push({ id, problem: "NOT_CASH" });
    else if (row.handoverId != null) problems.push({ id, problem: "ALREADY_HANDED" });
    else cents += Math.round(row.amount * 100);
  }
  return problems.length ? { ok: false, problems } : { ok: true, amountCents: cents };
};

/* ================= reminders ================= */

export const REMINDER_PLACEHOLDERS = ["{name}", "{memberNo}", "{due}", "{months}", "{madrasa}"] as const;

export const DEFAULT_REMINDER_TEMPLATE_BN = "সম্মানিত {name}, {madrasa}-এ আপনার {months} মাসের চাঁদা ৳{due} বকেয়া আছে। জাযাকাল্লাহ।";
export const DEFAULT_REMINDER_TEMPLATE_GENERAL_BN = "সম্মানিত {name}, {madrasa}-এ আপনার {months} মাসের চাঁদা ৳{due} বকেয়া আছে। ধন্যবাদ।";
export const DEFAULT_REMINDER_TEMPLATE_EN = "Dear {name}, your contribution of Tk {due} for {months} period(s) is due at {madrasa}. Thank you.";

export const defaultReminderTemplate = (lang: "bn" | "en", isMadrasa: boolean): string =>
  lang === "en" ? DEFAULT_REMINDER_TEMPLATE_EN : isMadrasa ? DEFAULT_REMINDER_TEMPLATE_BN : DEFAULT_REMINDER_TEMPLATE_GENERAL_BN;

export interface ReminderVars {
  name: string;
  memberNo: number;
  due: number;
  months: number;
  madrasa: string;
}

const formatDue = (due: number) => (Number.isInteger(due) ? String(due) : due.toFixed(2));

/** Replaces every placeholder (unknown {x} stay as typed). */
export const renderReminderTemplate = (template: string, vars: ReminderVars): string =>
  template
    .replace(/\{name\}/g, vars.name)
    .replace(/\{memberNo\}/g, String(vars.memberNo))
    .replace(/\{due\}/g, formatDue(vars.due))
    .replace(/\{months\}/g, String(vars.months))
    .replace(/\{madrasa\}/g, vars.madrasa)
    .trim();

export const smsSegments = (text: string): number => analyzeSmsContent(text).segmentCount;

export type ReminderSkipReason = "NO_PHONE" | "SMS_OFF" | "NO_DUE" | "INACTIVE";

export interface ReminderCandidate {
  status: string;
  smsOptIn: boolean;
  phone: string | null;
  totalDue: number;
  dueCount: number;
}

/** null = eligible; else why not (checked in this order). */
export const reminderSkipReason = (m: ReminderCandidate, minDueMonths: number): ReminderSkipReason | null => {
  if (m.status !== "ACTIVE") return "INACTIVE";
  if (!m.smsOptIn) return "SMS_OFF";
  if (!(m.phone ?? "").trim()) return "NO_PHONE";
  if (m.totalDue <= 0 || m.dueCount < Math.max(1, minDueMonths)) return "NO_DUE";
  return null;
};

export const REMINDER_WINDOW_START_HOUR = 9;
export const REMINDER_WINDOW_END_HOUR = 20;

/** Dhaka wall clock parts of an instant. */
export const dhakaParts = (now: Date): { month: string; day: number; hour: number } => {
  const local = new Date(now.getTime() + 6 * 3600 * 1000);
  return { month: local.toISOString().slice(0, 7), day: local.getUTCDate(), hour: local.getUTCHours() };
};

/** Auto reminders go out on/after the configured Dhaka day, 09:00-20:00 Dhaka only. */
export const isAutoReminderDue = (now: Date, setting: { autoEnabled: boolean; dayOfMonth: number }): boolean => {
  if (!setting.autoEnabled) return false;
  const { day, hour } = dhakaParts(now);
  if (hour < REMINDER_WINDOW_START_HOUR || hour >= REMINDER_WINDOW_END_HOUR) return false;
  return day >= Math.min(28, Math.max(1, setting.dayOfMonth));
};
