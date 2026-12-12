import { defineText } from "@madrasha/shared-ui/src/i18n";

/** ভর্তি অনুমোদনের ফি প্রিভিউ: প্রতিটা ফি কখন নেওয়া হয় + "এখনই কত বিল হবে" -
 * AdmissionFeeTotals.tsx (পেন্ডিং ও প্রত্যাখ্যাত দুই পেজেই)। */
export const admissionFeeTotalsText = defineText({
  bn: {
    whenMonthly: "প্রতি মাসে",
    whenAdmission: "নতুন ভর্তিতে একবার",
    whenOnce: "সেশনে একবার",
    whenExam: "পরীক্ষার ফি",
    monthsNow: (n: string) => `এখন ${n} মাসের`,
    monthlyNotYet: "এখন নয়",
    nowTitle: "অনুমোদন করলে এখনই বিল হবে",
    thenMonthly: (amount: string) => `এরপর প্রতি মাসে ${amount}`,
    monthlyLater: "মাসিক ফি সেশন শুরু হলে প্রতি মাসে আলাদা বিল হবে",
    discountIncluded: "ছাড় বাদ দিয়ে",
    bulkTotal: (n: string, now: string) => `${n} জনের নামে এখনই মোট ${now} বিল হবে`,
    bulkMonthly: (amount: string) => `এরপর প্রতি মাসে মোট ${amount}`,
  },
  en: {
    whenMonthly: "Every month",
    whenAdmission: "Once, at admission",
    whenOnce: "Once per session",
    whenExam: "Exam fee",
    monthsNow: (n) => `${n} month(s) now`,
    monthlyNotYet: "Not yet",
    nowTitle: "Billed right away on approval",
    thenMonthly: (amount) => `then ${amount} every month`,
    monthlyLater: "Monthly fees are billed each month once the session starts",
    discountIncluded: "after discounts",
    bulkTotal: (n, now) => `${now} will be billed now across ${n} {{student}}(s)`,
    bulkMonthly: (amount) => `then ${amount} in total every month`,
  },
});
