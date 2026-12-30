import { createKit, type Kit } from "./kit";
import type { BuiltinDesign } from "./types";
import type { WatermarkBox } from "../types";
import { HERITAGE as T, heritageFrame, logoMedallion, ornamentDivider, titleRibbon } from "./heritage";
import {
  ADMIT_CARD_FIELD_KEYS,
  ADMIT_CARD_HEIGHT,
  ADMIT_CARD_WIDTH,
  DEFAULT_ADMIT_CARD_FIELDS,
  FIELD_ROW_DEFS,
  H,
  W,
  ADMIT_ADDRESS_W,
  ADMIT_EXAM_TITLE,
  examTitle,
  ADMIT_LOGO_X,
  admitArtFill,
  buildFieldRows,
  buildPairedFieldRows,
  fieldRow,
  shrink,
  type AdmitCardFieldSetting,
  type RulesSpec,
} from "./admitCardShared";
import { BLUE_WAVE_RULES, blueWave } from "./admitCardBlueWave";
import { BLUE_BORDER_RULES, blueBorder } from "./admitCardBlueBorder";

export { ADMIT_CARD_FIELD_KEYS, ADMIT_CARD_HEIGHT, ADMIT_CARD_WIDTH, DEFAULT_ADMIT_CARD_FIELDS };
export type { AdmitCardFieldSetting };

/* প্রতিটি ডিজাইনের স্থির অংশ (হেডার, ফ্রেম, শিরোনাম, জমিন) - প্রবেশপত্র ও "পরীক্ষার নিয়মাবলী"
 * (buildAdmitRulesDesign) একই ফাংশন ব্যবহার করে, তাই একটা বদলালে দুটোই একসাথে বদলায়।
 * `titleW` = শিরোনাম-বক্সের প্রস্থ (নিয়মাবলীর শিরোনাম লম্বা)। */
/* নাম পুরো চওড়ায় কার্ডের মাঝে; লোগো তার নিচে, ভেতরের দিকে - ঠিকানা দুই পাশে লোগোর সমান জায়গা ছাড়ে। */
const plainChrome = (k: Kit, title: string, titleW = 230) => [
  k.rect(4, 4, W - 8, H - 8, "transparent", { stroke: "#111827", strokeWidth: 2 }),
  k.text("{{madrasa_name}}", 12, 7, W - 24, 70, { size: 28, bold: true, sub: { template: "{{madrasa_address}}", size: 18, color: "#374151", maxWidth: ADMIT_ADDRESS_W } }),
  k.fullLogo(ADMIT_LOGO_X, 51, 84),
  k.rect(W / 2 - titleW / 2, 80, titleW, 42, "transparent", { stroke: "#111827", strokeWidth: 1.5, radius: 4 }),
  k.text(title, W / 2 - titleW / 2, 80, titleW, 42, { size: 26, bold: true }),
];

const formalBlueChrome = (k: Kit, title: string, titleW = 250) => [
  k.rect(0, 0, W, 116, "linear-gradient(120deg,#0b2a5b 0%,#1d4ed8 100%)"),
  k.text("{{madrasa_name}}", 16, 5, W - 32, 84, { size: 30, bold: true, color: "#ffffff", sub: { template: "{{madrasa_address}}", size: 17, color: "#c7dcff", maxWidth: ADMIT_ADDRESS_W } }),
  ...k.logoBadge(ADMIT_LOGO_X, 74, 80, { stroke: "#93c5fd", strokeWidth: 2 }),
  k.rect(W / 2 - titleW / 2, 92, titleW, 44, "#ffffff", { stroke: "#1d4ed8", strokeWidth: 2, radius: 22 }),
  k.text(title, W / 2 - titleW / 2, 92, titleW, 44, { size: 25, bold: true, color: "#0b2a5b", spacing: 1 }),
  k.rect(0, H - 8, W, 8, "#0b2a5b"),
];

