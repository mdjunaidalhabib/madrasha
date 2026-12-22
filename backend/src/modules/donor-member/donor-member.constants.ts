/** First memberNo of every madrasa (per-madrasa serial, max + 1 afterwards). */
export const MEMBER_NO_START = 101;
/** First receiptNo of every madrasa ("1", "2", ...). */
export const RECEIPT_NO_START = 1;

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** Retries of a serial-numbered insert that lost a unique race. */
export const SERIAL_RETRY_LIMIT = 5;

/** Collection report payment list cap. */
export const MAX_REPORT_PAYMENTS = 2000;
/** Collection report range cap (days). */
export const MAX_REPORT_RANGE_DAYS = 3660;

/** Activity log entities (all in the "donor-members" family, so the
 * auto-logger skips its generic fallback row - see sameActivityModule). */
export const DONOR_ACTIVITY = {
  MEMBER: "donor-members",
  TYPE: "donor-members/types",
  PLEDGE: "donor-members/pledge",
  WAIVER: "donor-members/waivers",
  PAYMENT: "donor-members/payments",
  AREA: "donor-members/areas",
  COLLECTOR: "donor-members/collectors",
  HANDOVER: "donor-members/handovers",
  BOOK: "donor-members/receipt-books",
  VOID: "donor-members/receipt-voids",
  REMINDER: "donor-members/reminders",
} as const;

/** রিমাইন্ডার job cadence (hourly; first pass shortly after boot). */
export const REMINDER_JOB_INTERVAL_MS = 60 * 60 * 1000;
export const REMINDER_JOB_INITIAL_DELAY_MS = 3 * 60 * 1000;
/** Manual send cap per request. */
export const MAX_MANUAL_REMINDERS = 2000;
/** Reminder logs list default. */
export const DEFAULT_REMINDER_LOG_LIMIT = 200;
