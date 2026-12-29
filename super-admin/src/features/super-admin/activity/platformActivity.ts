import { resolveText } from "@madrasha/shared-ui/src/i18n/text";
import {
  activityText,
  activityDetailLines,
  resolveActivityAction,
  translateActivityAction,
} from "@madrasha/shared-ui/src/activity/activity.text";

export type PlatformKind = "create" | "update" | "delete" | "restrict" | "login";
export type PlatformActivity = {
  id: number; madrasa_name: string | null; user_name: string | null; madrasa_id?: number | null;
  action: string | null; entity: string | null; entity_id: number | null;
  details: string | null; created_at: string;
  kind?: PlatformKind; module?: string;
};

const nouns: Record<string, string> = {
  super: "প্ল্যাটফর্ম", madrasa: "প্রতিষ্ঠান", madrasas: "প্রতিষ্ঠান", plans: "প্ল্যান", plan: "প্ল্যান",
  user: "ইউজার", users: "ইউজার", admins: "সুপার অ্যাডমিন অ্যাকাউন্ট", roles: "রোল",
  "role-permissions": "রোল ও পারমিশন", divisions: "বিভাগ", classes: "শ্রেণি", books: "বই",
  modules: "মডিউল", "default-fee-structures": "ফি টেমপ্লেট", "important-links": "গুরুত্বপূর্ণ লিংক", "tutorial-videos": "টিউটোরিয়াল ভিডিও",
  "vendor-promo": "প্রচার সেটিংস", services: "সেবা", "document-templates": "ডকুমেন্ট টেমপ্লেট",
  documenttemplate: "ডকুমেন্ট টেমপ্লেট", "platform-settings": "প্ল্যাটফর্ম সেটিংস", storage: "স্টোরেজ",
  sms: "এসএমএস", email: "ইমেইল", logo: "লোগো", leads: "লিড", "message-billing": "বার্তা বিলিং",
  packages: "প্যাকেজ", pricing: "মূল্য নির্ধারণ", "purchase-requests": "ক্রয় অনুরোধ",
  subscriptions: "সাবস্ক্রিপশন", "domain-subscriptions": "ডোমেইন সাবস্ক্রিপশন", "domain-setup": "ডোমেইন সেটআপ", website: "ওয়েবসাইট",
  websites: "ওয়েবসাইট", "website-control": "ওয়েবসাইট নিয়ন্ত্রণ", auth: "অ্যাকাউন্ট", login: "লগইন",
  templates: "টেমপ্লেট", template: "টেমপ্লেট", config: "সেটিংস", settings: "সেটিংস",
  "default-template": "ডিফল্ট ওয়েবসাইট টেমপ্লেট", image: "ছবি", donations: "অনুদান",
  theme: "থিম", balance: "ব্যালেন্স", status: "অবস্থা",
  payments: "জমা", "plan-groups": "প্ল্যান গ্রুপ", "alert-settings": "লিড অ্যালার্ট সেটিংস", recipients: "অ্যালার্ট প্রাপক",
  "confirm-email": "নিশ্চিতকরণ ইমেইল", "meta-pixel": "মেটা পিক্সেল", activities: "যোগাযোগের নোট", admin: "অ্যাডমিন ডোমেইন",
};

