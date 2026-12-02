import { createKit } from "./kit";
import { creamKeyBorderUri, goldBlueBorderUri, goldFloralBorderUri } from "./certificateBorders";
import { BODY_PLACEHOLDER, type BuiltinDesign } from "./types";

/**
 * সনদের দুইটি অতিরিক্ত রেডিমেড ডিজাইন (পূর্ণ A4 ল্যান্ডস্কেপ, মার্জিন ছাড়া - 297×210 মিমি = 1123×794 px)।
 *   -305  "সোনালি-নীল ফর্ম সনদ"   : সাদা জমিনে সোনালি/নীল ফ্রেম, বিসমিল্লাহ, লোগো, মাঝখানে "সনদপত্র" ক্যাপসুল,
 *                                  বিন্দু-রেখায় তথ্য (নাম, পিতা, মাতা...) ও মূল লেখা।
 *   -306  "ক্রিম টেবিল সনদ"        : ক্রিম জমিনে নকশা-করা জলপাই-সোনালি বর্ডার, বড় প্রতিষ্ঠানের নাম, ব্যাজ-শিরোনাম,
 *                                  বক্স-টেবিলে তথ্য এবং নিচে স্বাক্ষর।
 * মূল লেখা BODY_PLACEHOLDER-এ বসে (অ্যাডমিনের sanad_template wording)।
 */
export const CERT_W = 1123;
export const CERT_H = 794;

type Pair = [label: string, token: string];

/** ৮টি তথ্য - দুই কলামে ৪ সারি (বাম কলাম প্রথমে, তারপর ডান)। */
const INFO: Pair[] = [
  ["নাম", "{{student_name}}"],
  ["পিতার নাম", "{{father_name}}"],
  ["মাতার নাম", "{{mother_name}}"],
  ["শ্রেণি", "{{class_name}}"],
  ["রোল নং", "{{roll}}"],
  ["রেজি. নং", "{{registration_no}}"],
  ["শিক্ষাবর্ষ", "{{academic_year}}"],
  ["বিভাগ", "{{division_name}}"],
];

const bodyOpts = (size: number, color: string) => ({
  size,
  align: "left" as const,
  wrap: true,
  block: true,
  lineHeight: 1.9,
  color,
  style: { textAlign: "justify" as const, textAlignLast: "left" as const },
});

const goldBlue = (): BuiltinDesign => {
  const k = createKit();
  const w = CERT_W;
  const h = CERT_H;
  const gold = "#c8962c";
  const navy = "#1e3a8a";
  const pad = 84;
  const colW = (w - pad * 2 - 40) / 2;
  const rowY = (i: number) => 268 + i * 40;
  const signY = h - 118;

  const fields = INFO.flatMap(([label, token], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (colW + 40);
    const y = rowY(row);
    return [
      k.text(`${label}:`, x, y, 120, 30, { size: 19, bold: true, align: "left", color: navy }),
      k.text(token, x + 124, y, colW - 124, 30, { size: 20, align: "left", color: "#111827" }),
      k.line(x + 124, y + 31, colW - 124, "#9ca3af", 1),
    ];
  });

  return {
    id: -305,
    key: "cert-gold-blue-form",
    type: "CERTIFICATE",
    name: "সোনালি-নীল ফর্ম সনদ",
    description: "সোনালি-নীল দ্বৈত ফ্রেম, ক্যাপসুল শিরোনাম ও বিন্দু-রেখায় তথ্য - পূর্ণ পাতা",
    width: w,
    height: h,
    background: { color: "#ffffff" },
    layers: [
      k.image(goldBlueBorderUri(w, h), 0, 0, w, h),
      k.logo((w - 430) / 2, (h - 430) / 2 + 40, 430, { opacity: 0.055 }),
      k.text("بسم الله الرحمن الرحيم", 0, 48, w, 30, { size: 24, color: "#8a6a1f" }),
      k.logo(pad, 88, 96),
      k.text("{{madrasa_name}}", pad + 116, 90, w - (pad + 116) * 2, 52, { size: 38, bold: true, color: navy, wrap: true, lineHeight: 1.1 }),
      k.text("{{madrasa_address}}", pad + 116, 146, w - (pad + 116) * 2, 24, { size: 16, color: "#4b5563" }),
      k.rect(w / 2 - 125, 190, 250, 50, "#ffffff", { stroke: navy, strokeWidth: 2, radius: 25 }),
      k.rect(w / 2 - 119, 196, 238, 38, "transparent", { stroke: gold, strokeWidth: 1, radius: 19 }),
      k.text("সনদপত্র", w / 2 - 125, 190, 250, 50, { size: 28, bold: true, color: navy, spacing: 1 }),
      k.text("ক্রমিক নং: ..................", pad, 206, 280, 24, { size: 15, align: "left", color: "#4b5563" }),
      k.text("তারিখ: ....................", w - pad - 280, 206, 280, 24, { size: 15, align: "right", color: "#4b5563" }),
      ...fields,
      k.text(BODY_PLACEHOLDER, pad, 440, w - pad * 2, 196, bodyOpts(21, "#1f2937")),
      k.text("তারিখ: ....................", pad, signY + 34, 280, 24, { size: 15, align: "left", color: "#4b5563" }),
      k.circle(w / 2 - 46, signY - 22, 92, "transparent", { stroke: gold, strokeWidth: 1.5 }),
      k.text("সীল", w / 2 - 46, signY - 22, 92, 92, { size: 14, color: gold }),
      k.line(w - pad - 260, signY + 30, 260, navy, 1.2),
      k.text("প্রধান শিক্ষকের স্বাক্ষর", w - pad - 260, signY + 36, 260, 24, { size: 15, bold: true, color: navy }),
    ],
  };
};

