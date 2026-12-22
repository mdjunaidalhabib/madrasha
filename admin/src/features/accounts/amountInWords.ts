import type { Lang } from "@madrasha/shared-ui/src/i18n";

/**
 * টাকার অঙ্ক কথায় - রশিদ/ভাউচার ও হিসাব রিপোর্টে "কথায়: ... টাকা মাত্র" লাইনের জন্য।
 * দক্ষিণ এশীয় পদ্ধতি (কোটি / লক্ষ / হাজার / শত), পয়সা থাকলে আলাদা করে বলা হয়।
 */

// ০-৯৯ পর্যন্ত বাংলায় প্রতিটি সংখ্যার নিজস্ব নাম (নিয়ম মেনে গঠিত নয়, তাই পুরো তালিকা)।
const BN_0_99 = [
  "শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়",
  "দশ", "এগারো", "বারো", "তেরো", "চৌদ্দ", "পনেরো", "ষোলো", "সতেরো", "আঠারো", "উনিশ",
  "বিশ", "একুশ", "বাইশ", "তেইশ", "চব্বিশ", "পঁচিশ", "ছাব্বিশ", "সাতাশ", "আটাশ", "ঊনত্রিশ",
  "ত্রিশ", "একত্রিশ", "বত্রিশ", "তেত্রিশ", "চৌত্রিশ", "পঁয়ত্রিশ", "ছত্রিশ", "সাঁইত্রিশ", "আটত্রিশ", "ঊনচল্লিশ",
  "চল্লিশ", "একচল্লিশ", "বিয়াল্লিশ", "তেতাল্লিশ", "চুয়াল্লিশ", "পঁয়তাল্লিশ", "ছেচল্লিশ", "সাতচল্লিশ", "আটচল্লিশ", "ঊনপঞ্চাশ",
  "পঞ্চাশ", "একান্ন", "বায়ান্ন", "তিপ্পান্ন", "চুয়ান্ন", "পঞ্চান্ন", "ছাপ্পান্ন", "সাতান্ন", "আটান্ন", "ঊনষাট",
  "ষাট", "একষট্টি", "বাষট্টি", "তেষট্টি", "চৌষট্টি", "পঁয়ষট্টি", "ছেষট্টি", "সাতষট্টি", "আটষট্টি", "ঊনসত্তর",
  "সত্তর", "একাত্তর", "বাহাত্তর", "তিয়াত্তর", "চুয়াত্তর", "পঁচাত্তর", "ছিয়াত্তর", "সাতাত্তর", "আটাত্তর", "ঊনআশি",
  "আশি", "একাশি", "বিরাশি", "তিরাশি", "চুরাশি", "পঁচাশি", "ছিয়াশি", "সাতাশি", "আটাশি", "ঊননব্বই",
  "নব্বই", "একানব্বই", "বিরানব্বই", "তিরানব্বই", "চুরানব্বই", "পঁচানব্বই", "ছিয়ানব্বই", "সাতানব্বই", "আটানব্বই", "নিরানব্বই",
];

const EN_ONES = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const EN_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const en0to99 = (n: number) =>
  n < 20 ? EN_ONES[n] : `${EN_TENS[Math.floor(n / 10)]}${n % 10 ? `-${EN_ONES[n % 10]}` : ""}`;

type Scale = { value: number; bn: string; en: string };
const SCALES: Scale[] = [
  { value: 10_000_000, bn: "কোটি", en: "Crore" },
  { value: 100_000, bn: "লক্ষ", en: "Lakh" },
  { value: 1_000, bn: "হাজার", en: "Thousand" },
  { value: 100, bn: "শত", en: "Hundred" },
];

/** পূর্ণসংখ্যা কথায় (কোটির উপরের অংশও আবার একই নিয়মে বলা হয়, যেমন "একশ কোটি")। */
const integerWords = (n: number, lang: Lang): string => {
  if (n < 100) return lang === "bn" ? BN_0_99[n] : en0to99(n);
  const parts: string[] = [];
  let rest = n;
  for (const scale of SCALES) {
    if (rest < scale.value) continue;
    const count = Math.floor(rest / scale.value);
    rest %= scale.value;
    parts.push(`${integerWords(count, lang)} ${lang === "bn" ? scale.bn : scale.en}`);
  }
  if (rest > 0) parts.push(lang === "bn" ? BN_0_99[rest] : en0to99(rest));
  return parts.join(" ");
};

/** যেমন bn: "এক লক্ষ পঁচিশ হাজার পাঁচ শত টাকা মাত্র", en: "Taka One Lakh Twenty-Five Thousand Only". */
export const amountInWords = (value: number | string, lang: Lang): string => {
  const amount = Math.abs(Number(value) || 0);
  const taka = Math.floor(amount);
  const paisa = Math.round((amount - taka) * 100);

  if (lang === "bn") {
    const takaPart = `${integerWords(taka, "bn")} টাকা`;
    return paisa ? `${takaPart} ${integerWords(paisa, "bn")} পয়সা মাত্র` : `${takaPart} মাত্র`;
  }
  const takaPart = `Taka ${integerWords(taka, "en")}`;
  return paisa ? `${takaPart} and ${integerWords(paisa, "en")} Paisa Only` : `${takaPart} Only`;
};
