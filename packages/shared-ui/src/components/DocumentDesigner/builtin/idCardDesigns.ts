import { createKit, type Kit } from "./kit";
import type { DocumentLayer, TextLayerContent } from "../types";
import type { BuiltinDesign } from "./types";
import { ID_CARD_BACK_WATERMARK_BOX, ID_CARD_HEIGHT, ID_CARD_SIGNATURE_TAG, ID_CARD_WIDTH, cardArtFill, signatureGroup } from "./idCardShared";
import { navyLimeFront } from "./idCardNavyFront";
import { navyLimeBack } from "./idCardNavyBack";
import { indigoBack, indigoFront } from "./idCardIndigo";
import { greenCurveFront } from "./idCardGreenCurve";

export { ID_CARD_HEIGHT, ID_CARD_SIGNATURE_TAG, ID_CARD_WIDTH };

/**
 * আইডি কার্ড - CR80 পোর্ট্রেট (54 × 85.6 mm = 204 × 324 px), ছাপার পর কেটে
 * ল্যামিনেট করার আসল মাপ। ব্র্যান্ডিং টোকেন ({{madrasa_name}}, {{madrasa_address}},
 * madrasa_logo) রেন্ডারের সময় মাদরাসার সেটিং থেকে row-তে যোগ হয়।
 */
const W = ID_CARD_WIDTH;
const H = ID_CARD_HEIGHT;

export type IdCardPersonType = "STUDENT" | "TEACHER" | "STAFF" | "DONOR";

/**
 * একই ডিজাইন শিক্ষার্থী, শিক্ষক ও স্টাফ - তিনজনের কার্ডেই চলে: তথ্যের লেবেলগুলো ({{l_class}},
 * {{l_roll}}, {{l_roll_no}}, {{l_reg}}, {{l_role}}) row থেকে আসে। শিক্ষক/স্টাফের row-তে
 * class_name = পদবি, roll = বিভাগ, guardian_phone = নিজের মোবাইল (দেখুন admin-এর useIdCardPersonRows)।
 */
export const ID_CARD_LABELS: Record<IdCardPersonType, Record<"l_class" | "l_roll" | "l_roll_no" | "l_reg" | "l_role", string>> = {
  STUDENT: { l_class: "শ্রেণি", l_roll: "রোল", l_roll_no: "রোল নং", l_reg: "রেজি. নং", l_role: "শিক্ষার্থী" },
  TEACHER: { l_class: "পদবি", l_roll: "বিভাগ", l_roll_no: "বিভাগ", l_reg: "আইডি নং", l_role: "শিক্ষক" },
  STAFF: { l_class: "পদবি", l_roll: "বিভাগ", l_roll_no: "বিভাগ", l_reg: "আইডি নং", l_role: "স্টাফ" },
  // দাতা সদস্য: class slot = সদস্যের ধরণ, roll slot = এলাকা, reg slot = সদস্য নং (হাজিরা QR নেই - IdCardGrid বাদ দেয়)।
  DONOR: { l_class: "ধরণ", l_roll: "এলাকা", l_roll_no: "এলাকা", l_reg: "সদস্য নং", l_role: "দাতা সদস্য" },
};

