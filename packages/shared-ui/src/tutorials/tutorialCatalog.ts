import { defineText } from "../i18n";

/**
 * টিউটোরিয়াল ভিডিওর "বিষয়" (মডিউল) ও "পেজ" ক্যাটালগ - সুপার অ্যাডমিন ভিডিও
 * যোগ করার সময় এখান থেকে মডিউল/পেজ বাছাই করেন, আর অ্যাডমিন প্যানেল বর্তমান
 * URL এই তালিকার সাথে মিলিয়ে ঠিক সেই পেজের "ভিডিও গাইড" বাটন দেখায়।
 *
 * নতুন অ্যাডমিন পেজ যোগ হলে এখানে একটা লাইন যোগ করুন (key কখনো বদলাবেন না -
 * ভিডিওগুলোর `page_keys` DB-তে এই key দিয়েই সেভ থাকে)।
 */

export const TUTORIAL_MODULE_KEYS = [
  "getting_started",
  "dashboard",
  "students",
  "ihtemam",
  "teacher_staff",
  "talimat",
  "fee",
  "accounts",
  "attendance",
  "communication",
  "library",
  "reports",
  "settings",
  "website",
] as const;

export type TutorialModuleKey = (typeof TUTORIAL_MODULE_KEYS)[number];

export type TutorialPage = {
  key: string;
  module: TutorialModuleKey;
  /** অ্যাডমিন রুট প্যাটার্ন - `:param` যেকোনো একটা সেগমেন্ট মেলায়। */
  paths: string[];
};

