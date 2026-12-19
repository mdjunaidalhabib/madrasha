import { createKit, type Kit } from "./kit";
import type { DocumentLayer } from "../types";
import type { BuiltinDesign } from "./types";

/**
 * আইডি কার্ড - CR80 পোর্ট্রেট (54 × 85.6 mm = 204 × 324 px), ছাপার পর কেটে
 * ল্যামিনেট করার আসল মাপ। ব্র্যান্ডিং টোকেন ({{madrasa_name}}, {{madrasa_address}},
 * madrasa_logo) রেন্ডারের সময় মাদরাসার সেটিং থেকে row-তে যোগ হয়।
 */
export const ID_CARD_WIDTH = 204;
export const ID_CARD_HEIGHT = 324;
const W = ID_CARD_WIDTH;
const H = ID_CARD_HEIGHT;

/** সাধারণ - সাদামাটা, অন্যান্য রিপোর্টের মতো কালো-সাদা (রেডিমেড তালিকায়; ডিফল্ট = ডিপ ব্লু ক্লাসিক)। */
const plain = (): BuiltinDesign => {
  const k = createKit();
  return {
    id: -101,
    key: "id-plain",
    type: "ID_CARD",
    name: "সাধারণ",
    description: "সাদামাটা কালো-সাদা আইডি কার্ড",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 210, width: W - 24, height: 92 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(3, 3, W - 6, H - 6, "transparent", { stroke: "#1f2937", strokeWidth: 1, radius: 6 }),
      ...k.logoBadge(12, 12, 34),
      k.text("{{madrasa_name}}", 52, 8, 142, 30, { size: 13.5, bold: true, align: "left", wrap: true, lineHeight: 1.1 }),
      k.text("{{madrasa_address}}", 52, 39, 142, 13, { size: 9.5, color: "#4b5563", align: "left" }),
      k.line(12, 55, W - 24, "#1f2937", 1),
      k.text("পরিচয়পত্র", 12, 58, W - 24, 18, { size: 14, bold: true, spacing: 1 }),
      k.photo("image", (W - 78) / 2, 78, 78, 92, { border: "1px solid #1f2937" }),
      k.text("{{student_name}}", 8, 173, W - 16, 36, { size: 17, wrap: true, lineHeight: 1.05 }),
      k.text("শ্রেণি: {{class_name}}", 12, 210, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("রোল: {{roll}}", 12, 228.5, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("রেজি. নং: {{registration_no}}", 12, 247, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("পিতা: {{father_name}}", 12, 265.5, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("মোবাইল: {{guardian_phone}}", 12, 284, W - 24, 18, { size: 14.5, align: "left" }),
      k.line(12, 304, W - 24, "#9ca3af", 1),
      k.text("সেশন: {{academic_year}}", 12, 305, W - 24, 15, { size: 11.5, color: "#374151" }),
    ],
  };
};

/** সবুজ ইসলামিক - উপরে গাঢ় সবুজ ব্যান্ড, সোনালি রেখা, গোল ছবি। */
const emerald = (): BuiltinDesign => {
  const k = createKit();
  return {
    id: -102,
    key: "id-emerald",
    type: "ID_CARD",
    name: "ইসলামিক গ্রিন",
    description: "গাঢ় সবুজ ব্যান্ড ও সোনালি অলংকরণ",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 236, width: W - 24, height: 74 },
    background: { color: "#f7faf6" },
    layers: [
      k.rect(0, 0, W, 96, "linear-gradient(135deg,#0a4d31 0%,#137a4c 100%)"),
      k.rect(0, 96, W, 3, "#c9a24b"),
      ...k.logoBadge(14, 14, 40, { stroke: "#c9a24b", strokeWidth: 2 }),
      k.text("{{madrasa_name}}", 60, 11, 138, 34, { size: 14, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.15 }),
      k.text("{{madrasa_address}}", 60, 46, 138, 24, { size: 9.5, color: "#d7efe2", align: "left", wrap: true, lineHeight: 1.15, valign: "top" }),
      k.rect(46, 73, 112, 20, "#c9a24b", { radius: 10 }),
      k.text("পরিচয়পত্র", 46, 73, 112, 20, { size: 13, bold: true, color: "#0a4d31", spacing: 1 }),
      k.circle(58, 104, 88, "#ffffff", { stroke: "#c9a24b", strokeWidth: 3 }),
      k.photo("image", 62, 108, 80, 80, { borderRadius: "50%" }),
      k.qr("registration_no", 158, 108, 36, { background: "#ffffff", padding: 2 }),
      k.text("{{student_name}}", 6, 194, W - 12, 36, { size: 17, color: "#0a4d31", wrap: true, lineHeight: 1.05 }),
      k.line(72, 233, 60, "#c9a24b", 1.5),
      k.text("শ্রেণি", 14, 238, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{class_name}}", 78, 238, 118, 18, { size: 15, align: "left" }),
      k.text("রোল নং", 14, 256, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{roll}}", 78, 256, 118, 18, { size: 15, align: "left" }),
      k.text("রেজি. নং", 14, 274, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{registration_no}}", 78, 274, 118, 18, { size: 15, align: "left" }),
      k.text("পিতা", 14, 292, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{father_name}}", 78, 292, 118, 18, { size: 14, align: "left" }),
      k.rect(0, 311, W, 13, "#0a4d31"),
      k.text("শিক্ষাবর্ষ {{academic_year}}", 0, 311, W, 13, { size: 11, color: "#ffffff" }),
    ],
  };
};

/** রয়্যাল ব্লু - উপরে বাঁকানো নেভি হেডার, গোলাকৃতি ছবি ফ্রেম, চিপ-ধাঁচের তথ্য। */
const royal = (): BuiltinDesign => {
  const k = createKit();
  return {
    id: -103,
    key: "id-royal",
    type: "ID_CARD",
    name: "রয়্যাল ব্লু",
    description: "বাঁকানো নীল হেডার, আধুনিক তথ্য-ব্লক",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 234, width: W - 24, height: 72 },
    background: { color: "#ffffff" },
    layers: [
      k.circle(-58, -214, 320, "linear-gradient(160deg,#0b2a5b 0%,#1d4ed8 100%)"),
      k.circle(W - 40, -34, 84, "rgba(255,255,255,0.08)"),
      ...k.logoBadge(82, 8, 40, { stroke: "#93c5fd", strokeWidth: 2 }),
      k.text("{{madrasa_name}}", 6, 49, W - 12, 29, { size: 13.5, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.05 }),
      k.text("{{madrasa_address}}", 8, 78, W - 16, 12, { size: 9, color: "#c7dcff" }),
      k.photo("image", 62, 92, 80, 80, { borderRadius: 16, border: "4px solid #ffffff", boxShadow: "0 3px 10px rgba(11,42,91,0.35)" }),
      k.text("{{student_name}}", 6, 177, W - 12, 36, { size: 17, color: "#0b2a5b", wrap: true, lineHeight: 1.05 }),
      k.rect(68, 214, 68, 16, "#dbeafe", { radius: 8 }),
      k.text("শিক্ষার্থী", 68, 214, 68, 16, { size: 10.5, color: "#1d4ed8", bold: true }),
      k.rect(12, 234, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("শ্রেণি", 18, 236, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{class_name}}", 18, 249, 78, 18, { size: 15, align: "left" }),
      k.rect(104, 234, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("রোল", 110, 236, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{roll}}", 110, 249, 78, 18, { size: 15, align: "left" }),
      k.rect(12, 272, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("রেজি. নং", 18, 274, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{registration_no}}", 18, 287, 78, 18, { size: 15, align: "left" }),
      k.rect(104, 272, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("পিতা", 110, 274, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{father_name}}", 110, 287, 78, 18, { size: 14, align: "left" }),
      k.rect(0, 308, W, 16, "#0b2a5b"),
      k.text("সেশন {{academic_year}}  •  {{guardian_phone}}", 0, 308, W, 16, { size: 11, color: "#ffffff" }),
    ],
  };
};

/** আধুনিক টিল - কোনাকুনি কাটা হেডার, তথ্য-চিপ, নিচে ফুটার স্ট্রিপ। */
const modern = (): BuiltinDesign => {
  const k = createKit();
  return {
    id: -105,
    key: "id-modern",
    type: "ID_CARD",
    name: "আধুনিক টিল",
    description: "কোনাকুনি হেডার ও তথ্য-চিপ",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 206, width: W - 24, height: 90 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, 130, "linear-gradient(135deg,#0f766e 0%,#14b8a6 100%)", {
        style: { clipPath: "polygon(0 0, 100% 0, 100% 62%, 0 100%)" },
      }),
      ...k.logoBadge(10, 10, 34),
      k.text("{{madrasa_name}}", 50, 7, 148, 31, { size: 13, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.1 }),
      k.text("{{madrasa_address}}", 50, 39, 148, 13, { size: 9.5, color: "#d1faf5", align: "left" }),
      k.photo("image", 62, 58, 80, 96, { borderRadius: 12, border: "3px solid #ffffff", boxShadow: "0 3px 10px rgba(15,118,110,0.35)" }),
      k.text("{{student_name}}", 6, 158, W - 12, 38, { size: 17.5, color: "#134e4a", wrap: true, lineHeight: 1.05 }),
      k.rect(87, 197, 30, 3, "#14b8a6", { radius: 2 }),
      k.rect(12, 206, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("শ্রেণি", 20, 209, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{class_name}}", 20, 224, 76, 20, { size: 15.5, align: "left" }),
      k.rect(104, 206, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("রোল", 112, 209, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{roll}}", 112, 224, 76, 20, { size: 15.5, align: "left" }),
      k.rect(12, 254, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("রেজি. নং", 20, 257, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{registration_no}}", 20, 272, 76, 20, { size: 15, align: "left" }),
      k.rect(104, 254, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("পিতা", 112, 257, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{father_name}}", 112, 272, 76, 20, { size: 14, align: "left" }),
      k.rect(0, 302, W, 22, "#0f766e"),
      k.text("সেশন {{academic_year}}  |  মোবাইল {{guardian_phone}}", 0, 302, W, 22, { size: 11, color: "#ffffff" }),
    ],
  };
};

/**
 * ডিপ ব্লু ক্লাসিক - নীল কোনাকুনি হেডার, সাদা বর্ডারে গোলকোণা ছবি, "পরিচয় পত্র" ব্যাজ,
 * লেবেল : মান ধাঁচের তথ্য-তালিকা ও নিচে নীল ফুটার (ছাপা-কার্ডের প্রচলিত ধাঁচ)।
 */
const deepBlue = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["পিতার নাম", "{{father_name}}"],
    ["শ্রেণি", "{{class_name}}"],
    ["রোল নং", "{{roll}}"],
    ["রেজি. নং", "{{registration_no}}"],
  ];
  return {
    id: -107,
    key: "id-deepblue",
    type: "ID_CARD",
    name: "ডিপ ব্লু ক্লাসিক",
    description: "নীল কোনাকুনি হেডার, গোলকোণা ছবি ও পরিচয় পত্র ব্যাজ",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 210, width: W - 24, height: 86 },
    isDefault: true,
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, 128, "#f4b400", {
        style: { clipPath: "polygon(0 0, 100% 0, 100% 84%, 0 104%)" },
      }),
      k.rect(0, 0, W, 124, "linear-gradient(135deg,#0b4a7a 0%,#0f7ea6 100%)", {
        style: { clipPath: "polygon(0 0, 100% 0, 100% 80%, 0 100%)" },
      }),
      ...k.logoBadge(8, 8, 36, { stroke: "#f4b400", strokeWidth: 1.5 }),
      k.text("{{madrasa_name}}", 48, 6, 150, 40, { size: 13.5, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.15 }),
      k.photo("image", 60, 50, 84, 96, { borderRadius: 14, border: "4px solid #ffffff", boxShadow: "0 3px 10px rgba(11,74,122,0.35)" }),
      k.text("{{student_name}}", 6, 150, W - 12, 36, { size: 17, bold: true, color: "#0b4a7a", wrap: true, lineHeight: 1.05 }),
      k.rect(58, 188, 88, 18, "#0b4a7a", { radius: 4 }),
      k.text("পরিচয় পত্র", 58, 188, 88, 18, { size: 12, bold: true, color: "#ffffff", spacing: 0.5 }),
      ...rows.flatMap(([label, token], i) => [
        k.text(label, 10, 210 + i * 21.5, 64, 20, { size: 13, color: "#475569", align: "left" }),
        k.text(`: ${token}`, 72, 210 + i * 21.5, 126, 20, { size: 14.5, bold: true, color: "#0f172a", align: "left" }),
      ]),
      k.rect(0, 296, W, 2, "#f4b400"),
      k.rect(0, 298, W, 26, "linear-gradient(135deg,#0b4a7a 0%,#0f7ea6 100%)"),
      k.text("শিক্ষাবর্ষ {{academic_year}}  |  মোবাইল {{guardian_phone}}", 0, 298, W, 26, { size: 11, color: "#ffffff" }),
    ],
  };
};

/**
 * মেরুন প্লাম - মেরুন-বেগুনি হেডার, গোল ছবি-ফ্রেম, "আইডি নং" ক্যাপসুল, নিচে বাঁকা ফুটার।
 */
const plum = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["শ্রেণি", "{{class_name}}"],
    ["রোল নং", "{{roll}}"],
    ["পিতার নাম", "{{father_name}}"],
    ["মোবাইল", "{{guardian_phone}}"],
  ];
  return {
    id: -108,
    key: "id-plum",
    type: "ID_CARD",
    name: "মেরুন প্লাম",
    description: "মেরুন-বেগুনি হেডার, গোল ছবি ও আইডি নং ক্যাপসুল",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 216, width: W - 24, height: 78 },
    background: { color: "#fffafb" },
    layers: [
      k.rect(0, 0, W, 108, "linear-gradient(135deg,#7a1536 0%,#4b1a6b 100%)", {
        style: { borderRadius: "0 0 50% 50% / 0 0 22px 22px" },
      }),
      ...k.logoBadge(8, 8, 36, { stroke: "#e0b252", strokeWidth: 1.5 }),
      k.text("{{madrasa_name}}", 48, 6, 150, 40, { size: 13.5, bold: true, color: "#ffffff", align: "left", wrap: true, lineHeight: 1.15 }),
      k.text("পরিচয় পত্র", 48, 46, 150, 17, { size: 11, bold: true, color: "#f6d98a", align: "left", spacing: 0.5 }),
      k.circle(57, 66, 90, "#e0b252"),
      k.circle(60, 69, 84, "#ffffff"),
      k.photo("image", 63, 72, 78, 78, { borderRadius: "50%" }),
      k.text("{{student_name}}", 6, 158, W - 12, 36, { size: 17, bold: true, color: "#7a1536", wrap: true, lineHeight: 1.05 }),
      k.rect(36, 195, 132, 19, "#7a1536", { radius: 10 }),
      k.text("আইডি নং: {{registration_no}}", 36, 195, 132, 19, { size: 12, bold: true, color: "#ffffff" }),
      ...rows.flatMap(([label, token], i) => [
        k.text(label, 10, 217 + i * 19.5, 64, 19, { size: 13, color: "#6b5b6b", align: "left" }),
        k.text(`: ${token}`, 72, 217 + i * 19.5, 126, 19, { size: 14.5, bold: true, color: "#2b1a2b", align: "left" }),
      ]),
      k.rect(0, 296, W, 28, "linear-gradient(135deg,#4b1a6b 0%,#7a1536 100%)", {
        style: { borderRadius: "50% 50% 0 0 / 14px 14px 0 0" },
      }),
      k.text("শিক্ষাবর্ষ {{academic_year}}", 0, 304, W, 18, { size: 11.5, color: "#f6d98a" }),
    ],
  };
};

