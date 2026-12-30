import { createKit } from "./kit";
import type { BuiltinDesign } from "./types";
import { ID_CARD_BACK_WATERMARK_BOX, ID_CARD_HEIGHT as H, ID_CARD_WIDTH as W, cardArtFill, signatureGroup } from "./idCardShared";

const INDIGO = "#2a2a86";
const RED = "#c1121f";
const INK = "#111827";

const GRADIENT =
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#23237a"/><stop offset="1" stop-color="#3b46b8"/></linearGradient></defs>';

/** নিচের কোনাকুনি ফুটার (পিছনে নিচু - বড় QR-এর জায়গা রাখতে)। */
const FOOTER =
  `<path d="M0 286L76 304H${W}V${H}H0Z" fill="#38a3e8"/>` + `<path d="M0 292L74 309H${W}V${H}H0Z" fill="url(#g)"/>`;

const FRONT_ART = cardArtFill(
  GRADIENT +
    `<path d="M0 0H${W}V112L102 150L0 112Z" fill="#38a3e8"/>` +
    `<path d="M0 0H${W}V104L102 142L0 104Z" fill="url(#g)"/>` +
    `<path d="M0 58L${W} 0V26L0 104Z" fill="#ffffff" fill-opacity="0.06"/>` +
    FOOTER,
);

const BACK_ART = cardArtFill(
  GRADIENT +
    `<path d="M0 0H${W}V30L102 56L0 30Z" fill="#38a3e8"/>` +
    `<path d="M0 0H${W}V23L102 49L0 23Z" fill="url(#g)"/>` +
    `<path d="M0 296L76 308H${W}V${H}H0Z" fill="#38a3e8"/>` +
    `<path d="M0 300L74 311H${W}V${H}H0Z" fill="url(#g)"/>`,
);

/** ইন্ডিগো তীর - V-আকৃতির ইন্ডিগো হেডার, মাঝে ছবি, রক্তের গ্রুপ ও প্রধানের স্বাক্ষর। */
export const indigoFront = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["পিতার নাম", ": {{father_name}}"],
    ["{{l_class}}", ": {{class_name}}"],
    ["{{l_reg}}", ": {{registration_no}}"],
    ["মোবাইল", ": {{guardian_phone}}"],
  ];
  return {
    id: -106,
    key: "id-indigo",
    type: "ID_CARD",
    name: "ইন্ডিগো তীর",
    description: "V-আকৃতির ইন্ডিগো হেডার, রক্তের গ্রুপ ও স্বাক্ষরসহ",
    width: W,
    height: H,
    watermarkBox: { x: 12, y: 190, width: W - 24, height: 92 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, FRONT_ART),
      k.text("{{madrasa_name}}", 10, 6, W - 20, 50, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.rect(146, 78, 52, 17, "#ffffff", { radius: 4 }),
      k.text("পরিচয়পত্র", 146, 78, 52, 17, { size: 10.5, bold: true, color: INDIGO }),
      k.photo("image", 63, 60, 78, 90, { border: "2px solid #ffffff", boxShadow: "0 2px 7px rgba(35,35,122,0.35)" }),
      k.text("{{student_name}}", 6, 153, W - 12, 35, { size: 16.5, bold: true, color: INDIGO, wrap: true, lineHeight: 1.05 }),
      ...rows.flatMap(([label, value], i) => [
        k.text(label, 10, 189 + i * 18.5, 62, 18, { size: 13, color: INK, align: "left" }),
        k.text(value, 72, 189 + i * 18.5, 126, 18, { size: 14, bold: true, color: INK, align: "left" }),
      ]),
      // মান না থাকলে (বা শিক্ষক/স্টাফ/দাতা) লেবেলসহ পুরো সারি ফাঁকা - দেখুন useIdCardPersonRows।
      k.text("{{blood_label}}", 10, 263, 62, 18, { size: 13, color: INK, align: "left" }),
      k.text("{{blood_value}}", 72, 263, 40, 18, { size: 14, bold: true, color: RED, align: "left" }),
      ...signatureGroup([
        k.signature("principal_signature", 120, 264, 72, 23),
        k.line(116, 288, 80, INK, 0.8),
        k.text("{{principal_title}}", 112, 289, 88, 14, { size: 9.5, bold: true, color: INK }),
      ]),
    ],
  };
};

/** ইন্ডিগো তীর (পিছন) - মাঝে লোগো, লাল নাম, পৌঁছে দেওয়ার অনুরোধ ও যোগাযোগ। */
export const indigoBack = (): BuiltinDesign => {
  const k = createKit();
  return {
    id: -116,
    key: "id-back-indigo",
    type: "ID_CARD",
    name: "ইন্ডিগো তীর (পিছন)",
    description: "মাঝে লোগো, পৌঁছে দেওয়ার অনুরোধ, ঠিকানা ও বড় হাজিরা QR",
    width: W,
    height: H,
    side: "back",
    watermarkBox: ID_CARD_BACK_WATERMARK_BOX,
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, BACK_ART),
      ...k.logoBadge(W / 2 - 22, 12, 44, { stroke: "#ffffff", strokeWidth: 2 }),
      k.text("{{madrasa_name}}", 8, 57, W - 16, 52, { size: 17.5, bold: true, color: RED, wrap: true, lineHeight: 1.1, sub: { template: "{{madrasa_address}}", size: 12, color: INK } }),
      k.text(
        "এই কার্ডটি প্রতিষ্ঠানের নিজস্ব পরিচিতি, ব্যবহারকারী ব্যতীত অন্য কোথাও পাওয়া গেলে অনুগ্রহ করে নিচের ঠিকানায় পৌঁছে দেয়ার জন্য অনুরোধ করা হলো।",
        8, 109, W - 16, 34, { size: 9.5, bold: true, color: INK, wrap: true, lineHeight: 1.28 },
      ),
      k.line(40, 145, W - 80, "#38a3e8", 1.5),
      // ইমেইল ব্র্যান্ডিং-এ না থাকলে ফাঁকা লাইনও থাকে না।
      k.text("{{id_lost_return}}", 8, 148, W - 16, 33, { size: 10.5, bold: true, color: INK, wrap: true, lineHeight: 1.28, sub: { template: "{{madrasa_email}}", size: 10.5, color: INK } }),
      ...k.validityChips(182, { fill: "#e4effb", color: INDIGO }),
      // হাজিরার বড় QR - দূর থেকেও সহজে স্ক্যান হয়।
      ...k.qrBadge(W / 2 - 49, 200, 98, { accent: INDIGO, caption: "হাজিরা QR", captionHeight: 11, radius: 7, shadow: false }),
      // কাটার পর সামনে-পিছন মেলাতে।
      k.text("{{l_reg}}: {{registration_no}}", 12, 311, W - 24, 12, { size: 8.5, color: "#ffffff" }),
    ],
  };
};