export const TUTORIAL_PAGES: TutorialPage[] = [
  { key: "dashboard.home", module: "dashboard", paths: ["/dashboard", "/"] },

  { key: "students.dashboard", module: "students", paths: ["/students/dashboard"] },
  { key: "students.list", module: "students", paths: ["/students"] },
  { key: "students.new", module: "students", paths: ["/students/new"] },
  { key: "students.profile", module: "students", paths: ["/students/:id", "/students/:id/:tab"] },
  { key: "students.edit", module: "students", paths: ["/students/:id/edit"] },
  { key: "students.photos", module: "students", paths: ["/students/photos"] },
  { key: "students.names", module: "students", paths: ["/students/names"] },

  { key: "ihtemam.pending", module: "ihtemam", paths: ["/ihtemam/pending", "/students/admissions/pending"] },
  { key: "ihtemam.rejected", module: "ihtemam", paths: ["/ihtemam/rejected", "/students/admissions/rejected"] },
  { key: "ihtemam.activity", module: "ihtemam", paths: ["/ihtemam/activity"] },

  { key: "teacher_staff.dashboard", module: "teacher_staff", paths: ["/teacher_staff/dashboard"] },
  { key: "teacher_staff.teacher_new", module: "teacher_staff", paths: ["/teacher_staff/teacher_admission"] },
  { key: "teacher_staff.teacher_list", module: "teacher_staff", paths: ["/teacher_staff/all_teacher"] },
  { key: "teacher_staff.teacher_profile", module: "teacher_staff", paths: ["/teacher_staff/teacher/:id"] },
  { key: "teacher_staff.staff_new", module: "teacher_staff", paths: ["/teacher_staff/staff_admission"] },
  { key: "teacher_staff.staff_list", module: "teacher_staff", paths: ["/teacher_staff/all_staff"] },
  { key: "teacher_staff.staff_profile", module: "teacher_staff", paths: ["/teacher_staff/staff/:id"] },
  { key: "teacher_staff.portal_settings", module: "teacher_staff", paths: ["/teacher_staff/portal_settings"] },

  { key: "talimat.dashboard", module: "talimat", paths: ["/talimat/dashboard"] },
  { key: "talimat.teacher_assignment", module: "talimat", paths: ["/talimat/teacher_assignment"] },
  { key: "talimat.results", module: "talimat", paths: ["/talimat/results"] },
  { key: "talimat.result_entry", module: "talimat", paths: ["/talimat/results/entry"] },
  { key: "talimat.question_papers", module: "talimat", paths: ["/talimat/question-papers"] },
  { key: "talimat.question_paper_submissions", module: "talimat", paths: ["/talimat/question-paper-submissions"] },
  { key: "talimat.routine", module: "talimat", paths: ["/routine"] },
  { key: "talimat.exam_rooms", module: "talimat", paths: ["/exam-operations/rooms"] },
  { key: "talimat.seat_plan", module: "talimat", paths: ["/exam-operations/seat-plan"] },
  { key: "talimat.promotion", module: "talimat", paths: ["/students/promotion"] },
  { key: "talimat.settings_class_book", module: "talimat", paths: ["/talimat/settings/class-book"] },
  { key: "talimat.settings_exam", module: "talimat", paths: ["/talimat/settings/exam"] },
  { key: "talimat.settings_grade", module: "talimat", paths: ["/talimat/settings/grade"] },
  { key: "talimat.settings_notices", module: "talimat", paths: ["/talimat/settings/notices"] },
  { key: "talimat.settings_sessions", module: "talimat", paths: ["/talimat/settings/sessions"] },
  { key: "talimat.settings_registration", module: "talimat", paths: ["/talimat/settings/registration"] },

  { key: "fee.dashboard", module: "fee", paths: ["/fee/dashboard"] },
  { key: "fee.setup", module: "fee", paths: ["/fee-management"] },
  { key: "fee.collection", module: "fee", paths: ["/fee-collection"] },
  { key: "fee.pending", module: "fee", paths: ["/fee/pending-fee"] },
  { key: "fee.overdue", module: "fee", paths: ["/fee/overdue-fee"] },
  { key: "fee.categories", module: "fee", paths: ["/ihtemam/fee-categories"] },

  { key: "accounts.dashboard", module: "accounts", paths: ["/accounts/dashboard"] },
  { key: "accounts.income", module: "accounts", paths: ["/accounts/income"] },
  { key: "accounts.expense", module: "accounts", paths: ["/accounts/expense"] },
  { key: "accounts.transactions", module: "accounts", paths: ["/accounts/transactions"] },
  { key: "accounts.report", module: "accounts", paths: ["/accounts/report"] },
  { key: "accounts.funds", module: "accounts", paths: ["/accounts/funds"] },
  { key: "accounts.payroll", module: "accounts", paths: ["/payroll"] },

  { key: "attendance.dashboard", module: "attendance", paths: ["/attendance/dashboard"] },
  { key: "attendance.mark", module: "attendance", paths: ["/attendance/mark"] },
  { key: "attendance.report", module: "attendance", paths: ["/attendance/report"] },
  { key: "attendance.sessions", module: "attendance", paths: ["/attendance/sessions"] },
  { key: "attendance.leaves", module: "attendance", paths: ["/attendance/leaves"] },
  { key: "attendance.devices", module: "attendance", paths: ["/attendance/devices"] },
  { key: "attendance.device_mapping", module: "attendance", paths: ["/attendance/device-mapping"] },
  { key: "attendance.device_today", module: "attendance", paths: ["/attendance/device-today"] },
  { key: "attendance.device_cards", module: "attendance", paths: ["/attendance/device-cards"] },
  { key: "attendance.device_settings", module: "attendance", paths: ["/attendance/device-settings"] },
  { key: "attendance.payroll", module: "attendance", paths: ["/attendance/payroll"] },
  { key: "attendance.policy", module: "attendance", paths: ["/attendance/policy"] },

  { key: "communication.dashboard", module: "communication", paths: ["/communication/dashboard"] },
  { key: "communication.single_send", module: "communication", paths: ["/communication/single-send"] },
  { key: "communication.bulk_send", module: "communication", paths: ["/communication/bulk-send"] },
  { key: "communication.history", module: "communication", paths: ["/communication/history"] },
  { key: "communication.auto_settings", module: "communication", paths: ["/communication/auto-settings"] },
  { key: "communication.billing", module: "communication", paths: ["/communication/billing"] },
  { key: "communication.teacher_messages", module: "communication", paths: ["/communication/teacher-messages"] },

  { key: "library.dashboard", module: "library", paths: ["/library/dashboard"] },
  { key: "library.catalog", module: "library", paths: ["/library/catalog"] },
  { key: "library.circulation", module: "library", paths: ["/library/circulation"] },
  { key: "library.overdue", module: "library", paths: ["/library/overdue"] },
  { key: "library.settings", module: "library", paths: ["/library/settings"] },

  { key: "reports.academic", module: "reports", paths: ["/reports/academic-report"] },
  { key: "reports.student", module: "reports", paths: ["/reports/student_report"] },
  { key: "reports.exam", module: "reports", paths: ["/reports/exam_report"] },
  { key: "reports.teacher", module: "reports", paths: ["/reports/teacher_report"] },
  { key: "reports.documents", module: "reports", paths: ["/reports/documents"] },

  { key: "settings.profile", module: "settings", paths: ["/settings/profile", "/settings"] },
  { key: "settings.branding", module: "settings", paths: ["/settings/branding"] },
  { key: "settings.report_design", module: "settings", paths: ["/settings/report-design"] },
  { key: "settings.display", module: "settings", paths: ["/settings/display"] },
  { key: "settings.menu_names", module: "settings", paths: ["/settings/menu-names"] },
  { key: "settings.payment_methods", module: "settings", paths: ["/settings/payment-methods"] },
  { key: "settings.users", module: "settings", paths: ["/settings/users"] },
  { key: "settings.roles", module: "settings", paths: ["/settings/roles"] },
  { key: "settings.plan", module: "settings", paths: ["/settings/plan"] },
  { key: "settings.app_install", module: "settings", paths: ["/settings/app-install"] },
  { key: "settings.trash", module: "settings", paths: ["/settings/trash"] },

  { key: "website.builder", module: "website", paths: ["/settings/website"] },
];

