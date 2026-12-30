import { defineText } from "@madrasha/shared-ui/src/i18n";

/** আইডি কার্ড ও প্রবেশপত্রের সেটিং প্যানেলের "প্রতিষ্ঠানের নামের মাপ" (on-screen UI - useText)। */
export const cardNameScaleText = defineText({
  bn: {
    label: "{{institution}}র নামের মাপ",
    hint: "লম্বা নাম নিজে থেকেই দুই লাইনে আসে। জায়গায় যতটা আঁটে তার বেশি বড় হয় না। বদলালে নিজে থেকেই সেভ হয়।",
    fillHint: "১০০% মানে নামের পুরো জায়গা জুড়ে, এক লাইনে। চাইলে ছোট করুন - নিজে থেকেই সেভ হয়।",
    reset: "ডিফল্ট",
    saveFailed: "নামের মাপ সেভ হয়নি, আবার চেষ্টা করুন",
  },
  en: {
    label: "{{institution}} name size",
    hint: "A long name moves to two lines by itself. It grows only as far as it fits. Changes save automatically.",
    fillHint: "100% fills the whole space for the name, on one line. Make it smaller if you like - changes save automatically.",
    reset: "Default",
    saveFailed: "Name size was not saved, please try again",
  },
});
