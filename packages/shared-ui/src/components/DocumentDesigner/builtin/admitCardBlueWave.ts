import { createKit, type Kit } from "./kit";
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

const SKY = "#4fbde6";
const DEEP = "#0a5cad";
const INK = "#0b2545";

/** নিচের নীল ব্যান্ডের y - স্বাক্ষরের পদবি এর ভেতরে সাদা অক্ষরে। */
const BAND_Y = 440;

/** জমিনের জালি: ত্রিভুজ-জালির প্রতি বিন্দুতে ছয়-কোণা তারা, প্রতি ত্রিভুজের মাঝে একটি ষড়ভুজ। */
const starLattice = (step: number, top: number, bottom: number) => {
  const rowH = (step * Math.sqrt(3)) / 2;
  const shape = (cx: number, cy: number, radii: number[], start: number) => {
    const points = radii.length === 1 ? 6 : 12;
    return (
      Array.from({ length: points }, (_, i) => {
        const a = start + (i * 2 * Math.PI) / points;
        const radius = radii[i % radii.length] * step;
        return `${i ? "L" : "M"}${(cx + radius * Math.cos(a)).toFixed(1)} ${(cy + radius * Math.sin(a)).toFixed(1)}`;
      }).join("") + "Z"
    );
  };
  let d = "";
  for (let r = 0; r * rowH <= bottom - top + rowH; r++) {
    for (let c = -1; c * step <= W + step; c++) {
      const x = c * step + (r % 2 ? step / 2 : 0);
      const y = top + r * rowH;
      d += shape(x, y, [0.36, 0.21], 0);
      d += shape(x + step / 2, y + rowH / 3, [0.215], Math.PI / 6);
      d += shape(x + step / 2, y - rowH / 3, [0.215], Math.PI / 6);
    }
  }
  return d;
};

/** ঢেউ-খেলানো হেডার: `base` = হেডারের উচ্চতা, `amp` = ঢেউয়ের গভীরতা, `dy` = কতটা নিচে (কিনারার স্তর)। */
const wave = (base: number, amp: number, dy: number) =>
  `M0 0H${W}V${base + amp * 1.1 + dy}C${W * 0.86} ${base + amp * 0.1 + dy} ${W * 0.7} ${base - amp * 0.35 + dy} ${W * 0.54} ${base + amp * 0.35 + dy}` +
  `C${W * 0.36} ${base + amp * 1.15 + dy} ${W * 0.16} ${base + amp * 1.25 + dy} 0 ${base + amp * 0.45 + dy}Z`;

const art = (base: number, amp: number) =>
  admitArtFill(
    `<path d="${starLattice(74, 60, BAND_Y)}" fill="#f0f3f6"/>` +
      `<path d="${wave(base, amp, 6)}" fill="${DEEP}"/>` +
      `<path d="${wave(base, amp, 0)}" fill="${SKY}"/>` +
      `<path d="M0 ${BAND_Y - 4}H${W}V${H}H0Z" fill="${SKY}"/>` +
      `<path d="M0 ${BAND_Y}H${W}V${H}H0Z" fill="${DEEP}"/>`,
  );

const FRONT_ART = art(112, 30);
const RULES_ART = art(78, 18);

/** শিরোনাম-পিল: সাদা কিনারার গাঢ় নীল পিল, `wing` > 0 হলে দুই পাশে আকাশি ডানা। কিনারা stroke নয়,
 * একটার ওপর আরেকটা পিল - stroke গোল কোণায় কেটে যায়। */
const titlePill = (k: Kit, title: string, y: number, w: number, h: number, wing = 0) => {
  const x = (W - w) / 2;
  const layer = (dx: number, dy: number, fill: string) =>
    k.rect(x - dx, y + dy, w + dx * 2, h - dy * 2, fill, { radius: (h - dy * 2) / 2 });
  return [
    ...(wing ? [layer(wing, 0, DEEP), layer(wing - 1.5, 1.5, SKY)] : []),
    layer(3, 0, "#ffffff"),
    layer(0, wing ? 1.5 : 3, DEEP),
    k.text(title, x, y + 3, w, h, { size: 25, bold: true, color: "#ffffff" }),
  ];
};

/** নীল ঢেউ - আকাশি হেডারে গাঢ় নীল ঢেউয়ের কিনারা, হালকা তারা-জালির জমিন, নীল ফুটারে দুই স্বাক্ষরের পদবি। */
export const blueWave = (fields: AdmitCardFieldSetting[] = DEFAULT_ADMIT_CARD_FIELDS): BuiltinDesign => {
  const k = createKit();
  const caption = { size: 20, bold: true, color: "#ffffff" };
  return {
    id: -207,
    key: "admit-blue-wave",
    type: "ADMIT_CARD",
    name: "নীল ঢেউ",
    description: "আকাশি হেডারে গাঢ় নীল ঢেউ, হালকা তারা-নকশার জমিন ও দুই স্বাক্ষর",
    width: W,
    height: H,
    watermarkBox: { x: 40, y: 230, width: W - 80, height: 190 },
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, FRONT_ART),
      // নাম পুরো চওড়ায়, লোগো তার নিচে।
      shrink(k.text("{{madrasa_name}}", 16, 8, W - 32, 96, { size: 35, bold: true, color: "#ffffff", sub: { template: `{{${ADMIT_SIGN.contact}}}`, size: 18.5, color: INK, maxWidth: ADMIT_ADDRESS_W } })),
      ...k.logoBadge(ADMIT_LOGO_X, 96, 84, { stroke: DEEP, strokeWidth: 2.5 }),
      ...titlePill(k, "প্রবেশপত্র", 157, 156, 38, 40),
      examTitle(shrink(k.text(`{{${ADMIT_EXAM_TITLE}}}`, 60, 199, W - 120, 28, { size: 20, bold: true, color: DEEP }))),
      ...buildPairedFieldRows(k, fields, {
        x: 44,
        width: W - 88,
        topY: 230,
        bottomLimit: 404,
        labelColor: DEEP,
        ruleColor: "#6fa9d6",
      }),
      k.signature(ADMIT_SIGN.examImage, 44, 403, 190, 31),
      k.signature(ADMIT_SIGN.headImage, W - 234, 403, 190, 31),
      shrink(k.text(`{{${ADMIT_SIGN.examLabel}}}`, 44, BAND_Y + 12, 190, 34, caption)),
      shrink(k.text(`{{${ADMIT_SIGN.headLabel}}}`, W - 234, BAND_Y + 12, 190, 34, caption)),
    ],
  };
};

/** নিয়মাবলী: ছোট হেডারে শুধু শিরোনাম - নিয়মের জন্য বেশি জায়গা। */
export const BLUE_WAVE_RULES: RulesSpec = {
  chrome: (k, title) => [k.rect(0, 0, W, H, RULES_ART), ...titlePill(k, title, 22, 280, 42)],
  x: 36,
  width: W - 72,
  top: 118,
  signY: BAND_Y - 5,
  ink: INK,
  accent: "#ffffff",
  signBand: true,
};