const PAGE_BY_KEY = new Map(TUTORIAL_PAGES.map((page) => [page.key, page]));

export const getTutorialPage = (key: string) => PAGE_BY_KEY.get(key);

export const pagesOfModule = (module: string) => TUTORIAL_PAGES.filter((page) => page.module === module);

export const isTutorialModuleKey = (value: unknown): value is TutorialModuleKey =>
  typeof value === "string" && (TUTORIAL_MODULE_KEYS as readonly string[]).includes(value);

const splitPath = (path: string) => path.split(/[?#]/)[0].split("/").filter(Boolean);

/** Number of literal segments matched, or -1 when the pattern doesn't match. */
function scorePattern(pattern: string, segments: string[]) {
  const parts = splitPath(pattern);
  if (parts.length !== segments.length) return -1;
  let literal = 0;
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].startsWith(":")) continue;
    if (parts[i] !== segments[i]) return -1;
    literal += 1;
  }
  return literal;
}

/**
 * বর্তমান অ্যাডমিন পাথ কোন ক্যাটালগ পেজ - সবচেয়ে বেশি স্থির সেগমেন্ট মেলা
 * প্যাটার্নটাই জেতে, তাই "/students/new" কখনো "/students/:id" হিসেবে ধরা পড়ে না।
 */
export function matchTutorialPage(pathname: string): TutorialPage | undefined {
  const segments = splitPath(pathname);
  let best: TutorialPage | undefined;
  let bestScore = -1;
  for (const page of TUTORIAL_PAGES) {
    for (const pattern of page.paths) {
      const score = scorePattern(pattern, segments);
      if (score > bestScore) {
        best = page;
        bestScore = score;
      }
    }
  }
  return best;
}