const TEAL = "#0e6b86";
const TEAL_INK = "#0b3a4a";
/** হেডারের নরম ঢেউ-কিনারা: `mid` ঘিরে `amp` উঁচু-নিচু, `waves`টি পূর্ণ ঢেউ। */
const wavePath = (mid: number, amp: number, waves: number, dir: 1 | -1) => {
  const half = W / (waves * 2);
  let path = `M0 0V${mid}`;
  for (let i = 0; i < waves * 2; i++) {
    path += `q${half / 2} ${(i % 2 ? -1 : 1) * dir * amp * 2} ${half} 0`;
  }
  return `${path}V0Z`;
};
const TEAL_HEADER_ART = admitArtFill(
  `<path d="${wavePath(133, 6, 3, -1)}" fill="#8cc7da"/><path d="${wavePath(128, 6, 3, 1)}" fill="${TEAL}"/>`,
);
const tealSemesterChrome = (k: Kit, title: string, titleW = 216) => {
  return [
    k.rect(0, 0, W, H, "linear-gradient(180deg,#ffffff 0%,#e3f3fb 55%,#c9e6f4 100%)"),
    // ওয়াটারমার্ক ডিজাইনে আঁকা নয় - প্রিন্টে CardSheet প্রতিটি কার্ডের watermarkBox-এ প্রতিষ্ঠানের ওয়াটারমার্ক বসায়।
    k.rect(0, 0, W, H, TEAL_HEADER_ART),
    ...k.logoBadge(26, 20, 84),
    k.text("{{madrasa_name}}", 128, 7, W - 146, 63, { size: 30, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.1 }),
    k.rect(126, 74, W - 150, 32, "#ffffff", { radius: 16 }),
    k.text("{{madrasa_address}}", 140, 74, W - 178, 32, { size: 15, bold: true, color: TEAL_INK, align: "left" }),
    k.rect(W / 2 - titleW / 2 - 26, 150, titleW + 52, 52, "#f5b21b", { radius: 26 }),
    k.rect(W / 2 - titleW / 2 - 16, 152, titleW + 32, 48, "#f28a1b", { radius: 24 }),
    k.rect(W / 2 - titleW / 2, 154, titleW, 44, TEAL, { radius: 22 }),
    k.text(title, W / 2 - titleW / 2, 154, titleW, 44, { size: 28, bold: true, color: "#ffffff", spacing: 1 }),
    k.rect(0, H - 34, W, 34, TEAL),
    k.text("প্রবেশপত্র ব্যতীত পরীক্ষা কক্ষে প্রবেশ নিষেধ।", 0, H - 34, W, 34, { size: 19, bold: true, color: "#ffffff" }),
  ];
};

/** সাধারণ (রেডিমেড তালিকায়; ডিফল্ট = আধুনিক) - সাদামাটা কালো-সাদা, বর্ডারসহ। QR ও ছবি নেই (আগে ছিল, বাদ দেওয়া হয়েছে) -
 * তথ্য-ফিল্ড তাই পুরো প্রস্থ জুড়ে বসে। নিচে শুধু মুহতামিমের স্বাক্ষর (আগে
 * পরীক্ষার্থী + পরীক্ষা নিয়ন্ত্রক দুটো ছিল)। */
const plain = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const rows = buildFieldRows(k, fields, { x: 36, width: 646, topY: 174, bottomLimit: 446, labelW: 175 });

  return {
    id: -201,
    key: "admit-plain",
    type: "ADMIT_CARD",
    name: "সাধারণ",
    description: "সাদামাটা কালো-সাদা প্রবেশপত্র",
    width: W,
    height: H,
    watermarkBox: { x: 36, y: 174, width: 646, height: 272 },
    background: { color: "#ffffff" },
    layers: [
      ...plainChrome(k, "প্রবেশপত্র"),
      examTitle(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 130, W - 120, 26, { size: 20, bold: true })),
      k.line(24, 160, W - 48, "#111827", 1.5),
      ...rows,
      // ডানপাশে - রেখাটা লেবেলের টেক্সটের প্রস্থের কাছাকাছি (বক্সের মতো চওড়া নয়),
      // তাই টেক্সটের ঠিক নিচেই বসে, আলগা ফাঁকা না রেখে।
      k.line(W - 141, 460, 105, "#111827", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 141, 464, 105, 20, { size: 18, color: "#111827" }),
    ],
  };
};