export const ID_CARD_DESIGNS: BuiltinDesign[] = [plain(), emerald(), royal(), modern(), deepBlue(), plum()];

/** পিছনের পাতা কিছু না বাছলে (ডিফল্ট) এই ডিজাইনটাই ব্যবহৃত হয় - "ডিপ ব্লু ক্লাসিক (পিছন)"। */
export const DEFAULT_ID_CARD_BACK_ID = -117;

type BackTheme = {
  id: number;
  key: string;
  name: string;
  description: string;
  isDefault?: boolean;
  bg: string;
  ink: string;
  muted: string;
  /** বিভাজক রেখার রং। */
  accent: string;
  titleColor: string;
  /** উপরের ব্যান্ডের ফিল (না থাকলে শিরোনামের নিচে শুধু রেখা)। */
  band?: string;
  /** ব্যান্ডের নিচের সরু রঙিন দাগ। */
  bandBar?: string;
  /** নিচের স্ট্রিপের ফিল (না থাকলে শুধু রেখা + লেখা)। */
  strip?: string;
  stripText: string;
  /** ইস্যু/মেয়াদ চিপের পটভূমি। */
  chip: string;
  frames?: (k: Kit) => DocumentLayer[];
};

/**
 * পিছনের পাতা - মাদরাসার নাম (লোগোসহ), কার্ড ইস্যুর তারিখ ও মেয়াদ, হারিয়ে গেলে কাকে
 * ফেরত দিতে হবে, অধ্যক্ষের স্বাক্ষর ও পদবি। ইস্যু/মেয়াদ/স্বাক্ষর/ফেরতের ঠিকানা আসে
 * Talimat → সেটিং → "আইডি কার্ড ব্যাক" পেজ থেকে (row টোকেন id_issue_date, id_expiry_date,
 * principal_signature, principal_title, id_lost_return)। সব থিমে বিন্যাস এক, শুধু রং
 * আলাদা - সামনের ডিজাইনগুলোর সাথে মেলে।
 */
