import { formatCurrency, formatDate, formatNumber, localizeDigits } from "../i18n/format";
import { defineText, getText } from "../i18n/text";
import type { Lang } from "../i18n/types";
import { banglaDetailLine, DETAIL_CODES_BN, MENU_NAMES_BN } from "./activityDetailBn";

// Activity-log UI text + the dictionaries that turn a raw {entity, action}
// log row into a readable sentence. Values may use {{term}} placeholders
// (institution vocabulary), filled per institution type by useText/getText.

export const QUICK_DAY_OPTIONS = [3, 5, 7, 15, 30, 60, 90] as const;

type SpecialRow = { key: string; bn: string; en: string };

// Base noun per top-level entity (first path segment the backend derives -
// see activityLogger.middleware.ts). Anything not listed here falls back to
// a humanized version of the raw entity string.
const ENTITY_NOUNS: Record<"bn" | "en", Record<string, string>> = {
  bn: {
    staff: "স্টাফ",
    notices: "নোটিশ",
    billing: "এসএমএস ও ইমেইল বিলিং",
    "attendance-devices": "হাজিরার ডিভাইস",
    "attendance-sessions": "হাজিরার সেশন",
    "attendance-leaves": "ছুটির আবেদন",
    "exam-rooms": "পরীক্ষার কক্ষ",
    "exam-invigilators": "পরীক্ষার পরিদর্শক",
    "exam-seats": "পরীক্ষার আসন",
    "exam-attendance": "পরীক্ষার হাজিরা",
    users: "ইউজার",
    accounts: "হিসাব",
    fund_settings: "হিসাবের ফান্ড",
    category_settings: "হিসাবের খাত",
    account: "হিসাব",
    "document-templates": "ডকুমেন্ট টেমপ্লেট",
    sidebar: "মেনু সেটিংস",
    students: "{{student}}",
    teachers: "{{teacher}}",
    "teacher-assignments": "{{teacher}} বণ্টন",
    exams: "পরীক্ষা",
    "general-grades": "সাধারণ গ্রেড",
    "madrasa-grades": "মাদরাসা গ্রেড",
    "fail-mark": "ফেল মার্ক",
    "class-routine": "ক্লাস রুটিন",
    "exam-routine": "পরীক্ষার রুটিন",
    "fee-structures": "ফি কাঠামো",
    "fee-categories": "ফি ধরণ",
    invoices: "ইনভয়েস",
    "payment-methods": "পেমেন্ট পদ্ধতি",
    roles: "রোল",
    permissions: "পারমিশন",
    notifications: "নোটিফিকেশন",
    uploads: "ফাইল",
    "madrasa-divisions": "{{division}}",
    "madrasa-classes": "{{class}}",
    "madrasa-books": "{{subject}}",
    attendance: "হাজিরা",
    promotion: "প্রমোশন",
    sessions: "{{session}}",
    payroll: "বেতন",
    talimat: "{{academic}}",
    results: "ফলাফল",
    reports: "রিপোর্ট",
    settings: "সেটিংস",
    guardian: "অভিভাবক পোর্টাল",
    trash: "ট্র্যাশ",
    auth: "প্রোফাইল",
    security: "লগইন ও নিরাপত্তা",
    income: "আয়",
    expense: "ব্যয়",
    user: "ইউজার",
    documenttemplate: "ডকুমেন্ট টেমপ্লেট",
    library: "লাইব্রেরি",
    "online-classes": "অনলাইন ক্লাস",
    "donor-members": "দাতা সদস্য",
    "donor-portal": "দাতা সদস্য পোর্টাল",
    "teacher-portal": "শিক্ষক পোর্টাল",
    "teacher-portal-settings": "শিক্ষক পোর্টাল সেটিংস",
    "teacher-messages": "শিক্ষকের বার্তা",
    website: "ওয়েবসাইট",
    madrasa: "{{institution}}",
    "fee-carry-forward": "আগের সেশনের বকেয়া",
    "fee-billing-rules": "ফি আদায়ের নিয়ম",
    "question-papers": "প্রশ্নপত্র",
    "question-paper-submissions": "প্রশ্নপত্র জমা",
    "attendance-analytics": "হাজিরা বিশ্লেষণ",
    "attendance-qr": "QR হাজিরা",
    subscriptions: "সাবস্ক্রিপশন",
    grades: "গ্রেড ও ফেল মার্ক",
  },
  en: {
    staff: "Staff",
    notices: "Notice",
    billing: "SMS & email billing",
    "attendance-devices": "Attendance device",
    "attendance-sessions": "Attendance session",
    "attendance-leaves": "Leave request",
    "exam-rooms": "Exam room",
    "exam-invigilators": "Exam invigilator",
    "exam-seats": "Exam seating",
    "exam-attendance": "Exam attendance",
    users: "User",
    accounts: "Accounts",
    fund_settings: "Account fund",
    category_settings: "Account category",
    account: "Accounts",
    "document-templates": "Document template",
    sidebar: "Menu settings",
    students: "{{student}}",
    teachers: "{{teacher}}",
    "teacher-assignments": "{{teacher}} Assignment",
    exams: "Exam",
    "general-grades": "General Grade",
    "madrasa-grades": "Madrasa Grade",
    "fail-mark": "Fail Mark",
    "class-routine": "Class Routine",
    "exam-routine": "Exam Routine",
    "fee-structures": "Fee Structure",
    "fee-categories": "Fee Category",
    invoices: "Invoice",
    "payment-methods": "Payment Method",
    roles: "Role",
    permissions: "Permission",
    notifications: "Notification",
    uploads: "File",
    "madrasa-divisions": "{{division}}",
    "madrasa-classes": "{{class}}",
    "madrasa-books": "{{subject}}",
    attendance: "Attendance",
    promotion: "Promotion",
    sessions: "{{session}}",
    payroll: "Payroll",
    talimat: "{{academic}}",
    results: "Result",
    reports: "Report",
    settings: "Settings",
    guardian: "Guardian Portal",
    trash: "Trash",
    auth: "Profile",
    security: "Login & security",
    income: "Income",
    expense: "Expense",
    user: "User",
    documenttemplate: "Document Template",
    library: "Library",
    "online-classes": "Online class",
    "donor-members": "Donor member",
    "donor-portal": "Donor member portal",
    "teacher-portal": "Teacher portal",
    "teacher-portal-settings": "Teacher portal settings",
    "teacher-messages": "Teacher message",
    website: "Website",
    madrasa: "{{institution}}",
    "fee-carry-forward": "Previous session dues",
    "fee-billing-rules": "Fee billing rules",
    "question-papers": "Question paper",
    "question-paper-submissions": "Question paper submission",
    "attendance-analytics": "Attendance analytics",
    "attendance-qr": "QR attendance",
    subscriptions: "Subscription",
    grades: "Grades & fail mark",
  },
};


