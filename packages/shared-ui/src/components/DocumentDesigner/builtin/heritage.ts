import type { Kit } from "./kit";
import type { DocumentLayer } from "../types";

/**
 * "ঐতিহ্যবাহী ইসলামিক" (Heritage) - সব ডকুমেন্টের (আইডি কার্ড, প্রবেশপত্র, সনদ,
 * প্রত্যয়ন, ছাড়পত্র) জন্য একই ডিজাইন-ভাষা: গাঢ় সবুজ + পুরনো সোনালি + ক্রিম জমিন,
 * আট-কোণা তারকা (খাতাম) অলংকার, দ্বৈত ফ্রেম। এক জায়গায় রাখা হয়েছে যাতে সব
 * ডকুমেন্ট দেখতে একই "পরিবারের" হয়।
 */
export const HERITAGE = {
  green: "#0b3d2e",
  greenMid: "#14573f",
  greenSoft: "#d9e8df",
  gold: "#b8892b",
  goldLight: "#e3c36b",
  cream: "#fbf6e9",
  creamDeep: "#f3ead0",
  watermark: "#f7f0dc",
  ink: "#1c2b24",
  muted: "#6b6a58",
  bismillah: "بسم الله الرحمن الرحيم",
} as const;

/** আট-কোণা তারকা - একটা বর্গ + ৪৫° ঘোরানো আরেকটা বর্গ। */
export const star = (k: Kit, cx: number, cy: number, size: number, color: string): DocumentLayer[] => [
  k.rect(cx - size / 2, cy - size / 2, size, size, color),
  k.rect(cx - size / 2, cy - size / 2, size, size, color, { rotation: 45 }),
];

/** সোনালি তারকার ভেতরে ক্রিম ছোট তারকা - কোণা/বিভাজকের অলংকার। */
export const jewel = (k: Kit, cx: number, cy: number, size: number): DocumentLayer[] => [
  ...star(k, cx, cy, size, HERITAGE.gold),
  ...star(k, cx, cy, size * 0.55, HERITAGE.cream),
  k.circle(cx - size * 0.11, cy - size * 0.11, size * 0.22, HERITAGE.green),
];

/** দ্বৈত ফ্রেম (সবুজ মোটা + সোনালি সরু + ভেতরের সূক্ষ্ম রেখা) ও চার কোণে অলংকার। */
export const heritageFrame = (k: Kit, w: number, h: number, scale = 1): DocumentLayer[] => {
  const a = 10 * scale;
  const b = 19 * scale;
  const c = 25 * scale;
  const corner = 24 * scale;
  return [
    k.rect(a, a, w - a * 2, h - a * 2, "transparent", { stroke: HERITAGE.green, strokeWidth: Math.max(2, 3 * scale) }),
    k.rect(b, b, w - b * 2, h - b * 2, "transparent", { stroke: HERITAGE.gold, strokeWidth: 1.5 }),
    k.rect(c, c, w - c * 2, h - c * 2, "transparent", { stroke: HERITAGE.goldLight, strokeWidth: 1 }),
    ...jewel(k, a + 2 * scale, a + 2 * scale, corner),
    ...jewel(k, w - a - 2 * scale, a + 2 * scale, corner),
    ...jewel(k, a + 2 * scale, h - a - 2 * scale, corner),
    ...jewel(k, w - a - 2 * scale, h - a - 2 * scale, corner),
  ];
};

/** মাঝখানে তারকাসহ দুই পাশে সোনালি রেখা। */
export const ornamentDivider = (k: Kit, cx: number, y: number, span: number, starSize = 11): DocumentLayer[] => [
  k.line(cx - span / 2 - starSize, y, span / 2, HERITAGE.gold, 1.5),
  k.line(cx + starSize, y, span / 2, HERITAGE.gold, 1.5),
  ...star(k, cx, y + 0.75, starSize, HERITAGE.green),
  ...star(k, cx, y + 0.75, starSize * 0.5, HERITAGE.goldLight),
];

/** সবুজ ফিতা-শিরোনাম (সোনালি বর্ডারসহ) - ডকুমেন্টের নাম। */
export const titleRibbon = (
  k: Kit,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  size: number,
): DocumentLayer[] => [
  k.rect(x - 4, y - 4, w + 8, h + 8, "transparent", { stroke: HERITAGE.gold, strokeWidth: 1.5, radius: 8 }),
  k.rect(x, y, w, h, `linear-gradient(135deg,${HERITAGE.green} 0%,${HERITAGE.greenMid} 100%)`, { radius: 5 }),
  k.text(text, x, y, w, h, { size, bold: true, color: "#fdf4d8", spacing: 2 }),
];

/** লোগোর চারপাশে সোনালি রিং। */
export const logoMedallion = (k: Kit, cx: number, y: number, size: number): DocumentLayer[] => {
  const ring = size + 14;
  return [
    k.circle(cx - ring / 2, y - 7, ring, "#ffffff", { stroke: HERITAGE.gold, strokeWidth: 2 }),
    k.circle(cx - ring / 2 + 4, y - 3, ring - 8, "transparent", { stroke: HERITAGE.goldLight, strokeWidth: 1 }),
    k.logo(cx - size / 2, y, size),
  ];
};

/** স্বাক্ষর-সীল: দ্বৈত রিংয়ের মাঝে তারকা। */
export const sealMark = (k: Kit, cx: number, cy: number, size: number): DocumentLayer[] => [
  k.circle(cx - size / 2, cy - size / 2, size, "transparent", { stroke: HERITAGE.gold, strokeWidth: 1.5 }),
  k.circle(cx - size / 2 + 5, cy - size / 2 + 5, size - 10, "transparent", { stroke: HERITAGE.goldLight, strokeWidth: 1 }),
];
