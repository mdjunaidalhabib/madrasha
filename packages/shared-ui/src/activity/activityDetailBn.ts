import districtData from "../data/bdGeo/districts.json";
import { formatDate, localizeDigits } from "../i18n/format";
import { WEBSITE_THEMES } from "../website/themes";

// Plain-text log details are written once, in Bangla, by the backend, but carry
// raw codes (STUDENT, ID_CARD, "16px", "Dhaka, BD") and English digits. They are
// put into Bangla on display, so rows logged earlier read the same way.

/** Whole values that are a stored code. Upper-case only: names never match. */
export const DETAIL_CODES_BN: Record<string, string> = {
  STUDENT: "{{student}}", TEACHER: "{{teacher}}", STAFF: "স্টাফ",
  ID_CARD: "পরিচয়পত্র", ADMIT_CARD: "প্রবেশপত্র", CERTIFICATE: "সনদ", CLEARANCE_CERTIFICATE: "ছাড়পত্র",
  TESTIMONIAL: "প্রশংসাপত্র", MARKSHEET: "নম্বরপত্র", FEE_RECEIPT: "ফি রসিদ", SALARY_SLIP: "বেতন রসিদ", BOOK_LABEL: "বইয়ের লেবেল",
};

const DISTRICTS = new Map(districtData.districts.map((d) => [d.name.toLowerCase(), d.bn_name]));
// Spellings the IP lookup uses that differ from the district list.
const CITIES: Record<string, string> = { chittagong: "চট্টগ্রাম", chattogram: "চট্টগ্রাম", kishorganj: "কিশোরগঞ্জ", kishoreganj: "কিশোরগঞ্জ", savar: "সাভার", paltan: "পল্টন", kendua: "কেন্দুয়া", faridganj: "ফরিদগঞ্জ", khagrachhari: "খাগড়াছড়ি" };
const PLATFORMS: Record<string, string> = { website: "ওয়েবসাইট", facebook: "ফেসবুক", facebook_page: "ফেসবুক পেজ", facebook_group: "ফেসবুক গ্রুপ", youtube: "ইউটিউব", whatsapp: "হোয়াটসঅ্যাপ", instagram: "ইনস্টাগ্রাম", telegram: "টেলিগ্রাম", linkedin: "লিংকডইন", tiktok: "টিকটক", twitter: "টুইটার", x: "এক্স" };