/** ফরমাল ব্লু - নেভি হেডার ব্যান্ড, মাঝে পিল-শিরোনাম, হালকা নীল তথ্য-প্যানেল। QR ও
 * ছবি নেই, শুধু মুহতামিমের স্বাক্ষর (ডানে) - plain()-এর মতোই। */
const formalBlue = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const rows = buildFieldRows(k, fields, {
    x: 44,
    width: 630,
    topY: 208,
    bottomLimit: 436,
    labelW: 175,
    maxValueSize: 28,
    labelColor: "#1e3a8a",
    ruleColor: "#93b4f0",
  });

  return {
    id: -202,
    key: "admit-formal-blue",
    type: "ADMIT_CARD",
    name: "ফরমাল ব্লু",
    description: "নেভি হেডার ব্যান্ড ও তথ্য-প্যানেল",
    width: W,
    height: H,
    watermarkBox: { x: 24, y: 190, width: 670, height: 270 },
    background: { color: "#ffffff" },
    layers: [
      ...formalBlueChrome(k, "প্রবেশপত্র"),
      examTitle(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 150, W - 120, 28, { size: 19, bold: true, color: "#1d4ed8" })),
      k.rect(24, 190, 670, 270, "#f1f6ff", { stroke: "#cfe0ff", strokeWidth: 1, radius: 10 }),
      ...rows,
      k.line(W - 180, 450, 140, "#1d4ed8", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 180, 454, 140, 20, { size: 18, color: "#0b2a5b" }),
    ],
  };
};

/** ইসলামিক গ্রিন - দ্বৈত সবুজ-সোনালি ফ্রেম, কোণায় অলংকার, বিসমিল্লাহ। QR ও ছবি নেই,
 * শুধু মুহতামিমের স্বাক্ষর (ডানে) - plain()-এর মতোই। */
const islamicGreen = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const corners = [
    [22, 22],
    [W - 22, 22],
    [22, H - 22],
    [W - 22, H - 22],
  ].map(([cx, cy]) => k.diamond(cx, cy, 12, "#c9a24b"));
  const rows = buildFieldRows(k, fields, {
    x: 44,
    width: 630,
    topY: 210,
    bottomLimit: 440,
    labelW: 175,
    maxValueSize: 28,
    labelColor: "#0a4d31",
    ruleColor: "#c9a24b",
  });

  return {
    id: -203,
    key: "admit-islamic-green",
    type: "ADMIT_CARD",
    name: "ইসলামিক গ্রিন",
    description: "সবুজ-সোনালি দ্বৈত ফ্রেম ও বিসমিল্লাহ",
    width: W,
    height: H,
    watermarkBox: { x: 44, y: 204, width: 630, height: 242 },
    background: { color: "#fbfaf2" },
    layers: [
      k.rect(8, 8, W - 16, H - 16, "transparent", { stroke: "#0a4d31", strokeWidth: 3 }),
      k.rect(16, 16, W - 32, H - 32, "transparent", { stroke: "#c9a24b", strokeWidth: 1 }),
      ...corners,
      k.text("بسم الله الرحمن الرحيم", 0, 20, W, 28, { size: 19, color: "#8a6a1f" }),
      k.logo(46, 56, 76),
      k.text("{{madrasa_name}}", 134, 54, W - 268, 40, { size: 29, bold: true, color: "#0a4d31" }),
      k.text("{{madrasa_address}}", 134, 96, W - 268, 22, { size: 15, color: "#5b6b5f" }),
      k.line(60, 142, 160, "#c9a24b", 1.5),
      k.line(W - 220, 142, 160, "#c9a24b", 1.5),
      k.rect(W / 2 - 130, 122, 260, 44, "#0a4d31", { radius: 4 }),
      k.text("প্রবেশপত্র", W / 2 - 130, 122, 260, 44, { size: 25, bold: true, color: "#ffffff", spacing: 1 }),
      examTitle(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 172, W - 120, 26, { size: 18, bold: true, color: "#8a6a1f" })),
      ...rows,
      k.line(W - 176, 452, 140, "#0a4d31", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 176, 456, 140, 20, { size: 18, color: "#0a4d31" }),
    ],
  };
};

