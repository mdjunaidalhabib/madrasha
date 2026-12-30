import type { BuiltinDesign } from "./types";
import { createKit } from "./kit";
import { ID_CARD_HEIGHT as H, ID_CARD_WIDTH as W, cardArtFill, signatureGroup } from "./idCardShared";

const NAVY = "#14235a";
const LIME = "#8cc63f";

/** ডানদিকে নেমে যাওয়া নেভি হেডার, তার কিনার ধরে লাইম ফিতা, নিচে লাইম ফিতা ও নেভি কোণা। */
const FRONT_ART = cardArtFill(
  '<defs><linearGradient id="n" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e1a47"/><stop offset="1" stop-color="#1f3580"/></linearGradient></defs>' +
    '<path d="M0 0H204V134L0 46Z" fill="url(#n)"/>' +
    `<path d="M88 324L204 306V324Z" fill="${NAVY}"/>` +
    `<g stroke="${LIME}" stroke-width="11" stroke-linecap="round">` +
    '<path d="M-10 41.7L48 66.7"/><path d="M156 113.3L214 138.3"/><path d="M-10 285L56 313.5"/></g>',
);

/**
 * নেভি-লাইম কোনাকুনি - নেভি হেডার কোনাকুনি কাটা, কিনারে লাইম ফিতা, মাঝখানে চৌকো ছবি,
 * লেবেল : মান ধাঁচের তথ্য-তালিকা ও নিচে ডানে প্রধানের স্বাক্ষর।
 */
export const navyLimeFront = (): BuiltinDesign => {
  const k = createKit();
  const rows: [string, string][] = [
    ["পিতার নাম", "{{father_name}}"],
    ["{{l_class}}", "{{class_name}}"],
    ["{{l_reg}}", "{{registration_no}}"],
    ["শিক্ষাবর্ষ", "{{academic_year}}"],
    ["মোবাইল", "{{guardian_phone}}"],
  ];
  return {
    id: -104,
    key: "id-navylime",
    type: "ID_CARD",
    name: "নেভি-লাইম কোনাকুনি",
    description: "নেভি কোনাকুনি হেডার, লাইম ফিতা, চৌকো ছবি ও প্রধানের স্বাক্ষর",
    width: W,
    height: H,
    // ওয়াটারমার্ক তথ্য-তালিকার জায়গায় (দেখুন DocumentLayout.watermarkBox)।
    watermarkBox: { x: 12, y: 178, width: W - 24, height: 94 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, FRONT_ART),
      k.text("{{madrasa_name}}", 10, 4, W - 20, 43, { size: 19, bold: true, color: "#ffffff", wrap: true, lineHeight: 1.1 }),
      k.photo("image", 63, 48, 78, 90, { border: "2px solid #ffffff", boxShadow: "0 1px 5px rgba(20,35,90,0.4)" }),
      k.text("{{student_name}}", 6, 143, W - 12, 36, { size: 17, bold: true, color: NAVY, wrap: true, lineHeight: 1.05 }),
      ...rows.flatMap(([label, token], i) => [
        k.text(label, 12, 181 + i * 18.4, 58, 18.4, { size: 13, color: "#111827", align: "left" }),
        k.text(":", 70, 181 + i * 18.4, 6, 18.4, { size: 14, bold: true, color: "#111827", align: "left" }),
        k.text(token, 77, 181 + i * 18.4, 121, 18.4, { size: 14, bold: true, color: "#111827", align: "left" }),
      ]),
      // নেভি কোণার ওপরে সাদা জমিনে স্বাক্ষর।
      ...signatureGroup([
        k.signature("principal_signature", 118, 275, 74, 19),
        k.line(118, 294, 74, NAVY),
        k.text("{{principal_title}}", 112, 294, 86, 14, { size: 10, color: NAVY }),
      ]),
    ],
  };
};
