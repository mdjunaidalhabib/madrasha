/**
 * দাতা সদস্য - pure due/allocation rules (no I/O; unit-tested).
 *
 * Months are handled as integer indexes (year * 12 + month0) internally and
 * as "YYYY-MM" strings at the edges. Money is handled in paisa (integer
 * cents) so FIFO allocation never accumulates floating point error.
 *
 *  - Each pledge yields periods from its startMonth every `step` months
 *    (MONTHLY 1, QUARTERLY 3, YEARLY 12, ONE_TIME = only startMonth), up to
 *    its endMonth (inclusive). A period is due once periodStart <= current
 *    month.
 *  - Waived periods are excluded from dues.
 *  - The sum of all non-deleted payments (legacy / IMPORT ones excluded -
 *    they are history only) is allocated FIFO to due periods,
 *    oldest first; the leftover is the advance balance, displayed against
 *    the open pledge's future periods ("অগ্রিম").
 */

export const DONOR_FREQUENCIES = ["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"] as const;
export type DonorFrequencyKey = (typeof DONOR_FREQUENCIES)[number];

export const DONOR_STATUSES = ["ACTIVE", "INACTIVE", "DECEASED", "CANCELLED"] as const;
export type DonorStatusKey = (typeof DONOR_STATUSES)[number];

export type PeriodStatus = "PAID" | "PARTIAL" | "DUE" | "WAIVED" | "ADVANCE";

export type Lang = "bn" | "en";

/** How many future periods the advance balance may be spread over for display. */
export const MAX_ADVANCE_PERIODS = 120;
/** Safety cap on accrued periods per pledge (a 100-year monthly pledge). */
const MAX_PERIODS_PER_PLEDGE = 1200;

export const FREQUENCY_STEP: Record<DonorFrequencyKey, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
  ONE_TIME: 0,
};

/* ================= months ================= */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const isValidMonth = (value: unknown): value is string => typeof value === "string" && MONTH_RE.test(value);

/** "YYYY-MM" -> month index. Throws on malformed input (callers validate first). */
export const monthIndex = (month: string): number => {
  const m = MONTH_RE.exec(month);
  if (!m) throw new Error(`Invalid month: ${month}`);
  return Number(m[1]) * 12 + (Number(m[2]) - 1);
};

export const monthFromIndex = (index: number): string => {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
};

export const addMonths = (month: string, n: number): string => monthFromIndex(monthIndex(month) + n);

/** DATE column value (UTC midnight, first of month) -> "YYYY-MM". */
export const monthOfDate = (date: Date): string => date.toISOString().slice(0, 7);

/** "YYYY-MM" -> Date for a DATE column (first day of month, UTC midnight). */
export const monthToDate = (month: string): Date => new Date(`${month}-01T00:00:00.000Z`);

/** "YYYY-MM-DD" -> Date for a DATE column. */
export const dayToDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

export const dateToDay = (date: Date | null | undefined): string | null => (date ? date.toISOString().slice(0, 10) : null);

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** Today's calendar date in Asia/Dhaka (UTC+6, no DST) as "YYYY-MM-DD". */
export const dhakaToday = (now: Date = new Date()): string => new Date(now.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);

/** Current month in Asia/Dhaka as "YYYY-MM". */
export const dhakaMonth = (now: Date = new Date()): string => dhakaToday(now).slice(0, 7);

/* ================= money ================= */

export const toCents = (value: unknown): number => Math.round(Number(value || 0) * 100);
export const fromCents = (cents: number): number => Math.round(cents) / 100;

/* ================= labels ================= */

const MONTHS_BN = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

export const toBnDigits = (value: string | number): string => String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);

const monthName = (index: number, lang: Lang) => (lang === "bn" ? MONTHS_BN : MONTHS_EN)[index % 12];
const yearText = (index: number, lang: Lang) => {
  const year = String(Math.floor(index / 12));
  return lang === "bn" ? toBnDigits(year) : year;
};

/** "জানুয়ারি ২০২৬" / "January 2026". */
export const monthLabel = (month: string, lang: Lang = "bn"): string => {
  const i = monthIndex(month);
  return `${monthName(i, lang)} ${yearText(i, lang)}`;
};

/** Human label of one period, e.g. "জানুয়ারি–মার্চ ২০২৬" for a quarter. */
export const periodLabel = (periodStart: string, frequency: DonorFrequencyKey, lang: Lang = "bn"): string => {
  const start = monthIndex(periodStart);
  if (frequency === "MONTHLY") return monthLabel(periodStart, lang);
  if (frequency === "ONE_TIME") return lang === "bn" ? `এককালীন (${monthLabel(periodStart, lang)})` : `One-time (${monthLabel(periodStart, lang)})`;
  const end = start + FREQUENCY_STEP[frequency] - 1;
  if (frequency === "YEARLY" && start % 12 === 0) return yearText(start, lang);
  const sameYear = Math.floor(start / 12) === Math.floor(end / 12);
  return sameYear
    ? `${monthName(start, lang)}–${monthName(end, lang)} ${yearText(end, lang)}`
    : `${monthName(start, lang)} ${yearText(start, lang)}–${monthName(end, lang)} ${yearText(end, lang)}`;
};

