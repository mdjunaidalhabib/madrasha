/**
 * শিক্ষক পোর্টাল - login works exactly like the guardian portal (mobile +
 * password, default / reset password = last 4 digits of teachers.phone, must
 * change it after the first login, admin can reset). Lockout values are the
 * guardian ones.
 */
export {
  ACCOUNT_LOCKOUT_DURATION_MS,
  DEFAULT_PASSWORD_SUFFIX_LENGTH,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from "../guardian/guardian.constants";

export const TEACHER_TOKEN_TYPE = "teacher";
export const TEACHER_TOKEN_EXPIRY = "30d";

/** New password rules (change-password). */
export const TEACHER_MIN_PASSWORD_LENGTH = 6;
export const TEACHER_MAX_PASSWORD_LENGTH = 100;

export const TEACHER_NOTICES_LIMIT = 20;
export const TEACHER_DASHBOARD_NOTICES = 5;
export const TEACHER_RECENT_ATTENDANCE_LIMIT = 31;

/** Error codes the portal frontend reacts to. */
export const TEACHER_PORTAL_CODES = {
  PASSWORD_CHANGE_REQUIRED: "TEACHER_PASSWORD_CHANGE_REQUIRED",
  LOGIN_INVALID: "TEACHER_LOGIN_INVALID",
  LOGIN_LOCKED: "TEACHER_LOGIN_LOCKED",
  LOGIN_RATE_LIMITED: "TEACHER_LOGIN_RATE_LIMITED",
  PHONE_AMBIGUOUS: "TEACHER_PHONE_AMBIGUOUS",
  PORTAL_DISABLED: "TEACHER_PORTAL_DISABLED",
  TEACHER_INACTIVE: "TEACHER_INACTIVE",
  NOT_ASSIGNED: "TEACHER_NOT_ASSIGNED",
  MARKS_LOCKED: "MARKS_LOCKED",
  NOT_CLASS_TEACHER: "NOT_CLASS_TEACHER",
  CLASS_TEACHER_MARKING_DISABLED: "CLASS_TEACHER_MARKING_DISABLED",
  ONLINE_CLASS_CREATE_DISABLED: "ONLINE_CLASS_CREATE_DISABLED",
  /** The online_class module is off for this madrasa. */
  ONLINE_CLASS_DISABLED: "ONLINE_CLASS_DISABLED",
  ONLINE_CLASS_ENDED: "ONLINE_CLASS_ENDED",
  MESSAGING_DISABLED: "MESSAGING_DISABLED",
  SMS_DISABLED: "SMS_DISABLED",
  SMS_DAILY_LIMIT: "SMS_DAILY_LIMIT",
  NOT_MY_CLASS: "NOT_MY_CLASS",
  STUDENT_NOT_IN_CLASS: "STUDENT_NOT_IN_CLASS",
} as const;

/** অভিভাবককে বার্তা limits. */
export const TEACHER_MESSAGE_MAX_BODY = 1000;
export const TEACHER_MESSAGE_MAX_TITLE = 200;
export const TEACHER_MESSAGES_PAGE_SIZE = 20;
/** Teacher portal online-class list cap per scope. */
export const TEACHER_ONLINE_CLASS_LIST_LIMIT = 100;

/** Activity-log entities of portal actions (userId null, details carry teacherId + teacherName). */
export const TEACHER_PORTAL_ACTIVITY = {
  MARKS_SAVE: "teacher-portal/marks/save",
  MARKS_SUBMIT: "teacher-portal/marks/submit",
  LEAVE_CREATE: "teacher-portal/leave/create",
  LEAVE_CANCEL: "teacher-portal/leave/cancel",
  PASSWORD_CHANGE: "teacher-portal/password/change",
  ATTENDANCE_MARK: "teacher-portal/attendance/mark",
  DUTY_CONFIRM: "teacher-portal/duty/confirm",
  QUESTION_PAPER_UPLOAD: "teacher-portal/question-paper/upload",
  QUESTION_PAPER_DELETE_FILE: "teacher-portal/question-paper/delete-file",
  QUESTION_PAPER_SUBMIT: "teacher-portal/question-paper/submit",
  // online-class create/update/cancel/recording/attendance rows are written by
  // OnlineClassService ("teacher-portal/online-class/<action>").
  MESSAGE_SEND: "teacher-portal/message/send",
} as const;

/** Activity-log entities of the admin-side portal controls (teacher module). */
export const TEACHER_PORTAL_ADMIN_ACTIVITY = {
  RESET_PASSWORD: "teachers/portal/reset-password",
  STATUS: "teachers/portal/status",
} as const;
