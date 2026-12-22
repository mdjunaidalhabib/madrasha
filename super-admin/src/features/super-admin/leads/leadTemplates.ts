import type { Lead, Pair } from "./lead.types";

export type LeadTemplate = { key: string; title: Pair; body: string };

/**
 * Ready-made Bangla outreach messages. Placeholders {name} and {institution}
 * are filled from the lead before preview/sending.
 */
export const leadTemplates: LeadTemplate[] = [
  {
    key: "first-contact",
    title: ["প্রথম যোগাযোগ", "First contact"],
    body: "আসসালামু আলাইকুম {name} সাহেব,\nআমাদের মাদ্রাসা ম্যানেজমেন্ট সফটওয়্যারে আগ্রহ প্রকাশের জন্য আন্তরিক ধন্যবাদ। {institution}-এর ভর্তি, ফি, পরীক্ষা, ফলাফল ও হিসাব কীভাবে এক জায়গা থেকে সহজে পরিচালনা করা যায়—তা আপনাকে দেখাতে চাই।\nআপনার সুবিধামতো একটি সময় জানালে আমরা একটি ছোট লাইভ ডেমো দেখাব, ইনশাআল্লাহ।",
  },
  {
    key: "demo-confirm",
    title: ["ডেমো নিশ্চিতকরণ", "Demo confirmation"],
    body: "আসসালামু আলাইকুম {name} সাহেব,\n{institution}-এর জন্য সফটওয়্যার ডেমোর সময়টি নিশ্চিত করা হলো। নির্ধারিত সময়ে আমাদের প্রতিনিধি আপনার সাথে যোগাযোগ করবেন। ডেমোতে আপনার প্রতিষ্ঠানের প্রয়োজন অনুযায়ী প্রশ্ন করার সুযোগ থাকবে।\nসময় পরিবর্তনের প্রয়োজন হলে এই নম্বরে জানাবেন। জাযাকাল্লাহু খাইরান।",
  },
  {
    key: "follow-up",
    title: ["ফলোআপ", "Follow-up"],
    body: "আসসালামু আলাইকুম {name} সাহেব,\nআশা করি ভালো আছেন। {institution}-এর জন্য আমাদের সফটওয়্যার নিয়ে আপনার কোনো প্রশ্ন বা সিদ্ধান্ত বাকি আছে কি? প্রয়োজনে আরেকবার ডেমো বা বিস্তারিত আলোচনা করতে আমরা প্রস্তুত।\nআপনার সুবিধামতো সময় জানালে খুশি হব।",
  },
  {
    key: "pricing",
    title: ["প্রাইসিং / অফার", "Pricing / offer"],
    body: "আসসালামু আলাইকুম {name} সাহেব,\n{institution}-এর শিক্ষার্থী সংখ্যা অনুযায়ী আমাদের প্যাকেজ ও মূল্য তালিকা পাঠাচ্ছি। এই মাসে নতুন প্রতিষ্ঠানের জন্য বিশেষ সেটআপ সহায়তা ও প্রশিক্ষণ বিনামূল্যে দেওয়া হচ্ছে।\nবিস্তারিত জানতে বা প্যাকেজ বাছাইয়ে সাহায্য পেতে এই নম্বরে যোগাযোগ করুন।",
  },
  {
    key: "thanks",
    title: ["ধন্যবাদ", "Thank you"],
    body: "আসসালামু আলাইকুম {name} সাহেব,\n{institution} পরিবারকে আমাদের সাথে যুক্ত হওয়ার জন্য আন্তরিক ধন্যবাদ ও মোবারকবাদ। আপনার প্রতিষ্ঠানের অ্যাকাউন্ট প্রস্তুত করা হচ্ছে; যেকোনো প্রয়োজনে আমাদের সাপোর্ট টিম সবসময় পাশে আছে।\nজাযাকাল্লাহু খাইরান।",
  },
];

export const fillTemplate = (body: string, lead: Pick<Lead, "name" | "institution">) =>
  body.replace(/\{name\}/g, lead.name).replace(/\{institution\}/g, lead.institution);

/** wa.me expects the full international number without "+". */
export const whatsappUrl = (phone: string, text: string) =>
  `https://wa.me/88${phone.replace(/^\+?88/, "")}?text=${encodeURIComponent(text)}`;
/** Opens a plain WhatsApp chat with the lead (no prefilled text). */
export const whatsappChatUrl = (phone: string) => `https://wa.me/88${phone.replace(/^\+?88/, "")}`;
export const smsUrl = (phone: string, text: string) => `sms:${phone}?body=${encodeURIComponent(text)}`;
