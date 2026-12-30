import { createKit } from "./kit";
import type { BuiltinDesign } from "./types";
import { ID_CARD_HEIGHT as H, ID_CARD_WIDTH as W, cardArtFill, signatureGroup } from "./idCardShared";

const GREEN = "#0b5d2e";
const RED = "#d1131f";
const INK = "#111827";

const FRONT_ART = cardArtFill(
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a4f27"/><stop offset="1" stop-color="#12803f"/></linearGradient></defs>' +
    `<path d="M0 0H${W}V84C150 126 70 138 0 104Z" fill="#8fd14f"/>` +
    `<path d="M0 0H${W}V76C150 120 70 132 0 97Z" fill="url(#g)"/>` +
    `<path d="M0 298H${W}V${H}H0Z" fill="url(#g)"/>` +
    `<path d="M104 298H109L99 ${H}H94Z" fill="#ffe14d"/>`,
);

/** সবুজ বাঁক - বাঁকানো সবুজ হেডারে হলুদ নাম, লাল "পরিচয়পত্র" পিল, রক্তের গ্রুপ, ফুটারে ফোন ও স্বাক্ষরের পদবি। */
export const greenCurveFront = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["পিতার নাম", ": {{father_name}}"],
    ["{{l_class}}", ": {{class_name}}"],
    ["{{l_reg}}", ": {{registration_no}}"],
    ["মোবাইল", ": {{guardian_phone}}"],
  ];
  return {
    id: -121,
    key: "id-greencurve",
    type: "ID_CARD",
    name: "সবুজ বাঁক",
    description: "বাঁকানো সবুজ হেডারে হলুদ নাম, রক্তের গ্রুপ ও স্বাক্ষরসহ",
    width: W,
    height: H,
    watermarkBox: { x: 12, y: 190, width: W - 24, height: 92 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, FRONT_ART),
      k.text("{{madrasa_name}}", 10, 5, W - 20, 47, { size: 19, bold: true, color: "#ffe14d", wrap: true, lineHeight: 1.1 }),
      k.rect(62, 54, 80, 16, RED, { radius: 8 }),
      k.text("পরিচয়পত্র", 62, 54, 80, 16, { size: 11, bold: true, color: "#ffffff" }),
      k.photo("image", 65, 74, 74, 78, { border: `2px solid ${GREEN}` }),
      k.text("{{student_name}}", 6, 154, W - 12, 35, { size: 16.5, bold: true, color: GREEN, wrap: true, lineHeight: 1.05 }),
      ...rows.flatMap(([label, value], i) => [
        k.text(label, 10, 190 + i * 18.5, 62, 18, { size: 13, color: INK, align: "left" }),
        k.text(value, 72, 190 + i * 18.5, 126, 18, { size: 14, bold: true, color: INK, align: "left" }),
      ]),
      // মান না থাকলে (বা শিক্ষক/স্টাফ/দাতা) লেবেলসহ পুরো সারি ফাঁকা - দেখুন useIdCardPersonRows।
      k.text("{{blood_label}}", 10, 264, 62, 18, { size: 13, color: INK, align: "left" }),
      k.text("{{blood_value}}", 72, 264, 40, 18, { size: 14, bold: true, color: RED, align: "left" }),
      k.text("{{madrasa_phone}}", 6, 298, 88, 26, { size: 8.5, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.25 }),
      ...signatureGroup([
        k.signature("principal_signature", 118, 266, 76, 30),
        k.text("{{principal_title}}", 110, 298, 90, 26, { size: 10, bold: true, color: "#ffffff" }),
      ]),
    ],
  };
};
