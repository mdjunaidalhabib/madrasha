import { defineText } from "@madrasha/shared-ui/src/i18n";

export const feeSummaryText = defineText({
  bn: {
    viewList: "তালিকা",
    viewSummary: "শ্রেণিভিত্তিক সারাংশ",
    session: "সেশন",
    summaryIntro:
      "প্রতিটি {{class}}র একজন {{student}}কে কোন ফি কত দিতে হবে। যে ফি-র পাশে \"আলাদা\" লেখা, সেটা শুধু ঐ {{class}}র জন্য ঠিক করা; বাকিগুলো সাধারণ (সব {{class}}র) ফি। পরিবর্তন করতে \"তালিকা\" ভিউ ব্যবহার করুন।",
    generalLine: "সাধারণ ফি (সব {{class}})",
    ownSessionNote: (session: string) => `এই {{division}}গুলোর নিজস্ব সেশন: ${session}`,
    separate: "আলাদা",
    notApplicable: "নেই",
    perMonth: "মাসিক",
    oncePerYear: "সেশনে একবার",
    totalLine: (monthly: string, once: string) => `মোট: মাসিক ${monthly} · সেশনে একবার ${once}`,
    totalsHint:
      "ব্যক্তিগত ছাড় বাদে হিসাব। ভর্তি-ধরণের ফি শুধু নতুন ভর্তিতে আর সেশন চার্জ শুধু প্রমোশনে বিল হয় — তাই কারো কারো আসল বিল কম হতে পারে।",
    noFees: "কোনো ফি নেই",
    noSessions: "কোনো সেশন পাওয়া যায়নি — আগে সেশন তৈরি করুন।",
    noClasses: "কোনো {{class}} নেই",
    freqShort: { ONE_TIME: "সেশনে একবার", MONTHLY: "মাসিক", YEARLY: "সেশনে একবার" },

    // "প্রযোজ্য নয়" in the create/edit modals
    exempt: "প্রযোজ্য নয়",
    exemptOption: "এই {{class}}তে এই ফি নেওয়া হবে না (প্রযোজ্য নয়)",
    exemptOptionHint: (amount: string) =>
      `সব {{class}}র জন্য ৳${amount} আছে, কিন্তু এই {{class}}র {{student}}দের এটা বিল হবে না।`,

    // invoice sync
    syncTitle: "আগে তৈরি হওয়া ইনভয়েস",
    syncApply: "অপরিশোধিত ইনভয়েসও নতুন পরিমাণে আপডেট করুন",
    syncRemove: "অপরিশোধিত ইনভয়েসগুলো মুছে ফেলুন",
    syncHint:
      "শুধু পুরো অপরিশোধিত ইনভয়েস বদলাবে — পরিশোধিত, আংশিক পরিশোধিত বা মওকুফ করা ইনভয়েস যেমন আছে থাকবে। টিক না দিলে শুধু এখন থেকে তৈরি হওয়া ইনভয়েসে নতুন নিয়ম চলবে।",
    fromMonth: "কোন মাস থেকে",

    // results
    saved: "সংরক্ষণ হয়েছে",
    savedDetail: (parts: string) => `সংরক্ষণ হয়েছে — ${parts}`,
    partUpdated: (n: string) => `${n}টি ইনভয়েস আপডেট`,
    partRemoved: (n: string) => `${n}টি ইনভয়েস মুছে ফেলা`,
    partCreated: (n: string) => `${n}টি নতুন ইনভয়েস`,

    // copy modal
    copyFees: "ফি কপি",
    copyClassFees: (cls: string) => `${cls}-এর ফি অন্য {{class}}তে কপি`,
    copyTitle: "এক {{class}}র ফি অন্য {{class}}তে কপি",
    copySource: "যে {{class}} থেকে",
    copyTargets: "যে {{class}}গুলোতে",
    copyPreview: "যা কপি হবে",
    copyNoOwn: "এই সেশনে এই {{class}}র আলাদা কোনো ফি নেই — সব ফি সাধারণ থেকে আসছে, কপি করার কিছু নেই।",
    copyOverwrite: "লক্ষ্য {{class}}তে একই ফি আগে থেকে থাকলে সেটাও বদলে দিন",
    copyOverwriteHint: "টিক না দিলে আগের আলাদা ফি যেমন আছে থাকবে",
    copySelectAll: "সব",
    copySubmit: "কপি করুন",
    copying: "কপি হচ্ছে...",
    copyDone: (created: string, updated: string, skipped: string, invoices: string) =>
      `${created}টি নতুন, ${updated}টি আপডেট, ${skipped}টি বাদ — ${invoices}টি ইনভয়েস তৈরি হয়েছে`,
    copyFailed: "কপি করা যায়নি",
    copySameSessionNote: "শুধু একই সেশনের {{class}}গুলো দেখানো হচ্ছে",
  },
  en: {
    viewList: "List",
    viewSummary: "Summary by {{class}}",
    session: "Session",
    summaryIntro:
      "What one {{student}} of each {{class}} pays for each fee. A fee marked \"separate\" is set for that {{class}} only; the rest are general (all-{{class}}) fees. Use the \"List\" view to make changes.",
    generalLine: "General fees (all {{class}}es)",
    ownSessionNote: (session) => `These {{division}}s have their own session: ${session}`,
    separate: "separate",
    notApplicable: "none",
    perMonth: "Monthly",
    oncePerYear: "Once per session",
    totalLine: (monthly, once) => `Total: monthly ${monthly} · once per session ${once}`,
    totalsHint:
      "Before personal discounts. Admission-type fees bill only new admissions and session charge only promoted {{student}}s — so some bills can be lower.",
    noFees: "No fees",
    noSessions: "No sessions found — create a session first.",
    noClasses: "No {{class}}es",
    freqShort: { ONE_TIME: "Once per session", MONTHLY: "Monthly", YEARLY: "Once per session" },

    exempt: "Not applicable",
    exemptOption: "Do not charge this fee in this {{class}} (not applicable)",
    exemptOptionHint: (amount) => `All {{class}}es have ৳${amount}, but {{student}}s of this {{class}} are not billed it.`,

    syncTitle: "Invoices already created",
    syncApply: "Also update unpaid invoices to the new amount",
    syncRemove: "Remove the unpaid invoices",
    syncHint:
      "Only fully unpaid invoices change — paid, partly paid or waived invoices stay as they are. Unticked, only invoices created from now on follow the new setting.",
    fromMonth: "From month",

    saved: "Saved",
    savedDetail: (parts) => `Saved — ${parts}`,
    partUpdated: (n) => `${n} invoices updated`,
    partRemoved: (n) => `${n} invoices removed`,
    partCreated: (n) => `${n} new invoices`,

    copyFees: "Copy fees",
    copyClassFees: (cls) => `Copy ${cls}'s fees to other {{class}}es`,
    copyTitle: "Copy one {{class}}'s fees to others",
    copySource: "From {{class}}",
    copyTargets: "To {{class}}es",
    copyPreview: "Will be copied",
    copyNoOwn: "This {{class}} has no separate fees in this session — everything comes from the general fees, nothing to copy.",
    copyOverwrite: "Overwrite the same fee if a target {{class}} already has its own",
    copyOverwriteHint: "Unticked, existing separate fees are kept",
    copySelectAll: "All",
    copySubmit: "Copy",
    copying: "Copying...",
    copyDone: (created, updated, skipped, invoices) =>
      `${created} new, ${updated} updated, ${skipped} skipped — ${invoices} invoices created`,
    copyFailed: "Could not copy",
    copySameSessionNote: "Only {{class}}es of the same session are shown",
  },
});