const backDesign = (t: BackTheme): BuiltinDesign => {
  const k = createKit();
  const layers: DocumentLayer[] = [...(t.frames?.(k) ?? [])];

  if (t.band) {
    layers.push(k.rect(0, 0, W, 52, t.band));
    if (t.bandBar) layers.push(k.rect(0, 52, W, 3, t.bandBar));
  }
  layers.push(
    ...k.logoBadge(10, 9, 34, { stroke: t.accent, strokeWidth: 1.5 }),
    k.text("{{madrasa_name}}", 50, 6, 146, 42, { size: 13, bold: true, color: t.titleColor, align: "left", wrap: true, lineHeight: 1.15 }),
  );
  if (!t.band) layers.push(k.line(12, 54, W - 24, t.accent, 1));

  layers.push(
    k.rect(12, 66, 88, 38, t.chip, { radius: 6 }),
    k.text("ইস্যু তারিখ", 19, 69, 76, 12, { size: 9, color: t.muted, align: "left" }),
    k.text("{{id_issue_date}}", 19, 82, 76, 19, { size: 12.5, bold: true, color: t.ink, align: "left" }),
    k.rect(104, 66, 88, 38, t.chip, { radius: 6 }),
    k.text("মেয়াদ শেষ", 111, 69, 76, 12, { size: 9, color: t.muted, align: "left" }),
    k.text("{{id_expiry_date}}", 111, 82, 76, 19, { size: 12.5, bold: true, color: t.ink, align: "left" }),
    k.line(12, 116, W - 24, t.accent, 1),
    k.text("কার্ড হারিয়ে গেলে ফেরত দিন:", 14, 121, W - 28, 17, { size: 10.5, bold: true, color: t.ink, align: "left" }),
    k.text("{{id_lost_return}}", 14, 140, W - 28, 96, { size: 11, color: t.ink, align: "left", valign: "top", wrap: true, lineHeight: 1.45 }),
    k.text("{{student_name}}\nরেজি. নং: {{registration_no}}", 14, 242, 88, 44, { size: 9.5, color: t.muted, align: "left", valign: "bottom", wrap: true, lineHeight: 1.35 }),
    k.signature("principal_signature", 108, 236, 80, 38),
    k.line(104, 278, 88, t.muted, 1),
    k.text("{{principal_title}}", 100, 281, 96, 17, { size: 10, bold: true, color: t.ink }),
  );

  if (t.strip) layers.push(k.rect(0, 310, W, 14, t.strip));
  else layers.push(k.line(12, 311, W - 24, t.accent, 1));
  layers.push(k.text("শিক্ষাবর্ষ {{academic_year}}", 0, 310, W, 14, { size: 9.5, color: t.stripText }));

  return {
    id: t.id,
    key: t.key,
    type: "ID_CARD",
    name: t.name,
    description: t.description,
    width: W,
    height: H,
    isDefault: t.isDefault,
    side: "back",
    // ফেরতের ঠিকানার লেখার জায়গায়।
    watermarkBox: { x: 12, y: 120, width: W - 24, height: 116 },
    background: { color: t.bg },
    layers,
  };
};

