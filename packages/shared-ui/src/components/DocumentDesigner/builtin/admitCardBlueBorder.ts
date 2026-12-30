import { createKit } from "./kit";
import type { BuiltinDesign } from "./types";
import {
  ADMIT_ADDRESS_W,
  ADMIT_EXAM_TITLE,
  examTitle,
  ADMIT_LOGO_X,
  ADMIT_SIGN,
  DEFAULT_ADMIT_CARD_FIELDS,
  H,
  W,
  admitArtFill,
  buildPairedFieldRows,
  shrink,
  type AdmitCardFieldSetting,
  type RulesSpec,
} from "./admitCardShared";

const CYAN = "#1488b5";
const BLUE = "#1c5fb8";
const RED = "#e0301e";
const GREEN = "#12a84c";
const INK = "#10233f";

/** ফ্রেম: কাগজের কিনারা থেকে ফাঁক ও ফিতার পুরুত্ব (px)। */
const EDGE = 9;
const BAND = 30;

/** ফ্রেমের এক পাশের বিনুনি-নকশা - (0,0) থেকে ডানে `length` লম্বা, `units` বার; পরে ঘুরিয়ে চার পাশে বসে। */
const braid = (length: number, units: number) => {
  const p = length / units;
  let lines = "";
  let solids = "";
  for (let i = 0; i < units; i++) {
    const x = i * p;
    const m = x + p / 2;
    lines +=
      `M${x} -9H${x + 7}L${m - 3} 0L${x + 7} 9H${x}M${x + p} -9H${x + p - 7}L${m + 3} 0L${x + p - 7} 9H${x + p}` +
      `M${x} -3.5H${x + 5}L${x + 9} 0L${x + 5} 3.5H${x}M${x + p} -3.5H${x + p - 5}L${x + p - 9} 0L${x + p - 5} 3.5H${x + p}`;
    solids +=
      `M${m} -11L${m + 7} -4.5L${m} 2L${m - 7} -4.5ZM${m} 11L${m + 7} 4.5L${m} -2L${m - 7} 4.5Z`;
  }
  return `<path d="${lines}" fill="none" stroke="${CYAN}" stroke-width="2.4"/><path d="${solids}" fill="${CYAN}" stroke="#fff" stroke-width="0.8"/>`;
};

/** কোণার বর্গ - ভেতরে আট-পাপড়ি ফুল। */
const corner = (cx: number, cy: number) => {
  const petals = Array.from(
    { length: 8 },
    (_, i) => `<path d="M0 -2.5Q3.6 -6.5 0 -11Q-3.6 -6.5 0 -2.5Z" transform="rotate(${i * 45})" fill="#fff"/>`,
  ).join("");
  const half = BAND / 2;
  return `<g transform="translate(${cx} ${cy})"><rect x="${-half}" y="${-half}" width="${BAND}" height="${BAND}" fill="${CYAN}"/><rect x="${-half + 2.5}" y="${-half + 2.5}" width="${BAND - 5}" height="${BAND - 5}" fill="none" stroke="#fff" stroke-width="0.9"/>${petals}</g>`;
};