/** Full sentence per request ("path|METHOD", or the path alone for any method). */
const titles: Record<string, string> = {
  "auth/login": "সুপার অ্যাডমিন প্যানেলে লগইন করেছেন",
  "madrasas|POST": "নতুন প্রতিষ্ঠান তৈরি করেছেন", "madrasas|PUT": "প্রতিষ্ঠানের তথ্য আপডেট করেছেন",
  "madrasas|DELETE": "প্রতিষ্ঠান ট্র্যাশে সরিয়েছেন", "madrasas/restore": "প্রতিষ্ঠান ট্র্যাশ থেকে ফিরিয়েছেন",
  "madrasas/permanent": "প্রতিষ্ঠান স্থায়ীভাবে মুছেছেন", "madrasas/activate": "প্রতিষ্ঠান সক্রিয় করেছেন",
  "madrasas/suspend": "প্রতিষ্ঠান স্থগিত করেছেন", "madrasas/clean": "প্রতিষ্ঠানের ডেটা ক্লিন করেছেন",
  "madrasas/student-limit-exemption": "শিক্ষার্থী সীমায় সাময়িক ছাড় পরিবর্তন করেছেন",
  "madrasas/assign-plan": "প্রতিষ্ঠানের প্ল্যান নির্ধারণ করেছেন", "madrasas/renew": "সাবস্ক্রিপশন নবায়ন করেছেন",
  "madrasas/users|POST": "প্রতিষ্ঠানে নতুন ইউজার যোগ করেছেন", "madrasas/users|DELETE": "প্রতিষ্ঠানের ইউজার মুছে ফেলেছেন",
  "madrasas/users/credentials": "ইউজারের লগইন তথ্য পরিবর্তন করেছেন", "madrasas/users/role-status": "ইউজারের রোল বা সক্রিয়তা পরিবর্তন করেছেন",
  "madrasas/role-permissions|POST": "প্রতিষ্ঠানে নতুন রোল তৈরি করেছেন", "madrasas/role-permissions|PUT": "রোলের পারমিশন আপডেট করেছেন",
  "madrasas/role-permissions|DELETE": "প্রতিষ্ঠানের রোল মুছে ফেলেছেন",
  "madrasas/subscriptions/payments|POST": "সাবস্ক্রিপশন ফির কিস্তি জমা নিয়েছেন", "madrasas/subscriptions/payments|PATCH": "সাবস্ক্রিপশন ফির জমার তথ্য সংশোধন করেছেন",
  "madrasas/subscriptions/cancel-refund": "সাবস্ক্রিপশন বাতিল করে টাকা ফেরত দিয়েছেন",
  "madrasas/domain-subscriptions|POST": "প্রতিষ্ঠানে ডোমেইন যোগ করেছেন", "madrasas/domain-subscriptions|PUT": "ডোমেইনের তথ্য আপডেট করেছেন",
  "madrasas/domain-subscriptions|DELETE": "ডোমেইনের সংযোগ বিচ্ছিন্ন করেছেন",
  "madrasas/domain-setup/website/verify": "ওয়েবসাইটের ডোমেইন যাচাই ও সংযুক্ত করেছেন", "madrasas/domain-setup/admin/verify": "অ্যাডমিন ডোমেইন যাচাই ও সংযুক্ত করেছেন",
  "madrasas/domain-setup/website|DELETE": "ওয়েবসাইটের ডোমেইন বিচ্ছিন্ন করেছেন", "madrasas/domain-setup/admin|DELETE": "অ্যাডমিন ডোমেইন বিচ্ছিন্ন করেছেন",
  "madrasas/domain-setup/website/redeploy": "ওয়েবসাইটের ডোমেইন আবার চালু করেছেন", "madrasas/domain-setup/admin/redeploy": "অ্যাডমিন ডোমেইন আবার চালু করেছেন",
  "website/madrasas/status": "ওয়েবসাইটের অবস্থা পরিবর্তন করেছেন", "website/madrasas/theme": "ওয়েবসাইটের থিম পরিবর্তন করেছেন",
  "website/madrasas/reset": "ওয়েবসাইট নতুন করে সাজিয়েছেন", "website/madrasas/donations": "অনুদান গ্রহণের অনুমতি পরিবর্তন করেছেন",
  "madrasas/sms/settings": "প্রতিষ্ঠানের অটো SMS সেটিংস পরিবর্তন করেছেন", "madrasas/sms/master": "প্রতিষ্ঠানের সব অটো SMS চালু/বন্ধ করেছেন",
  "madrasas/sms/history/resend": "প্রতিষ্ঠানের ব্যর্থ SMS আবার পাঠিয়েছেন", "madrasas/sms/resend-failed": "প্রতিষ্ঠানের সব ব্যর্থ SMS আবার পাঠিয়েছেন",
  "message-billing/pricing/sms/madrasas|PUT": "প্রতিষ্ঠানের SMS-এর আলাদা দর ঠিক করেছেন",
  "message-billing/pricing/sms/madrasas|DELETE": "প্রতিষ্ঠানের SMS-এর দর সাধারণ দরে ফিরিয়েছেন",
  "message-billing/madrasas/manual-credit": "এসএমএস/ইমেইল ব্যালেন্স সমন্বয় করেছেন",
  "message-billing/madrasas/freeze": "এসএমএস/ইমেইল ব্যালেন্স ফ্রিজ করেছেন", "message-billing/madrasas/unfreeze": "এসএমএস/ইমেইল ব্যালেন্সের ফ্রিজ খুলেছেন",
  "message-billing/purchase-requests/approve": "রিচার্জের অনুরোধ অনুমোদন করেছেন", "message-billing/purchase-requests/reject": "রিচার্জের অনুরোধ বাতিল করেছেন",
  "message-billing/purchase-requests|PATCH": "রিচার্জের অনুরোধ এডিট করেছেন", "message-billing/purchase-requests/reopen": "বাতিল রিচার্জের অনুরোধ আবার অপেক্ষমাণ করেছেন",
  "plans|DELETE": "প্ল্যান ট্র্যাশে সরিয়েছেন", "leads/activities": "লিডে যোগাযোগের নোট যোগ করেছেন", "leads/convert": "লিডকে প্রতিষ্ঠানে রূপান্তর করেছেন",
  "leads/confirm-email/resend": "লিডকে নিশ্চিতকরণ ইমেইল আবার পাঠিয়েছেন",
};

