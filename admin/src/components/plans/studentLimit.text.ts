import { defineText } from "@madrasha/shared-ui/src/i18n";

/** শিক্ষার্থী সীমার সতর্কবার্তা (StudentLimitAlert) — ১০% ও ৫% আসন বাকি থাকতে, এবং পূর্ণ হলে। */
export const studentLimitText = defineText({
  bn: {
    usage: (used: string, limit: string) => `${used} / ${limit} জন`,
    seatsLeft: (n: string) => `খালি আসন: ${n}টি`,
    warn10Title: "শিক্ষার্থী সীমা প্রায় পূর্ণ হতে চলেছে",
    warn10Body: (percent: string, left: string) =>
      `আপনার প্ল্যানের শিক্ষার্থী সীমার ${percent}% ব্যবহৃত হয়েছে, আর মাত্র ${left}টি আসন খালি আছে। ভর্তি কার্যক্রম নির্বিঘ্ন রাখতে এখনই প্ল্যান আপগ্রেডের পরিকল্পনা করুন।`,
    warn5Title: "জরুরি: শিক্ষার্থী সীমা শেষের পথে",
    warn5Body: (percent: string, left: string) =>
      `সীমার ${percent}% ব্যবহৃত — আর মাত্র ${left}টি আসন বাকি। সীমা পূর্ণ হলে নতুন ভর্তি ও ভর্তি অনুমোদন স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যাবে।`,
    fullTitle: "শিক্ষার্থী সীমা পূর্ণ — নতুন ভর্তি বন্ধ",
    fullBody:
      "নতুন ভর্তি, ভর্তি আবেদন অনুমোদন এবং নিষ্ক্রিয়/বহিষ্কৃত শিক্ষার্থী পুনরায় সক্রিয় করা আপাতত বন্ধ। বর্তমান শিক্ষার্থীদের সব তথ্য ও বাকি সব কাজ আগের মতোই চলবে।",
    overBody: (extra: string) =>
      `সীমার চেয়ে ${extra} জন বেশি শিক্ষার্থী আছেন। নতুন ভর্তি, ভর্তি অনুমোদন ও পুনরায় সক্রিয় করা বন্ধ। বর্তমান শিক্ষার্থীদের সব কাজ আগের মতোই চলবে।`,
    websiteNote: "ওয়েবসাইট থেকে আসা ভর্তি আবেদন জমা থাকবে — আপগ্রেডের পর অনুমোদন করতে পারবেন।",
    exemptTitle: "শিক্ষার্থী সীমায় সাময়িক ছাড় চলছে",
    exemptBody: (date: string) =>
      `সাপোর্ট টিম ${date} পর্যন্ত সীমার বাইরে ভর্তির অনুমতি দিয়েছে। এর মধ্যে প্ল্যান আপগ্রেড করুন, নাহলে এরপর নতুন ভর্তি বন্ধ হয়ে যাবে।`,
    upgrade: "প্ল্যান আপগ্রেড করুন",
    staffAction: "প্ল্যান আপগ্রেডের জন্য প্রতিষ্ঠানের প্রধান/কর্তৃপক্ষকে জানান।",
    dismiss: "এখনকার মতো লুকান",
  },
  en: {
    usage: (used: string, limit: string) => `${used} / ${limit} students`,
    seatsLeft: (n: string) => `Seats left: ${n}`,
    warn10Title: "Student limit is almost reached",
    warn10Body: (percent: string, left: string) =>
      `${percent}% of your plan's student limit is used; only ${left} seat(s) left. Plan an upgrade now to keep admissions running smoothly.`,
    warn5Title: "Urgent: student limit nearly exhausted",
    warn5Body: (percent: string, left: string) =>
      `${percent}% used — only ${left} seat(s) left. When the limit is reached, new admissions and approvals stop automatically.`,
    fullTitle: "Student limit reached — new admissions stopped",
    fullBody:
      "New admissions, admission approvals and re-activating inactive/expelled students are paused. All existing student data and every other feature keep working.",
    overBody: (extra: string) =>
      `You are ${extra} student(s) over the limit. New admissions, approvals and re-activation are paused. Everything else keeps working.`,
    websiteNote: "Applications from the website are still received — approve them after upgrading.",
    exemptTitle: "Temporary student-limit exemption active",
    exemptBody: (date: string) =>
      `Support has allowed admissions beyond the limit until ${date}. Upgrade before then, or new admissions will stop.`,
    upgrade: "Upgrade plan",
    staffAction: "Ask the institution head / authority to upgrade the plan.",
    dismiss: "Hide for now",
  },
});
