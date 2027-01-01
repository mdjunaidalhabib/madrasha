import { defineText } from "@madrasha/shared-ui/src/i18n";

/** কোন ভর্তি ফি কেন বিল হয়েছে / হয়নি - AdmissionFeeStatus.tsx. */
export const admissionFeeStatusText = defineText({
  bn: {
    title: "ভর্তি ফি-র অবস্থা",
    kindLabel: "ভর্তির ধরন:",
    kind: { NEW: "নতুন", READMITTED: "পুরাতন (পুনঃভর্তি)", PROMOTED: "পুরাতন (প্রমোশন)" },
    billed: (amount: string) => `বিল হয়েছে — ${amount}`,
    setPending: (amount: string) => `অনুমোদন করলে বিল হবে — ${amount}`,
    setNotBilled: (amount: string) => `সেট করা আছে (${amount}), কিন্তু এখনো বিল হয়নি`,
    notSet: (cls: string, session: string) => `বিল হয়নি — ${session} সেশনে ${cls} {{class}}তে এই ফি সেট করা নেই`,
    notForNew: "প্রযোজ্য নয় — {{student}} নতুন",
    notForOld: "প্রযোজ্য নয় — {{student}} পুরাতন",
    exempt: "প্রযোজ্য নয় — এই {{class}}তে এই ফি নেওয়া হয় না",
    off: "বিল হয়নি — এই ফি ধরণ বন্ধ করা আছে",
    warning: (kind: string, fee: string, cls: string) =>
      `এই {{student}} ${kind}, কিন্তু ${cls} {{class}}তে "${fee}" সেট করা নেই। এখন অনুমোদন করলে এই ফি বিল হবে না।`,
    openFeeSetup: "ফি সেটাপে যান",
    confirmOne: (fee: string, cls: string) =>
      `${cls} {{class}}তে "${fee}" সেট করা নেই, তাই এই ফি বিল হবে না। তবুও অনুমোদন করবেন?`,
    confirmMany: (items: string) => `সতর্কতা: এই ফিগুলো সেট করা নেই, তাই বিল হবে না — ${items}।`,
    confirmItem: (fee: string, cls: string, n: string) => `${cls}: ${fee} (${n} জন)`,
  },
  en: {
    title: "Admission fee status",
    kindLabel: "Admission type:",
    kind: { NEW: "New", READMITTED: "Existing (re-admission)", PROMOTED: "Existing (promoted)" },
    billed: (amount) => `Billed — ${amount}`,
    setPending: (amount) => `Will be billed on approval — ${amount}`,
    setNotBilled: (amount) => `Set (${amount}), but not billed yet`,
    notSet: (cls, session) => `Not billed — this fee is not set for ${cls} in session ${session}`,
    notForNew: "Not applicable — new {{student}}",
    notForOld: "Not applicable — existing {{student}}",
    exempt: "Not applicable — this {{class}} doesn't charge this fee",
    off: "Not billed — this fee type is switched off",
    warning: (kind, fee, cls) =>
      `Admission type is "${kind}", but "${fee}" is not set for ${cls}. Approving now will not bill this fee.`,
    openFeeSetup: "Open fee setup",
    confirmOne: (fee, cls) => `"${fee}" is not set for ${cls}, so it will not be billed. Approve anyway?`,
    confirmMany: (items) => `Warning: these fees are not set and will not be billed — ${items}.`,
    confirmItem: (fee, cls, n) => `${cls}: ${fee} (${n})`,
  },
});
