/**
 * একাডেমিক ট্রান্সক্রিপ্টের নকশা-করা নীল বর্ডার - SVG (data URI), তাই যেকোনো কাগজের মাপে ও প্রিন্টে নিখুঁত।
 * w/h = বর্ডারের মাপ (CSS px)। প্রতিটি পাশে পূর্ণসংখ্যক মোটিফ বসে, ফলে কোণায় ঠিক মিলে যায়।
 * `microText` = ভেতরের রেখা বরাবর ক্ষুদ্র লেখা (প্রতিষ্ঠানের নাম) - জাল-প্রতিরোধী সনদের মতো।
 */
const toUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BLUE_DARK = "#4f9fcf";
const BLUE_MID = "#86c3e6";
const BLUE_LIGHT = "#cfe8f7";
const BLUE_PALE = "#eaf5fc";

export const transcriptBorderUri = (w: number, h: number, microText = ""): string => {
  const o = 8; // বাইরের মার্জিন
  const B = 34; // ব্যান্ডের প্রস্থ
  const e = o + B; // ব্যান্ডের ভেতরের কিনারা
  const mid = o + B / 2; // ব্যান্ডের মাঝরেখা

  /** একটি পাশ বরাবর সমান ফাঁকে বসানো গোল-ফুল মোটিফ (কোণার অংশ বাদে)। */
  const rosettesAlong = (len: number, startX: number, startY: number, horizontal: boolean) => {
    const n = Math.max(2, Math.round(len / 22));
    const step = len / n;
    let out = "";
    for (let i = 1; i < n; i++) {
      const t = i * step;
      const cx = horizontal ? startX + t : startX;
      const cy = horizontal ? startY : startY + t;
      out +=
        `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="9.5" fill="${BLUE_MID}" stroke="${BLUE_DARK}" stroke-width="1"/>` +
        `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="5.2" fill="${BLUE_PALE}" stroke="${BLUE_DARK}" stroke-width=".8"/>` +
        `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="1.8" fill="${BLUE_DARK}"/>`;
    }
    return out;
  };

  /** ব্যান্ডের দুই কিনারায় ছোট অর্ধবৃত্তের ঢেউ (scallop)। */
  const scallopsAlong = (len: number, startX: number, startY: number, horizontal: boolean, outward: 1 | -1) => {
    const n = Math.max(4, Math.round(len / 11));
    const step = len / n;
    let out = "";
    for (let i = 0; i < n; i++) {
      const c = i * step + step / 2;
      const cx = horizontal ? startX + c : startX;
      const cy = horizontal ? startY : startY + c;
      const r = step / 2;
      const x1 = horizontal ? cx - r : cx;
      const y1 = horizontal ? cy : cy - r;
      const x2 = horizontal ? cx + r : cx;
      const y2 = horizontal ? cy : cy + r;
      const sweep = outward === 1 ? 1 : 0;
      out += `<path d="M${x1.toFixed(2)},${y1.toFixed(2)} A${r.toFixed(2)},${r.toFixed(2)} 0 0 ${sweep} ${x2.toFixed(2)},${y2.toFixed(2)}" fill="${BLUE_LIGHT}" stroke="${BLUE_DARK}" stroke-width=".9"/>`;
    }
    return out;
  };

  const hLen = w - 2 * mid;
  const vLen = h - 2 * mid;

  const cornerMotif = (cx: number, cy: number) =>
    `<g>
      <circle cx="${cx}" cy="${cy}" r="19" fill="${BLUE_LIGHT}" stroke="${BLUE_DARK}" stroke-width="1.4"/>
      <circle cx="${cx}" cy="${cy}" r="13" fill="${BLUE_MID}" stroke="${BLUE_DARK}" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="7.5" fill="${BLUE_PALE}" stroke="${BLUE_DARK}" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="2.8" fill="${BLUE_DARK}"/>
    </g>`;

  const micro = microText.trim()
    ? (() => {
        const unit = `${escapeXml(microText.trim().toUpperCase())} • `;
        const repeat = (len: number) => unit.repeat(Math.max(2, Math.ceil(len / (unit.length * 3.4))));
        const common = `font-family="Arial, sans-serif" font-size="5.2" fill="${BLUE_DARK}" letter-spacing=".3"`;
        const inset = e + 6;
        const hText = (y: number) =>
          `<text x="${e + 24}" y="${y}" textLength="${w - 2 * (e + 24)}" lengthAdjust="spacing" ${common}>${repeat(w)}</text>`;
        const vText = (x: number, rot: number) =>
          `<text transform="translate(${x} ${e + 24}) rotate(${rot})" textLength="${h - 2 * (e + 24)}" lengthAdjust="spacing" ${common}>${repeat(h)}</text>`;
        return `${hText(inset - 1.5)}${hText(h - inset + 5.5)}${vText(inset - 1.5, 90)}${vText(w - inset + 5.5, 90)}`;
      })()
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect x="${o}" y="${o}" width="${w - 2 * o}" height="${h - 2 * o}" fill="${BLUE_PALE}" stroke="${BLUE_DARK}" stroke-width="1.4"/>
  <rect x="${e}" y="${e}" width="${w - 2 * e}" height="${h - 2 * e}" fill="#fdfcf6" stroke="${BLUE_DARK}" stroke-width="1.4"/>
  ${scallopsAlong(w - 2 * o, o, o, true, -1)}${scallopsAlong(w - 2 * o, o, h - o, true, 1)}
  ${scallopsAlong(h - 2 * o, o, o, false, 1)}${scallopsAlong(h - 2 * o, w - o, o, false, -1)}
  ${rosettesAlong(hLen, mid, mid, true)}${rosettesAlong(hLen, mid, h - mid, true)}
  ${rosettesAlong(vLen, mid, mid, false)}${rosettesAlong(vLen, w - mid, mid, false)}
  ${cornerMotif(mid, mid)}${cornerMotif(w - mid, mid)}${cornerMotif(mid, h - mid)}${cornerMotif(w - mid, h - mid)}
  <rect x="${e + 5}" y="${e + 5}" width="${w - 2 * (e + 5)}" height="${h - 2 * (e + 5)}" fill="none" stroke="${BLUE_MID}" stroke-width=".8"/>
  ${micro}
</svg>`;
  return toUri(svg);
};