/** ঐতিহ্যবাহী ইসলামিক - ক্রিম জমিনে দ্বৈত ফ্রেম ও তারকা-অলংকার, মাঝে লোগো-মেডালিয়ন,
 * সবুজ ফিতা-শিরোনাম, তথ্য-ফিল্ডগুলো সূক্ষ্ম সোনালি বিন্দু-রেখায়। QR/ছবি নেই -
 * অন্য ডিজাইনের মতোই শুধু মুহতামিমের স্বাক্ষর। */
const heritage = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const rows = buildFieldRows(k, fields, {
    x: 58,
    width: W - 116,
    topY: 252,
    bottomLimit: 436,
    labelW: 175,
    maxValueSize: 26,
    labelColor: T.green,
    ruleColor: T.gold,
  });

  return {
    id: -205,
    key: "admit-heritage",
    type: "ADMIT_CARD",
    name: "ঐতিহ্যবাহী ইসলামিক",
    description: "ক্রিম জমিনে দ্বৈত সবুজ-সোনালি ফ্রেম ও আট-কোণা তারকা অলংকার",
    width: W,
    height: H,
    watermarkBox: { x: 58, y: 240, width: W - 116, height: 206 },
    background: { color: T.cream },
    layers: [
      ...heritageFrame(k, W, H, 0.85),
      k.text(T.bismillah, 0, 26, W, 26, { size: 20, color: T.gold }),
      ...logoMedallion(k, 96, 66, 52),
      k.text("{{madrasa_name}}", 150, 60, W - 300, 38, { size: 28, bold: true, color: T.green }),
      k.text("{{madrasa_address}}", 150, 98, W - 300, 22, { size: 14.5, color: T.muted }),
      ...ornamentDivider(k, W / 2, 138, 360, 10),
      ...titleRibbon(k, "প্রবেশপত্র", W / 2 - 120, 154, 240, 40, 26),
      examTitle(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 206, W - 120, 28, { size: 19, bold: true, color: T.gold })),
      ...rows,
      k.line(W - 182, 454, 140, T.green, 1.5),
      k.text("মুহতামিমের স্বাক্ষর", W - 182, 458, 140, 20, { size: 17, bold: true, color: T.green }),
    ],
  };
};

/** টিল সেমিস্টার - টিল হেডার (গোল লোগো, নরম ঢেউয়ের কিনারা), হালকা নীল জমিন, রঙিন
 * পিল-শিরোনাম, বিন্দু-রেখার তথ্য-ঘর, নিচে টিল ফুটার।
 * তথ্য-ফিল্ড (কোনটা দেখাবে) অন্য ডিজাইনের মতোই branding সেটিংস মানে। */