/** মডিউল ও পেজের নাম - প্রতিষ্ঠানের ধরন অনুযায়ী {{student}} ইত্যাদি বদলায়। */
export const tutorialCatalogText = defineText({
  bn: {
    modules: {
      getting_started: "শুরু করুন",
      dashboard: "ড্যাশবোর্ড",
      students: "{{student}}",
      ihtemam: "{{admin}}",
      teacher_staff: "{{teacher}} ও স্টাফ",
      talimat: "{{academic}}",
      fee: "ফি ব্যবস্থাপনা",
      accounts: "হিসাব বিভাগ",
      attendance: "উপস্থিতি",
      communication: "SMS/ইমেইল",
      library: "লাইব্রেরি",
      reports: "রিপোর্ট",
      settings: "সেটিংস",
      website: "ওয়েবসাইট",
    } as Record<TutorialModuleKey, string>,
    pages: {
      "dashboard.home": "মূল ড্যাশবোর্ড",
      "students.dashboard": "{{student}} ড্যাশবোর্ড",
      "students.list": "{{student}} তালিকা",
      "students.new": "নতুন ভর্তি",
      "students.profile": "{{student}} প্রোফাইল",
      "students.edit": "তথ্য এডিট",
      "students.photos": "ছবি আপলোড",
      "students.names": "নাম (৩ ভাষা)",
      "ihtemam.pending": "পেন্ডিং ভর্তি অনুমোদন",
      "ihtemam.rejected": "বাতিল হওয়া আবেদন",
      "ihtemam.activity": "অ্যাক্টিভিটি লগ",
      "teacher_staff.dashboard": "ড্যাশবোর্ড",
      "teacher_staff.teacher_new": "নতুন {{teacher}}",
      "teacher_staff.teacher_list": "{{teacher}} তালিকা",
      "teacher_staff.teacher_profile": "{{teacher}} প্রোফাইল",
      "teacher_staff.staff_new": "নতুন স্টাফ",
      "teacher_staff.staff_list": "স্টাফ তালিকা",
      "teacher_staff.staff_profile": "স্টাফ প্রোফাইল",
      "teacher_staff.portal_settings": "{{teacher}} পোর্টাল সেটিংস",
      "talimat.dashboard": "ড্যাশবোর্ড",
      "talimat.teacher_assignment": "{{subject}} বন্টন",
      "talimat.results": "রেজাল্ট",
      "talimat.result_entry": "নম্বর এন্ট্রি",
      "talimat.question_papers": "প্রশ্নপত্র তৈরি",
      "talimat.question_paper_submissions": "প্রশ্নপত্র জমা",
      "talimat.routine": "ক্লাস/পরীক্ষার রুটিন",
      "talimat.exam_rooms": "পরীক্ষার রুম/হল",
      "talimat.seat_plan": "সিট প্ল্যান",
      "talimat.promotion": "{{student}} প্রমোশন",
      "talimat.settings_class_book": "শ্রেণি ও {{subject}} সেটিং",
      "talimat.settings_exam": "পরীক্ষা সেটিং",
      "talimat.settings_grade": "গ্রেড সেটিং",
      "talimat.settings_notices": "নোটিশ বোর্ড",
      "talimat.settings_sessions": "সেশন",
      "talimat.settings_registration": "রেজিস্ট্রেশন নম্বর",
      "fee.dashboard": "ফি ড্যাশবোর্ড",
      "fee.setup": "ফি সেটাপ",
      "fee.collection": "ফি গ্রহণ",
      "fee.pending": "বকেয়া ফি",
      "fee.overdue": "মেয়াদোত্তীর্ণ ফি",
      "fee.categories": "ফি ধরণ সেটিংস",
      "accounts.dashboard": "হিসাব ড্যাশবোর্ড",
      "accounts.income": "আয়/রশিদ জমা",
      "accounts.expense": "ব্যয়/ভাউচার",
      "accounts.transactions": "লেনদেন তালিকা",
      "accounts.report": "আয় ব্যয় রিপোর্ট",
      "accounts.funds": "ফান্ড ও খাত সেটিংস",
      "accounts.payroll": "বেতন (পে-রোল)",
      "attendance.dashboard": "উপস্থিতি ড্যাশবোর্ড",
      "attendance.mark": "উপস্থিতি নিন",
      "attendance.report": "উপস্থিতি রিপোর্ট",
      "attendance.sessions": "সেশন উপস্থিতি",
      "attendance.leaves": "ছুটির আবেদন",
      "attendance.devices": "উপস্থিতি ডিভাইস",
      "attendance.device_mapping": "ডিভাইস ইউজার ম্যাপিং",
      "attendance.device_today": "আজকের উপস্থিতি (ডিভাইস)",
      "attendance.device_cards": "ডিভাইস কার্ড",
      "attendance.device_settings": "ডিভাইস সেটিংস",
      "attendance.payroll": "উপস্থিতি ভিত্তিক বেতন",
      "attendance.policy": "উপস্থিতি নীতিমালা",
      "communication.dashboard": "ড্যাশবোর্ড",
      "communication.single_send": "একক মেসেজ",
      "communication.bulk_send": "বাল্ক মেসেজ",
      "communication.history": "মেসেজ ইতিহাস",
      "communication.auto_settings": "অটো মেসেজ সেটিংস",
      "communication.billing": "ব্যালেন্স ও রিচার্জ",
      "communication.teacher_messages": "{{teacher}}ের বার্তা",
      "library.dashboard": "লাইব্রেরি ড্যাশবোর্ড",
      "library.catalog": "বইয়ের তালিকা",
      "library.circulation": "বই ইস্যু/ফেরত",
      "library.overdue": "মেয়াদোত্তীর্ণ ও জরিমানা",
      "library.settings": "লাইব্রেরি সেটিংস",
      "reports.academic": "একাডেমিক রিপোর্ট",
      "reports.student": "{{student}} রিপোর্ট",
      "reports.exam": "পরীক্ষা রিপোর্ট",
      "reports.teacher": "{{teacher}} রিপোর্ট",
      "reports.documents": "ডকুমেন্ট সমূহ",
      "settings.profile": "প্রোফাইল",
      "settings.branding": "ব্র্যান্ডিং",
      "settings.report_design": "রিপোর্ট ডিজাইন",
      "settings.display": "প্রদর্শন ও ভাষা",
      "settings.menu_names": "মেনুর নাম",
      "settings.payment_methods": "পেমেন্ট মেথড",
      "settings.users": "ইউজার ব্যবস্থাপনা",
      "settings.roles": "রোল ও পারমিশন",
      "settings.plan": "প্ল্যান ও সাবস্ক্রিপশন",
      "settings.app_install": "অ্যাপ ইনস্টল",
      "settings.trash": "ট্র্যাশ",
      "website.builder": "ওয়েবসাইট সেটিংস",
    } as Record<string, string>,
  },
  en: {
    modules: {
      getting_started: "Getting started",
      dashboard: "Dashboard",
      students: "{{student}}",
      ihtemam: "{{admin}}",
      teacher_staff: "{{teacher}} & Staff",
      talimat: "{{academic}}",
      fee: "Fee Management",
      accounts: "Accounts",
      attendance: "Attendance",
      communication: "SMS/Email",
      library: "Library",
      reports: "Reports",
      settings: "Settings",
      website: "Website",
    } as Record<TutorialModuleKey, string>,
    pages: {
      "dashboard.home": "Main dashboard",
      "students.dashboard": "{{student}} dashboard",
      "students.list": "{{student}} list",
      "students.new": "New admission",
      "students.profile": "{{student}} profile",
      "students.edit": "Edit details",
      "students.photos": "Photo upload",
      "students.names": "Names (3 languages)",
      "ihtemam.pending": "Pending admissions",
      "ihtemam.rejected": "Rejected applications",
      "ihtemam.activity": "Activity log",
      "teacher_staff.dashboard": "Dashboard",
      "teacher_staff.teacher_new": "New {{teacher}}",
      "teacher_staff.teacher_list": "{{teacher}} list",
      "teacher_staff.teacher_profile": "{{teacher}} profile",
      "teacher_staff.staff_new": "New staff",
      "teacher_staff.staff_list": "Staff list",
      "teacher_staff.staff_profile": "Staff profile",
      "teacher_staff.portal_settings": "{{teacher}} portal settings",
      "talimat.dashboard": "Dashboard",
      "talimat.teacher_assignment": "{{subject}} assignment",
      "talimat.results": "Results",
      "talimat.result_entry": "Marks entry",
      "talimat.question_papers": "Question papers",
      "talimat.question_paper_submissions": "Question paper submissions",
      "talimat.routine": "Class/exam routine",
      "talimat.exam_rooms": "Exam rooms/halls",
      "talimat.seat_plan": "Seat plan",
      "talimat.promotion": "{{student}} promotion",
      "talimat.settings_class_book": "Class & {{subject}} settings",
      "talimat.settings_exam": "Exam settings",
      "talimat.settings_grade": "Grade settings",
      "talimat.settings_notices": "Notice board",
      "talimat.settings_sessions": "Sessions",
      "talimat.settings_registration": "Registration numbers",
      "fee.dashboard": "Fee dashboard",
      "fee.setup": "Fee setup",
      "fee.collection": "Fee collection",
      "fee.pending": "Pending fees",
      "fee.overdue": "Overdue fees",
      "fee.categories": "Fee type settings",
      "accounts.dashboard": "Accounts dashboard",
      "accounts.income": "Income/receipts",
      "accounts.expense": "Expense/vouchers",
      "accounts.transactions": "Transactions",
      "accounts.report": "Income & expense report",
      "accounts.funds": "Funds & categories",
      "accounts.payroll": "Payroll",
      "attendance.dashboard": "Attendance dashboard",
      "attendance.mark": "Take attendance",
      "attendance.report": "Attendance report",
      "attendance.sessions": "Session attendance",
      "attendance.leaves": "Leave requests",
      "attendance.devices": "Attendance devices",
      "attendance.device_mapping": "Device user mapping",
      "attendance.device_today": "Today (device)",
      "attendance.device_cards": "Device cards",
      "attendance.device_settings": "Device settings",
      "attendance.payroll": "Attendance-based payroll",
      "attendance.policy": "Attendance policy",
      "communication.dashboard": "Dashboard",
      "communication.single_send": "Single message",
      "communication.bulk_send": "Bulk message",
      "communication.history": "Message history",
      "communication.auto_settings": "Auto message settings",
      "communication.billing": "Balance & recharge",
      "communication.teacher_messages": "{{teacher}} messages",
      "library.dashboard": "Library dashboard",
      "library.catalog": "Book catalog",
      "library.circulation": "Issue/return",
      "library.overdue": "Overdue & fines",
      "library.settings": "Library settings",
      "reports.academic": "Academic report",
      "reports.student": "{{student}} report",
      "reports.exam": "Exam report",
      "reports.teacher": "{{teacher}} report",
      "reports.documents": "Documents",
      "settings.profile": "Profile",
      "settings.branding": "Branding",
      "settings.report_design": "Report design",
      "settings.display": "Display & language",
      "settings.menu_names": "Menu names",
      "settings.payment_methods": "Payment methods",
      "settings.users": "User management",
      "settings.roles": "Roles & permissions",
      "settings.plan": "Plan & subscription",
      "settings.app_install": "App install",
      "settings.trash": "Trash",
      "website.builder": "Website settings",
    } as Record<string, string>,
  },
});

