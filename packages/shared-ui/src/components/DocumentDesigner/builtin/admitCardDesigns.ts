import { createKit, type Kit } from "./kit";
import type { BuiltinDesign } from "./types";
import { HERITAGE as T, heritageFrame, logoMedallion, ornamentDivider, titleRibbon } from "./heritage";

/**
 * প্রবেশপত্র - ল্যান্ডস্কেপ 190 × 132 mm (718 × 499 px)।
 *
 * এই মাপে বানানোর কারণ: A4 পোর্ট্রেটে ঠিক ২টি উপর-নিচে বসে - প্রতিটি A4-এর
 * অর্ধেক - আবার A5 ল্যান্ডস্কেপে একটি ১০০% মাপে বসে। পাতার ডিফল্ট মার্জিন:
 * সাধারণ ডিজাইনে চার পাশে ৫ মিমি, বাকি ডিজাইনে ০ (দেখুন getReportDefaultMargins)।
 */
export const ADMIT_CARD_WIDTH = 718;
export const ADMIT_CARD_HEIGHT = 499;
const W = ADMIT_CARD_WIDTH;
const H = ADMIT_CARD_HEIGHT;

/** "লেবেল ........ মান" সারি - বাম দিকে লেবেল, ডানে বোল্ড মান, নিচে বিন্দু-রেখা। */
const fieldRow = (
  k: Kit,
  label: string,
  token: string,
  x: number,
  y: number,
  width: number,
  o: { labelW?: number; labelColor?: string; ruleColor?: string; size?: number; labelSize?: number; height?: number } = {},
) => {
  const labelW = o.labelW ?? 132;
  const height = o.height ?? 28;
  return [
    k.text(label, x, y, labelW, height, { size: o.labelSize ?? 14, color: o.labelColor ?? "#374151", align: "left" }),
    k.text(`: ${token}`, x + labelW, y, width - labelW, height, {
      size: o.size ?? 16.5,
      align: "left",
      style: { borderBottom: `1px dotted ${o.ruleColor ?? "#6b7280"}` },
    }),
  ];
};

/** "ডিফল্ট (সাধারণ)" ডিজাইনের তথ্য-ফিল্ড - কোনটা দেখাবে/কোন ক্রমে তা মাদরাসার
 * branding-এ সংরক্ষিত (দেখুন admin/.../brandingApi.ts-এর admit_card_fields,
 * backend/.../settings.constants.ts-এর ADMIT_CARD_FIELD_KEYS - এই তিন জায়গায়
 * একই কী-লিস্ট, MARKSHEET_FIELD_KEYS-এর মতোই)। চারটা বিল্ট-ইন ডিজাইনই এই একই
 * সেটিংস মেনে চলে (দেখুন buildFieldRows ও buildAdmitCardDesign)। */
export const ADMIT_CARD_FIELD_KEYS = [
  "student_name",
  "father_name",
  "class_name",
  "roll",
  "registration_no",
  "academic_year",
] as const;

export type AdmitCardFieldSetting = { key: string; visible: boolean };

export const DEFAULT_ADMIT_CARD_FIELDS: AdmitCardFieldSetting[] = ADMIT_CARD_FIELD_KEYS.map((key) => ({
  key,
  visible: true,
}));

const FIELD_ROW_DEFS: Record<string, { label: string; token: string }> = {
  student_name: { label: "পরীক্ষার্থীর নাম", token: "{{student_name}}" },
  father_name: { label: "পিতার নাম", token: "{{father_name}}" },
  class_name: { label: "শ্রেণি", token: "{{class_name}}" },
  roll: { label: "রোল নম্বর", token: "{{roll}}" },
  registration_no: { label: "রেজি. নম্বর", token: "{{registration_no}}" },
  academic_year: { label: "শিক্ষাবর্ষ", token: "{{academic_year}}" },
};

/** কয়টা ফিল্ড দৃশ্যমান তার ওপর ভিত্তি করে `topY`-`bottomLimit` বাজেট সমান ভাগ হয়ে
 * সারির ফাঁক ও ফন্ট সাইজ বসায় - কম ফিল্ড দেখালে বাকিগুলো এমনিই বড় হয়ে আসে, ৬টাই
 * দেখালে (ডিফল্ট) যতটা বড় নিরাপদে আঁটে ততটাই। চারটা বিল্ট-ইন ডিজাইনই এই একই
 * হেল্পার ব্যবহার করে, শুধু জ্যামিতি/রং আলাদা। */
