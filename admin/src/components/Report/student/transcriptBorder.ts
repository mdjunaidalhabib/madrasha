/**
 * একাডেমিক ট্রান্সক্রিপ্টের নকশা-করা নীল বর্ডার - SVG (data URI), তাই যেকোনো কাগজের মাপে ও প্রিন্টে নিখুঁত।
 * w/h = বর্ডারের মাপ (CSS px)। প্রতিটি পাশে পূর্ণসংখ্যক মোটিফ বসে, ফলে কোণায় ঠিক মিলে যায়।
 * `microText` = ভেতরের রেখা বরাবর ক্ষুদ্র লেখা (প্রতিষ্ঠানের নাম) - জাল-প্রতিরোধী সনদের মতো।
 */
const toUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const BLUE_DARK = "#2f7fb5";
const BLUE_MID = "#5aa5d6";
const BLUE_LIGHT = "#b5daf1";
const BLUE_PALE = "#eaf5fc";

export const transcriptBorderUri = (w: number, h: number): string => {
  // বাইরের মার্জিন: কাগজের কিনারা থেকে ~৫.৮মিমি (A4), ~৪.১মিমি (A5 / A4 ল্যান্ডস্কেপের অর্ধেক) - বেশিরভাগ
  // প্রিন্টারের না-ছাপা অংশ (৩-৪.২মিমি) এর বাইরে, তাই বর্ডার কাটা পড়ে না। এর চেয়ে কমালে লেজার প্রিন্টারে A5-এ কাটতে পারে।
  const o = 22;
  const B = 12; // ব্যান্ডের প্রস্থ
  const e = o + B; // ব্যান্ডের ভেতরের কিনারা
  const mid = o + B / 2; // ব্যান্ডের মাঝরেখা

  /** একটি পাশ বরাবর সমান ফাঁকে বসানো গোল-ফুল মোটিফ (কোণার অংশ বাদে)। */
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


  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect x="${o}" y="${o}" width="${w - 2 * o}" height="${h - 2 * o}" fill="${BLUE_PALE}" stroke="${BLUE_DARK}" stroke-width="1.4"/>
  <rect x="${e}" y="${e}" width="${w - 2 * e}" height="${h - 2 * e}" fill="#fdfcf6" stroke="${BLUE_DARK}" stroke-width="1.4"/>
  ${scallopsAlong(w - 2 * o, o, o, true, -1)}${scallopsAlong(w - 2 * o, o, h - o, true, 1)}
  ${scallopsAlong(h - 2 * o, o, o, false, 1)}${scallopsAlong(h - 2 * o, w - o, o, false, -1)}
  <rect x="${e + 5}" y="${e + 5}" width="${w - 2 * (e + 5)}" height="${h - 2 * (e + 5)}" fill="none" stroke="${BLUE_MID}" stroke-width=".8"/>
</svg>`;
  return toUri(svg);
};