/** Sidebar names by "<module>" / "<module>/<child>", for the menu-name log rows (admin sidebar.text.ts). */
export const MENU_NAMES_BN: Record<string, string> = {
  dashboard: "ড্যাশবোর্ড",
  ihtemam: "{{admin}}",
  reports: "রিপোর্ট সমূহ",
  report: "রিপোর্ট সমূহ",
  talimat: "{{academic}}",
  accounts: "হিসাব বিভাগ",
  fee: "ফি ব্যবস্থাপনা",
  attendance: "উপস্থিতি",
  students: "{{student}}",
  teacher_staff: "{{teacher}} ও স্টাফ",
  communication: "SMS/ইমেইল",
  library: "লাইব্রেরি",
  online_class: "অনলাইন ক্লাস",
  donor_member: "দাতা সদস্য",
  settings: "সেটিং",
  website: "ওয়েবসাইট সেটিংস",
  website_settings: "ওয়েবসাইট সেটিংস",
  activity: "অ্যাক্টিভিটি লগ",
  "ihtemam/pending": "পেন্ডিং ভর্তি অনুমোদন",
  "ihtemam/rejected": "বাতিল হওয়া আবেদন",
  "ihtemam/fee_management": "ফি সেটাপ",
  "ihtemam/fee_categories": "ফি ধরণ সেটিংস",
  "ihtemam/activity": "অ্যাক্টিভিটি লগ",
  "teacher_staff/teacher_admission": "নতুন {{teacher}}",
  "teacher_staff/all_teacher": "{{teacher}}সমূহ",
  "teacher_staff/staff_admission": "নতুন স্টাফ",
  "teacher_staff/all_staff": "স্টাফসমূহ",
  "teacher_staff/portal_settings": "{{teacher}} পোর্টাল সেটিংস",
  "reports/academic_report": "একাডেমিক রিপোর্ট",
  "reports/acadamic_report": "একাডেমিক রিপোর্ট",
  "reports/student_report": "{{student}} রিপোর্ট",
  "reports/teacher_report": "{{teacher}} রিপোর্ট",
  "reports/exam_report": "পরীক্ষা রিপোর্ট",
  "reports/documents": "ডকুমেন্ট সমূহ",
  "talimat/teacher_assignment": "{{subject}} বন্টন",
  "talimat/question-papers": "প্রশ্নপত্র তৈরি",
  "talimat/question-paper-submissions": "প্রশ্নপত্র জমা",
  "talimat/results": "রেজাল্ট",
  "talimat/routine": "ক্লাস/পরীক্ষার রুটিন",
  "talimat/exam_rooms": "পরীক্ষার রুম/হল",
  "talimat/exam_seat_plan": "সিট প্ল্যান",
  "talimat/promotion": "{{student}} প্রমোশন",
  "talimat/settings": "সেটিং",
  "accounts/dashboard": "হিসাব ড্যাশবোর্ড",
  "accounts/income": "আয়/রশিদ জমা",
  "accounts/expense": "ব্যয়/ভাউচার তৈরী",
  "accounts/report": "আয় ব্যয় রিপোর্ট",
  "accounts/payroll": "{{teacher}} বেতন (পেরোল)",
  "accounts/transactions": "সকল লেনদেন",
  "accounts/funds": "ফান্ড ও খাত সেটিংস",
  "accounts/activity": "হিসাবের অ্যাক্টিভিটি লগ",
  "students/new_admission": "নতুন ভর্তি",
  "students/list": "{{student}} সমূহ",
  "students/photos": "ছবি আপলোড",
  "students/names": "নাম (৩ ভাষা)",
  "students/sessions": "{{session}}",
  "students/statement": "স্টেটমেন্ট",
  "fee/fee_collection": "ফি গ্রহণ",
  "fee/pending_fee": "ভর্তি ফি পেন্ডিং",
  "fee/overdue_fee": "বকেয়া ফী",
  "attendance/attendance_report": "উপস্থিতি রিপোর্ট",
  "attendance/attendance_mark": "ম্যানুয়াল উপস্থিতি",
  "attendance/attendance_devices": "উপস্থিতি ডিভাইস",
  "attendance/attendance_qr_station": "QR উপস্থিতি",
  "attendance/attendance_device_mapping": "K40 ইউজার ম্যাপিং",
  "attendance/attendance_device_today": "ডিভাইস উপস্থিতি",
  "attendance/attendance_device_cards": "কার্ড এনরোলমেন্ট",
  "attendance/attendance_device_settings": "ডিভাইস সেটিংস",
  "attendance/attendance_dashboard": "উপস্থিতি রিপোর্ট",
  "attendance/attendance_sessions": "সেশন উপস্থিতি",
  "attendance/attendance_leaves": "ছুটির আবেদন",
  "attendance/attendance_payroll": "উপস্থিতি ও বেতন",
  "attendance/attendance_policy": "উপস্থিতি সেটিংস",
  "communication/single_send": "একক পাঠান",
  "communication/bulk_send": "বাল্ক পাঠান",
  "communication/history": "পাঠানোর ইতিহাস",
  "communication/auto_settings": "অটো নোটিফিকেশন",
  "communication/billing": "SMS/ইমেইল বিলিং",
  "library/catalog": "বই তালিকা",
  "library/circulation": "ইস্যু ও ফেরত",
  "library/overdue": "মেয়াদোত্তীর্ণ ও জরিমানা",
  "library/settings": "লাইব্রেরি সেটিংস",
  "online_class/list": "ক্লাস তালিকা",
  "online_class/create": "নতুন ক্লাস",
  "online_class/recordings": "রেকর্ডিং ও উপকরণ",
  "online_class/report": "রিপোর্ট",
  "donor_member/list": "সদস্য তালিকা",
  "donor_member/collect": "চাঁদা গ্রহণ",
  "donor_member/dues_report": "বকেয়া রিপোর্ট",
  "donor_member/collection_report": "আদায় রিপোর্ট",
  "donor_member/types": "সদস্যের ধরণ",
  "donor_member/collectors": "আদায়কারী",
  "donor_member/areas": "এলাকা",
  "donor_member/receipt_books": "রসিদ বই",
  "donor_member/reminders": "রিমাইন্ডার SMS",
  "donor_member/my": "আমার আদায়",
  "donor_member/collectors_report": "আদায়কারী রিপোর্ট",
  "donor_member/receipt_audit": "রসিদ অডিট",
  "donor_member/claims": "অনলাইন আবেদন",
  "donor_member/portal": "সদস্য পোর্টাল",
  "donor_member/import": "পুরনো দাতা আমদানি",
  "donor_member/hub_collection": "চাঁদা আদায়",
  "donor_member/hub_field": "আদায়কারী ও রসিদ বই",
  "donor_member/hub_reports": "রিপোর্ট",
  "donor_member/hub_settings": "সেটিংস",
  "settings/profile": "সাধারণ সেটিংস",
  "settings/website": "ওয়েবসাইট সেটিংস",
};