const buildFieldRows = (
  k: Kit,
  fields: AdmitCardFieldSetting[],
  o: {
    x: number;
    width: number;
    topY: number;
    bottomLimit: number;
    labelW: number;
    maxSpacing?: number;
    maxValueSize?: number;
    labelColor?: string;
    ruleColor?: string;
  },
) => {
  const visibleKeys = fields.filter((f) => f.visible && FIELD_ROW_DEFS[f.key]).map((f) => f.key);
  const count = Math.max(visibleKeys.length, 1);
  const spacing = Math.min(o.maxSpacing ?? 58, (o.bottomLimit - o.topY) / count);
  const rowHeight = spacing - 6;
  const valueSize = Math.min(o.maxValueSize ?? 32, Math.round(rowHeight / 1.3));
  const labelSize = Math.round(valueSize * 0.86);
  return visibleKeys.flatMap((key, index) => {
    const def = FIELD_ROW_DEFS[key];
    return fieldRow(k, def.label, def.token, o.x, o.topY + index * spacing, o.width, {
      size: valueSize,
      labelSize,
      labelW: o.labelW,
      height: rowHeight,
      labelColor: o.labelColor,
      ruleColor: o.ruleColor,
    });
  });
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
      k.rect(4, 4, W - 8, H - 8, "transparent", { stroke: "#111827", strokeWidth: 2 }),
      k.logo(34, 8, 80),
      k.text("{{madrasa_name}}", 124, 12, W - 216, 38, { size: 28, bold: true }),
      k.text("{{madrasa_address}}", 124, 52, W - 216, 22, { size: 18, color: "#374151" }),
      k.rect(W / 2 - 115, 80, 230, 42, "transparent", { stroke: "#111827", strokeWidth: 1.5, radius: 4 }),
      k.text("প্রবেশপত্র", W / 2 - 115, 80, 230, 42, { size: 26, bold: true }),
      k.text("{{exam_name}} — {{exam_year}}", 60, 130, W - 120, 26, { size: 20, bold: true }),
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
      k.rect(0, 0, W, 116, "linear-gradient(120deg,#0b2a5b 0%,#1d4ed8 100%)"),
      k.circle(20, 12, 92, "#ffffff", { stroke: "#93c5fd", strokeWidth: 2 }),
      k.logo(28, 20, 76),
      k.text("{{madrasa_name}}", 138, 18, W - 268, 44, { size: 30, bold: true, color: "#ffffff" }),
      k.text("{{madrasa_address}}", 138, 64, W - 268, 24, { size: 16, color: "#c7dcff" }),
      k.rect(W / 2 - 125, 92, 250, 44, "#ffffff", { stroke: "#1d4ed8", strokeWidth: 2, radius: 22 }),
      k.text("প্রবেশপত্র", W / 2 - 125, 92, 250, 44, { size: 25, bold: true, color: "#0b2a5b", spacing: 1 }),
      k.text("{{exam_name}}  —  {{exam_year}}", 60, 150, W - 120, 28, { size: 19, bold: true, color: "#1d4ed8" }),
      k.rect(24, 190, 670, 270, "#f1f6ff", { stroke: "#cfe0ff", strokeWidth: 1, radius: 10 }),
      ...rows,
      k.line(W - 180, 450, 140, "#1d4ed8", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 180, 454, 140, 20, { size: 18, color: "#0b2a5b" }),
      k.rect(0, H - 8, W, 8, "#0b2a5b"),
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
      k.text("{{exam_name}}  —  {{exam_year}}", 60, 172, W - 120, 26, { size: 18, bold: true, color: "#8a6a1f" }),
      ...rows,
      k.line(W - 176, 452, 140, "#0a4d31", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 176, 456, 140, 20, { size: 18, color: "#0a4d31" }),
    ],
  };
};

/** মডার্ন সাইডবার - বাঁয়ে টিল প্যানেলে বড় লোগো, ডানে বড় শিরোনাম ও তথ্য। QR ও ছবি
 * নেই (আগে টিল প্যানেলে ছিল, বাদ দেওয়ায় লোগো অনেক বড় করে বসানো হয়েছে); নিচে
 * শুধু মুহতামিমের স্বাক্ষর - plain()-এর মতোই। */