/* ================= periods ================= */

export interface PledgeLike {
  amount: number;
  frequency: DonorFrequencyKey;
  /** "YYYY-MM" */
  startMonth: string;
  /** "YYYY-MM" inclusive, null = open. */
  endMonth: string | null;
}

export interface AccruedPeriod {
  periodStart: string;
  frequency: DonorFrequencyKey;
  amountCents: number;
}

/**
 * Every period of `pledge` whose periodStart is in [startMonth, min(endMonth, upTo)].
 * `upTo` is usually the current month (due periods) - pass a later month
 * to enumerate future periods.
 */
export const pledgePeriods = (pledge: PledgeLike, upTo: string): AccruedPeriod[] => {
  const start = monthIndex(pledge.startMonth);
  const last = Math.min(pledge.endMonth ? monthIndex(pledge.endMonth) : Number.POSITIVE_INFINITY, monthIndex(upTo));
  const amountCents = toCents(pledge.amount);
  if (last < start || amountCents <= 0) return [];
  const step = FREQUENCY_STEP[pledge.frequency];
  if (step === 0) return [{ periodStart: pledge.startMonth, frequency: pledge.frequency, amountCents }];
  const out: AccruedPeriod[] = [];
  for (let i = start; i <= last && out.length < MAX_PERIODS_PER_PLEDGE; i += step) {
    out.push({ periodStart: monthFromIndex(i), frequency: pledge.frequency, amountCents });
  }
  return out;
};

/** Due periods of all pledges, oldest first. A later pledge wins a clashing periodStart. */
export const accruedPeriods = (pledges: PledgeLike[], currentMonth: string): AccruedPeriod[] => {
  const byStart = new Map<string, AccruedPeriod>();
  const ordered = [...pledges].sort((a, b) => monthIndex(a.startMonth) - monthIndex(b.startMonth));
  for (const pledge of ordered) {
    for (const period of pledgePeriods(pledge, currentMonth)) byStart.set(period.periodStart, period);
  }
  return [...byStart.values()].sort((a, b) => monthIndex(a.periodStart) - monthIndex(b.periodStart));
};

/** The open pledge (endMonth null), if any - the newest one when data is inconsistent. */
export const openPledgeOf = <P extends PledgeLike>(pledges: P[]): P | null => {
  const open = pledges.filter((p) => p.endMonth === null);
  if (!open.length) return null;
  return open.sort((a, b) => monthIndex(b.startMonth) - monthIndex(a.startMonth))[0];
};

/* ================= statement ================= */

export interface StatementPeriod {
  /** "YYYY-MM" */
  periodStart: string;
  label: string;
  frequency: DonorFrequencyKey;
  amount: number;
  paid: number;
  status: PeriodStatus;
}

export interface StatementTotals {
  /** Sum of every accrued (due) period, waived ones included. */
  pledged: number;
  /** Sum of all non-deleted payments. */
  paid: number;
  waived: number;
  totalDue: number;
  advanceBalance: number;
  /** Sum of live পুরনো (IMPORT / isLegacy) payments - history only, never
   * allocated to periods, so it never changes totalDue / advanceBalance. */
  legacyPaid: number;
}

export interface StatementResult {
  periods: StatementPeriod[];
  totals: StatementTotals;
  /** Number of DUE/PARTIAL periods. */
  dueCount: number;
}

export interface StatementInput {
  pledges: PledgeLike[];
  /** "YYYY-MM" period starts that are মাফ. */
  waivedPeriods: Iterable<string>;
  /** Sum of non-deleted, NON-legacy payments (taka) - the allocatable money. */
  totalPaid: number;
  /** Sum of non-deleted legacy (IMPORT) payments - reported only, never allocated. */
  legacyPaid?: number;
  currentMonth: string;
  lang?: Lang;
}

/**
 * Full due/allocation picture of one member: accrued periods with their
 * FIFO-allocated paid amount and status, plus the advance spread over the
 * open pledge's future periods.
 */