let regions: Intl.DisplayNames | undefined;
function placeBn(value: string): string {
  const [place, ...rest] = value.split(" · ");
  const match = place.trim().match(/^(?:(.+), )?([A-Z]{2})$/);
  if (!match) return value;
  regions ??= new Intl.DisplayNames(["bn"], { type: "region" });
  const key = (match[1] ?? "").replace(/ (District|Upazila)$/, "").toLowerCase();
  const city = match[1] && (CITIES[key] ?? DISTRICTS.get(key) ?? match[1]);
  return [[city, regions.of(match[2])].filter(Boolean).join(", "), ...rest].join(" · ");
}

function socialBn(value: string): string {
  try {
    const links = JSON.parse(value) as { url?: string; label?: string; platform?: string }[];
    return links.map((l) => `${l.label || PLATFORMS[l.platform ?? ""] || l.platform || "লিংক"} (${l.url ?? ""})`).join(", ") || "—";
  } catch {
    return value;
  }
}

/** Digits, units and dates of one word; links, codes, colours, IPs and phone numbers stay as they are. */
function wordBn(word: string): string {
  const unit = word.match(/^(-?[\d.]+)(px|mm)$/);
  if (unit) return `${localizeDigits(unit[1], "bn")} ${unit[2] === "px" ? "পিক্সেল" : "মিমি"}`;
  if (!/\d/.test(word) || /[A-Za-z@]/.test(word) || /^#\d{3,8}$/.test(word) || /\d+(\.\d+){3}/.test(word)) return word;
  if (/\d{7,}/.test(word) || /^\+?(88)?01[\d-]{9,}/.test(word)) return word;
  return localizeDigits(
    word.replace(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/, (day) =>
      formatDate(day, "bn", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) || day),
    "bn",
  );
}

const textBn = (value: string) =>
  value.split(/(\s+)/).map(wordBn).join("")
    .replace(/\bQR\b(?= |$)/g, "কিউআর").replace(/\bPDF\b/g, "পিডিএফ").replace(/\bNID\b/g, "এনআইডি");

function valueBn(label: string, raw: string, codes: Record<string, string>): string {
  const value = raw.trim();
  if (codes[value]) return codes[value];
  if (label === "অবস্থান") return placeBn(value);
  if (label === "ডিভাইস") return value.replace(/^iPhone\b/, "আইফোন").replace(/^iPad\b/, "আইপ্যাড");
  if (label === "থিম") return WEBSITE_THEMES.find((theme) => theme.key === value)?.bn ?? value;
  if (label === "ডিফল্ট ভাষা" && value === "English") return "ইংরেজি";
  if (label === "সোশ্যাল লিংক" && value.startsWith("[")) return socialBn(value);
  if (label.startsWith("মার্কশিট —")) return value.replace(/\bwatermark\b/g, "ওয়াটারমার্ক").replace(/\bgrade_scale\b/g, "গ্রেড তালিকা");
  if (label.endsWith("আইডি") && value === "all") return "সব";
  if (label.endsWith("ছবি")) {
    if (value.startsWith("/images/website-demo")) return "ডেমো ছবি";
    if (/^https?:\/\/\S+\/madrasas\/\S+$/.test(value)) return "আপলোড করা ছবি";
  }
  return textBn(raw);
}

/** One plain-text detail line in Bangla; indentation, ": " and " → " stay in place. */
export function banglaDetailLine(line: string, codes: Record<string, string>, menus: Record<string, string>): string {
  const indent = line.match(/^\s*/)![0];
  const body = line.slice(indent.length);
  const arrow = body.indexOf(" → ");
  const colon = body.indexOf(": ");
  const hasLabel = colon > -1 && (arrow === -1 || colon < arrow);
  const label = hasLabel ? body.slice(0, colon) : "";
  const values = (hasLabel ? body.slice(colon + 2) : body).split(" → ").map((part) => valueBn(label, part, codes)).join(" → ");
  if (!hasLabel) return indent + values;
  const menu = label.match(/^([\w-]+)(?:\/([\w-]+))? \((bn|en)\)$/);
  if (menu) {
    const [, module, child, lang] = menu;
    const name = child ? menus[`${module}/${child}`] ?? menus[child] ?? child : "";
    return `${indent}${[menus[module] ?? module, name].filter(Boolean).join(" › ")} (${lang === "bn" ? "বাংলা" : "ইংরেজি"}): ${values}`;
  }
  return `${indent}${textBn(label)}: ${values}`;
}