const tealSemester = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const INK = TEAL_INK;

  const areaX = 40;
  const areaW = W - 100;
  // "নীল ঢেউ"-এর মতোই বড় লেখা: নাম/পিতার নাম পুরো সারিতে, বাকিগুলো জোড়ায়।
  const rows = buildPairedFieldRows(k, fields, { x: areaX, width: areaW, topY: 252, bottomLimit: 428, labelColor: INK, ruleColor: "#4b7f90", bold: false });

  return {
    id: -206,
    key: "admit-teal-semester",
    type: "ADMIT_CARD",
    name: "আধুনিক",
    description: "টিল হেডার, নরম ঢেউ, রঙিন শিরোনাম ও হালকা নীল জমিন",
    width: W,
    height: H,
    // তথ্য-ঘরগুলোর জায়গা (পরীক্ষার নাম থেকে স্বাক্ষরের রেখা পর্যন্ত)।
    // y ৩০px উপরে সরানো - ইউজার ওয়াটারমার্ক আরেকটু উপরে চেয়েছেন (মাঝ ≈ ৩১৭px)।
    watermarkBox: { x: areaX, y: 228, width: areaW, height: 178 },
    isDefault: true,
    background: { color: "#ffffff" },
    layers: [
      ...tealSemesterChrome(k, "প্রবেশপত্র"),
      examTitle(shrink(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 213, W - 120, 32, { size: 23, bold: true, color: TEAL }))),
      ...rows,
      k.rect(W - 46, 264, 28, 146, "#f7e7a8", { radius: 14 }),
      k.rect(W - 40, 300, 16, 104, "#f5a623", { radius: 8 }),
      k.line(58, 436, 150, "#4b7f90", 1),
      k.text("শ্রেণি শিক্ষকের স্বাক্ষর", 38, 438, 190, 25, { size: 18, color: INK }),
      k.line(W - 210, 436, 150, "#4b7f90", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 230, 438, 190, 25, { size: 18, color: INK }),
    ],
  };
};

/** id অনুযায়ী বিল্ট-ইন প্রবেশপত্র ডিজাইনের যেকোনোটা লাইভ ফিল্ড-সেটিংসসহ বানায় -
 * useDocumentLayout এটাই কল করে ADMIT_CARD-এ কোনো DB টেমপ্লেট বাছা না থাকলে (id
 * null/undefined বা এগুলোর কোনো একটার ঋণাত্মক id)। */
const COLOURED_ADMIT_CARD_BUILDERS: Record<number, (fields: AdmitCardFieldSetting[]) => BuiltinDesign> = {
  [-202]: formalBlue,
  [-206]: tealSemester,
  [-207]: blueWave,
  [-208]: blueBorder,
};

const PLAIN_ADMIT_CARD_ID = -201;
/** কোনো ডিজাইন বাছা না থাকলে (null/অচেনা id) - "আধুনিক"। */
const DEFAULT_ADMIT_CARD_ID = -206;

/** id-টা "সাধারণ" ডিজাইনে গিয়ে পড়ে কি না (শুধু স্পষ্টভাবে বাছলে; null/অচেনা id = আধুনিক) -
 * পাতার ডিফল্ট মার্জিন এটার ওপর নির্ভর করে (দেখুন getReportDefaultMargins)। */
export const isPlainAdmitCardDesign = (id: number | null | undefined): boolean => id === PLAIN_ADMIT_CARD_ID;

export const buildAdmitCardDesign = (
  id: number | null | undefined,
  fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS,
): BuiltinDesign =>
  (isPlainAdmitCardDesign(id)
    ? plain
    : (id != null ? COLOURED_ADMIT_CARD_BUILDERS[id] : undefined) ?? COLOURED_ADMIT_CARD_BUILDERS[DEFAULT_ADMIT_CARD_ID])(
    fields,
  );

/** ড্রপডাউনের ক্রম: নতুন দুটি আগে, "সাধারণ" সবার শেষে (ডিফল্ট "আধুনিক" আলাদা অপশন হিসেবে উপরে থাকে)। */
export const ADMIT_CARD_DESIGNS: BuiltinDesign[] = [
  blueWave(),
  blueBorder(),
  tealSemester(),
  formalBlue(),
  plain(),
];

/* ------------------------------ পরীক্ষার নিয়মাবলী ------------------------------ */

export type AdmitRulesSignature = {
  label: string;
  /** স্বাক্ষরের ছবি - না থাকলে শুধু দাগ ও লেখা। */
  image?: string | null;
  /** ছবির উচ্চতা (কার্ডের px)। */
  imageHeight?: number;
};

export type AdmitRulesContent = {
  title: string;
  /** নিয়মগুলোর টেমপ্লেট ({{token}} ও লাইন-ভাঙা সহ)। */
  body: string;
  /** লেখার মাপ (px) - কলার মেপে ঠিক করে যাতে bodyBox-এ আঁটে। */
  bodySize: number;
  /** বাঁয়ে ও ডানে। */
  signatures: [AdmitRulesSignature, AdmitRulesSignature];
};