const modernSidebar = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const SIDEBAR_W = 230;
  const rows = buildFieldRows(k, fields, {
    x: SIDEBAR_W + 26,
    width: W - SIDEBAR_W - 56,
    topY: 132,
    bottomLimit: 440,
    labelW: 170,
    labelColor: "#0f766e",
    ruleColor: "#b7e4dd",
  });

  return {
    id: -204,
    key: "admit-modern-sidebar",
    type: "ADMIT_CARD",
    name: "মডার্ন সাইডবার",
    description: "বাঁয়ে টিল প্যানেল, ডানে তথ্য-গ্রিড",
    width: W,
    height: H,
    watermarkBox: { x: SIDEBAR_W + 26, y: 132, width: W - SIDEBAR_W - 56, height: 308 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, SIDEBAR_W, H, "linear-gradient(180deg,#0f766e 0%,#115e59 100%)"),
      k.circle(45, 36, 140, "#ffffff"),
      k.logo(57, 48, 116),
      k.text("{{madrasa_name}}", 12, 200, SIDEBAR_W - 24, 72, {
        size: 19,
        bold: true,
        color: "#ffffff",
        wrap: true,
        lineHeight: 1.3,
      }),
      k.text("শিক্ষাবর্ষ {{academic_year}}", 12, 320, SIDEBAR_W - 24, 26, { size: 15, color: "#ccfbf1" }),
      k.text("{{madrasa_address}}", 16, 356, SIDEBAR_W - 32, 100, {
        size: 12,
        color: "#99f6e4",
        wrap: true,
        lineHeight: 1.3,
        valign: "top",
      }),
      k.text("প্রবেশপত্র", SIDEBAR_W + 26, 26, 300, 48, { size: 36, bold: true, color: "#134e4a", align: "left" }),
      k.text("{{exam_name}}  —  {{exam_year}}", SIDEBAR_W + 26, 80, W - SIDEBAR_W - 56, 26, {
        size: 18,
        color: "#4b5563",
        align: "left",
      }),
      k.rect(SIDEBAR_W + 26, 114, 64, 4, "#14b8a6", { radius: 2 }),
      ...rows,
      k.line(W - 150, 452, 110, "#134e4a", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 150, 456, 110, 20, { size: 16, color: "#134e4a" }),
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
      k.text("{{exam_name}}  —  {{exam_year}}", 60, 206, W - 120, 28, { size: 19, bold: true, color: T.gold }),
      ...rows,
      k.line(W - 182, 454, 140, T.green, 1.5),
      k.text("মুহতামিমের স্বাক্ষর", W - 182, 458, 140, 20, { size: 17, bold: true, color: T.green }),
    ],
  };
};

/** টিল সেমিস্টার - টিল হেডার (সাদা লোগো-ট্যাব, ছেঁড়া-কাগজের কিনারা), হালকা নীল জমিন, রঙিন
 * পিল-শিরোনাম, সেমিস্টার-চিপ (টিক দেওয়ার চেকবক্সসহ), বিন্দু-রেখার তথ্য-ঘর, নিচে টিল ফুটার।
 * তথ্য-ফিল্ড (কোনটা দেখাবে) অন্য ডিজাইনের মতোই branding সেটিংস মানে: নাম/পিতার নাম পুরো
 * প্রস্থে, বাকিগুলো এক সারিতে তিনটা করে। */