const creamTable = (): BuiltinDesign => {
  const k = createKit();
  const w = CERT_W;
  const h = CERT_H;
  const olive = "#7a5f12";
  const gold = "#b8892b";
  const cream = "#fbf3d6";
  const pad = 72;
  const signY = h - 112;

  const tableX = pad;
  const tableW = w - pad * 2;
  const cellW = tableW / 2;
  const cellH = 46;
  const tableY = 384;
  const cells = INFO.flatMap(([label, token], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = tableX + col * cellW;
    const y = tableY + row * cellH;
    return [
      k.rect(x, y, cellW, cellH, "#fffbea", { stroke: olive, strokeWidth: 1 }),
      k.text(`${label}:`, x + 14, y, 128, cellH, { size: 18, bold: true, align: "left", color: olive }),
      k.text(token, x + 142, y, cellW - 156, cellH, { size: 19, align: "left", color: "#1f2937" }),
    ];
  });

  return {
    id: -306,
    key: "cert-cream-table",
    type: "CERTIFICATE",
    name: "ক্রিম টেবিল সনদ",
    description: "ক্রিম জমিনে নকশা-করা সোনালি বর্ডার, ব্যাজ-শিরোনাম ও বক্স-টেবিলে তথ্য - পূর্ণ পাতা",
    width: w,
    height: h,
    background: { color: cream },
    layers: [
      k.image(creamKeyBorderUri(w, h), 0, 0, w, h),
      k.logo((w - 400) / 2, (h - 400) / 2 + 60, 400, { opacity: 0.06 }),
      k.logo(pad, 70, 84),
      k.text("بسم الله الرحمن الرحيم", 0, 58, w, 28, { size: 22, color: gold }),
      k.text("{{madrasa_name}}", pad + 100, 88, w - (pad + 100) * 2, 56, { size: 42, bold: true, color: olive, wrap: true, lineHeight: 1.1 }),
      k.text("{{madrasa_address}}", pad + 100, 146, w - (pad + 100) * 2, 24, { size: 16, color: "#6b5b45" }),
      k.rect(w / 2 - 150, 178, 300, 50, `linear-gradient(135deg,${olive} 0%,#9a7a1c 100%)`, { radius: 25 }),
      k.text("সনদপত্র", w / 2 - 150, 178, 300, 50, { size: 29, bold: true, color: "#fdf4d8", spacing: 2 }),
      k.text("ক্রমিক নং: ..................", pad, 200, 280, 24, { size: 15, align: "left", color: "#5b4a12" }),
      k.text("তারিখ: ....................", w - pad - 280, 200, 280, 24, { size: 15, align: "right", color: "#5b4a12" }),
      k.text(BODY_PLACEHOLDER, pad, 246, w - pad * 2, 136, bodyOpts(20, "#1f2937")),
      ...cells,
      k.line(pad, signY + 30, 230, olive, 1.2),
      k.text("তারিখ", pad, signY + 36, 230, 24, { size: 15, bold: true, color: olive }),
      k.circle(w / 2 - 46, signY - 20, 92, "transparent", { stroke: gold, strokeWidth: 1.5 }),
      k.text("সীল", w / 2 - 46, signY - 20, 92, 92, { size: 14, color: gold }),
      k.line(w - pad - 260, signY + 30, 260, olive, 1.2),
      k.text("প্রধান শিক্ষকের স্বাক্ষর", w - pad - 260, signY + 36, 260, 24, { size: 15, bold: true, color: olive }),
    ],
  };
};

