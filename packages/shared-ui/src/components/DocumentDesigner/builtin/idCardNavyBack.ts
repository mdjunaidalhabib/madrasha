import { createKit } from "./kit";
import type { BuiltinDesign } from "./types";
import { ID_CARD_BACK_WATERMARK_BOX, ID_CARD_HEIGHT as H, ID_CARD_WIDTH as W, cardArtFill } from "./idCardShared";

const NAVY = "#14235a";
const LIME = "#8cc63f";

/** উপরে-ডানে ও নিচে-বাঁয়ে নেভি কোনা, উপরে গোলমাথা লাইম দাগ; নিচে নেভি ফিতা। */
const NAVY_LIME_BACK_ART = cardArtFill(
  `<path d="M124 0H${W}V26Z" fill="${NAVY}"/>` +
    `<path d="M0 284L50 313H${W}V${H}H0Z" fill="${NAVY}"/>` +
    `<g stroke="${LIME}" stroke-width="8" stroke-linecap="round">` +
    `<path d="M144 5L180 16.7"/>` +
    `` +
    `</g>`,
);

/** নেভি-লাইম সামনের পাতার জোড়া - ঠিকানা, পৌঁছে দেওয়ার অনুরোধ ও ইমেইল। */
export const navyLimeBack = (): BuiltinDesign => {
  const k = createKit();
  const ink = "#111827";
  return {
    id: -114,
    key: "id-back-navylime",
    type: "ID_CARD",
    name: "নেভি-লাইম কোনাকুনি (পিছন)",
    description: "নেভি-লাইম কোনা, পৌঁছে দেওয়ার অনুরোধ, যোগাযোগের ঠিকানা ও বড় হাজিরা QR",
    width: W,
    height: H,
    side: "back",
    watermarkBox: ID_CARD_BACK_WATERMARK_BOX,
    background: { color: "#ffffff" },
    layers: [
      k.rect(0, 0, W, H, NAVY_LIME_BACK_ART),
      k.text("{{madrasa_name}}", 10, 24, W - 20, 40, { size: 17.5, bold: true, color: ink, wrap: true, lineHeight: 1.1, sub: { template: "{{madrasa_address}}", size: 12, color: ink } }),
      ...k.logoBadge(W / 2 - 21, 65, 42),
      k.text(
        "এই কার্ডটি প্রতিষ্ঠানের নিজস্ব পরিচিতি। কার্ডটি ব্যবহারকারী ব্যতীত অন্য কোথাও পাওয়া গেলে নিম্নোক্ত ঠিকানায় পৌঁছে দেয়ার জন্য অনুরোধ করা হলো।",
        8, 107, W - 16, 34, { size: 9.5, bold: true, color: ink, wrap: true, lineHeight: 1.28 },
      ),
      k.line(24, 142, W - 48, ink, 1),
      k.diamond(W / 2, 142.5, 5, ink),
      // ইমেইল ব্র্যান্ডিং-এ না থাকলে ফাঁকা লাইনও থাকে না।
      k.text("{{id_lost_return}}", 8, 145, W - 16, 31, { size: 10.5, bold: true, color: ink, wrap: true, lineHeight: 1.28, sub: { template: "{{madrasa_email}}", size: 10.5, color: ink } }),
      ...k.validityChips(177, { fill: "#eaf4dc", color: NAVY }),
      // হাজিরার বড় QR - দূর থেকেও সহজে স্ক্যান হয়।
      ...k.qrBadge(W / 2 - 49, 195, 98, { accent: NAVY, caption: "হাজিরা QR", captionHeight: 11, radius: 7, shadow: false }),
      // কাটার পর সামনে-পিছন মেলাতে।
      k.text("{{l_reg}}: {{registration_no}}", 12, 312, W - 24, 12, { size: 8.5, color: "#ffffff" }),
    ],
  };
};