export const buildStatement = ({ pledges, waivedPeriods, totalPaid, legacyPaid = 0, currentMonth, lang = "bn" }: StatementInput): StatementResult => {
  const waived = new Set(waivedPeriods);
  const accrued = accruedPeriods(pledges, currentMonth);

  let remaining = Math.max(0, toCents(totalPaid));
  let pledgedCents = 0;
  let waivedCents = 0;
  let dueCents = 0;
  let dueCount = 0;
  const periods: StatementPeriod[] = [];

  for (const p of accrued) {
    pledgedCents += p.amountCents;
    const base = {
      periodStart: p.periodStart,
      label: periodLabel(p.periodStart, p.frequency, lang),
      frequency: p.frequency,
      amount: fromCents(p.amountCents),
    };
    if (waived.has(p.periodStart)) {
      waivedCents += p.amountCents;
      periods.push({ ...base, paid: 0, status: "WAIVED" });
      continue;
    }
    const paid = Math.min(p.amountCents, remaining);
    remaining -= paid;
    const status: PeriodStatus = paid >= p.amountCents ? "PAID" : paid > 0 ? "PARTIAL" : "DUE";
    if (status !== "PAID") {
      dueCents += p.amountCents - paid;
      dueCount++;
    }
    periods.push({ ...base, paid: fromCents(paid), status });
  }

  const advanceCents = remaining;

  // Display the advance against the open pledge's upcoming periods.
  const open = openPledgeOf(pledges);
  if (advanceCents > 0 && open) {
    let left = advanceCents;
    const current = monthIndex(currentMonth);
    const future = pledgePeriods(open, monthFromIndex(current + MAX_ADVANCE_PERIODS * Math.max(1, FREQUENCY_STEP[open.frequency])))
      .filter((p) => monthIndex(p.periodStart) > current && !waived.has(p.periodStart))
      .slice(0, MAX_ADVANCE_PERIODS);
    for (const p of future) {
      if (left <= 0) break;
      const paid = Math.min(p.amountCents, left);
      left -= paid;
      periods.push({
        periodStart: p.periodStart,
        label: periodLabel(p.periodStart, p.frequency, lang),
        frequency: p.frequency,
        amount: fromCents(p.amountCents),
        paid: fromCents(paid),
        status: "ADVANCE",
      });
    }
  }

  return {
    periods,
    dueCount,
    totals: {
      pledged: fromCents(pledgedCents),
      paid: fromCents(Math.max(0, toCents(totalPaid))),
      waived: fromCents(waivedCents),
      totalDue: fromCents(Math.max(0, dueCents)),
      advanceBalance: fromCents(advanceCents),
      legacyPaid: fromCents(Math.max(0, toCents(legacyPaid))),
    },
  };
};

/* ================= legacy (পুরনো) payments ================= */

export interface PaymentSumRow {
  isLegacy: boolean;
  amount: number;
}

/**
 * Splits payment sums into the allocatable part (office / portal payments)
 * and the legacy part (old accounts entries imported as history). Legacy
 * money is never allocated to pledge periods - it predates the pledge.
 */
export const splitPaymentTotals = (rows: Iterable<PaymentSumRow>): { total: number; legacyTotal: number } => {
  let total = 0;
  let legacy = 0;
  for (const row of rows) {
    if (row.isLegacy) legacy += toCents(row.amount);
    else total += toCents(row.amount);
  }
  return { total: fromCents(total), legacyTotal: fromCents(legacy) };
};

/**
 * Which periods a new payment covers: periods whose allocated amount grows
 * between the statement before and after the payment (due periods first,
 * then advance periods). Returned as "YYYY-MM".
 */
export const periodsCoveredByPayment = (before: StatementResult, after: StatementResult): string[] => {
  const paidBefore = new Map(before.periods.map((p) => [p.periodStart, toCents(p.paid)]));
  return after.periods
    .filter((p) => p.status !== "WAIVED" && toCents(p.paid) > (paidBefore.get(p.periodStart) ?? 0))
    .map((p) => p.periodStart);
};

/* ================= pledge change ================= */

export interface ExistingPledge extends PledgeLike {
  id: number;
}

export type PledgeChangePlan =
  /** Close the open pledge at `endMonth`, then insert the new one. */
  | { kind: "close_and_insert"; closeId: number; endMonth: string }
  /** The new pledge starts on/before the open one: replace it in place. */
  | { kind: "replace"; replaceId: number }
  /** No open pledge - just insert. */
  | { kind: "insert" };

/**
 * PUT pledge: close the open pledge at (new startMonth - 1 month) and insert
 * the new one; if the new startMonth <= the open pledge's startMonth, the
 * open pledge is replaced instead.
 */
export const planPledgeChange = (pledges: ExistingPledge[], newStartMonth: string): PledgeChangePlan => {
  const open = openPledgeOf(pledges);
  if (!open) return { kind: "insert" };
  if (monthIndex(newStartMonth) <= monthIndex(open.startMonth)) return { kind: "replace", replaceId: open.id };
  return { kind: "close_and_insert", closeId: open.id, endMonth: addMonths(newStartMonth, -1) };
};

