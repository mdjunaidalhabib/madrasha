import type { Lead, LeadStatus, Pair } from "./lead.types";

export type LeadTemplate = { key: string; title: Pair; body: string };

/**
 * Short, ready-made Bangla outreach messages (WhatsApp/SMS). Placeholders:
 * {name}, {institution}, {kind} (মাদ্রাসা / স্কুল / … from the lead's type).
 * Keep them brief and free of promises we may not honour (no fixed offers).
 */
export const leadTemplates: LeadTemplate[] = [
  {
    key: "first-contact",
    title: ["প্রথম যোগাযোগ", "First contact"],
    body: "আসসালামু আলাইকুম, {name}।\nআমাদের {kind} ম্যানেজমেন্ট সফটওয়্যারে আগ্রহ দেখানোর জন্য ধন্যবাদ।\n{institution}-এর ভর্তি, ফি, পরীক্ষা-ফলাফল ও হিসাব কীভাবে এক জায়গা থেকে চালানো যায়, একটি ছোট লাইভ ডেমোতে দেখাতে চাই। আপনার সুবিধামতো সময়টি জানাবেন কি?",
  },
  {
    key: "demo-help",
    title: ["ডেমো সহায়তা", "Demo help"],
    body: "আসসালামু আলাইকুম, {name}।\nআপনার ডেমো লগইনের তথ্য পাঠানো হয়েছে। লগইনে সমস্যা হলে বা কোনো ফিচার বুঝতে চাইলে এখানে লিখুন, আমরা সাহায্য করব।",
  },
  {
    key: "follow-up",
    title: ["ফলোআপ", "Follow-up"],
    body: "আসসালামু আলাইকুম, {name}।\n{institution}-এর জন্য সফটওয়্যারটি নিয়ে কোনো প্রশ্ন থাকলে জানাবেন। প্রয়োজনে আবার ডেমো দেখাতে বা সঠিক প্যাকেজ বাছাইয়ে সাহায্য করতে পারি।",
  },
  {
    key: "pricing",
    title: ["প্যাকেজ ও মূল্য", "Pricing"],
    body: "আসসালামু আলাইকুম, {name}।\n{institution}-এর শিক্ষার্থী সংখ্যা জানালে উপযুক্ত প্যাকেজ ও মূল্য পাঠিয়ে দেব। সেটআপ ও প্রশিক্ষণে আমাদের টিম পাশে থাকবে।",
  },
  {
    key: "welcome",
    title: ["স্বাগতম", "Welcome"],
    body: "আসসালামু আলাইকুম, {name}।\n{institution}-কে আমাদের সাথে যুক্ত হওয়ার জন্য আন্তরিক ধন্যবাদ। অ্যাকাউন্ট প্রস্তুত হলে লগইনের তথ্য পাঠানো হবে। যেকোনো প্রয়োজনে এই নম্বরে লিখবেন। জাযাকাল্লাহু খাইরান।",
  },
];

/** The template that best fits where the lead is in the pipeline. */
export const defaultTemplateKey = (status: LeadStatus) =>
  status === "NEW" ? "first-contact" : status === "CONVERTED" ? "welcome" : "follow-up";

const kindLabels: Record<string, string> = { madrasa: "মাদ্রাসা", school: "স্কুল", college: "কলেজ", kindergarten: "কিন্ডারগার্টেন" };

export const fillTemplate = (body: string, lead: Pick<Lead, "name" | "institution" | "institutionType">) =>
  body
    .replace(/\{name\}/g, lead.name.trim())
    .replace(/\{institution\}/g, lead.institution.trim())
    .replace(/\{kind\}/g, kindLabels[lead.institutionType ?? ""] ?? "শিক্ষা প্রতিষ্ঠান");

const waNumber = (phone: string) => `88${phone.replace(/\D/g, "").replace(/^88/, "")}`;
/** wa.me expects the full international number without "+". */
export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
/** Opens a plain WhatsApp chat with the lead (no prefilled text). */
export const whatsappChatUrl = (phone: string) => `https://wa.me/${waNumber(phone)}`;
export const smsUrl = (phone: string, text: string) => `sms:${phone}?body=${encodeURIComponent(text)}`;