// Exact "entity|ACTION" phrases for actions that read badly as generic
// "<noun> created/updated/deleted" - keyed on the full entity path the
// backend derives (e.g. "invoices/pay"), not just the base noun above.
const SPECIAL_LABEL_ROWS: SpecialRow[] = [
  { key: "staff|DELETE", bn: "স্টাফ ট্র্যাশে সরানো হয়েছে", en: "Staff moved to trash" },
  { key: "staff/bulk|CREATE", bn: "একাধিক স্টাফ যোগ করা হয়েছে", en: "Staff added in bulk" },
  { key: "staff/names|UPDATE", bn: "স্টাফদের নাম আপডেট করা হয়েছে", en: "Staff names updated" },
  { key: "sessions/set-current|UPDATE", bn: "চলমান শিক্ষাবর্ষ নির্ধারণ করা হয়েছে", en: "Current session selected" },
  { key: "attendance-sessions/mark|CREATE", bn: "সেশন অনুযায়ী হাজিরা দেওয়া হয়েছে", en: "Session attendance marked" },
  { key: "attendance-leaves/approve|CREATE", bn: "ছুটির আবেদন অনুমোদন করা হয়েছে", en: "Leave approved" },
  { key: "attendance-leaves/reject|CREATE", bn: "ছুটির আবেদন প্রত্যাখ্যান করা হয়েছে", en: "Leave rejected" },
  { key: "attendance-leaves/cancel|CREATE", bn: "ছুটির আবেদন বাতিল করা হয়েছে", en: "Leave cancelled" },
  { key: "attendance-devices/devices/rotate-key|CREATE", bn: "ডিভাইসের সংযোগ কী পরিবর্তন করা হয়েছে", en: "Device connection key rotated" },
  { key: "attendance-devices/devices/request-test|CREATE", bn: "ডিভাইস পরীক্ষার অনুরোধ করা হয়েছে", en: "Device test requested" },
  { key: "attendance-devices/mappings|UPDATE", bn: "ডিভাইসের শিক্ষার্থী ম্যাপিং আপডেট করা হয়েছে", en: "Device student mapping updated" },
  { key: "billing/purchase-requests|CREATE", bn: "প্যাকেজ কেনার অনুরোধ করা হয়েছে", en: "Package purchase requested" },
  { key: "billing/sms/preview|CREATE", bn: "এসএমএস খরচের প্রিভিউ দেখা হয়েছে", en: "SMS cost previewed" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.VERSION_RESTORE", bn: "টেমপ্লেটের পূর্বের সংস্করণ ফিরিয়ে আনা হয়েছে", en: "Template version restored" },
  { key: "invoices/pay|CREATE", bn: "ইনভয়েস পরিশোধ করা হয়েছে", en: "Invoice paid" },
  { key: "invoices/waive|CREATE", bn: "ইনভয়েস মওকুফ করা হয়েছে", en: "Invoice waived" },
  {
    key: "invoices/backfill|CREATE",
    bn: "পুরনো ইনভয়েস তৈরি করা হয়েছে (ব্যাকফিল)",
    en: "Invoices backfilled",
  },
  { key: "exams/reorder|UPDATE", bn: "পরীক্ষার ক্রম পরিবর্তন করা হয়েছে", en: "Exam order changed" },
  {
    key: "fee-structures/copy|CREATE",
    bn: "এক {{class}}র ফি অন্য {{class}}তে কপি করা হয়েছে",
    en: "{{class}} fees copied to other {{class}}es",
  },
  {
    key: "fee-structures/exam-fees|UPDATE",
    bn: "পরীক্ষার ফি-এর পরিমাণ আপডেট করা হয়েছে",
    en: "Exam fee amounts updated",
  },
  {
    key: "fee-structures/exam-fees/status|UPDATE",
    bn: "পরীক্ষার ফি চালু/বন্ধ করা হয়েছে",
    en: "Exam fee switched on/off",
  },
  {
    key: "academic-references/renumber|UPDATE",
    bn: "{{division}}/{{class}}/{{subject}}ের আইডি সিরিয়াল অনুযায়ী সাজানো হয়েছে",
    en: "{{division}}/{{class}}/{{subject}} IDs renumbered by serial",
  },
  {
    key: "madrasa-divisions/reorder|UPDATE",
    bn: "{{division}}ের ক্রম পরিবর্তন করা হয়েছে",
    en: "{{division}} order changed",
  },
  {
    key: "madrasa-classes/reorder|UPDATE",
    bn: "{{class}}র ক্রম পরিবর্তন করা হয়েছে",
    en: "{{class}} order changed",
  },
  {
    key: "madrasa-books/reorder|UPDATE",
    bn: "{{subject}}ের ক্রম পরিবর্তন করা হয়েছে",
    en: "{{subject}} order changed",
  },
  {
    key: "madrasa-books/miyari|UPDATE",
    bn: "মিয়ারি {{subject}} আপডেট করা হয়েছে",
    en: "Standard subjects updated",
  },
  { key: "auth/change-password|CREATE", bn: "পাসওয়ার্ড পরিবর্তন করা হয়েছে", en: "Password changed" },
  { key: "auth/me|UPDATE", bn: "নিজের প্রোফাইল আপডেট করা হয়েছে", en: "Own profile updated" },
  { key: "auth/unlock|CREATE", bn: "স্ক্রিন আনলক করা হয়েছে", en: "Screen unlocked" },
  { key: "uploads/image|CREATE", bn: "ছবি আপলোড করা হয়েছে", en: "Image uploaded" },
  { key: "uploads/image|DELETE", bn: "ছবি মুছে ফেলা হয়েছে", en: "Image deleted" },
  { key: "notifications/send|CREATE", bn: "নোটিফিকেশন পাঠানো হয়েছে", en: "Notification sent" },
  ...(["students", "teachers", "staff", "exams", "divisions", "classes", "books", "results"] as const).flatMap((e) => {
    const key = e === "divisions" ? "madrasa-divisions" : e === "classes" ? "madrasa-classes" : e === "books" ? "madrasa-books" : e;
    const noun = ENTITY_NOUNS.bn[key];
    const nounEn = ENTITY_NOUNS.en[key];
    return [
      {
        key: `trash/${e}/restore|CREATE`,
        bn: `${noun} ট্র্যাশ থেকে পুনরুদ্ধার করা হয়েছে`,
        en: `${nounEn} restored from trash`,
      },
      {
        key: `trash/${e}|DELETE`,
        bn: `${noun} স্থায়ীভাবে মুছে ফেলা হয়েছে`,
        en: `${nounEn} permanently deleted`,
      },
    ];
  }),

  // Fee / Invoices
  { key: "invoices/pending/clear|CREATE", bn: "বকেয়া ইনভয়েস ক্লিয়ার করা হয়েছে", en: "Pending invoices cleared" },

  // Payroll
  { key: "payroll/generate|CREATE", bn: "বেতন (পেরোল) তৈরি করা হয়েছে", en: "Payroll generated" },
  { key: "payroll/pay|UPDATE", bn: "বেতন পরিশোধ করা হয়েছে", en: "Payroll paid" },

  // Promotion
  { key: "promotion/preview|CREATE", bn: "প্রমোশনের প্রিভিউ দেখা হয়েছে", en: "Promotion previewed" },
  { key: "promotion/execute|CREATE", bn: "{{student}}দের প্রমোশন কার্যকর করা হয়েছে", en: "{{student}} promotion executed" },

  // Students
  { key: "students/admission|CREATE", bn: "নতুন {{student}} ভর্তি করা হয়েছে", en: "{{student}} admitted" },
  { key: "students/admission/bulk|CREATE", bn: "একাধিক {{student}} একসাথে (বাল্ক) ভর্তি করা হয়েছে", en: "{{student}}s bulk admitted" },
  { key: "students/bulk-update|CREATE", bn: "একাধিক {{student}}র তথ্য একসাথে আপডেট করা হয়েছে", en: "{{student}}s bulk updated" },
  { key: "students/approve|UPDATE", bn: "{{student}}র ভর্তি অনুমোদন করা হয়েছে", en: "{{student}} admission approved" },
  { key: "students/admission-type|UPDATE", bn: "{{student}}র ভর্তির ধরন (নতুন/পুরাতন) বদলানো হয়েছে", en: "{{student}} admission type (new/existing) changed" },
  { key: "students/reject|UPDATE", bn: "{{student}}র ভর্তি বাতিল করা হয়েছে", en: "{{student}} admission rejected" },
  {
    key: "students/reapprove|UPDATE",
    bn: "বাতিল হওয়া ভর্তি আবেদন পুনরায় অনুমোদন করা হয়েছে",
    en: "Rejected admission re-approved",
  },
  { key: "students/expel|UPDATE", bn: "{{student}}কে বহিষ্কার করা হয়েছে", en: "{{student}} expelled" },
  { key: "students/transfer-session|UPDATE", bn: "{{student}}কে নতুন {{session}}ে স্থানান্তর করা হয়েছে", en: "{{student}} transferred to new {{session}}" },
  { key: "students|DELETE", bn: "{{student}} ট্র্যাশে সরানো হয়েছে", en: "{{student}} moved to trash" },
  { key: "teachers|DELETE", bn: "{{teacher}} ট্র্যাশে সরানো হয়েছে", en: "{{teacher}} moved to trash" },
  { key: "exams|DELETE", bn: "পরীক্ষা ট্র্যাশে সরানো হয়েছে", en: "Exam moved to trash" },
  {
    key: "students/rejected-application|DELETE",
    bn: "বাতিল হওয়া ভর্তি আবেদন মুছে ফেলা হয়েছে",
    en: "Rejected admission application deleted",
  },
  { key: "students/admission/approve-bulk|UPDATE", bn: "একাধিক {{student}}র ভর্তি একসাথে অনুমোদন করা হয়েছে", en: "{{student}} admissions bulk approved" },
  { key: "students/admission/reject-bulk|UPDATE", bn: "একাধিক {{student}}র ভর্তি একসাথে বাতিল করা হয়েছে", en: "{{student}} admissions bulk rejected" },
  {
    key: "students/admission/reapprove-bulk|UPDATE",
    bn: "একাধিক বাতিল হওয়া ভর্তি আবেদন একসাথে পুনরায় অনুমোদন করা হয়েছে",
    en: "Rejected admissions bulk re-approved",
  },
  { key: "students/admission/rejected-bulk|DELETE", bn: "একাধিক বাতিল হওয়া ভর্তি আবেদন মুছে ফেলা হয়েছে", en: "Rejected applications bulk deleted" },
  { key: "students/names|UPDATE", bn: "একাধিক {{student}}র নাম একসাথে আপডেট করা হয়েছে", en: "{{student}} names bulk updated" },
  { key: "exam-attendance/bulk|CREATE", bn: "পরীক্ষার হাজিরা একসাথে দেওয়া হয়েছে", en: "Exam attendance bulk marked" },
  { key: "invoices/exam-fee/bulk-pay|CREATE", bn: "পরীক্ষার ফি একসাথে গ্রহণ করা হয়েছে", en: "Exam fees collected in bulk" },
  { key: "account|DELETE", bn: "আয়-ব্যয়ের একাধিক এন্ট্রি একসাথে মুছে ফেলা হয়েছে", en: "Income/expense entries bulk deleted" },
  { key: "students/bulk|DELETE", bn: "একাধিক {{student}} ট্র্যাশে সরানো হয়েছে", en: "{{student}}s moved to trash in bulk" },

  // Teachers
  { key: "teachers/bulk|CREATE", bn: "একাধিক {{teacher}} একসাথে (বাল্ক) যোগ করা হয়েছে", en: "{{teacher}}s bulk added" },
  { key: "teachers/bulk-update|CREATE", bn: "একাধিক {{teacher}}ের তথ্য একসাথে আপডেট করা হয়েছে", en: "{{teacher}}s bulk updated" },

  // Teacher assignments
  { key: "teacher-assignments/delete|CREATE", bn: "{{teacher}} বণ্টন মুছে ফেলা হয়েছে", en: "{{teacher}} assignment deleted" },

  // ResultPanel
  { key: "results/session|CREATE", bn: "ফলাফলের সেশন তৈরি করা হয়েছে", en: "Result session created" },
  { key: "results/marks|CREATE", bn: "পরীক্ষার নম্বর সংরক্ষণ করা হয়েছে", en: "Marks saved" },
  { key: "results/process|CREATE", bn: "ফলাফল প্রসেস করা হয়েছে", en: "Result processed" },
  { key: "results/publish|CREATE", bn: "ফলাফল প্রকাশ করা হয়েছে", en: "Result published" },
  { key: "results/apply-roll-by-rank|CREATE", bn: "মেধাক্রম অনুযায়ী রোল নম্বর দেওয়া হয়েছে", en: "Roll numbers applied by rank" },

  // Attendance
  { key: "attendance/bulk|CREATE", bn: "একসাথে অনেক {{student}}র হাজিরা দেওয়া হয়েছে", en: "Attendance bulk marked" },

  // Library
  { key: "library/categories|CREATE", bn: "লাইব্রেরি ক্যাটাগরি যোগ করা হয়েছে", en: "Library category added" },
  { key: "library/categories|UPDATE", bn: "লাইব্রেরি ক্যাটাগরি আপডেট করা হয়েছে", en: "Library category updated" },
  { key: "library/categories|DELETE", bn: "লাইব্রেরি ক্যাটাগরি মুছে ফেলা হয়েছে", en: "Library category deleted" },
  { key: "library/books|CREATE", bn: "লাইব্রেরিতে বই যোগ করা হয়েছে", en: "Library book added" },
  { key: "library/books|UPDATE", bn: "বইয়ের তথ্য আপডেট করা হয়েছে", en: "Library book updated" },
  { key: "library/books|DELETE", bn: "বই মুছে ফেলা হয়েছে", en: "Library book deleted" },
  { key: "library/borrow-records|CREATE", bn: "বই ইস্যু করা হয়েছে", en: "Book issued" },
  { key: "library/borrow-records/return|CREATE", bn: "বই ফেরত নেওয়া হয়েছে", en: "Book returned" },
  { key: "library/borrow-records/mark-lost|CREATE", bn: "বই হারানো হিসেবে চিহ্নিত করা হয়েছে", en: "Book marked as lost" },
  { key: "library/borrow-records/settle-fine|CREATE", bn: "লাইব্রেরির জরিমানা পরিশোধ করা হয়েছে", en: "Library fine settled" },
  { key: "library/settings/fine-per-day|CREATE", bn: "লাইব্রেরির প্রতিদিনের জরিমানার হার নির্ধারণ করা হয়েছে", en: "Library fine-per-day rate set" },

  // Online class (অনলাইন ক্লাস)
  { key: "online-classes|CREATE", bn: "অনলাইন ক্লাস তৈরি করা হয়েছে", en: "Online class scheduled" },
  { key: "online-classes|UPDATE", bn: "অনলাইন ক্লাস আপডেট করা হয়েছে", en: "Online class updated" },
  { key: "online-classes|DELETE", bn: "অনলাইন ক্লাস মুছে ফেলা হয়েছে", en: "Online class deleted" },
  { key: "online-classes/preview|CREATE", bn: "অনলাইন ক্লাসের সময়সূচি প্রিভিউ দেখা হয়েছে", en: "Online class schedule previewed" },
  { key: "online-classes/cancel|CREATE", bn: "অনলাইন ক্লাস বাতিল করা হয়েছে", en: "Online class cancelled" },
  { key: "online-classes/restore|CREATE", bn: "বাতিল অনলাইন ক্লাস আবার চালু করা হয়েছে", en: "Online class restored" },
  { key: "online-classes/attendance|UPDATE", bn: "অনলাইন ক্লাসের হাজিরা আপডেট করা হয়েছে", en: "Online class attendance updated" },
  { key: "online-classes/notify-absent|CREATE", bn: "অনলাইন ক্লাসে অনুপস্থিতদের অভিভাবককে SMS পাঠানো হয়েছে", en: "Absent guardians notified (online class)" },
  { key: "online-classes/recording|UPDATE", bn: "অনলাইন ক্লাসের রেকর্ডিং লিংক আপডেট করা হয়েছে", en: "Online class recording updated" },
  { key: "online-classes/materials|CREATE", bn: "অনলাইন ক্লাসে উপকরণ যোগ করা হয়েছে", en: "Online class material added" },
  { key: "online-classes/materials|DELETE", bn: "অনলাইন ক্লাসের উপকরণ মুছে ফেলা হয়েছে", en: "Online class material deleted" },

  // Donor member (দাতা সদস্য)
  { key: "donor-members|CREATE", bn: "দাতা সদস্য যোগ করা হয়েছে", en: "Donor member added" },
  { key: "donor-members|UPDATE", bn: "দাতা সদস্যের তথ্য আপডেট করা হয়েছে", en: "Donor member updated" },
  { key: "donor-members|DELETE", bn: "দাতা সদস্য মুছে ফেলা হয়েছে", en: "Donor member deleted" },
  { key: "donor-members/pledge|UPDATE", bn: "দাতা সদস্যের অঙ্গীকার পরিবর্তন করা হয়েছে", en: "Donor pledge changed" },
  { key: "donor-members/payments|CREATE", bn: "দাতা সদস্যের চাঁদা গ্রহণ করা হয়েছে", en: "Donation collected" },
  { key: "donor-members/payments|DELETE", bn: "দাতা সদস্যের চাঁদার রশিদ মুছে ফেলা হয়েছে", en: "Donation receipt deleted" },
  { key: "donor-members/waivers|CREATE", bn: "দাতা সদস্যের চাঁদা মাফ করা হয়েছে", en: "Donation period waived" },
  { key: "donor-members/waivers|DELETE", bn: "দাতা সদস্যের মাফ বাতিল করা হয়েছে", en: "Donation waiver removed" },
  { key: "donor-members/types|CREATE", bn: "সদস্যের ধরণ যোগ করা হয়েছে", en: "Member type added" },
  { key: "donor-members/types|UPDATE", bn: "সদস্যের ধরণ আপডেট করা হয়েছে", en: "Member type updated" },
  { key: "donor-members/types|DELETE", bn: "সদস্যের ধরণ মুছে ফেলা হয়েছে", en: "Member type deleted" },
  { key: "donor-members/types/order|UPDATE", bn: "সদস্যের ধরণের ক্রম পরিবর্তন করা হয়েছে", en: "Member type order changed" },
  { key: "donor-members/areas|CREATE", bn: "দাতা সদস্যের এলাকা যোগ করা হয়েছে", en: "Donor area added" },
  { key: "donor-members/areas|UPDATE", bn: "দাতা সদস্যের এলাকা আপডেট করা হয়েছে", en: "Donor area updated" },
  { key: "donor-members/areas|DELETE", bn: "দাতা সদস্যের এলাকা মুছে ফেলা হয়েছে", en: "Donor area deleted" },
  { key: "donor-members/areas/order|UPDATE", bn: "এলাকার ক্রম পরিবর্তন করা হয়েছে", en: "Donor area order changed" },
  { key: "donor-members/areas/assign-collector|UPDATE", bn: "এলাকার সব সদস্যের আদায়কারী ঠিক করা হয়েছে", en: "Collector assigned to an area's members" },
  { key: "donor-members/collectors|CREATE", bn: "আদায়কারী যোগ করা হয়েছে", en: "Collector added" },
  { key: "donor-members/collectors|UPDATE", bn: "আদায়কারী আপডেট করা হয়েছে", en: "Collector updated" },
  { key: "donor-members/collectors|DELETE", bn: "আদায়কারী মুছে ফেলা হয়েছে", en: "Collector deleted" },
  { key: "donor-members/collectors/members|UPDATE", bn: "সদস্যদের আদায়কারী বদলানো হয়েছে", en: "Members reassigned to a collector" },
  { key: "donor-members/collectors/handovers|CREATE", bn: "আদায়কারীর নগদ জমা গ্রহণ করা হয়েছে", en: "Collector cash handed over" },
  { key: "donor-members/handovers|DELETE", bn: "আদায়কারীর জমা বাতিল করা হয়েছে", en: "Collector hand-over cancelled" },
  { key: "donor-members/receipt-books|CREATE", bn: "রসিদ বই যোগ করা হয়েছে", en: "Receipt book added" },
  { key: "donor-members/receipt-books|UPDATE", bn: "রসিদ বই আপডেট করা হয়েছে", en: "Receipt book updated" },
  { key: "donor-members/receipt-books|DELETE", bn: "রসিদ বই মুছে ফেলা হয়েছে", en: "Receipt book deleted" },
  { key: "donor-members/receipt-books/voids|CREATE", bn: "রসিদ বইয়ের পাতা বাতিল করা হয়েছে", en: "Receipt leaf voided" },
  { key: "donor-members/receipt-voids|DELETE", bn: "রসিদ বইয়ের পাতার বাতিল তুলে নেওয়া হয়েছে", en: "Receipt leaf void removed" },
  { key: "donor-members/reminders/settings|UPDATE", bn: "দাতা সদস্যের রিমাইন্ডার SMS সেটিংস আপডেট করা হয়েছে", en: "Donor reminder settings updated" },
  { key: "donor-members/reminders/preview|CREATE", bn: "দাতা সদস্যের রিমাইন্ডার SMS প্রিভিউ দেখা হয়েছে", en: "Donor reminder SMS previewed" },
  { key: "donor-members/reminders/send|CREATE", bn: "দাতা সদস্যদের রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Donor reminder SMS sent" },
  // Phase 3: অনলাইন আবেদন, সদস্য পোর্টাল, পুরনো দাতা আমদানি
  { key: "donor-members/claims/approve|UPDATE", bn: "দাতা সদস্যের অনলাইন চাঁদার আবেদন অনুমোদন করা হয়েছে", en: "Donor online payment claim approved" },
  { key: "donor-members/claims/reject|UPDATE", bn: "দাতা সদস্যের অনলাইন চাঁদার আবেদন বাতিল করা হয়েছে", en: "Donor online payment claim rejected" },
  { key: "donor-members/portal/settings|UPDATE", bn: "দাতা সদস্য পোর্টালের সেটিংস আপডেট করা হয়েছে", en: "Donor portal settings updated" },
  { key: "donor-members/portal/reset-password|UPDATE", bn: "দাতা সদস্য পোর্টালের পাসওয়ার্ড রিসেট করা হয়েছে", en: "Donor portal password reset" },
  { key: "donor-members/import|CREATE", bn: "পুরনো দাতাদের হিসাবের এন্ট্রি দাতা সদস্যে আমদানি করা হয়েছে", en: "Old donor entries imported into donor members" },
  { key: "donor-portal/change-password|CREATE", bn: "দাতা সদস্য পোর্টালের পাসওয়ার্ড পরিবর্তন করা হয়েছে", en: "Donor portal password changed" },
  { key: "donor-portal/members/claims|CREATE", bn: "দাতা সদস্য পোর্টাল থেকে চাঁদা পরিশোধের আবেদন করা হয়েছে", en: "Payment claim submitted from the donor portal" },

  // Settings
  { key: "settings/branding|UPDATE", bn: "ব্র্যান্ডিং সেটিংস আপডেট করা হয়েছে", en: "Branding settings updated" },
  { key: "settings/branding/logo|DELETE", bn: "লোগো মুছে ফেলা হয়েছে", en: "Logo removed" },
  { key: "settings/branding/banner|DELETE", bn: "ব্যানার মুছে ফেলা হয়েছে", en: "Banner removed" },
  { key: "settings/branding/watermark|DELETE", bn: "ওয়াটারমার্ক মুছে ফেলা হয়েছে", en: "Watermark removed" },
  { key: "settings/document-templates|UPDATE", bn: "ডকুমেন্ট টেমপ্লেট সেটিংস আপডেট করা হয়েছে", en: "Document template settings updated" },
  { key: "settings/id-card-design|UPDATE", bn: "আইডি কার্ডের ডিজাইন আপডেট করা হয়েছে", en: "ID card design updated" },
  { key: "settings/admit-card-design|UPDATE", bn: "এডমিট কার্ডের ডিজাইন আপডেট করা হয়েছে", en: "Admit card design updated" },
  { key: "settings/letter-design|UPDATE", bn: "চিঠির ডিজাইন আপডেট করা হয়েছে", en: "Letter design updated" },
  { key: "settings/book-label-design|UPDATE", bn: "বই-লেবেলের ডিজাইন আপডেট করা হয়েছে", en: "Book label design updated" },

  // Public website
  ...([
    ["notices", "নোটিশ", "notice"],
    ["gallery", "গ্যালারির ছবি", "gallery photo"],
    ["slides", "স্লাইড", "slide"],
    ["videos", "ভিডিও", "video"],
    ["committee", "কমিটি সদস্য", "committee member"],
    ["messages", "বাণী", "message"],
  ] as const).map(([section, bn, en]) => ({
    key: `website/admin/${section}|UPDATE`,
    bn: `ওয়েবসাইটের ${bn} আপডেট করা হয়েছে`,
    en: `Website ${en} updated`,
  })),
  { key: "website/admin/teachers|CREATE", bn: "ওয়েবসাইটে শিক্ষক যোগ করা হয়েছে", en: "Website teacher added" },
  { key: "website/admin/teachers|UPDATE", bn: "ওয়েবসাইটের শিক্ষক তালিকা আপডেট করা হয়েছে", en: "Website teacher list updated" },
  { key: "website/admin/teachers|DELETE", bn: "ওয়েবসাইট থেকে শিক্ষক মুছে ফেলা হয়েছে", en: "Website teacher deleted" },
  { key: "website/admin/videos|CREATE", bn: "ওয়েবসাইটে ভিডিও যোগ করা হয়েছে", en: "Website video added" },
  { key: "website/admin/videos|DELETE", bn: "ওয়েবসাইটের ভিডিও মুছে ফেলা হয়েছে", en: "Website video deleted" },
  { key: "website/admin/donations|UPDATE", bn: "ওয়েবসাইটের অনুদান সেটিংস আপডেট করা হয়েছে", en: "Website donation settings updated" },
  { key: "website/admin/reset|UPDATE", bn: "ওয়েবসাইট মূল ডেমোতে রিসেট করা হয়েছে", en: "Website reset to the main demo" },
  { key: "website/admin/reset|CREATE", bn: "ওয়েবসাইট মূল ডেমোতে রিসেট করা হয়েছে", en: "Website reset to the main demo" },
  { key: "website/admin/settings|UPDATE", bn: "ওয়েবসাইট সেটিংস আপডেট করা হয়েছে", en: "Website settings updated" },
  { key: "website/admin/pages|UPDATE", bn: "ওয়েবসাইট পেজ আপডেট করা হয়েছে", en: "Website page updated" },
  { key: "website/admin/notices|CREATE", bn: "ওয়েবসাইট নোটিশ যোগ করা হয়েছে", en: "Website notice added" },
  { key: "website/admin/notices|DELETE", bn: "ওয়েবসাইট নোটিশ মুছে ফেলা হয়েছে", en: "Website notice deleted" },
  { key: "website/admin/gallery|CREATE", bn: "গ্যালারিতে ছবি যোগ করা হয়েছে", en: "Gallery photo added" },
  { key: "website/admin/gallery|DELETE", bn: "গ্যালারি থেকে ছবি মুছে ফেলা হয়েছে", en: "Gallery photo deleted" },
  { key: "website/admin/slides|CREATE", bn: "হিরো স্লাইড যোগ করা হয়েছে", en: "Hero slide added" },
  { key: "website/admin/slides|DELETE", bn: "হিরো স্লাইড মুছে ফেলা হয়েছে", en: "Hero slide deleted" },
  { key: "website/admin/committee|CREATE", bn: "কমিটির সদস্য যোগ করা হয়েছে", en: "Committee member added" },
  { key: "website/admin/committee|DELETE", bn: "কমিটির সদস্য মুছে ফেলা হয়েছে", en: "Committee member deleted" },
  { key: "website/admin/messages|CREATE", bn: "ওয়েবসাইটে বাণী যোগ করা হয়েছে", en: "Website message added" },
  { key: "website/admin/messages|DELETE", bn: "ওয়েবসাইটের বাণী মুছে ফেলা হয়েছে", en: "Website message deleted" },
  { key: "website/admin/admissions/status|UPDATE", bn: "ভর্তি আবেদনের অবস্থা পরিবর্তন করা হয়েছে", en: "Admission application status changed" },
  { key: "website/admin/admissions|DELETE", bn: "ভর্তি আবেদন মুছে ফেলা হয়েছে", en: "Admission application deleted" },

  // Document templates (custom action strings, not plain CREATE/UPDATE/DELETE)
  { key: "documenttemplate|DOCUMENT_TEMPLATE.CREATE", bn: "ডকুমেন্ট টেমপ্লেট তৈরি করা হয়েছে", en: "Document template created" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.CLONE", bn: "ডকুমেন্ট টেমপ্লেট কপি (ক্লোন) করা হয়েছে", en: "Document template cloned" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.PUBLISH", bn: "ডকুমেন্ট টেমপ্লেট প্রকাশ করা হয়েছে", en: "Document template published" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.UPDATE", bn: "ডকুমেন্ট টেমপ্লেট আপডেট করা হয়েছে", en: "Document template updated" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.DELETE", bn: "ডকুমেন্ট টেমপ্লেট মুছে ফেলা হয়েছে", en: "Document template deleted" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.SET_SYSTEM_DEFAULT", bn: "সিস্টেম ডিফল্ট টেমপ্লেট নির্ধারণ করা হয়েছে", en: "System default template set" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.SET_TENANT_DEFAULT", bn: "{{institution}}র ডিফল্ট টেমপ্লেট নির্ধারণ করা হয়েছে", en: "{{institution}} default template set" },
  { key: "documenttemplate|DOCUMENT_TEMPLATE.AUTO_MIGRATED", bn: "টেমপ্লেট স্বয়ংক্রিয়ভাবে মাইগ্রেট করা হয়েছে", en: "Template auto-migrated" },

  // Login/logout history (AuthService, see backend auth.activity.ts)
  { key: "security|LOGIN", bn: "লগইন করেছেন", en: "Logged in" },
  { key: "security|LOGIN_FAILED", bn: "লগইনের চেষ্টা ব্যর্থ হয়েছে", en: "Failed login attempt" },
  { key: "security|ACCOUNT_LOCKED", bn: "বারবার ভুল পাসওয়ার্ড — অ্যাকাউন্ট লক করা হয়েছে", en: "Account locked after failed attempts" },
  { key: "security|LOGOUT", bn: "লগআউট করেছেন", en: "Logged out" },
  { key: "security|LOGOUT_DEVICE", bn: "অন্য একটি ডিভাইস লগআউট করেছেন", en: "Logged out another device" },
  { key: "security|LOGOUT_OTHERS", bn: "অন্য সব ডিভাইস লগআউট করেছেন", en: "Logged out all other devices" },
  { key: "security|LOGOUT_ALL", bn: "সব ডিভাইস থেকে লগআউট করেছেন", en: "Logged out from all devices" },

  // Super-admin actions visible in a tenant's own log
  { key: "madrasa|MADRASA_CREATED", bn: "{{institution}} তৈরি করা হয়েছে", en: "{{institution}} created" },
  { key: "madrasa|SUPER_ADMIN_MADRASA_UPDATED", bn: "{{institution}}র তথ্য আপডেট করা হয়েছে (সাপোর্ট টিম)", en: "{{institution}} updated (support team)" },
  { key: "madrasa|SUPER_ADMIN_MADRASA_DATA_CLEANED", bn: "{{institution}}র ডেটা রিসেট করা হয়েছে (সাপোর্ট টিম)", en: "{{institution}} data reset (support team)" },
  { key: "user|SUPER_ADMIN_USER_CREATED", bn: "নতুন ইউজার তৈরি করা হয়েছে (সাপোর্ট টিম)", en: "User created (support team)" },
  { key: "user|SUPER_ADMIN_USER_DELETED", bn: "ইউজার মুছে ফেলা হয়েছে (সাপোর্ট টিম)", en: "User deleted (support team)" },
  { key: "user|SUPER_ADMIN_USER_CREDENTIALS_RESET", bn: "ইউজারের লগইন তথ্য আপডেট করা হয়েছে (সাপোর্ট টিম)", en: "User login details updated (support team)" },
  { key: "user|SUPER_ADMIN_USER_ROLE_STATUS_UPDATED", bn: "ইউজারের রোল/স্ট্যাটাস পরিবর্তন করা হয়েছে (সাপোর্ট টিম)", en: "User role/status changed (support team)" },

  // Per-division fail mark (POST /fail-mark/divisions/:divisionId - the numeric
  // id is stripped by the backend, so the entity is "fail-mark/divisions"; the
  // same call both sets and clears a division's override)
  { key: "fail-mark/divisions|CREATE", bn: "{{division}}ভিত্তিক ফেল মার্ক আপডেট করা হয়েছে", en: "{{division}} fail mark updated" },

  // Talimat
  { key: "talimat/create|CREATE", bn: "{{academic}} যোগ করা হয়েছে", en: "{{academic}} added" },

  // ---- Result workflow (service-logged custom actions) ----
  { key: "results/process|PROCESS", bn: "ফলাফল প্রসেস করা হয়েছে", en: "Result processed" },
  { key: "results/publish|PUBLISH", bn: "ফলাফল প্রকাশ করা হয়েছে", en: "Result published" },
  { key: "results/unpublish|UNPUBLISH", bn: "ফলাফল অপ্রকাশিত করা হয়েছে", en: "Result unpublished" },
  { key: "results/unpublish|CREATE", bn: "ফলাফল অপ্রকাশিত করা হয়েছে", en: "Result unpublished" },
  { key: "results/recalculate|RECALCULATE", bn: "ফলাফল পুনরায় হিসাব করা হয়েছে", en: "Result recalculated" },
  { key: "results/recalculate|CREATE", bn: "ফলাফল পুনরায় হিসাব করা হয়েছে", en: "Result recalculated" },
  { key: "results/reopen|REOPEN", bn: "ফলাফল আবার খোলা হয়েছে (সম্পাদনার জন্য)", en: "Result reopened for editing" },
  { key: "results/submissions|SUBMIT", bn: "{{subject}}ের নম্বর যাচাইয়ের জন্য জমা দেওয়া হয়েছে", en: "{{subject}} marks submitted for review" },
  { key: "results/submissions|VERIFY", bn: "{{subject}}ের নম্বর যাচাই করে অনুমোদন করা হয়েছে", en: "{{subject}} marks verified" },
  { key: "results/submissions|REJECT", bn: "{{subject}}ের নম্বর সংশোধনের জন্য ফেরত পাঠানো হয়েছে", en: "{{subject}} marks sent back" },
  { key: "results/books/submit|CREATE", bn: "{{subject}}ের নম্বর যাচাইয়ের জন্য জমা দেওয়া হয়েছে", en: "{{subject}} marks submitted for review" },
  { key: "results/books/verify|CREATE", bn: "{{subject}}ের নম্বর যাচাই করে অনুমোদন করা হয়েছে", en: "{{subject}} marks verified" },
  { key: "results/books/reject|CREATE", bn: "{{subject}}ের নম্বর সংশোধনের জন্য ফেরত পাঠানো হয়েছে", en: "{{subject}} marks sent back" },
  { key: "results/corrections|CREATE", bn: "প্রকাশিত ফলাফল সংশোধনের অনুরোধ করা হয়েছে", en: "Result correction requested" },
  { key: "results/corrections|APPLY", bn: "ফলাফল সংশোধন অনুমোদন করে প্রয়োগ করা হয়েছে", en: "Result correction applied" },
  { key: "results/corrections|REJECT", bn: "ফলাফল সংশোধনের অনুরোধ বাতিল করা হয়েছে", en: "Result correction rejected" },
  { key: "results/mark-components|UPDATE", bn: "নম্বর বিভাজন (লিখিত/মৌখিক ইত্যাদি) আপডেট করা হয়েছে", en: "Mark components updated" },
  { key: "results/undo-roll-by-rank|CREATE", bn: "মেধাক্রম অনুযায়ী দেওয়া রোল নম্বর ফিরিয়ে নেওয়া হয়েছে", en: "Rank-based roll numbers undone" },
  { key: "results|DELETE", bn: "ফলাফল ট্র্যাশে সরানো হয়েছে", en: "Result moved to trash" },

  // ---- Students ----
  { key: "students|UPDATE", bn: "{{student}}র তথ্য আপডেট করা হয়েছে", en: "{{student}} details updated" },
  { key: "students/photo|UPDATE", bn: "{{student}}র ছবি আপডেট করা হয়েছে", en: "{{student}} photo updated" },
  { key: "students/inactive|UPDATE", bn: "{{student}}র অবস্থা (সক্রিয়/নিষ্ক্রিয়) পরিবর্তন করা হয়েছে", en: "{{student}} active status changed" },
  { key: "students/guardian/reset-password|CREATE", bn: "অভিভাবক পোর্টালের পাসওয়ার্ড রিসেট করা হয়েছে", en: "Guardian portal password reset" },
  { key: "students/fee-preview|UPDATE", bn: "ভর্তির আগে {{student}}র নির্ধারিত ফি-তে ছাড় দেওয়া হয়েছে", en: "Pre-admission fee discount set" },

  // ---- Teachers / staff / assignments ----
  { key: "teachers|UPDATE", bn: "{{teacher}}ের তথ্য আপডেট করা হয়েছে", en: "{{teacher}} details updated" },
  { key: "teachers/sort-order|UPDATE", bn: "{{teacher}}দের ক্রম সাজানো হয়েছে", en: "{{teacher}} order rearranged" },
  { key: "teachers/names|UPDATE", bn: "{{teacher}}দের নাম একসাথে আপডেট করা হয়েছে", en: "{{teacher}} names bulk updated" },
  { key: "staff|UPDATE", bn: "স্টাফের তথ্য আপডেট করা হয়েছে", en: "Staff details updated" },
  { key: "teacher-assignments/batch|CREATE", bn: "একাধিক {{teacher}} বণ্টন একসাথে সংরক্ষণ করা হয়েছে", en: "{{teacher}} assignments saved in bulk" },
  { key: "teacher-assignments/batch|UPDATE", bn: "একাধিক {{teacher}} বণ্টন একসাথে আপডেট করা হয়েছে", en: "{{teacher}} assignments updated in bulk" },
  { key: "teacher-assignments/delete-teacher|CREATE", bn: "একজন {{teacher}}ের সব বণ্টন মুছে ফেলা হয়েছে", en: "All assignments of a {{teacher}} removed" },
  { key: "teachers/portal/reset-password|CREATE", bn: "শিক্ষক পোর্টালের পাসওয়ার্ড রিসেট করা হয়েছে", en: "Teacher portal password reset" },
  { key: "teachers/portal/reset-password|UPDATE", bn: "শিক্ষক পোর্টালের পাসওয়ার্ড রিসেট করা হয়েছে", en: "Teacher portal password reset" },
  { key: "teachers/portal/status|CREATE", bn: "শিক্ষক পোর্টাল চালু/বন্ধ করা হয়েছে", en: "Teacher portal enabled/disabled" },
  { key: "teachers/portal/status|UPDATE", bn: "শিক্ষক পোর্টাল চালু/বন্ধ করা হয়েছে", en: "Teacher portal enabled/disabled" },
  { key: "teacher-portal/marks/save|CREATE", bn: "শিক্ষক পোর্টাল থেকে নম্বর সংরক্ষণ করা হয়েছে", en: "Marks saved from the teacher portal" },
  { key: "teacher-portal/marks/save|UPDATE", bn: "শিক্ষক পোর্টাল থেকে নম্বর সংরক্ষণ করা হয়েছে", en: "Marks saved from the teacher portal" },
  { key: "teacher-portal/marks/submit|CREATE", bn: "শিক্ষক পোর্টাল থেকে নম্বর জমা দেওয়া হয়েছে", en: "Marks submitted from the teacher portal" },
  { key: "teacher-portal/marks/submit|UPDATE", bn: "শিক্ষক পোর্টাল থেকে নম্বর জমা দেওয়া হয়েছে", en: "Marks submitted from the teacher portal" },
  { key: "teacher-portal/leave/create|CREATE", bn: "শিক্ষক পোর্টাল থেকে ছুটির আবেদন করা হয়েছে", en: "Leave requested from the teacher portal" },
  { key: "teacher-portal/leave/create|UPDATE", bn: "শিক্ষক পোর্টাল থেকে ছুটির আবেদন করা হয়েছে", en: "Leave requested from the teacher portal" },
  { key: "teacher-portal/password/change|CREATE", bn: "শিক্ষক পোর্টালের পাসওয়ার্ড পরিবর্তন করা হয়েছে", en: "Teacher portal password changed" },
  { key: "teacher-portal/password/change|UPDATE", bn: "শিক্ষক পোর্টালের পাসওয়ার্ড পরিবর্তন করা হয়েছে", en: "Teacher portal password changed" },
  { key: "teacher-portal/attendance/mark|CREATE", bn: "শিক্ষক পোর্টাল থেকে শিক্ষার্থীদের হাজিরা নেওয়া হয়েছে", en: "Student attendance taken from the teacher portal" },
  { key: "teacher-portal/attendance/mark|UPDATE", bn: "শিক্ষক পোর্টাল থেকে শিক্ষার্থীদের হাজিরা আপডেট করা হয়েছে", en: "Student attendance updated from the teacher portal" },
  ...(["teacher-portal/duty/confirm", "teacher-portal/duties/confirm"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে পরীক্ষার গার্ড ডিউটি নিশ্চিত করা হয়েছে", en: "Exam guard duty confirmed from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে পরীক্ষার গার্ড ডিউটি নিশ্চিত করা হয়েছে", en: "Exam guard duty confirmed from the teacher portal" },
  ]),
  { key: "teacher-assignments/class-teacher|CREATE", bn: "ক্লাস শিক্ষক নির্ধারণ করা হয়েছে", en: "Class teacher assigned" },
  { key: "teacher-assignments/class-teacher|UPDATE", bn: "ক্লাস শিক্ষক পরিবর্তন করা হয়েছে", en: "Class teacher changed" },

  // ---- Academic structure ----
  { key: "madrasa-divisions/duplicate|CREATE", bn: "{{division}} কপি করে নতুন তৈরি করা হয়েছে", en: "{{division}} duplicated" },
  { key: "madrasa-classes/duplicate|CREATE", bn: "{{class}} কপি করে নতুন তৈরি করা হয়েছে", en: "{{class}} duplicated" },
  { key: "madrasa-books/duplicate|CREATE", bn: "{{subject}} কপি করে নতুন তৈরি করা হয়েছে", en: "{{subject}} duplicated" },
  { key: "madrasa-divisions|DELETE", bn: "{{division}} ট্র্যাশে সরানো হয়েছে", en: "{{division}} moved to trash" },
  { key: "madrasa-classes|DELETE", bn: "{{class}} ট্র্যাশে সরানো হয়েছে", en: "{{class}} moved to trash" },
  { key: "madrasa-books|DELETE", bn: "{{subject}} ট্র্যাশে সরানো হয়েছে", en: "{{subject}} moved to trash" },
  { key: "madrasa-books/optional|UPDATE", bn: "ঐচ্ছিক (৪র্থ) {{subject}} আপডেট করা হয়েছে", en: "Optional (4th) subjects updated" },
  { key: "madrasa-classes/registration-block|UPDATE", bn: "{{class}}র রেজিস্ট্রেশন নম্বরের ব্লক আপডেট করা হয়েছে", en: "{{class}} registration number block updated" },
  { key: "madrasa-classes/registration-blocks|UPDATE", bn: "{{class}}গুলোর রেজিস্ট্রেশন নম্বরের ব্লক একসাথে আপডেট করা হয়েছে", en: "{{class}} registration number blocks updated in bulk" },
  // POST /madrasa-classes/:classId/registration-blocks/extra and
  // DELETE /madrasa-classes/registration-blocks/extra/:id - numeric ids are
  // dropped from the entity (activityLogger deriveEntity), so both share it.
  { key: "madrasa-classes/registration-blocks/extra|CREATE", bn: "{{class}}র জন্য অতিরিক্ত রেজিস্ট্রেশন নম্বর ব্লক যোগ করা হয়েছে", en: "Extra registration number block added for a {{class}}" },
  { key: "madrasa-classes/registration-blocks/extra|DELETE", bn: "{{class}}র অতিরিক্ত রেজিস্ট্রেশন নম্বর ব্লক মুছে ফেলা হয়েছে", en: "Extra registration number block of a {{class}} deleted" },
  { key: "fail-mark|CREATE", bn: "ফেল মার্ক নির্ধারণ করা হয়েছে", en: "Fail mark set" },

  // ---- Sessions ----
  { key: "sessions/admission|UPDATE", bn: "পরবর্তী {{session}}ে ভর্তি চালু/বন্ধ করা হয়েছে", en: "Next-{{session}} admission switched on/off" },
  { key: "sessions/unused-fee-structures|DELETE", bn: "{{session}}ের অব্যবহৃত ফি কাঠামো মুছে ফেলা হয়েছে", en: "Unused fee structures of {{session}} deleted" },

  // ---- Fee ----
  { key: "fee-billing-rules|UPDATE", bn: "ফি আদায়ের নিয়ম (সেশন চার্জ/প্রমোশনে ভর্তি ফি) আপডেট করা হয়েছে", en: "Fee billing rules updated" },
  { key: "fee-carry-forward/students|CREATE", bn: "{{student}}র আগের সেশনের বকেয়া নতুন সেশনে আনা হয়েছে", en: "{{student}} previous dues carried forward" },
  { key: "fee-carry-forward/sessions|CREATE", bn: "পুরো {{session}}ের বকেয়া নতুন সেশনে আনা হয়েছে", en: "{{session}} dues carried forward" },
  { key: "fee-carry-forward/students/pay|CREATE", bn: "আগের সেশনের বকেয়া পরিশোধ করা হয়েছে", en: "Previous session dues paid" },
  { key: "fee-carry-forward/students/waive|CREATE", bn: "আগের সেশনের বকেয়া মওকুফ করা হয়েছে", en: "Previous session dues waived" },
  { key: "attendance-analytics/payroll-apply|CREATE", bn: "হাজিরা অনুযায়ী বেতন কর্তন প্রয়োগ করা হয়েছে", en: "Attendance deductions applied to payroll" },

  // ---- Attendance / devices ----
  { key: "attendance-qr/scan|CREATE", bn: "QR কোড স্ক্যান করে হাজিরা নেওয়া হয়েছে", en: "Attendance taken by QR scan" },
  { key: "attendance-qr/tokens|CREATE", bn: "আইডি কার্ডের QR কোড তৈরি করা হয়েছে", en: "ID card QR codes generated" },
  { key: "attendance/policy|UPDATE", bn: "উপস্থিতি সেটিংস আপডেট করা হয়েছে", en: "Attendance settings updated" },
  { key: "attendance-devices/settings|UPDATE", bn: "হাজিরার ডিভাইস সেটিংস আপডেট করা হয়েছে", en: "Attendance device settings updated" },
  { key: "attendance-devices/devices|CREATE", bn: "হাজিরার ডিভাইস যোগ করা হয়েছে", en: "Attendance device added" },
  { key: "attendance-devices/devices|UPDATE", bn: "হাজিরার ডিভাইস আপডেট করা হয়েছে", en: "Attendance device updated" },
  { key: "attendance-devices/devices|DELETE", bn: "হাজিরার ডিভাইস মুছে ফেলা হয়েছে", en: "Attendance device deleted" },
  { key: "attendance-devices/enrollments|CREATE", bn: "ডিভাইসে আঙুলের ছাপ/কার্ড নিবন্ধনের অনুরোধ পাঠানো হয়েছে", en: "Device enrollment requested" },
  { key: "attendance-devices/enrollments/cancel|CREATE", bn: "ডিভাইস নিবন্ধনের অনুরোধ বাতিল করা হয়েছে", en: "Device enrollment cancelled" },
  { key: "attendance-devices/holidays|CREATE", bn: "হাজিরার ছুটির দিন যোগ করা হয়েছে", en: "Attendance holiday added" },
  { key: "attendance-devices/holidays|DELETE", bn: "হাজিরার ছুটির দিন মুছে ফেলা হয়েছে", en: "Attendance holiday deleted" },
  { key: "attendance-devices/mappings|DELETE", bn: "ডিভাইসের ম্যাপিং মুছে ফেলা হয়েছে", en: "Device mapping removed" },
  { key: "attendance-devices/people/assign-pins|CREATE", bn: "ডিভাইসের পিন নম্বর বরাদ্দ করা হয়েছে", en: "Device PINs assigned" },
  { key: "attendance-devices/people/convert-pins|CREATE", bn: "ডিভাইসের পিন নম্বর রূপান্তর করা হয়েছে", en: "Device PINs converted" },
  { key: "attendance-devices/people/card|UPDATE", bn: "হাজিরার কার্ড নম্বর নির্ধারণ করা হয়েছে", en: "Attendance card number set" },
  { key: "attendance-devices/people/card|DELETE", bn: "হাজিরার কার্ড নম্বর মুছে ফেলা হয়েছে", en: "Attendance card number removed" },
  { key: "attendance-devices/people/map|DELETE", bn: "ডিভাইসের সংযোগ (ম্যাপিং) মুছে ফেলা হয়েছে", en: "Device link removed" },
  { key: "attendance-sessions/sessions|CREATE", bn: "হাজিরার সেশন যোগ করা হয়েছে", en: "Attendance session added" },
  { key: "attendance-sessions/sessions|UPDATE", bn: "হাজিরার সেশন আপডেট করা হয়েছে", en: "Attendance session updated" },
  { key: "attendance-sessions/sessions|DELETE", bn: "হাজিরার সেশন মুছে ফেলা হয়েছে", en: "Attendance session deleted" },

  // ---- Exam operations ----
  { key: "exam-attendance/lock|CREATE", bn: "পরীক্ষার হাজিরা লক করা হয়েছে", en: "Exam attendance locked" },
  { key: "exam-attendance/unlock|CREATE", bn: "পরীক্ষার হাজিরা আনলক করা হয়েছে", en: "Exam attendance unlocked" },
  { key: "exam-seats/allocate|CREATE", bn: "পরীক্ষার আসন বিন্যাস করা হয়েছে", en: "Exam seats allocated" },
  { key: "exam-seats/clear|CREATE", bn: "পরীক্ষার আসন বিন্যাস মুছে ফেলা হয়েছে", en: "Exam seating cleared" },

  // ---- Question papers ----
  { key: "question-papers/closing-templates|CREATE", bn: "প্রশ্নপত্রের সমাপনী বাক্য যোগ করা হয়েছে", en: "Question paper closing line added" },
  { key: "question-papers/closing-templates|UPDATE", bn: "প্রশ্নপত্রের সমাপনী বাক্য আপডেট করা হয়েছে", en: "Question paper closing line updated" },
  { key: "question-papers/closing-templates|DELETE", bn: "প্রশ্নপত্রের সমাপনী বাক্য মুছে ফেলা হয়েছে", en: "Question paper closing line deleted" },
  { key: "question-papers/instruction-templates|CREATE", bn: "প্রশ্নপত্রের নির্দেশনা যোগ করা হয়েছে", en: "Question paper instruction added" },
  { key: "question-papers/instruction-templates|UPDATE", bn: "প্রশ্নপত্রের নির্দেশনা আপডেট করা হয়েছে", en: "Question paper instruction updated" },
  { key: "question-papers/instruction-templates|DELETE", bn: "প্রশ্নপত্রের নির্দেশনা মুছে ফেলা হয়েছে", en: "Question paper instruction deleted" },

  // ---- প্রশ্নপত্র জমা (teacher portal submissions + office review) ----
  ...(["teacher-portal/question-paper/submit", "teacher-portal/question-papers/submit"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে প্রশ্নপত্র জমা দেওয়া হয়েছে", en: "Question paper submitted from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে প্রশ্নপত্র জমা দেওয়া হয়েছে", en: "Question paper submitted from the teacher portal" },
  ]),
  { key: "question-paper-submissions/approve|CREATE", bn: "জমাকৃত প্রশ্নপত্র অনুমোদন করা হয়েছে", en: "Submitted question paper approved" },
  { key: "question-paper-submissions/approve|UPDATE", bn: "জমাকৃত প্রশ্নপত্র অনুমোদন করা হয়েছে", en: "Submitted question paper approved" },
  { key: "question-paper-submissions/return|CREATE", bn: "জমাকৃত প্রশ্নপত্র সংশোধনের জন্য ফেরত পাঠানো হয়েছে", en: "Submitted question paper returned for changes" },
  { key: "question-paper-submissions/return|UPDATE", bn: "জমাকৃত প্রশ্নপত্র সংশোধনের জন্য ফেরত পাঠানো হয়েছে", en: "Submitted question paper returned for changes" },
  { key: "question-paper-submissions/remind|CREATE", bn: "প্রশ্নপত্র জমার রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Question paper reminder SMS sent" },
  { key: "question-paper-submissions/remind|UPDATE", bn: "প্রশ্নপত্র জমার রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Question paper reminder SMS sent" },
  { key: "teacher-portal-admin/marks-reminder|CREATE", bn: "নম্বর জমার রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Marks submission reminder SMS sent" },
  { key: "teacher-portal-admin/marks-reminder|UPDATE", bn: "নম্বর জমার রিমাইন্ডার SMS পাঠানো হয়েছে", en: "Marks submission reminder SMS sent" },
  { key: "exams/question-paper-deadline|CREATE", bn: "প্রশ্নপত্র জমার শেষ সময় নির্ধারণ করা হয়েছে", en: "Question paper deadline set" },
  { key: "exams/question-paper-deadline|UPDATE", bn: "প্রশ্নপত্র জমার শেষ সময় পরিবর্তন করা হয়েছে", en: "Question paper deadline changed" },

  // ---- অনলাইন ক্লাস + অভিভাবককে বার্তা (teacher portal) ----
  // Explicit action names and the URL-derived plural variants map to the same label.
  ...(["teacher-portal/message/send", "teacher-portal/messages", "teacher-portal/messages/send"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে অভিভাবককে বার্তা পাঠানো হয়েছে", en: "Message sent to guardians from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে অভিভাবককে বার্তা পাঠানো হয়েছে", en: "Message sent to guardians from the teacher portal" },
  ]),
  { key: "teacher-portal/online-class/create|CREATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস তৈরি করা হয়েছে", en: "Online class scheduled from the teacher portal" },
  { key: "teacher-portal/online-class/create|UPDATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস তৈরি করা হয়েছে", en: "Online class scheduled from the teacher portal" },
  { key: "teacher-portal/online-classes|CREATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস তৈরি করা হয়েছে", en: "Online class scheduled from the teacher portal" },
  { key: "teacher-portal/online-class/update|CREATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস আপডেট করা হয়েছে", en: "Online class updated from the teacher portal" },
  { key: "teacher-portal/online-class/update|UPDATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস আপডেট করা হয়েছে", en: "Online class updated from the teacher portal" },
  { key: "teacher-portal/online-classes|UPDATE", bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস আপডেট করা হয়েছে", en: "Online class updated from the teacher portal" },
  ...(["teacher-portal/online-class/cancel", "teacher-portal/online-classes/cancel"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস বাতিল করা হয়েছে", en: "Online class cancelled from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাস বাতিল করা হয়েছে", en: "Online class cancelled from the teacher portal" },
  ]),
  ...(["teacher-portal/online-class/recording", "teacher-portal/online-classes/recording"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাসের রেকর্ডিং লিংক যোগ করা হয়েছে", en: "Online class recording added from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাসের রেকর্ডিং লিংক আপডেট করা হয়েছে", en: "Online class recording updated from the teacher portal" },
  ]),
  ...(["teacher-portal/online-class/attendance", "teacher-portal/online-classes/attendance"] as const).flatMap((key) => [
    { key: `${key}|CREATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাসের হাজিরা নেওয়া হয়েছে", en: "Online class attendance taken from the teacher portal" },
    { key: `${key}|UPDATE`, bn: "শিক্ষক পোর্টাল থেকে অনলাইন ক্লাসের হাজিরা আপডেট করা হয়েছে", en: "Online class attendance updated from the teacher portal" },
  ]),
  ...(["teacher-messages/delete", "teacher-messages"] as const).flatMap((key) => [
    { key: `${key}|DELETE`, bn: "শিক্ষকের পাঠানো বার্তা সরিয়ে দেওয়া হয়েছে", en: "Teacher's message removed" },
    { key: `${key}|UPDATE`, bn: "শিক্ষকের পাঠানো বার্তা সরিয়ে দেওয়া হয়েছে", en: "Teacher's message removed" },
  ]),
  { key: "teacher-messages/delete|CREATE", bn: "শিক্ষকের পাঠানো বার্তা সরিয়ে দেওয়া হয়েছে", en: "Teacher's message removed" },
  { key: "teacher-portal-settings|CREATE", bn: "শিক্ষক পোর্টাল সেটিংস সংরক্ষণ করা হয়েছে", en: "Teacher portal settings saved" },
  { key: "teacher-portal-settings|UPDATE", bn: "শিক্ষক পোর্টাল সেটিংস আপডেট করা হয়েছে", en: "Teacher portal settings updated" },

  // ---- Settings / notifications / reports / documents ----
  { key: "settings/branding|DELETE", bn: "ব্র্যান্ডিংয়ের ছবি (লোগো/ব্যানার/ওয়াটারমার্ক) মুছে ফেলা হয়েছে", en: "Branding image removed" },
  { key: "settings/display|UPDATE", bn: "ভাষা ও থিমের ডিফল্ট সেটিংস আপডেট করা হয়েছে", en: "Display & language defaults updated" },
  { key: "settings/id-card-back|UPDATE", bn: "আইডি কার্ডের পেছনের অংশ আপডেট করা হয়েছে", en: "ID card back side updated" },
  { key: "settings/section-toggles|UPDATE", bn: "সেকশন চালু/বন্ধ সেটিংস আপডেট করা হয়েছে", en: "Section toggles updated" },
  { key: "settings/menu-labels|UPDATE", bn: "মেনুর নাম পরিবর্তন করা হয়েছে", en: "Menu names changed" },
  { key: "sidebar/labels|UPDATE", bn: "মেনুর নাম পরিবর্তন করা হয়েছে", en: "Menu names changed" },
  { key: "notifications/settings|UPDATE", bn: "এসএমএস/নোটিফিকেশন সেটিংস আপডেট করা হয়েছে", en: "Notification settings updated" },
  { key: "notifications/queue|CREATE", bn: "একক SMS পাঠানো হয়েছে", en: "Single SMS sent" },
  { key: "notifications/queue/retry|CREATE", bn: "ব্যর্থ SMS আবার পাঠানো হয়েছে", en: "Failed SMS sent again" },
  { key: "notifications/resend|CREATE", bn: "ব্যর্থ SMS/ইমেইল আবার পাঠানো হয়েছে", en: "Failed SMS/email sent again" },
  { key: "notifications/resend-failed|CREATE", bn: "সব ব্যর্থ SMS আবার পাঠানো হয়েছে", en: "All failed SMS sent again" },
  { key: "notifications/failed-sms|DELETE", bn: "সব ব্যর্থ SMS মুছে ফেলা হয়েছে", en: "All failed SMS deleted" },
  { key: "notifications/templates|CREATE", bn: "SMS-এর ডেমো টেক্সট সেভ করা হয়েছে", en: "SMS text saved" },
  { key: "notifications/templates|UPDATE", bn: "SMS-এর ডেমো টেক্সট আপডেট করা হয়েছে", en: "SMS text updated" },
  { key: "notifications/templates|DELETE", bn: "SMS-এর ডেমো টেক্সট মুছে ফেলা হয়েছে", en: "SMS text deleted" },
  { key: "notifications/contacts|CREATE", bn: "SMS-এর নম্বর সেভ করা হয়েছে", en: "SMS number saved" },
  { key: "notifications/contacts|UPDATE", bn: "SMS-এর সেভ করা নম্বর আপডেট করা হয়েছে", en: "SMS number updated" },
  { key: "notifications/contacts|DELETE", bn: "SMS-এর সেভ করা নম্বর মুছে ফেলা হয়েছে", en: "SMS number deleted" },
  { key: "notifications/settings/master|UPDATE", bn: "সব এসএমএস/নোটিফিকেশনের মূল সুইচ পরিবর্তন করা হয়েছে", en: "Notification master switch changed" },
  { key: "reports/export-pdf|CREATE", bn: "রিপোর্ট PDF হিসেবে ডাউনলোড করা হয়েছে", en: "Report exported as PDF" },
  { key: "document-templates/generate|CREATE", bn: "ডকুমেন্ট (আইডি কার্ড/সার্টিফিকেট ইত্যাদি) তৈরি করা হয়েছে", en: "Documents generated" },
  { key: "users/reset-password|CREATE", bn: "ইউজারের পাসওয়ার্ড রিসেট করা হয়েছে", en: "User password reset" },
  { key: "users/unlock|CREATE", bn: "ইউজারের লক করা অ্যাকাউন্ট খুলে দেওয়া হয়েছে", en: "User account unlocked" },
  { key: "income|UPDATE", bn: "আয়ের এন্ট্রি আপডেট করা হয়েছে", en: "Income entry updated" },
  { key: "expense|UPDATE", bn: "ব্যয়ের এন্ট্রি আপডেট করা হয়েছে", en: "Expense entry updated" },
  { key: "income|DELETE", bn: "আয়ের এন্ট্রি মুছে ফেলা হয়েছে", en: "Income entry deleted" },
  { key: "expense|DELETE", bn: "ব্যয়ের এন্ট্রি মুছে ফেলা হয়েছে", en: "Expense entry deleted" },

  // ---- Guardian portal (logged without an admin user) ----
  { key: "guardian/leaves|CREATE", bn: "অভিভাবক পোর্টাল থেকে ছুটির আবেদন করা হয়েছে", en: "Leave requested from guardian portal" },
  { key: "guardian/leaves/cancel|CREATE", bn: "অভিভাবক ছুটির আবেদন বাতিল করেছেন", en: "Guardian cancelled a leave request" },
  { key: "guardian/change-password|CREATE", bn: "অভিভাবক পোর্টালের পাসওয়ার্ড পরিবর্তন করা হয়েছে", en: "Guardian portal password changed" },

  // ---- Super-admin actions on this institution ----
  { key: "subscriptions|SUPER_ADMIN_SUBSCRIPTION_PURCHASED", bn: "সাবস্ক্রিপশন চালু করা হয়েছে", en: "Subscription started" },
  { key: "subscriptions|SUBSCRIPTION_RENEWAL_CREATED", bn: "সাবস্ক্রিপশন নবায়ন করা হয়েছে", en: "Subscription renewed" },
  { key: "subscriptions|SUBSCRIPTION_PAYMENT_CREATED", bn: "সাবস্ক্রিপশন ফির কিস্তি জমা হয়েছে", en: "Subscription installment received" },
  { key: "subscriptions|SUBSCRIPTION_PAYMENT_UPDATED", bn: "সাবস্ক্রিপশন ফির জমার তথ্য সংশোধন করা হয়েছে", en: "Subscription payment corrected" },
  { key: "subscriptions|SUPER_ADMIN_SUBSCRIPTION_REFUNDED", bn: "সাবস্ক্রিপশন বাতিল ও টাকা ফেরত দেওয়া হয়েছে", en: "Subscription cancelled and refunded" },
  { key: "subscriptions|SUPER_ADMIN_DOMAIN_UPDATED", bn: "ডোমেইনের তথ্য আপডেট করা হয়েছে", en: "Domain updated" },
  { key: "subscriptions|DOMAIN_CONNECTION_DELETED", bn: "ডোমেইনের সংযোগ বিচ্ছিন্ন করা হয়েছে", en: "Domain disconnected" },
  { key: "madrasa|SUPER_ADMIN_SUBSCRIPTION_PURCHASED", bn: "সাবস্ক্রিপশন কেনা/নবায়ন করা হয়েছে (সাপোর্ট টিম)", en: "Subscription purchased (support team)" },
  { key: "madrasa|SUPER_ADMIN_SUBSCRIPTION_REFUNDED", bn: "সাবস্ক্রিপশন বাতিল ও রিফান্ড করা হয়েছে (সাপোর্ট টিম)", en: "Subscription refunded (support team)" },
  { key: "madrasa|SUPER_ADMIN_DOMAIN_UPDATED", bn: "ডোমেইন সংযোগ আপডেট করা হয়েছে (সাপোর্ট টিম)", en: "Domain updated (support team)" },
];

/** Colour family of a log row's badge: what kind of change it was. */
export type ActivityKind = "create" | "update" | "delete" | "security" | "danger";

export function activityKind(entity: string, action: string): ActivityKind {
  const e = (entity || "").toLowerCase();
  const a = (action || "").toUpperCase();
  if (e === "security") return a === "LOGIN_FAILED" || a === "ACCOUNT_LOCKED" ? "danger" : "security";
  if (/DELETE|REFUNDED|CLEANED/.test(a) || /\/(delete|delete-teacher|clear|bulk-delete)$/.test(e)) return "delete";
  if (a === "REJECT") return "danger";
  if (/CREATE|CLONE|PURCHASED/.test(a) && !e.includes("/")) return "create";
  if (/(^|\/)(bulk|admission|duplicate|restore|create)$/.test(e) && a === "CREATE") return "create";
  return "update";
}

const specialFor = (lang: "bn" | "en") =>
  Object.fromEntries(SPECIAL_LABEL_ROWS.map((row) => [row.key, row[lang]])) as Record<string, string>;

// ---------------------------------------------------------------------------
// Structured (JSON) details. Some backend paths - mostly super-admin and the
// result workflow - log `details` as a JSON object instead of readable text.
// These dictionaries turn that object into "label: value" lines so the log
// never shows raw keys like {"user_id":10,"name_changed":true}.


const DETAIL_LABELS: Record<Lang, Record<string, string>> = {
  bn: {
    name: "নাম",
    teacherName: "শিক্ষক",
    teacherId: "শিক্ষক আইডি",
    email: "ইমেইল",
    password: "পাসওয়ার্ড",
    slug: "স্লাগ",
    user_id: "ইউজার আইডি",
    user_name: "ইউজার",
    madrasa_name: "{{institution}}",
    role_id: "রোল আইডি",
    is_active: "অবস্থা",
    website_status: "ওয়েবসাইটের অবস্থা",
    plan_id: "প্ল্যান আইডি",
    plan: "প্ল্যান",
    mode: "ধরন",
    sections: "মুছে ফেলা অংশ",
    superAdminId: "সাপোর্ট টিম আইডি",
    result_master_id: "ফলাফল আইডি",
    exam_id: "পরীক্ষা আইডি",
    class_id: "{{class}} আইডি",
    book_id: "{{subject}} আইডি",
    student_id: "{{student}} আইডি",
    field: "ঘর",
    old_value: "আগের মান",
    new_value: "নতুন মান",
    reason: "কারণ",
    comment: "মন্তব্য",
    remarks: "মন্তব্য",
    count: "সংখ্যা",
    components: "নম্বর বিভাজন",
    component: "অংশ",
    full_mark: "পূর্ণ নম্বর",
    previous_status: "আগের অবস্থা",
    changed_students: "পরিবর্তিত {{student}}",
    total_students: "মোট {{student}}",
    passCount: "পাস",
    failCount: "ফেল",
    absentCount: "অনুপস্থিত",
    withheldCount: "স্থগিত",
    cycle: "ধরন",
    amount: "টাকার পরিমাণ",
    installment: "কিস্তি জমা",
    paidTotal: "মোট জমা",
    amountPaid: "জমা",
    due: "বকেয়া",
    refundAmount: "ফেরত",
    payment_method: "পেমেন্ট মাধ্যম",
    paymentDate: "জমার তারিখ",
    start_date: "মেয়াদ শুরু",
    end_date: "মেয়াদ শেষ",
    domain: "ডোমেইন",
    service_package: "সেবার প্যাকেজ",
    institution_type: "প্রতিষ্ঠানের ধরন",
    agreed_amount: "মোট ফি (ছাড়ের পরে)",
    base_fee: "প্ল্যান ফি (ছাড়ের আগে)",
    discount_amount: "সাবস্ক্রিপশন ফিতে ছাড়",
    kind: "ডোমেইনের ধরন",
    previous: "আগের ডোমেইন",
    force: "জোর করে সংযোগ",
    guardianId: "অভিভাবক আইডি",
    cardVerified: "কার্ড যাচাই করা হয়েছে",
    resetConfirmed: "রিসেট নিশ্চিত করা হয়েছে",
  },
  en: {
    name: "Name",
    teacherName: "Teacher",
    teacherId: "Teacher ID",
    email: "Email",
    password: "Password",
    slug: "Slug",
    user_id: "User ID",
    user_name: "User",
    madrasa_name: "{{institution}}",
    role_id: "Role ID",
    is_active: "Status",
    website_status: "Website status",
    plan_id: "Plan ID",
    plan: "Plan",
    mode: "Mode",
    sections: "Cleared sections",
    superAdminId: "Support team ID",
    result_master_id: "Result ID",
    exam_id: "Exam ID",
    class_id: "{{class}} ID",
    book_id: "{{subject}} ID",
    student_id: "{{student}} ID",
    field: "Field",
    old_value: "Old value",
    new_value: "New value",
    reason: "Reason",
    comment: "Comment",
    remarks: "Remarks",
    count: "Count",
    components: "Mark components",
    component: "Component",
    full_mark: "Full mark",
    previous_status: "Previous status",
    changed_students: "{{student}}s changed",
    total_students: "Total {{student}}s",
    passCount: "Passed",
    failCount: "Failed",
    absentCount: "Absent",
    withheldCount: "Withheld",
    cycle: "Type",
    amount: "Amount",
    installment: "Installment paid",
    paidTotal: "Total paid",
    amountPaid: "Paid",
    due: "Due",
    refundAmount: "Refunded",
    payment_method: "Payment method",
    paymentDate: "Payment date",
    start_date: "Term start",
    end_date: "Term end",
    domain: "Domain",
    service_package: "Service package",
    institution_type: "Institution type",
    agreed_amount: "Total fee (after discount)",
    base_fee: "Plan fee (before discount)",
    discount_amount: "Discount on subscription fee",
    kind: "Domain type",
    previous: "Previous domain",
    force: "Forced connection",
    guardianId: "Guardian ID",
    cardVerified: "Card verified",
    resetConfirmed: "Reset confirmed",
  },
};

// Known enum-ish string values, looked up case-insensitively.
const DETAIL_VALUES: Record<Lang, Record<string, string>> = {
  bn: {
    active: "সক্রিয়",
    limited: "সীমিত",
    disabled: "বন্ধ",
    operational: "শুধু কার্যক্রমের ডেটা",
    full: "সম্পূর্ণ",
    draft: "খসড়া",
    processed: "প্রসেসকৃত",
    published: "প্রকাশিত",
    locked: "লক করা",
    approved: "অনুমোদিত",
    verified: "যাচাইকৃত",
  },
  en: {
    operational: "Operational data only",
  },
};

// Values whose meaning depends on the key (e.g. "logs" in a clean's
// `sections` list) - looked up before the generic DETAIL_VALUES.
const DETAIL_KEY_VALUES: Record<Lang, Record<string, Record<string, string>>> = {
  bn: {
    cycle: { first: "প্রথম ক্রয়", renewal: "নবায়ন" },
    kind: { admin: "অ্যাডমিন প্যানেল", website: "ওয়েবসাইট" },
    field: { mark: "নম্বর" },
    component: {
      written: "লিখিত", mcq: "বহুনির্বাচনী", practical: "ব্যবহারিক", oral: "মৌখিক",
      assignment: "অ্যাসাইনমেন্ট", class_assessment: "{{class}} মূল্যায়ন", other: "অন্যান্য",
    },
    payment_method: { cash: "নগদ টাকা", bkash: "বিকাশ", nagad: "নগদ (মোবাইল ব্যাংকিং)", bank: "ব্যাংক", manual: "ম্যানুয়াল" },
    service_package: { full: "সম্পূর্ণ সফটওয়্যার", website_only: "শুধু ওয়েবসাইট" },
    institution_type: { madrasa: "মাদ্রাসা", school: "স্কুল", college: "কলেজ", kindergarten: "কিন্ডারগার্টেন" },
    mode: { operational: "আংশিক (নির্বাচিত অংশ)", full: "সম্পূর্ণ (ফ্যাক্টরি রিসেট)" },
    reason: {
      manual_recalculate: "নির্দিষ্ট একটি ফলাফল পুনঃগণনা",
      bulk_recalculate: "সব প্রসেসকৃত ফলাফল পুনঃগণনা",
      subject_config_change: "বিষয়ের নম্বর/সেটিং পরিবর্তন",
    },
    previous_status: { processing: "প্রসেসকৃত (অপ্রকাশিত)", published: "প্রকাশিত" },
    sections: {
      students: "{{student}} ও ভর্তি",
      fees: "ফি",
      accounts: "হিসাব",
      exams: "পরীক্ষা ও ফলাফল",
      attendance: "উপস্থিতি ও ছুটি",
      personnel: "শিক্ষক, স্টাফ ও বেতন",
      library: "লাইব্রেরি ইস্যু",
      routines: "ক্লাস রুটিন",
      structure: "বিভাগ/{{class}}/{{subject}} কাঠামো",
      logs: "নোটিফিকেশন ও লগ",
    },
  },
  en: {
    cycle: { first: "First purchase", renewal: "Renewal" },
    kind: { admin: "Admin panel", website: "Website" },
    field: { mark: "Mark" },
    component: {
      written: "Written", mcq: "MCQ", practical: "Practical", oral: "Oral",
      assignment: "Assignment", class_assessment: "Class assessment", other: "Other",
    },
    payment_method: { cash: "Cash", bkash: "bKash", nagad: "Nagad", bank: "Bank", manual: "Manual" },
    service_package: { full: "Full software", website_only: "Website only" },
    institution_type: { madrasa: "Madrasa", school: "School", college: "College", kindergarten: "Kindergarten" },
    mode: { operational: "Partial (selected sections)", full: "Full (factory reset)" },
    reason: {
      manual_recalculate: "Single result recalculated",
      bulk_recalculate: "All processed results recalculated",
      subject_config_change: "Subject marks/settings changed",
    },
    previous_status: { processing: "Processed (unpublished)", published: "Published" },
    sections: {
      students: "{{student}}s & admissions",
      fees: "Fees",
      accounts: "Accounts",
      exams: "Exams & results",
      attendance: "Attendance & leave",
      personnel: "Teachers, staff & payroll",
      library: "Library issues",
      routines: "Class routines",
      structure: "Division/{{class}}/{{subject}} structure",
      logs: "Notifications & logs",
    },
  },
};

// Internal keys never shown to the institution: the user column already says
// "support team", and a numeric account id means nothing to them.
const HIDDEN_DETAIL_KEYS = new Set(["superAdminId", "planId", "editedPaymentId", "disconnected"]);

const MONEY_DETAIL_KEYS = new Set(["amount", "installment", "paidTotal", "amountPaid", "due", "refundAmount", "base_fee", "agreed_amount", "discount_amount"]);

// Plain-text note older domain rows were logged with.
const OLD_DOMAIN_NOTE = "Domain manually disconnected";

const DETAIL_TEXT: Record<Lang, { yes: string; no: string; active: string; inactive: string; changed: string }> = {
  bn: { yes: "হ্যাঁ", no: "না", active: "সক্রিয়", inactive: "নিষ্ক্রিয়", changed: "পরিবর্তিত" },
  en: { yes: "Yes", no: "No", active: "Active", inactive: "Inactive", changed: "Changed" },
};

type Verbs = Record<string, (noun: string) => string>;

export const activityText = defineText({
  bn: {
    title: "অ্যাক্টিভিটি লগ",
    accountsTitle: "হিসাবের অ্যাক্টিভিটি লগ",
    subtitle: "অ্যাডমিন প্যানেলের কার্যক্রম, পরিবর্তন ও ব্যবহারকারীর বিস্তারিত ইতিহাস",
    moduleLabel: "মডিউল",
    allModules: "সব মডিউল",
    actionLabel: "কাজের ধরন",
    allActions: "সব ধরনের কাজ",
    searchLabel: "অনুসন্ধান",
    searchPlaceholder: "নাম, রেজিস্ট্রেশন নম্বর বা বিবরণ দিয়ে খুঁজুন…",
    searchButton: "খুঁজুন",
    retry: "আবার চেষ্টা করুন",
    refresh: "রিফ্রেশ",
    actionCreate: "তৈরি / যোগ",
    actionUpdate: "আপডেট",
    actionDelete: "মুছে ফেলা",
    formerUser: "সাবেক ব্যবহারকারী",
    quickRangeLabel: "সময়সীমা",
    groupSpecial: "বিশেষ তালিকা",
    groupModules: "মডিউল অনুযায়ী",
    categorySecurity: "লগইন ও নিরাপত্তা",
    categoryWebsite: "ওয়েবসাইট",
    customRangeOption: "নির্দিষ্ট তারিখ",
    resetTitle: "সব ফিল্টার মুছে প্রথম অবস্থায় ফিরুন",
    applyLabel: "প্রয়োগ করুন",
    clearLabel: "রিসেট",
    cancelLabel: "বাতিল",
    rangePlaceholder: "নির্দিষ্ট তারিখ বাছাই",
    presetToday: "আজ",
    presetYesterday: "গতকাল",
    presetLast7: "গত ৭ দিন",
    presetLast30: "গত ৩০ দিন",
    presetThisMonth: "এই মাস",
    presetLastMonth: "গত মাস",
    prevMonth: "আগের মাস",
    nextMonth: "পরের মাস",
    pickStartHint: "শুরুর ও শেষের তারিখে ক্লিক করুন",
    daysSelected: (n: string) => `${n} দিন`,
    colUser: "ব্যবহারকারী",
    colAction: "কার্যক্রম",
    colEntity: "বিষয়",
    colDetails: "বিস্তারিত",
    colTime: "সময়",
    systemUser: "সিস্টেম",
    superAdminUser: "সাপোর্ট টিম",
    guardianUser: "অভিভাবক (পোর্টাল)",
    donorUser: "দাতা সদস্য (পোর্টাল)",
    teacherUser: (name: string) => (name ? `শিক্ষক: ${name}` : "শিক্ষক (পোর্টাল)"),
    noDetails: "—",
    empty: "এই সময়সীমায় কোনো অ্যাক্টিভিটি পাওয়া যায়নি",
    loadError: "লগ লোড করা যায়নি",
    totalLabel: (n: string) => `মোট ${n} টি লগ`,
    pageLabel: (page: string, totalPages: string) => `পৃষ্ঠা ${page} / ${totalPages}`,
    prevPage: "পূর্ববর্তী",
    nextPage: "পরবর্তী",
    retentionNote: (days: string) => `${days} দিনের পুরনো লগ স্বয়ংক্রিয়ভাবে মুছে যায়`,
    showMore: (n: string) => `আরও ${n} টি দেখুন`,
    showLess: "কম দেখুন",
    dayOption: (n: string) => `${n} দিন`,
    entities: ENTITY_NOUNS.bn,
    verbs: {
      CREATE: (n) => `${n} যোগ করা হয়েছে`,
      UPDATE: (n) => `${n} আপডেট করা হয়েছে`,
      DELETE: (n) => `${n} মুছে ফেলা হয়েছে`,
    } as Verbs,
    special: specialFor("bn"),
    detailLabels: DETAIL_LABELS.bn,
    detailValues: DETAIL_VALUES.bn,
    detailKeyValues: DETAIL_KEY_VALUES.bn,
    detailWords: DETAIL_TEXT.bn,
    detailCodes: DETAIL_CODES_BN,
    menuNames: MENU_NAMES_BN,
  },
  en: {
    title: "Activity Log",
    accountsTitle: "Accounts Activity Log",
    subtitle: "Detailed history of admin actions, changes and users",
    moduleLabel: "Module",
    allModules: "All modules",
    actionLabel: "Action type",
    allActions: "All actions",
    searchLabel: "Search",
    searchPlaceholder: "Search by name, registration no. or details…",
    searchButton: "Search",
    retry: "Try again",
    refresh: "Refresh",
    actionCreate: "Create / add",
    actionUpdate: "Update",
    actionDelete: "Delete",
    formerUser: "Former user",
    quickRangeLabel: "Time range",
    groupSpecial: "Special lists",
    groupModules: "By module",
    customRangeOption: "Custom dates",
    resetTitle: "Clear every filter",
    categorySecurity: "Login & security",
    categoryWebsite: "Website",
    applyLabel: "Apply",
    clearLabel: "Reset",
    cancelLabel: "Cancel",
    rangePlaceholder: "Pick dates",
    presetToday: "Today",
    presetYesterday: "Yesterday",
    presetLast7: "Last 7 days",
    presetLast30: "Last 30 days",
    presetThisMonth: "This month",
    presetLastMonth: "Last month",
    prevMonth: "Previous month",
    nextMonth: "Next month",
    pickStartHint: "Click a start and an end date",
    daysSelected: (n) => (n === "1" ? "1 day" : `${n} days`),
    colUser: "User",
    colAction: "Action",
    colEntity: "Entity",
    colDetails: "Details",
    colTime: "Time",
    systemUser: "System",
    superAdminUser: "Support team",
    guardianUser: "Guardian (portal)",
    donorUser: "Donor member (portal)",
    teacherUser: (name: string) => (name ? `Teacher: ${name}` : "Teacher (portal)"),
    noDetails: "—",
    empty: "No activity found in this range",
    loadError: "Failed to load logs",
    totalLabel: (n) => `${n} logs total`,
    pageLabel: (page, totalPages) => `Page ${page} / ${totalPages}`,
    prevPage: "Previous",
    nextPage: "Next",
    retentionNote: (days) => `Logs older than ${days} days are deleted automatically`,
    showMore: (n) => `Show ${n} more`,
    showLess: "Show less",
    dayOption: (n) => `${n} days`,
    entities: ENTITY_NOUNS.en,
    verbs: {
      CREATE: (n) => `${n} created`,
      UPDATE: (n) => `${n} updated`,
      DELETE: (n) => `${n} deleted`,
    },
    special: specialFor("en"),
    detailLabels: DETAIL_LABELS.en,
    detailValues: DETAIL_VALUES.en as Record<string, string>,
    detailKeyValues: DETAIL_KEY_VALUES.en,
    detailWords: DETAIL_TEXT.en,
    detailCodes: {},
    menuNames: {},
  },
});

export type ActivityLogText = (typeof activityText)["bn"];

function humanize(value: string): string {
  return value
    .split("/")
    .join(" ")
    .split(/[-_.]/)
    .join(" ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Every subscription change is logged under one action (…_PURCHASED), so a
 * payment correction would read as a purchase. The details tell them apart;
 * returns the specific action, or the row's own.
 */
export function resolveActivityAction(entity: string, action: string, details: string | null): string {
  if (entity !== "subscriptions" || !details) return action;
  if (details === OLD_DOMAIN_NOTE) return "DOMAIN_CONNECTION_DELETED";
  let data: Record<string, unknown> | null;
  try {
    data = JSON.parse(details);
  } catch {
    return action;
  }
  if (!data || typeof data !== "object") return action;
  if (data.disconnected) return "DOMAIN_CONNECTION_DELETED";
  if (data.editedPaymentId) return "SUBSCRIPTION_PAYMENT_UPDATED";
  if (data.installment) return "SUBSCRIPTION_PAYMENT_CREATED";
  if (data.cycle === "RENEWAL") return "SUBSCRIPTION_RENEWAL_CREATED";
  return action;
}

/** Turns a raw {entity, action} activity-log row into a readable sentence in
 * the current UI language. Pass `t` (from useText) inside components. */
export function translateActivityAction(entity: string, action: string, t: ActivityLogText = getText(activityText)): string {
  const normEntity = (entity || "").toLowerCase();
  const normAction = (action || "").toUpperCase();

  const special = t.special[`${normEntity}|${normAction}`];
  if (special) return special;

  const baseEntity = normEntity.split("/")[0];
  const noun = t.entities[baseEntity] ?? humanize(normEntity);
  const verb = t.verbs[normAction] ?? t.verbs.UPDATE;
  return verb(noun);
}

/** Human-readable label for the raw entity string (used for the "Entity" column). */
export function translateEntityName(entity: string, t: ActivityLogText = getText(activityText)): string {
  const normEntity = (entity || "").toLowerCase();
  const baseEntity = normEntity.split("/")[0];
  return t.entities[baseEntity] ?? humanize(normEntity);
}

/** Every line of a row's details in the reader's language (plain text keeps its indentation). */
export function activityDetailLines(text: string, lang: Lang, t: ActivityLogText = getText(activityText)): { json: boolean; lines: string[] } {
  const json = formatJsonDetails(text, lang, t);
  if (json) return { json: true, lines: json };
  const lines = text.split("\n").filter((line) => line.trim());
  return { json: false, lines: lang === "bn" ? lines.map((line) => banglaDetailLine(line, t.detailCodes, t.menuNames)) : lines };
}

/** Returns readable lines for a JSON-object `details` string, or null when
 * the text isn't JSON (plain-text details are rendered as they are). */
export function formatJsonDetails(text: string, lang: Lang, t: ActivityLogText = getText(activityText)): string[] | null {
  const trimmed = text.trim();
  if (trimmed === OLD_DOMAIN_NOTE) return [];
  if (!trimmed.startsWith("{")) return null;
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;

  const words = t.detailWords;
  const labelOf = (key: string) => t.detailLabels[key] ?? humanize(key);

  const valueOf = (key: string, value: unknown): string => {
    if (value === null || value === undefined || value === "") return "";
    if (key === "is_active") return Number(value) ? words.active : words.inactive;
    if (typeof value === "boolean") return value ? words.yes : words.no;
    if (MONEY_DETAIL_KEYS.has(key) && typeof value === "number") return formatCurrency(value, lang);
    if (typeof value === "number") return /_id$|Id$/.test(key) ? localizeDigits(value, lang) : formatNumber(value, lang);
    if (Array.isArray(value)) return value.map((v) => valueOf(key, v)).filter(Boolean).join(", ");
    if (typeof value === "object") {
      // { from, to } = a changed field -> "old → new" (struck-through/green in the table).
      const change = value as { from?: unknown; to?: unknown };
      if ("to" in change) return `${valueOf(key, change.from) || "—"} → ${valueOf(key, change.to) || "—"}`;
      return Object.entries(value as Record<string, unknown>)
        .map(([k, v]) => valueOf(k, v))
        .filter(Boolean)
        .join(" – ");
    }
    const str = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str))
      return formatDate(str, lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return t.detailKeyValues[key]?.[str.toLowerCase()] ?? t.detailValues[str.toLowerCase()] ?? str;
  };

  const record = data as Record<string, unknown>;
  const lines: string[] = [];
  const changed: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (HIDDEN_DETAIL_KEYS.has(key)) continue;
    // A factory reset clears every section - the "Full" mode line says it all.
    if (key === "sections" && record.mode === "full") continue;
    // "<field>_changed": true flags collapse into one "Changed: name, email" line.
    const flag = key.match(/^(.+)_changed$/);
    if (flag) {
      if (value) changed.push(labelOf(flag[1]));
      continue;
    }
    const shown = valueOf(key, value);
    if (shown) lines.push(`${labelOf(key)}: ${shown}`);
  }
  if (changed.length) lines.push(`${words.changed}: ${changed.join(", ")}`);
  return lines;
}
