/** Every day boundary, `start_time` and displayed time of this module. */
export const ONLINE_CLASS_TIMEZONE = "Asia/Dhaka";

/** Bangladesh week: শনিবার → শুক্রবার (0 = Sunday ... 6 = Saturday). */
export const WEEK_START_DAY = 6;

/** Guardians can join from starts_at - 10 min until ends_at (also the LIVE window). */
export const JOIN_EARLY_MINUTES = 10;
/** SOON = starts within the next 60 minutes (and not LIVE yet). */
export const SOON_WITHIN_MINUTES = 60;
/** A join after starts_at + 10 min is recorded as LATE. */
export const LATE_AFTER_MINUTES = 10;

export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 240;

/** WEEKLY batch limits. */
export const WEEKLY_MAX_RANGE_DAYS = 180;
export const WEEKLY_MAX_CLASSES = 200;

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

export const MAX_MATERIALS_PER_CLASS = 50;
/** Report date range cap (inclusive days). */
export const MAX_REPORT_RANGE_DAYS = 366;
export const DEFAULT_REPORT_RANGE_DAYS = 30;
export const AVG_ATTENDANCE_WINDOW_DAYS = 30;

/** Guardian portal "upcoming" horizon. */
export const GUARDIAN_UPCOMING_DAYS = 7;

/* ================= reminders ================= */

/** Per-madrasa override lives in the generic Setting table (name/value). */
export const REMINDER_MINUTES_SETTING_NAME = "online_class_reminder_minutes";
export const DEFAULT_REMINDER_MINUTES = 15;
export const MIN_REMINDER_MINUTES = 5;
export const MAX_REMINDER_MINUTES = 120;

export const REMINDER_JOB_INTERVAL_MS = 60 * 1000;
export const REMINDER_JOB_INITIAL_DELAY_MS = 25 * 1000;

/** SmsQueue.source for every SMS this module queues (VarChar(30)). */
export const ONLINE_CLASS_SMS_SOURCE = "online_class";

export const PLATFORMS = ["GOOGLE_MEET", "ZOOM", "OTHER"] as const;
export const LIST_TABS = ["today", "upcoming", "past", "cancelled"] as const;
export const MANUAL_ATTENDANCE_STATUSES = ["PRESENT", "LATE", "ABSENT"] as const;
export const MATERIAL_KINDS = ["FILE", "LINK", "TEXT"] as const;