const goldFloral = (): BuiltinDesign => {
  const k = createKit();
  const w = CERT_W;
  const h = CERT_H;
  const gold = "#c8962c";
  const navy = "#1b2f7a";
  const pad = 96;
  const colW = (w - pad * 2 - 44) / 2;
  const rowY = (i: number) => 276 + i * 40;
  const signY = h - 124;
  const dotted = { borderBottom: "1.6px dotted #555" };

  const fields = INFO.flatMap(([label, token], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (colW + 44);
    const y = rowY(row);
    return [
      k.text(`${label}`, x, y, 112, 30, { size: 20, bold: true, align: "left", color: "#111827" }),
      k.text(":", x + 112, y, 12, 30, { size: 20, bold: true, align: "left", color: "#111827" }),
      k.text(token, x + 128, y, colW - 128, 30, { size: 20, align: "left", color: navy }),
      k.rect(x + 128, y + 31, colW - 128, 0, "transparent", { style: dotted }),
    ];
  });

  return {
    id: -307,
    key: "cert-gold-floral",
    type: "CERTIFICATE",
    name: "সোনালি ফুলেল সনদ",
    description: "ফুলেল কোণার সোনালি ফ্রেম, বড় লোগো ও বিন্দু-রেখায় তথ্য - পূর্ণ পাতা",
    width: w,
    height: h,
    background: { color: "#ffffff" },
    layers: [
      k.image(goldFloralBorderUri(w, h), 0, 0, w, h),
      k.logo((w - 440) / 2, (h - 440) / 2 + 50, 440, { opacity: 0.06 }),
      k.text("بسم الله الرحمن الرحيم", 0, 56, w, 30, { size: 24, color: "#8a6a1f" }),
      k.logo(pad - 6, 92, 104),
      k.text("{{madrasa_name}}", pad + 120, 94, w - (pad + 120) * 2, 54, { size: 40, bold: true, color: navy, wrap: true, lineHeight: 1.1 }),
      k.text("{{madrasa_address}}", pad + 120, 152, w - (pad + 120) * 2, 24, { size: 16, color: "#374151" }),
      k.rect(w / 2 - 130, 194, 260, 52, "#fffaf0", { stroke: gold, strokeWidth: 2, radius: 26 }),
      k.rect(w / 2 - 123, 201, 246, 38, "transparent", { stroke: gold, strokeWidth: 1, radius: 19 }),
      k.text("সনদপত্র", w / 2 - 130, 194, 260, 52, { size: 30, bold: true, color: navy, spacing: 1 }),
      k.text("ক্রমিক নং: ..................", pad, 212, 280, 24, { size: 15, align: "left", color: "#374151" }),
      k.text("তারিখ: ....................", w - pad - 280, 212, 280, 24, { size: 15, align: "right", color: "#374151" }),
      ...fields,
      k.text(BODY_PLACEHOLDER, pad, 448, w - pad * 2, 190, bodyOpts(21, "#7a1f1f")),
      k.text("তারিখ: ....................", pad, signY + 34, 280, 24, { size: 15, align: "left", color: "#374151" }),
      k.line(w - pad - 250, signY + 30, 250, "#111827", 1.2),
      k.text("প্রধান শিক্ষকের স্বাক্ষর", w - pad - 250, signY + 36, 250, 24, { size: 15, bold: true, color: navy }),
    ],
  };
};

export const CERTIFICATE_EXTRA_DESIGNS: BuiltinDesign[] = [goldBlue(), creamTable(), goldFloral()];