export const ADMIT_RULES_LINE_HEIGHT = 1.5;

const RULES_SPECS: Record<number, RulesSpec> = {
  [-201]: {
    chrome: (k, title) => [...plainChrome(k, title, 300), k.line(24, 160, W - 48, "#111827", 1.5)],
    x: 36, width: W - 72, top: 168, signY: 460, ink: "#111827", accent: "#111827",
  },
  [-202]: {
    chrome: (k, title) => formalBlueChrome(k, title, 310),
    x: 42, width: W - 84, top: 180, signY: 460, ink: "#0b2a5b", accent: "#1d4ed8",
    panel: { fill: "#f1f6ff", stroke: "#cfe0ff" },
  },
  [-206]: {
    chrome: (k, title) => tealSemesterChrome(k, title, 290),
    x: 36, width: W - 72, top: 212, signY: 436, ink: TEAL_INK, accent: "#4b7f90",
  },
  [-207]: BLUE_WAVE_RULES,
  [-208]: BLUE_BORDER_RULES,
};

const SIGN_W = 190;

/**
 * "পরীক্ষার নিয়মাবলী" - প্রবেশপত্রের হুবহু একই ডিজাইন ও মাপ (একই id), শুধু তথ্য-ফিল্ডের জায়গায়
 * নিয়মগুলো। `bodyBox` = নিয়মের লেখার জায়গা; কলার এতে আঁটে এমন bodySize মেপে দেয়।
 */
export const buildAdmitRulesDesign = (
  id: number | null | undefined,
  content: AdmitRulesContent,
): BuiltinDesign & { bodyBox: WatermarkBox } => {
  const designId = id != null && RULES_SPECS[id] ? id : DEFAULT_ADMIT_CARD_ID;
  const spec = RULES_SPECS[designId];
  const k = createKit();
  const imageH = Math.max(0, ...content.signatures.map((s) => (s.image ? (s.imageHeight ?? 30) : 0)));
  const bodyBox = {
    x: spec.x,
    y: spec.top,
    width: spec.width,
    height: spec.signY - imageH - (spec.panel ? 18 : 8) - spec.top,
  };
  const signXs = [spec.x, spec.x + spec.width - SIGN_W];

  return {
    id: designId,
    key: `admit-rules${designId}`,
    type: "ADMIT_CARD",
    name: content.title,
    description: "",
    width: W,
    height: H,
    background: { color: "#ffffff" },
    watermarkBox: bodyBox,
    bodyBox,
    layers: [
      ...spec.chrome(k, content.title),
      ...(spec.panel
        ? [k.rect(24, spec.top - 10, W - 48, bodyBox.height + 20, spec.panel.fill, { stroke: spec.panel.stroke, strokeWidth: 1, radius: 10 })]
        : []),
      k.text(content.body, bodyBox.x, bodyBox.y, bodyBox.width, bodyBox.height, {
        size: content.bodySize,
        color: spec.ink,
        align: "left",
        wrap: true,
        block: true,
        lineHeight: ADMIT_RULES_LINE_HEIGHT,
      }),
      ...content.signatures.flatMap((sign, i) => [
        ...(sign.image
          ? [k.image(sign.image, signXs[i], spec.signY - (sign.imageHeight ?? 30) - 1, SIGN_W, sign.imageHeight ?? 30, {})].map(
              (layer) => ({ ...layer, content: { src: sign.image, fit: "contain", alt: "" } }),
            )
          : []),
        ...(spec.signBand ? [] : [k.line(signXs[i] + 15, spec.signY, SIGN_W - 30, spec.accent, 1)]),
        k.text(sign.label, signXs[i], spec.signY + (spec.signBand ? 17 : 4), SIGN_W, spec.signBand ? 34 : 22, {
          size: spec.signBand ? 20 : 15,
          bold: spec.signBand,
          color: spec.signBand ? spec.accent : spec.ink,
        }),
      ]),
    ],
  };
};