type NoticeBackTheme = {
  id: number;
  key: string;
  name: string;
  description: string;
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  title: string;
  bar: string;
  chip: string;
};

/**
 * নোটিশ-ধাঁচের পিছনের পাতা - উপরে "কার্ড পেলে মাদরাসায় পৌঁছে দিন" নোটিশ, মাঝে লোগো ও মাদরাসার
 * নাম, "যোগাযোগ" (ফেরতের ঠিকানা/ফোন), ইস্যু-মেয়াদ চিপ ও অধ্যক্ষের স্বাক্ষর। সামনের "ডিপ ব্লু ক্লাসিক"
 * ও "মেরুন প্লাম" ডিজাইনের সাথে মেলে।
 */
const noticeBack = (t: NoticeBackTheme): BuiltinDesign => {
  const k = createKit();
  return {
    id: t.id,
    key: t.key,
    type: "ID_CARD",
    name: t.name,
    description: t.description,
    width: W,
    height: H,
    side: "back",
    // যোগাযোগ ও ইস্যু-মেয়াদের জায়গায়।
    watermarkBox: { x: 12, y: 150, width: W - 24, height: 100 },
    background: { color: t.bg },
    layers: [
      k.rect(0, 0, W, 8, t.bar),
      k.text("এই কার্ডটি ব্যবহারকারী ব্যতীত অন্য কেউ পেলে মাদরাসায় পৌঁছে দিবেন।", 12, 14, W - 24, 46, { size: 10.5, bold: true, color: t.ink, wrap: true, lineHeight: 1.35 }),
      ...k.logoBadge(W / 2 - 24, 62, 48, { stroke: t.accent, strokeWidth: 1.5 }),
      k.text("{{madrasa_name}}", 8, 113, W - 16, 32, { size: 13, bold: true, color: t.title, wrap: true, lineHeight: 1.15 }),
      k.line(32, 148, W - 64, t.accent, 1.5),
      k.text("যোগাযোগ:", 14, 152, W - 28, 17, { size: 11, bold: true, color: t.title }),
      k.text("{{id_lost_return}}", 12, 170, W - 24, 46, { size: 10.5, color: t.ink, valign: "top", wrap: true, lineHeight: 1.4 }),
      k.rect(12, 218, 88, 30, t.chip, { radius: 6 }),
      k.text("ইস্যু তারিখ", 18, 219, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
      k.text("{{id_issue_date}}", 18, 230, 76, 17, { size: 12, bold: true, color: t.ink, align: "left" }),
      k.rect(104, 218, 88, 30, t.chip, { radius: 6 }),
      k.text("মেয়াদ শেষ", 110, 219, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
      k.text("{{id_expiry_date}}", 110, 230, 76, 17, { size: 12, bold: true, color: t.ink, align: "left" }),
      k.text("{{student_name}}\nরেজি. নং: {{registration_no}}", 14, 254, 88, 44, { size: 9, color: t.muted, align: "left", valign: "bottom", wrap: true, lineHeight: 1.35 }),
      k.signature("principal_signature", 108, 252, 80, 30),
      k.line(104, 284, 88, t.muted, 1),
      k.text("{{principal_title}}", 100, 286, 96, 17, { size: 10, bold: true, color: t.ink }),
      k.rect(0, 306, W, 2, t.accent),
      k.rect(0, 308, W, 16, t.bar),
      k.text("শিক্ষাবর্ষ {{academic_year}}", 0, 308, W, 16, { size: 9.5, color: "#ffffff" }),
    ],
  };
};

export const ID_CARD_BACK_DESIGNS: BuiltinDesign[] = [
  backDesign({
    id: -111,
    key: "id-back-plain",
    chip: "#f3f4f6",
    name: "সাধারণ পিছন",
    description: "সাদামাটা কালো-সাদা পিছনের পাতা",
    bg: "#ffffff",
    ink: "#1f2937",
    muted: "#4b5563",
    accent: "#9ca3af",
    titleColor: "#1f2937",
    stripText: "#374151",
    frames: (k) => [k.rect(3, 3, W - 6, H - 6, "transparent", { stroke: "#1f2937", strokeWidth: 1, radius: 6 })],
  }),
  backDesign({
    id: -112,
    key: "id-back-emerald",
    chip: "#e6f2ea",
    name: "ইসলামিক গ্রিন (পিছন)",
    description: "সবুজ ব্যান্ড ও সোনালি রেখা",
    bg: "#f7faf6",
    ink: "#1f2937",
    muted: "#4b5563",
    accent: "#c9a24b",
    titleColor: "#ffffff",
    band: "linear-gradient(135deg,#0a4d31 0%,#137a4c 100%)",
    bandBar: "#c9a24b",
    strip: "#0a4d31",
    stripText: "#ffffff",
  }),
  backDesign({
    id: -113,
    key: "id-back-royal",
    chip: "#eff6ff",
    name: "রয়্যাল ব্লু (পিছন)",
    description: "নীল ব্যান্ড ও নীল ফুটার",
    bg: "#ffffff",
    ink: "#0f172a",
    muted: "#475569",
    accent: "#93c5fd",
    titleColor: "#ffffff",
    band: "linear-gradient(160deg,#0b2a5b 0%,#1d4ed8 100%)",
    strip: "#0b2a5b",
    stripText: "#ffffff",
  }),
  backDesign({
    id: -115,
    key: "id-back-modern",
    chip: "#ecfdf9",
    name: "আধুনিক টিল (পিছন)",
    description: "টিল ব্যান্ড ও ফুটার স্ট্রিপ",
    bg: "#ffffff",
    ink: "#134e4a",
    muted: "#475569",
    accent: "#14b8a6",
    titleColor: "#ffffff",
    band: "linear-gradient(135deg,#0f766e 0%,#14b8a6 100%)",
    strip: "#0f766e",
    stripText: "#ffffff",
  }),
  noticeBack({
    id: DEFAULT_ID_CARD_BACK_ID,
    key: "id-back-deepblue",
    name: "ডিপ ব্লু ক্লাসিক (পিছন)",
    description: "নোটিশ, যোগাযোগ ও নীল ফুটার",
    bg: "#ffffff",
    ink: "#0f172a",
    muted: "#475569",
    accent: "#f4b400",
    title: "#0b4a7a",
    bar: "linear-gradient(135deg,#0b4a7a 0%,#0f7ea6 100%)",
    chip: "#e8f2f8",
  }),
  noticeBack({
    id: -118,
    key: "id-back-plum",
    name: "মেরুন প্লাম (পিছন)",
    description: "নোটিশ, যোগাযোগ ও মেরুন-বেগুনি ফুটার",
    bg: "#fffafb",
    ink: "#2b1a2b",
    muted: "#6b5b6b",
    accent: "#e0b252",
    title: "#7a1536",
    bar: "linear-gradient(135deg,#7a1536 0%,#4b1a6b 100%)",
    chip: "#f6e8ee",
  }),
];