/** YouTube ভিডিওর থাম্বনেইল (API key লাগে না)। */
export const youtubeThumbnail = (youtubeId: string, quality: "mq" | "hq" | "maxres" = "hq") =>
  `https://i.ytimg.com/vi/${youtubeId}/${quality === "maxres" ? "maxresdefault" : `${quality}default`}.jpg`;

export const youtubeWatchUrl = (youtubeId: string) => `https://www.youtube.com/watch?v=${youtubeId}`;

/** গোপনীয়তা-বান্ধব এমবেড (youtube-nocookie), সম্পর্কিত ভিডিও শুধু একই চ্যানেলের। */
export const youtubeEmbedUrl = (youtubeId: string, autoplay = true) =>
  `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&modestbranding=1&playsinline=1${autoplay ? "&autoplay=1" : ""}`;

/** 272 -> "4:32", 3725 -> "1:02:05" */
export function formatTutorialDuration(totalSeconds: number | null | undefined) {
  if (!totalSeconds || totalSeconds <= 0) return "";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "4:32" / "1:02:05" / "272" -> seconds; খালি/ভুল হলে null। */
export function parseTutorialDuration(input: string): number | null {
  const value = input.trim();
  if (!value) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(value)) return null;
  const seconds = value.split(":").map(Number).reduce((total, part) => total * 60 + part, 0);
  return seconds > 0 ? seconds : null;
}