const frame = () => {
  const c = EDGE + BAND / 2;
  const start = EDGE + BAND;
  const horizontal = braid(W - start * 2, 14);
  const vertical = braid(H - start * 2, 9);
  const box = (inset: number, width: number, color: string) =>
    `<rect x="${inset}" y="${inset}" width="${W - inset * 2}" height="${H - inset * 2}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  return (
    box(EDGE - 3, 1, "#7cc4de") +
    box(EDGE, 1.6, CYAN) +
    box(start, 1.6, CYAN) +
    box(start + 3.5, 0.8, "#7cc4de") +
    `<g transform="translate(${start} ${c})">${horizontal}</g>` +
    `<g transform="translate(${start} ${H - c})">${horizontal}</g>` +
    `<g transform="translate(${c} ${start}) rotate(90)">${vertical}</g>` +
    `<g transform="translate(${W - c} ${start}) rotate(90)">${vertical}</g>` +
    corner(c, c) + corner(W - c, c) + corner(c, H - c) + corner(W - c, H - c)
  );
};

/** শিরোনামের সবুজ ফলক (দুই মাথা চোখা) ও দুই পাশের রেখার মাঝ-উচ্চতা। */
const TITLE_Y = 154;
const TITLE_HALF = 92;
const titlePlate = () => {
  const [l, r] = [W / 2 - TITLE_HALF, W / 2 + TITLE_HALF];
  return (
    `<path d="M54 ${TITLE_Y}H${l - 8}M${r + 8} ${TITLE_Y}H${W - 54}" stroke="${GREEN}" stroke-width="1.6"/>` +
    `<path d="M${l} ${TITLE_Y}Q${l + 20} ${TITLE_Y - 6} ${l + 32} ${TITLE_Y - 19}H${r - 32}Q${r - 20} ${TITLE_Y - 6} ${r} ${TITLE_Y}Q${r - 20} ${TITLE_Y + 6} ${r - 32} ${TITLE_Y + 19}H${l + 32}Q${l + 20} ${TITLE_Y + 6} ${l} ${TITLE_Y}Z" fill="${GREEN}"/>`
  );
};

const FRONT_ART = admitArtFill(frame() + titlePlate());
const RULES_ART = admitArtFill(frame());
const SIGN_Y = 426;

/** নীল নকশি বর্ডার - চার পাশে বিনুনি-নকশার ফ্রেম, নীল নাম, গাঢ় নেভি ঠিকানা ও ফোন, সবুজ শিরোনাম-ফলক। */
export const blueBorder = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  return {
    id: -208,
    key: "admit-blue-border",
    type: "ADMIT_CARD",
    name: "নীল নকশি বর্ডার",
    description: "চার পাশে নীল নকশি ফ্রেম, সবুজ শিরোনাম-ফলক ও দুই স্বাক্ষর",
    width: W,
    height: H,
    watermarkBox: { x: 60, y: 212, width: W - 120, height: 200 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, FRONT_ART),
      // নাম দুই ফ্রেমের মাঝের পুরো চওড়ায়, লোগো তার নিচে।
      shrink(k.text("{{madrasa_name}}", 56, 46, W - 112, 85, { size: 34, bold: true, color: BLUE, sub: { template: `{{${ADMIT_SIGN.contact}}}`, size: 18, color: INK, maxWidth: ADMIT_ADDRESS_W } })),
      ...k.logoBadge(ADMIT_LOGO_X, 114, 82, { stroke: BLUE, strokeWidth: 2 }),
      k.text("প্রবেশপত্র", W / 2 - 60, TITLE_Y - 16, 120, 38, { size: 25, bold: true, color: "#ffffff" }),
      examTitle(shrink(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 178, W - 120, 28, { size: 20, bold: true, color: BLUE }))),
      ...buildPairedFieldRows(k, fields, {
        x: 60,
        width: W - 120,
        topY: 212,
        bottomLimit: 394,
        labelColor: BLUE,
        ruleColor: "#7cb3d6",
      }),
      k.signature(ADMIT_SIGN.examImage, 60, SIGN_Y - 31, 170, 30),
      k.signature(ADMIT_SIGN.headImage, W - 230, SIGN_Y - 31, 170, 30),
      k.line(70, SIGN_Y, 150, INK, 1),
      k.line(W - 220, SIGN_Y, 150, INK, 1),
      shrink(k.text(`{{${ADMIT_SIGN.examLabel}}}`, 60, SIGN_Y + 3, 170, 24, { size: 17, bold: true, color: INK })),
      shrink(k.text(`{{${ADMIT_SIGN.headLabel}}}`, W - 230, SIGN_Y + 3, 170, 24, { size: 17, bold: true, color: INK })),
    ],
  };
};

/** নিয়মাবলী: নমুনার মতো একই ফ্রেমে শুধু লাল শিরোনাম ও নিয়ম। */
export const BLUE_BORDER_RULES: RulesSpec = {
  chrome: (k, title) => [
    k.rect(0, 0, W, H, RULES_ART),
    k.text(title, 60, 50, W - 120, 38, { size: 27, bold: true, color: RED }),
    k.line(W / 2 - 130, 90, 260, "#f0a79f", 1),
  ],
  x: 58,
  width: W - 116,
  top: 100,
  signY: SIGN_Y,
  ink: INK,
  accent: INK,
};