export const MODULE_LABELS: Record<string, string> = {
  institutions: "প্রতিষ্ঠান", subscriptions: "সাবস্ক্রিপশন", domains: "ডোমেইন", users: "ইউজার ও রোল", websites: "ওয়েবসাইট",
  messaging: "এসএমএস ও ইমেইল", plans: "প্ল্যান", leads: "লিড", catalogue: "শিক্ষা কাঠামো", settings: "প্ল্যাটফর্ম সেটিংস", admins: "সুপার অ্যাডমিন",
};
export const KIND_LABELS: Record<PlatformKind, string> = {
  create: "তৈরি / যোগ", update: "আপডেট", delete: "মুছে ফেলা / ফেরত", restrict: "স্থগিত / নিষ্ক্রিয়", login: "লগইন",
};
const operations: Record<string, string> = {
  activate: "সক্রিয় করেছেন", reactivate: "পুনরায় সক্রিয় করেছেন", deactivate: "নিষ্ক্রিয় করেছেন",
  suspend: "স্থগিত করেছেন", restore: "ট্র্যাশ থেকে ফিরিয়েছেন", permanent: "স্থায়ীভাবে মুছেছেন",
  clean: "ডেটা ক্লিন করেছেন", "assign-plan": "প্ল্যান নির্ধারণ করেছেন", renew: "মেয়াদ নবায়ন করেছেন",
  "cancel-refund": "বাতিল করে টাকা ফেরত দিয়েছেন", credentials: "লগইন তথ্য পরিবর্তন করেছেন",
  "role-status": "রোল ও সক্রিয়তা পরিবর্তন করেছেন", reorder: "ক্রম পরিবর্তন করেছেন", toggle: "সক্রিয়তা পরিবর্তন করেছেন",
  draft: "খসড়া সংরক্ষণ করেছেন", publish: "প্রকাশ করেছেন", "set-system-default": "ডিফল্ট নির্ধারণ করেছেন",
  "upload-background": "পটভূমির ছবি আপলোড করেছেন", preview: "প্রিভিউ করেছেন", test: "সংযোগ পরীক্ষা করেছেন",
  approve: "অনুমোদন করেছেন", reject: "বাতিল করেছেন", reopen: "আবার অপেক্ষমাণ করেছেন", freeze: "ফ্রিজ করেছেন", unfreeze: "ফ্রিজ খুলেছেন", "manual-credit": "ব্যালেন্স সমন্বয় করেছেন", login: "লগইন করেছেন",
  reset: "ওয়েবসাইট নতুন করে সাজিয়েছেন", theme: "থিম পরিবর্তন করেছেন", status: "অবস্থা পরিবর্তন করেছেন", balance: "ব্যালেন্স পরীক্ষা করেছেন",
};
const verbs: Record<string, string> = { POST: "তৈরি করেছেন", CREATE: "তৈরি করেছেন", PUT: "আপডেট করেছেন", PATCH: "আপডেট করেছেন", UPDATE: "আপডেট করেছেন", DELETE: "মুছে ফেলেছেন", LOGIN: "লগইন করেছেন", GET: "পরীক্ষা করেছেন" };
const legacyActions: Record<string, string> = {
  MADRASA_CREATED: "প্রতিষ্ঠান তৈরি করেছেন", SUPER_ADMIN_MADRASA_UPDATED: "প্রতিষ্ঠান আপডেট করেছেন",
  SUPER_ADMIN_MADRASA_DATA_CLEANED: "প্রতিষ্ঠানের ডেটা ক্লিন করেছেন", SUPER_ADMIN_DOMAIN_UPDATED: "ডোমেইন পরিবর্তন করেছেন",
  SUPER_ADMIN_SUBSCRIPTION_PURCHASED: "সাবস্ক্রিপশন কিনেছেন", SUPER_ADMIN_SUBSCRIPTION_REFUNDED: "সাবস্ক্রিপশনের টাকা ফেরত দিয়েছেন",
  SUPER_ADMIN_USER_CREATED: "ইউজার তৈরি করেছেন", SUPER_ADMIN_USER_DELETED: "ইউজার মুছে ফেলেছেন",
  SUPER_ADMIN_USER_CREDENTIALS_RESET: "ইউজারের লগইন তথ্য পরিবর্তন করেছেন", SUPER_ADMIN_USER_ROLE_STATUS_UPDATED: "ইউজারের রোল ও সক্রিয়তা পরিবর্তন করেছেন",
  PLAN_CREATED: "প্ল্যান তৈরি করেছেন", PLAN_UPDATED: "প্ল্যান আপডেট করেছেন", PLAN_DELETED: "প্ল্যান মুছে ফেলেছেন",
  PLAN_RESTORED: "প্ল্যান ফিরিয়েছেন", PLAN_PERMANENT_DELETED: "প্ল্যান স্থায়ীভাবে মুছেছেন",
};
const labels: Record<string, string> = {
  name: "নাম", slug: "স্লাগ", email: "ইমেইল", phone: "ফোন", address: "ঠিকানা", user_id: "ইউজার আইডি",
  user_name: "ইউজারের নাম", role_id: "রোল আইডি", is_active: "সক্রিয়", website_status: "ওয়েবসাইটের অবস্থা",
  plan: "প্ল্যান", plan_id: "প্ল্যান আইডি", madrasa_id: "প্রতিষ্ঠানের আইডি", amount: "পরিমাণ", price: "মূল্য",
  from: "আগে", to: "পরে", before: "আগে", after: "পরে", old: "আগে", new: "পরে", mode: "ক্লিনের ধরন",
  sections: "নির্বাচিত অংশ", counts: "রেকর্ডের সংখ্যা", students: "শিক্ষার্থী", teachers: "শিক্ষক", staff: "স্টাফ",
  password_changed: "পাসওয়ার্ড পরিবর্তন", passwordChanged: "পাসওয়ার্ড পরিবর্তন", role: "রোল", status: "অবস্থা",
  discount_amount: "সাবস্ক্রিপশন ফিতে ছাড়", start_date: "শুরুর তারিখ", end_date: "শেষ তারিখ", duration_days: "মেয়াদ (দিন)", custom_domain: "কাস্টম ডোমেইন",
  admin_domain: "অ্যাডমিন ডোমেইন", student_limit: "শিক্ষার্থী সীমা", user_limit: "ইউজার সীমা",
  subscription_id: "সাবস্ক্রিপশন আইডি", domain: "ডোমেইন", reason: "কারণ", refund_amount: "ফেরত দেওয়া টাকা",
  retained: "সংরক্ষিত", deleted: "মুছে ফেলা", full: "সম্পূর্ণ", operational: "কার্যক্রমের তথ্য",
  planId: "প্ল্যান আইডি", refundAmount: "ফেরত দেওয়া টাকা", cycle: "সাবস্ক্রিপশনের ধরন", superAdminId: "সুপার অ্যাডমিনের আইডি",
  installment: "কিস্তি জমা", paidTotal: "মোট জমা", amountPaid: "জমা", due: "বকেয়া", payment_method: "পেমেন্ট মাধ্যম",
  paymentDate: "জমার তারিখ", editedPaymentId: "জমার আইডি", disconnected: "সংযোগ বিচ্ছিন্ন",
  template_id: "টেমপ্লেট আইডি", name_bn: "বাংলা নাম", name_en: "ইংরেজি নাম",
};
const values: Record<string, string> = {
  active: "সক্রিয়", inactive: "নিষ্ক্রিয়", disabled: "বন্ধ", enabled: "চালু", limited: "সীমিত",
  pending: "অপেক্ষমাণ", approved: "অনুমোদিত", rejected: "বাতিল", contacted: "যোগাযোগ হয়েছে",
  converted: "প্রতিষ্ঠান তৈরি হয়েছে", new: "নতুন", follow_up: "আবার যোগাযোগ করতে হবে", lost: "আগ্রহী নয়",
  SMS: "এসএমএস", EMAIL: "ইমেইল", MADRASA: "মাদ্রাসা", SCHOOL: "স্কুল", COLLEGE: "কলেজ",
  KINDERGARTEN: "কিন্ডারগার্টেন", bn: "বাংলা", en: "ইংরেজি", ar: "আরবি", full: "সম্পূর্ণ", operational: "কার্যক্রমের তথ্য",
  NEW: "নতুন", CONTACTED: "যোগাযোগ হয়েছে", DEMO_SCHEDULED: "ডেমো নির্ধারিত", CONVERTED: "প্রতিষ্ঠান তৈরি হয়েছে", LOST: "আগ্রহী নয়",
  students: "শিক্ষার্থী", fees: "ফি", accounts: "হিসাব", exams: "পরীক্ষা", attendance: "হাজিরা",
  personnel: "শিক্ষক ও স্টাফ", library: "লাইব্রেরি", routines: "রুটিন", logs: "লগ", FIRST: "প্রথম ক্রয়", RENEWAL: "নবায়ন",
  ID_CARD: "পরিচয়পত্র", ADMIT_CARD: "প্রবেশপত্র", CERTIFICATE: "সনদ", CLEARANCE_CERTIFICATE: "ছাড়পত্র",
  TESTIMONIAL: "প্রশংসাপত্র", MARKSHEET: "নম্বরপত্র", FEE_RECEIPT: "ফি রসিদ", SALARY_SLIP: "বেতন রসিদ", BOOK_LABEL: "বইয়ের লেবেল",
  structure: "বিভাগ/শ্রেণি/বিষয় কাঠামো", BOTH: "এসএমএস ও ইমেইল", CALL: "কল", WHATSAPP: "হোয়াটসঅ্যাপ", NOTE: "নোট", MEETING: "মিটিং", DEMO: "ডেমো",
  PRICE: "দাম বেশি মনে হয়েছে", COMPETITOR: "অন্য সফটওয়্যার নিয়েছেন", UNREACHABLE: "যোগাযোগ করা যায়নি", NOT_NOW: "এখন নয়, পরে", NO_NEED: "প্রয়োজন নেই", OTHER: "অন্যান্য",
  madrasa: "মাদ্রাসা", school: "স্কুল", college: "কলেজ", kindergarten: "কিন্ডারগার্টেন",
  cash: "নগদ টাকা", manual: "ম্যানুয়াল", bkash: "বিকাশ", nagad: "নগদ (মোবাইল ব্যাংকিং)", bank: "ব্যাংক",
  modern: "মডার্ন", heritage: "ঐতিহ্য", campus: "ক্যাম্পাস", editorial: "সম্পাদকীয়",
};
export const bnNumber = (value: number) => new Intl.NumberFormat("bn-BD", { useGrouping: false }).format(value);
const parse = (value: string | null): unknown => { try { return JSON.parse(value ?? "null"); } catch { return value; } };
type Audit = {
  version: number; method: string; ip?: string; device?: string; madrasa_name?: string | null; summary?: string;
  input?: Record<string, unknown>; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null;
  outcome?: Record<string, unknown>; events?: { action: string; entity: string; details: string | null }[];
};
function audit(row: PlatformActivity): Audit | null {
  const value = parse(row.details);
  return row.action === "SUPER_ADMIN_AUDIT" && value && typeof value === "object" && "version" in value ? value as Audit : null;
}
export function activityEntity(row: PlatformActivity): string {
  const parts = (row.entity ?? "").toLowerCase().split("/").filter((part) => part && part !== "super");
  const names = parts.filter((part) => !operations[part]).map((part) => nouns[part] ?? "সংশ্লিষ্ট তথ্য");
  return [...new Set(names)].join(" / ") || "প্ল্যাটফর্ম";
}
export function activityAction(row: PlatformActivity): string {
  if (legacyActions[row.action ?? ""]) return legacyActions[row.action!];
  const data = audit(row);
  const segments = row.entity?.split("/") ?? [];
  const last = segments[segments.length - 1] ?? "";
  if (operations[last]) return operations[last];
  if (data?.method === "DELETE" && ["super/madrasas", "super/plans"].includes(row.entity ?? "")) return "ট্র্যাশে সরিয়েছেন";
  if (data) return verbs[data.method] ?? "কাজ সম্পন্ন করেছেন";
  const code = (row.action ?? "").toUpperCase();
  if (/PUBLISH/.test(code)) return "প্রকাশ করেছেন";
  if (/RESTORE/.test(code)) return "ট্র্যাশ থেকে ফিরিয়েছেন";
  if (/DELETE/.test(code)) return "মুছে ফেলেছেন";
  if (/CREATE/.test(code)) return "তৈরি করেছেন";
  if (/UPDATE|SAVE/.test(code)) return "আপডেট করেছেন";
  if (/TOGGLE/.test(code)) return "সক্রিয়তা পরিবর্তন করেছেন";
  if (/DEFAULT/.test(code)) return "ডিফল্ট নির্ধারণ করেছেন";
  return verbs[code] ?? "কাজ সম্পন্ন করেছেন";
}
function display(value: unknown, depth = 0): string {
  if (value == null) return "নেই";
  if (typeof value === "boolean") return value ? "হ্যাঁ" : "না";
  if (typeof value === "number") return bnNumber(value);
  if (typeof value === "string") {
    if (values[value]) return values[value];
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(new Date(value).getTime()))
      return new Intl.DateTimeFormat("bn-BD", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
    if (/^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(new Date(value).getTime()))
      return new Intl.DateTimeFormat("bn-BD", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    return value.replace(/\b(ID_CARD|ADMIT_CARD|CERTIFICATE|CLEARANCE_CERTIFICATE|TESTIMONIAL|MARKSHEET|FEE_RECEIPT|SALARY_SLIP|BOOK_LABEL)\b/g, (code) => values[code]);
  }
  if (depth > 5) return "বিস্তারিত তথ্য";
  if (Array.isArray(value)) return value.map((entry) => display(entry, depth + 1)).join("; ") || "নেই";
  return Object.entries(value as Record<string, unknown>).filter(([key]) => !/password|secret|token|api.?key/i.test(key) || /changed/i.test(key))
    .map(([key, item]) => `${labels[key] ?? (/^[\x00-\x7f]+$/.test(key) ? nouns[key] ?? "অতিরিক্ত তথ্য" : key)}: ${display(item, depth + 1)}`).join("\n");
}

/** One complete sentence: what was done. */
export function activityTitle(row: PlatformActivity): string {
  const path = (row.entity ?? "").toLowerCase().replace(/^super\//, "");
  const data = audit(row);
  if (!data) {
    const action = resolveActivityAction(row.entity ?? "", row.action ?? "", row.details);
    return tenantText.special[`subscriptions|${action}`] ?? legacyActions[row.action ?? ""] ?? `${activityEntity(row)} ${activityAction(row)}`;
  }
  const known = titles[`${path}|${data.method}`] ?? titles[path];
  if (known) return known;
  const parts = path.split("/").filter((part) => nouns[part]);
  const noun = nouns[parts[parts.length - 1]] ?? "প্ল্যাটফর্মের তথ্য";
  return `${noun} ${activityAction(row)}`;
}

const tenantText = resolveText(activityText, "bn", "MADRASA");
const detailText = { ...tenantText, detailLabels: { ...labels, ...tenantText.detailLabels } };

export type ActivityFact = { label: string; value: string };
export type ActivityChange = { label: string; from: string; to: string };
export type ActivityBreakdown = {
  /** Name of the record acted on, when it is not the institution itself. */
  subject: string;
  changes: ActivityChange[];
  facts: ActivityFact[];
  /** What the request did beyond the record itself, as its own log rows say. */
  events: { title: string; lines: string[] }[];
  device: string;
  ip: string;
};

const HIDDEN_FACTS = new Set(["আসল আইডি"]);
const NAME_LABELS = ["নাম", "বাংলা নাম", "শিরোনাম"];
// Yes/no columns are saved as 1/0.
const FLAG_LABELS = new Set(["সক্রিয়", "চালু", "অনুমোদিত"].map((label) => label.normalize("NFC")));
/** Free text a person typed; never matched against the stored codes. */
const TYPED = /নাম|নোট|মন্তব্য|শিরোনাম|বিবরণ|স্লাগ|ঠিকানা/;
const shownValue = (label: string, value: unknown) =>
  typeof value === "string" && value && TYPED.test(label) ? value :
  FLAG_LABELS.has(label.normalize("NFC")) && (value === 0 || value === 1) ? (value ? "হ্যাঁ" : "না") : display(value);
const filled = (value: unknown) =>
  value !== null && value !== undefined && value !== "" && !(typeof value === "object" && !Object.keys(value).length);
// Labels older rows were saved with.
const RENAMED: Record<string, string> = { "Meta Pixel ID": "মেটা পিক্সেল আইডি", ["ছাড়".normalize("NFC")]: labels.discount_amount };
const factsOf = (value: Record<string, unknown> | null | undefined): ActivityFact[] =>
  Object.entries(value ?? {})
    .filter(([label, item]) => !HIDDEN_FACTS.has(label) && filled(item))
    .map(([label, item]) => ({ label: RENAMED[label.normalize("NFC")] ?? label, value: shownValue(label, item) }));
const detailLines = (details: string | null): string[] =>
  !details ? [] : activityDetailLines(details, "bn", detailText).lines;

/** Everything a row knows, sorted into what changed, what was sent and who from where. */
export function activityBreakdown(row: PlatformActivity): ActivityBreakdown {
  const data = audit(row);
  if (!data) {
    return { subject: "", changes: [], facts: [], events: row.details ? [{ title: "", lines: detailLines(row.details) }] : [], device: "", ip: "" };
  }
  const before = data.before ?? {}, after = data.after ?? {}, input = data.input ?? {};
  const compared = !!Object.keys(before).length && !!Object.keys(after).length;
  const changes = compared
    ? Object.keys(after)
        .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        .map((label) => ({ label, from: shownValue(label, before[label]), to: shownValue(label, after[label]) }))
    : [];
  const named = NAME_LABELS.map((key) => after[key] ?? before[key] ?? input[key]).find((value) => typeof value === "string" && value);
  const changed = new Set(changes.map((change) => change.label));
  // An edit form re-sends every field; those equal to the saved record say nothing.
  const sent = factsOf(input).filter((fact) =>
    !changed.has(fact.label) &&
    !changes.some((change) => change.to === fact.value) &&
    !(compared && fact.label in after && shownValue(fact.label, after[fact.label]) === fact.value));
  const facts = sent.length || changes.length ? sent : factsOf(compared || data.method === "DELETE" ? before : after);
  // The logged discount line already says from what to what.
  const discountLogged = (data.events ?? []).some((event) => event.details?.includes('"discount_amount"'));
  const shown = new Set(changes.map((change) => `${change.label}: ${change.from} → ${change.to}`));
  return {
    subject: named && named !== (row.madrasa_name ?? data.madrasa_name) ? String(named) : "",
    changes,
    facts: [...facts, ...factsOf(data.outcome).filter((fact) => !facts.some((other) => other.label === fact.label) && !NAME_LABELS.includes(fact.label))]
      .filter((fact) => !discountLogged || fact.label !== labels.discount_amount),
    events: (data.events ?? [])
      .map((event) => ({
        title: translateActivityAction(event.entity, resolveActivityAction(event.entity, event.action, event.details), tenantText),
        lines: detailLines(event.details).filter((line) => !shown.has(line)),
      }))
      .filter((event) => event.lines.length),
    device: data.device ?? "",
    ip: data.ip ?? "",
  };
}

/** The breakdown as plain "label: value" lines ("label: old → new" for changes). */
export function activityLines(row: PlatformActivity): string[] {
  const { subject, changes, facts, events } = activityBreakdown(row);
  return [
    // An edited name shows in the changes and a new one in the facts.
    ...(subject && ![...changes.map((change) => change.to), ...facts.map((fact) => fact.value)].includes(subject) ? [`রেকর্ড: ${subject}`] : []),
    ...changes.map((change) => `${change.label}: ${change.from} → ${change.to}`),
    ...events.flatMap((event) => event.lines),
    ...facts.map((fact) => `${fact.label}: ${fact.value}`),
  ].map((line) => line.replace(/\n/g, ", "));
}