/**
 * Status change away from ACTIVE closes the open pledge at the current month
 * (Phase 1 rule). Returns the pledge id + endMonth to set, or null.
 */
export const planStatusClose = (
  pledges: ExistingPledge[],
  fromStatus: DonorStatusKey,
  toStatus: DonorStatusKey,
  currentMonth: string,
): { closeId: number; endMonth: string } | null => {
  if (toStatus === "ACTIVE" || fromStatus === toStatus) return null;
  const open = openPledgeOf(pledges);
  if (!open) return null;
  // A pledge that has not started yet ends before it starts = it never accrues.
  const endMonth = monthIndex(open.startMonth) > monthIndex(currentMonth) ? addMonths(open.startMonth, -1) : currentMonth;
  return { closeId: open.id, endMonth };
};

/** Is `periodStart` an accrued (due, so waivable) period of these pledges? */
export const isAccruedPeriod = (pledges: PledgeLike[], periodStart: string, currentMonth: string): boolean =>
  accruedPeriods(pledges, currentMonth).some((p) => p.periodStart === periodStart);

/** Number of months in [from, to] inclusive - used by the dues report. */
export const monthsBetween = (from: string, to: string): number => monthIndex(to) - monthIndex(from) + 1;

/** Next per-madrasa serial: max + 1, never below `start`. */
export const nextSerial = (currentMax: number | null | undefined, start: number): number =>
  Math.max(start, (currentMax ?? start - 1) + 1);

/** Amount in Bangla words (taka) for receipts, e.g. 1250 -> "এক হাজার দুই শত পঞ্চাশ টাকা মাত্র". */
const BN_NUMBER_WORDS = [
  "শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়", "দশ",
  "এগারো", "বারো", "তেরো", "চৌদ্দ", "পনেরো", "ষোল", "সতেরো", "আঠারো", "উনিশ", "বিশ",
  "একুশ", "বাইশ", "তেইশ", "চব্বিশ", "পঁচিশ", "ছাব্বিশ", "সাতাশ", "আটাশ", "উনত্রিশ", "ত্রিশ",
  "একত্রিশ", "বত্রিশ", "তেত্রিশ", "চৌত্রিশ", "পঁয়ত্রিশ", "ছত্রিশ", "সাঁইত্রিশ", "আটত্রিশ", "উনচল্লিশ", "চল্লিশ",
  "একচল্লিশ", "বিয়াল্লিশ", "তেতাল্লিশ", "চুয়াল্লিশ", "পঁয়তাল্লিশ", "ছেচল্লিশ", "সাতচল্লিশ", "আটচল্লিশ", "উনপঞ্চাশ", "পঞ্চাশ",
  "একান্ন", "বাহান্ন", "তিপ্পান্ন", "চুয়ান্ন", "পঞ্চান্ন", "ছাপ্পান্ন", "সাতান্ন", "আটান্ন", "উনষাট", "ষাট",
  "একষট্টি", "বাষট্টি", "তেষট্টি", "চৌষট্টি", "পঁয়ষট্টি", "ছেষট্টি", "সাতষট্টি", "আটষট্টি", "উনসত্তর", "সত্তর",
  "একাত্তর", "বাহাত্তর", "তিয়াত্তর", "চুয়াত্তর", "পঁচাত্তর", "ছিয়াত্তর", "সাতাত্তর", "আটাত্তর", "উনআশি", "আশি",
  "একাশি", "বিরাশি", "তিরাশি", "চুরাশি", "পঁচাশি", "ছিয়াশি", "সাতাশি", "আটাশি", "উননব্বই", "নব্বই",
  "একানব্বই", "বিরানব্বই", "তিরানব্বই", "চুরানব্বই", "পঁচানব্বই", "ছিয়ানব্বই", "সাতানব্বই", "আটানব্বই", "নিরানব্বই",
];

const bnBelowThousand = (n: number): string => {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds) parts.push(`${BN_NUMBER_WORDS[hundreds]} শত`);
  if (rest) parts.push(BN_NUMBER_WORDS[rest]);
  return parts.join(" ");
};

export const amountInWordsBn = (amount: number): string => {
  let n = Math.floor(Math.abs(amount));
  if (n === 0) return "শূন্য টাকা মাত্র";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore < 100 ? BN_NUMBER_WORDS[crore] : bnBelowThousand(crore)} কোটি`);
  if (lakh) parts.push(`${BN_NUMBER_WORDS[lakh]} লক্ষ`);
  if (thousand) parts.push(`${BN_NUMBER_WORDS[thousand]} হাজার`);
  if (n) parts.push(bnBelowThousand(n));
  const paisa = Math.round((Math.abs(amount) % 1) * 100);
  return `${parts.join(" ")} টাকা${paisa ? ` ${BN_NUMBER_WORDS[paisa]} পয়সা` : ""} মাত্র`;
};