const tealSemester = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const TEAL = "#0e6b86";
  const INK = "#0b3a4a";

  // ছেঁড়া কিনারা - নিচের দিকে এলোমেলো ধাঁচের জিগজ্যাগ।
  const tear = [128, 136, 129, 138, 127, 135, 130, 139, 128, 134, 131, 137];
  const pts: string[] = ["0 0", "100% 0"];
  const steps = 48;
  for (let i = steps; i >= 0; i--) {
    pts.push(`${((i / steps) * 100).toFixed(2)}% ${tear[i % tear.length]}px`);
  }
  const header = k.rect(0, 0, W, 140, TEAL, { style: { clipPath: `polygon(${pts.join(",")})` } });

  const visible = fields.filter((f) => f.visible && FIELD_ROW_DEFS[f.key]).map((f) => f.key);
  const wide: string[] = visible.filter((key) => key === "student_name" || key === "father_name");
  const narrow = visible.filter((key) => !wide.includes(key));
  const areaX = 40;
  const areaW = W - 100;
  const rowH = 34;
  let y = 288;
  const rows = [] as ReturnType<typeof fieldRow>;
  wide.forEach((key) => {
    const def = FIELD_ROW_DEFS[key];
    rows.push(...fieldRow(k, def.label, def.token, areaX, y, areaW, { labelW: 140, height: rowH - 4, size: 18, labelSize: 16, labelColor: INK, ruleColor: "#4b7f90" }));
    y += rowH;
  });
  const cellW = areaW / 3;
  for (let i = 0; i < narrow.length; i += 3) {
    narrow.slice(i, i + 3).forEach((key, j) => {
      const def = FIELD_ROW_DEFS[key];
      rows.push(...fieldRow(k, def.label, def.token, areaX + j * cellW, y, cellW - 14, { labelW: 76, height: rowH - 4, size: 16, labelSize: 14, labelColor: INK, ruleColor: "#4b7f90" }));
    });
    y += rowH;
  }

  const chip = (label: string, x: number, w: number, color: string) => [
    k.rect(x, 216, 24, 24, "#ffffff", { stroke: "#e0453a", strokeWidth: 1.5, radius: 5 }),
    k.rect(x + 30, 214, w, 28, color, { radius: 4 }),
    k.text(label, x + 30, 214, w, 28, { size: 16, bold: true, color: "#ffffff" }),
  ];

  return {
    id: -206,
    key: "admit-teal-semester",
    type: "ADMIT_CARD",
    name: "আধুনিক",
    description: "টিল হেডার, ছেঁড়া কিনারা, রঙিন সেমিস্টার-চিপ ও হালকা নীল জমিন",
    width: W,
    height: H,
    // তথ্য-ঘরগুলোর জায়গা (তারিখের সারি থেকে স্বাক্ষরের রেখা পর্যন্ত)।
    // y ৩০px উপরে সরানো - ইউজার ওয়াটারমার্ক আরেকটু উপরে চেয়েছেন (মাঝ ≈ ৩১৭px)।
    watermarkBox: { x: areaX, y: 228, width: areaW, height: 178 },
    isDefault: true,
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, "linear-gradient(180deg,#ffffff 0%,#e3f3fb 55%,#c9e6f4 100%)"),
      // ওয়াটারমার্ক ডিজাইনে আঁকা নয় - প্রিন্টে CardSheet প্রতিটি কার্ডের watermarkBox-এ প্রতিষ্ঠানের ওয়াটারমার্ক বসায়।
      header,
      k.rect(16, 0, 94, 108, "#ffffff", { style: { borderRadius: "0 0 8px 8px" } }),
      k.logo(24, 10, 78),
      k.text("{{madrasa_name}}", 126, 14, W - 146, 50, { size: 30, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.1 }),
      k.rect(126, 74, W - 150, 32, "#ffffff", { radius: 16 }),
      k.text("{{madrasa_address}}", 140, 74, W - 178, 32, { size: 15, bold: true, color: INK, align: "left" }),
      k.rect(W / 2 - 134, 150, 268, 52, "#f5b21b", { radius: 26 }),
      k.rect(W / 2 - 124, 152, 248, 48, "#f28a1b", { radius: 24 }),
      k.rect(W / 2 - 108, 154, 216, 44, TEAL, { radius: 22 }),
      k.text("প্রবেশপত্র", W / 2 - 108, 154, 216, 44, { size: 28, bold: true, color: "#ffffff", spacing: 1 }),
      ...chip("১ম সেমিস্টার", 34, 118, "#a3239a"),
      ...chip("২য় সেমিস্টার", 214, 118, "#2b2f8f"),
      ...chip("বার্ষিক", 394, 76, "#f28a1b"),
      ...chip("টেস্ট পরীক্ষা", 510, 112, "#6fb83a"),
      k.text("{{exam_name}}  —  {{exam_year}}", 40, 252, 380, 28, { size: 19, bold: true, color: TEAL, align: "left" }),
      k.text("তারিখ :", W - 250, 250, 70, 30, { size: 17, bold: true, color: INK, align: "right" }),
      k.rect(W - 172, 250, 136, 30, "transparent", { stroke: "#6b8f9c", strokeWidth: 1, radius: 5 }),
      ...rows,
      k.rect(W - 46, 292, 28, 118, "#f7e7a8", { radius: 14 }),
      k.rect(W - 40, 322, 16, 82, "#f5a623", { radius: 8 }),
      k.line(58, 436, 150, "#4b7f90", 1),
      k.text("শ্রেণি শিক্ষকের স্বাক্ষর", 38, 440, 190, 22, { size: 15, color: INK }),
      k.line(W - 210, 436, 150, "#4b7f90", 1),
      k.text("মুহতামিমের স্বাক্ষর", W - 230, 440, 190, 22, { size: 15, color: INK }),
      k.rect(0, H - 34, W, 34, TEAL),
      k.text("প্রবেশপত্র ব্যতীত পরীক্ষা কক্ষে প্রবেশ নিষেধ।", 0, H - 34, W, 34, { size: 19, bold: true, color: "#ffffff" }),
    ],
  };
};

/** id অনুযায়ী চারটা বিল্ট-ইন প্রবেশপত্র ডিজাইনের যেকোনোটা লাইভ ফিল্ড-সেটিংসসহ বানায় -
 * useDocumentLayout এটাই কল করে ADMIT_CARD-এ কোনো DB টেমপ্লেট বাছা না থাকলে (id
 * null/undefined বা এই চারটার কোনো একটার ঋণাত্মক id)। */
const COLOURED_ADMIT_CARD_BUILDERS: Record<number, (fields: AdmitCardFieldSetting[]) => BuiltinDesign> = {
  [-202]: formalBlue,
  [-204]: modernSidebar,
  [-206]: tealSemester,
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

export const ADMIT_CARD_DESIGNS: BuiltinDesign[] = [plain(), tealSemester(), formalBlue(), modernSidebar()];