/** সাধারণ - সাদামাটা, অন্যান্য রিপোর্টের মতো কালো-সাদা (রেডিমেড তালিকায়; ডিফল্ট = নীল ঢেউ)। */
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
      k.text("{{madrasa_name}}", 12, 8, W - 24, 45, { size: 18, bold: true, wrap: true, lineHeight: 1.1 }),
      k.line(12, 55, W - 24, "#1f2937", 1),
      k.text("পরিচয়পত্র", 12, 58, W - 24, 18, { size: 14, bold: true, spacing: 1 }),
      k.photo("image", (W - 78) / 2, 78, 78, 92, { border: "1px solid #1f2937" }),
      k.text("{{student_name}}", 8, 173, W - 16, 36, { size: 17, wrap: true, lineHeight: 1.05 }),
      k.text("{{l_class}}: {{class_name}}", 12, 210, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("{{l_roll}}: {{roll}}", 12, 228.5, W - 24, 18, { size: 14.5, align: "left" }),
      k.text("{{l_reg}}: {{registration_no}}", 12, 247, W - 24, 18, { size: 14.5, align: "left" }),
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
      k.text("{{madrasa_name}}", 10, 10, W - 20, 56, { size: 20, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.rect(46, 73, 112, 20, "#c9a24b", { radius: 10 }),
      k.text("পরিচয়পত্র", 46, 73, 112, 20, { size: 13, bold: true, color: "#0a4d31", spacing: 1 }),
      k.circle(58, 104, 88, "#ffffff", { stroke: "#c9a24b", strokeWidth: 3 }),
      k.photo("image", 62, 108, 80, 80, { borderRadius: "50%" }),
      k.text("{{student_name}}", 6, 194, W - 12, 36, { size: 17, color: "#0a4d31", wrap: true, lineHeight: 1.05 }),
      k.line(72, 233, 60, "#c9a24b", 1.5),
      k.text("{{l_class}}", 14, 238, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{class_name}}", 78, 238, 118, 18, { size: 15, align: "left" }),
      k.text("{{l_roll_no}}", 14, 256, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
      k.text("{{roll}}", 78, 256, 118, 18, { size: 15, align: "left" }),
      k.text("{{l_reg}}", 14, 274, 64, 18, { size: 12.5, color: "#6b7280", align: "left" }),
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
      k.text("{{madrasa_name}}", 12, 12, W - 24, 62, { size: 20, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.photo("image", 62, 92, 80, 80, { borderRadius: 16, border: "4px solid #ffffff", boxShadow: "0 3px 10px rgba(11,42,91,0.35)" }),
      k.text("{{student_name}}", 6, 177, W - 12, 36, { size: 17, color: "#0b2a5b", wrap: true, lineHeight: 1.05 }),
      k.rect(68, 214, 68, 16, "#dbeafe", { radius: 8 }),
      k.text("{{l_role}}", 68, 214, 68, 16, { size: 10.5, color: "#1d4ed8", bold: true }),
      k.rect(12, 234, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("{{l_class}}", 18, 236, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{class_name}}", 18, 249, 78, 18, { size: 15, align: "left" }),
      k.rect(104, 234, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("{{l_roll}}", 110, 236, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
      k.text("{{roll}}", 110, 249, 78, 18, { size: 15, align: "left" }),
      k.rect(12, 272, 88, 34, "#eff6ff", { radius: 6 }),
      k.text("{{l_reg}}", 18, 274, 78, 12, { size: 10.5, color: "#64748b", align: "left" }),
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
      k.text("{{madrasa_name}}", 10, 6, W - 20, 48, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.photo("image", 62, 58, 80, 96, { borderRadius: 12, border: "3px solid #ffffff", boxShadow: "0 3px 10px rgba(15,118,110,0.35)" }),
      k.text("{{student_name}}", 6, 158, W - 12, 38, { size: 17.5, color: "#134e4a", wrap: true, lineHeight: 1.05 }),
      k.rect(87, 197, 30, 3, "#14b8a6", { radius: 2 }),
      k.rect(12, 206, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("{{l_class}}", 20, 209, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{class_name}}", 20, 224, 76, 20, { size: 15.5, align: "left" }),
      k.rect(104, 206, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("{{l_roll}}", 112, 209, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
      k.text("{{roll}}", 112, 224, 76, 20, { size: 15.5, align: "left" }),
      k.rect(12, 254, 88, 42, "#ecfdf9", { radius: 8 }),
      k.text("{{l_reg}}", 20, 257, 76, 12, { size: 10.5, color: "#0f766e", align: "left" }),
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
    ["{{l_class}}", "{{class_name}}"],
    ["{{l_roll_no}}", "{{roll}}"],
    ["{{l_reg}}", "{{registration_no}}"],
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
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, 128, "#f4b400", {
        style: { clipPath: "polygon(0 0, 100% 0, 100% 84%, 0 104%)" },
      }),
      k.rect(0, 0, W, 124, "linear-gradient(135deg,#0b4a7a 0%,#0f7ea6 100%)", {
        style: { clipPath: "polygon(0 0, 100% 0, 100% 80%, 0 100%)" },
      }),
      k.text("{{madrasa_name}}", 10, 4, W - 20, 44, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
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
    ["{{l_class}}", "{{class_name}}"],
    ["{{l_roll_no}}", "{{roll}}"],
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
      k.text("{{madrasa_name}}", 10, 4, W - 20, 42, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.text("পরিচয় পত্র", 10, 47, W - 20, 17, { size: 11, bold: true, color: "#f6d98a", spacing: 0.5 }),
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

/**
 * স্মার্ট QR - গাঢ় ইন্ডিগো হেডারে "পরিচয়পত্র" পিল, মাঝে ছবি, তথ্য-চিপ ও অ্যাম্বার রেখার
 * ফুটার। হাজিরার বড় QR পিছনের পাতায়।
 */
const smartQr = (): BuiltinDesign => {
  const k = createKit();
  const indigo = "#312e81";
  const amber = "#f59e0b";
  const chips: [string, string, number, number][] = [
    ["{{l_class}}", "{{class_name}}", 12, 212],
    ["{{l_roll_no}}", "{{roll}}", 104, 212],
    ["{{l_reg}}", "{{registration_no}}", 12, 252],
    ["পিতার নাম", "{{father_name}}", 104, 252],
  ];
  return {
    id: -109,
    key: "id-smartqr",
    type: "ID_CARD",
    name: "স্মার্ট QR",
    description: "ইন্ডিগো-অ্যাম্বার থিম, মাঝে ছবি ও তথ্য-চিপ (QR পিছনে)",
    width: W,
    height: H,
    watermarkBox: { x: 12, y: 212, width: W - 24, height: 76 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, 104, `linear-gradient(135deg,#1e1b4b 0%,${indigo} 55%,#4338ca 100%)`, {
        style: { borderRadius: "0 0 50% 50% / 0 0 18px 18px" },
      }),
      // হেডারের ডান দিকে হালকা কোনাকুনি আলো - সূক্ষ্ম জ্যামিতিক ছোঁয়া।
      k.rect(0, 0, W, 104, "rgba(255,255,255,0.07)", {
        style: { clipPath: "polygon(62% 0,100% 0,100% 100%,38% 100%)", borderRadius: "0 0 50% 50% / 0 0 18px 18px" },
      }),
      k.text("{{madrasa_name}}", 10, 5, W - 20, 46, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.rect(66, 53, 72, 17, amber, { radius: 9 }),
      k.text("পরিচয়পত্র", 66, 53, 72, 17, { size: 11, bold: true, color: "#1e1b4b", spacing: 0.5 }),
      k.photo("image", 63, 74, 78, 92, { borderRadius: 12, border: "3px solid #ffffff", boxShadow: "0 3px 10px rgba(30,27,75,0.35)" }),
      k.text("{{student_name}}", 6, 170, W - 12, 34, { size: 17, bold: true, color: "#1e1b4b", wrap: true, lineHeight: 1.05 }),
      k.rect(84, 204, 36, 3, amber, { radius: 2 }),
      ...chips.flatMap(([label, token, x, y]) => [
        k.rect(x, y, 88, 36, "#eef2ff", { radius: 7, style: { borderLeft: `3px solid ${amber}` } }),
        k.text(label, x + 8, y + 2, 76, 12, { size: 9.5, color: "#4338ca", align: "left" }),
        k.text(token, x + 8, y + 15, 78, 19, { size: 14, bold: true, color: "#0f172a", align: "left" }),
      ]),
      k.rect(0, 294, W, 2, amber),
      k.rect(0, 296, W, 28, `linear-gradient(135deg,#1e1b4b 0%,${indigo} 100%)`),
      k.text("শিক্ষাবর্ষ {{academic_year}}  |  মোবাইল {{guardian_phone}}", 0, 296, W, 28, { size: 11, color: "#ffffff" }),
    ],
  };
};

const BLUE_WAVE_GRADIENT =
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0a56b8"/><stop offset="1" stop-color="#062f78"/></linearGradient></defs>';

const BLUE_WAVE_FRONT_ART = cardArtFill(
  BLUE_WAVE_GRADIENT +
    '<path d="M0 0H204V74C160 62 128 76 96 98C64 120 32 138 0 140Z" fill="#a5dcf7"/>' +
    '<path d="M0 0H204V65C158 54 122 68 92 90C60 112 30 126 0 126Z" fill="#1c9ce2"/>' +
    '<path d="M0 0H204V55C156 46 118 60 88 80C58 100 28 110 0 108Z" fill="url(#g)"/>' +
    '<path d="M0 287C50 315 130 318 204 280V324H0Z" fill="#a5dcf7"/>' +
    '<path d="M0 292C50 320 130 322 204 286V324H0Z" fill="url(#g)"/>',
);

const BLUE_WAVE_BACK_ART = cardArtFill(
  BLUE_WAVE_GRADIENT +
    '<path d="M22 0H182C172 0 170 11 158 11H46C34 11 32 0 22 0Z" fill="url(#g)"/>' +
    '<path d="M22 324H182C172 324 170 313 158 313H46C34 313 32 324 22 324Z" fill="url(#g)"/>',
);

/**
 * নীল ঢেউ - মাঝখানে গোল ছবি (লোগো ও হাজিরা QR পিছনে), উপরে-নিচে নীল ঢেউ ও লেবেল : মান ধাঁচের তথ্য-তালিকা।
 */
const blueWave = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["পিতার নাম", "{{father_name}}"],
    ["{{l_class}}", "{{class_name}}"],
    ["{{l_reg}}", "{{registration_no}}"],
    ["মোবাইল নং", "{{guardian_phone}}"],
    ["শিক্ষাবর্ষ", "{{academic_year}}"],
  ];
  return {
    id: -110,
    key: "id-bluewave",
    type: "ID_CARD",
    name: "নীল ঢেউ",
    description: "নীল ঢেউয়ের নকশা, মাঝখানে গোল ছবি",
    width: W,
    height: H,
    isDefault: true,
    watermarkBox: { x: 12, y: 188, width: W - 24, height: 96 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, BLUE_WAVE_FRONT_ART),
      k.text("{{madrasa_name}}", 8, 6, W - 16, 44, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.circle(W / 2 - 40, 52, 80, "#ffffff"),
      k.photo("image", W / 2 - 37, 55, 74, 74, { borderRadius: "50%" }),
      k.text("পরিচয় পত্র", 40, 133, W - 80, 17, { size: 13.5, bold: true, color: "#0a56b8" }),
      k.text("{{student_name}}", 6, 150, W - 12, 36, { size: 17, bold: true, color: "#062f78", wrap: true, lineHeight: 1.05 }),
      ...rows.flatMap(([label, token], i) => [
        k.text(label, 12, 187 + i * 19.5, 62, 19, { size: 13, color: "#111827", align: "left" }),
        k.text(`: ${token}`, 74, 187 + i * 19.5, 124, 19, { size: 14, bold: true, color: "#111827", align: "left" }),
      ]),
    ],
  };
};

/** নীল ঢেউ (পিছন) - নাম, লোগো, যোগাযোগ, কার্ড পেলে পৌঁছে দেওয়ার অনুরোধ ও মাঝখানে বড় হাজিরা QR। */
const blueWaveBack = (): BuiltinDesign => {
  const k = createKit();
  const ink = "#111827";
  return {
    id: DEFAULT_ID_CARD_BACK_ID,
    key: "id-back-bluewave",
    type: "ID_CARD",
    name: "নীল ঢেউ (পিছন)",
    description: "যোগাযোগের ঠিকানা, পৌঁছে দেওয়ার অনুরোধ ও বড় হাজিরা QR",
    width: W,
    height: H,
    side: "back",
    watermarkBox: ID_CARD_BACK_WATERMARK_BOX,
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, BLUE_WAVE_BACK_ART),
      k.text("{{madrasa_name}}", 8, 12, W - 16, 48, { size: 17.5, bold: true, color: ink, wrap: true, lineHeight: 1.1, sub: { template: "{{madrasa_address}}", size: 12, color: ink } }),
      ...k.logoBadge(W / 2 - 23, 61, 46),
      // ইমেইল ব্র্যান্ডিং-এ না থাকলে ফাঁকা লাইনও থাকে না।
      k.text("{{id_lost_return}}", 8, 107, W - 16, 28, { size: 10.5, bold: true, color: ink, wrap: true, lineHeight: 1.28, sub: { template: "{{madrasa_email}}", size: 10.5, color: ink } }),
      k.line(24, 136, W - 48, ink, 1),
      k.diamond(W / 2, 136.5, 5, ink),
      k.text(
        "এই কার্ডটি যদি ব্যবহারকারী ব্যতীত অন্য কোথাও পাওয়া যায়, তাহলে উল্লিখিত ঠিকানায় পৌঁছে দেয়ার জন্য অনুরোধ করা গেল।",
        8, 139, W - 16, 33, { size: 9.5, bold: true, color: ink, wrap: true, lineHeight: 1.28 },
      ),
      // হাজিরার বড় QR - দূর থেকেও সহজে স্ক্যান হয়।
      ...k.validityChips(173, { fill: "#e3f0fc", color: "#062f78" }),
      ...k.qrBadge(W / 2 - 50, 191, 100, { accent: "#0a4a9e", caption: "হাজিরা QR", captionHeight: 11, radius: 7, shadow: false }),
      // কাটার পর সামনে-পিছন মেলাতে।
      k.text("{{l_reg}}: {{registration_no}}", 12, 302, W - 24, 11, { size: 8.5, color: "#4b5563" }),
    ],
  };
};

/** সব লেখা বক্সে না আঁটলে ছোট হয়ে আঁটে - লম্বা নাম/শ্রেণি/ঠিকানা কাটা বা পাশের লেখার ওপর পড়ে না। */
const withShrinkText = (design: BuiltinDesign): BuiltinDesign => ({
  ...design,
  layers: design.layers.map((layer) =>
    layer.type === "text"
      ? { ...layer, content: { ...(layer.content as TextLayerContent), shrinkToFit: true } }
      : layer,
  ),
});

export const ID_CARD_DESIGNS: BuiltinDesign[] = [
  blueWave(),
  navyLimeFront(),
  indigoFront(),
  greenCurveFront(),
  plain(),
  emerald(),
  royal(),
  modern(),
  deepBlue(),
  plum(),
  smartQr(),
].map(withShrinkText);

/** পিছনের পাতা কিছু না বাছলে (ডিফল্ট) এই ডিজাইনটাই ব্যবহৃত হয় - "নীল ঢেউ (পিছন)"। */
export const DEFAULT_ID_CARD_BACK_ID = -120;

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
  /** হাজিরা-QR টাইলের বর্ডার/ফিতার রং ও ফিতার লেখার রং। */
  qrAccent: string;
  qrCaption: string;
  frames?: (k: Kit) => DocumentLayer[];
};

/**
 * পিছনের পাতা - মাদরাসার নাম (লোগোসহ), কার্ড ইস্যুর তারিখ ও মেয়াদ, হারিয়ে গেলে কাকে
 * ফেরত দিতে হবে, প্রতিষ্ঠান প্রধানের স্বাক্ষর ও পদবি। ইস্যু/মেয়াদ/ফেরতের ঠিকানা ও স্বাক্ষর চালু/বন্ধ
 * আসে আইডি কার্ড রিপোর্টের "কার্ড সেটিং" থেকে; স্বাক্ষরের ছবি ও পদবি ব্র্যান্ডিং সেটিং-এর "প্রতিষ্ঠান
 * প্রধান" থেকে (row টোকেন id_issue_date, id_expiry_date, principal_signature, principal_title,
 * id_lost_return)। সব থিমে বিন্যাস এক, শুধু রং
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
    k.text("{{madrasa_name}}", 50, 6, 146, 44, { size: 16.5, bold: true, color: t.titleColor, align: "left", wrap: true, lineHeight: 1.1, sub: { template: "{{madrasa_address}}", size: 11.5, color: t.titleColor } }),
  );
  if (!t.band) layers.push(k.line(12, 54, W - 24, t.accent, 1));

  layers.push(
    k.rect(12, 59, 88, 31, t.chip, { radius: 6 }),
    k.text("ইস্যু তারিখ", 19, 60, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
    k.text("{{id_issue_date}}", 19, 72, 76, 17, { size: 12, bold: true, color: t.ink, align: "left" }),
    k.rect(104, 59, 88, 31, t.chip, { radius: 6 }),
    k.text("মেয়াদ শেষ", 111, 60, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
    k.text("{{id_expiry_date}}", 111, 72, 76, 17, { size: 12, bold: true, color: t.ink, align: "left" }),
    k.text("কার্ড হারিয়ে গেলে ফেরত দিন:", 14, 93, W - 28, 15, { size: 10.5, bold: true, color: t.ink, align: "left" }),
    k.text("{{id_lost_return}}", 14, 109, W - 28, 60, { size: 10.5, color: t.ink, align: "left", valign: "top", wrap: true, lineHeight: 1.4 }),
    // হাজিরার বড় QR (~৩০ মিমি - দূর থেকেও সহজে স্ক্যান হয়) + ডানে রেজি. নং (কাটার পর সামনে-পিছন মেলাতে)।
    ...k.qrBadge(10, 175, 114, { accent: t.qrAccent, caption: "হাজিরা QR", captionColor: t.qrCaption, captionHeight: 14, radius: 7 }),
    k.text("{{l_reg}}\n{{registration_no}}", 130, 178, 66, 34, { size: 10.5, bold: true, color: t.muted, wrap: true, lineHeight: 1.35 }),
    ...signatureGroup([
      k.signature("principal_signature", 131, 244, 64, 34),
      k.line(131, 281, 64, t.muted, 1),
      k.text("{{principal_title}}", 128, 283, 70, 17, { size: 10, bold: true, color: t.ink }),
    ]),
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
    watermarkBox: ID_CARD_BACK_WATERMARK_BOX,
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
    watermarkBox: ID_CARD_BACK_WATERMARK_BOX,
    background: { color: t.bg },
    layers: [
      k.rect(0, 0, W, 8, t.bar),
      k.text("এই কার্ডটি ব্যবহারকারী ব্যতীত অন্য কেউ পেলে মাদরাসায় পৌঁছে দিবেন।", 12, 10, W - 24, 28, { size: 10, bold: true, color: t.ink, wrap: true, lineHeight: 1.3 }),
      ...k.logoBadge(10, 43, 36, { stroke: t.accent, strokeWidth: 1.5 }),
      k.text("{{madrasa_name}}", 51, 40, 145, 42, { size: 16, bold: true, color: t.title, align: "left", wrap: true, lineHeight: 1.1, sub: { template: "{{madrasa_address}}", size: 11.5, color: t.ink } }),
      k.line(12, 83, W - 24, t.accent, 1.5),
      k.text("যোগাযোগ:", 14, 86, W - 28, 14, { size: 10.5, bold: true, color: t.title }),
      k.text("{{id_lost_return}}", 10, 101, W - 20, 42, { size: 10.5, color: t.ink, valign: "top", wrap: true, lineHeight: 1.35 }),
      k.rect(12, 145, 88, 28, t.chip, { radius: 6 }),
      k.text("ইস্যু তারিখ", 18, 145, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
      k.text("{{id_issue_date}}", 18, 156, 76, 16, { size: 11.5, bold: true, color: t.ink, align: "left" }),
      k.rect(104, 145, 88, 28, t.chip, { radius: 6 }),
      k.text("মেয়াদ শেষ", 110, 145, 76, 12, { size: 8.5, color: t.muted, align: "left" }),
      k.text("{{id_expiry_date}}", 110, 156, 76, 16, { size: 11.5, bold: true, color: t.ink, align: "left" }),
      // হাজিরার বড় QR (~৩০ মিমি - দূর থেকেও সহজে স্ক্যান হয়), ডানে রেজি. নং ও স্বাক্ষর।
      ...k.qrBadge(10, 177, 112, { accent: t.title, caption: "হাজিরা QR", captionColor: t.accent, captionHeight: 13, radius: 7 }),
      k.text("{{l_reg}}\n{{registration_no}}", 128, 180, 68, 34, { size: 10.5, bold: true, color: t.muted, wrap: true, lineHeight: 1.35 }),
      ...signatureGroup([
        k.signature("principal_signature", 129, 244, 66, 34),
        k.line(129, 281, 66, t.muted, 1),
        k.text("{{principal_title}}", 126, 283, 72, 17, { size: 10, bold: true, color: t.ink }),
      ]),
      k.rect(0, 306, W, 2, t.accent),
      k.rect(0, 308, W, 16, t.bar),
      k.text("শিক্ষাবর্ষ {{academic_year}}", 0, 308, W, 16, { size: 9.5, color: "#ffffff" }),
    ],
  };
};

export const ID_CARD_BACK_DESIGNS: BuiltinDesign[] = [
  blueWaveBack(),
  navyLimeBack(),
  indigoBack(),
  noticeBack({
    id: -122,
    key: "id-back-greencurve",
    name: "সবুজ বাঁক (পিছন)",
    description: "নোটিশ, যোগাযোগ ও সবুজ ফুটার",
    bg: "#ffffff",
    ink: "#111827",
    muted: "#4b5563",
    accent: "#8fd14f",
    title: "#0b5d2e",
    bar: "linear-gradient(135deg,#0a4f27 0%,#12803f 100%)",
    chip: "#e8f5ec",
  }),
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
    qrAccent: "#1f2937",
    qrCaption: "#ffffff",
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
    qrAccent: "#0a4d31",
    qrCaption: "#f3d27a",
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
    qrAccent: "#1d4ed8",
    qrCaption: "#ffffff",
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
    qrAccent: "#0f766e",
    qrCaption: "#ffffff",
  }),
  noticeBack({
    id: -117,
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
  noticeBack({
    id: -119,
    key: "id-back-smartqr",
    name: "স্মার্ট QR (পিছন)",
    description: "নোটিশ, যোগাযোগ ও ইন্ডিগো-অ্যাম্বার ফুটার",
    bg: "#ffffff",
    ink: "#0f172a",
    muted: "#475569",
    accent: "#f59e0b",
    title: "#312e81",
    bar: "linear-gradient(135deg,#1e1b4b 0%,#312e81 100%)",
    chip: "#eef2ff",
  }),
].map(withShrinkText);
