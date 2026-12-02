/**
 * সনদের নকশা-করা বর্ডার - SVG (data URI), যাতে প্রিন্টে/স্কেলে নিখুঁত থাকে।
 * মাপ: ১১২৩×৭৯৪ px (পূর্ণ A4 ল্যান্ডস্কেপ)। দুই ডিজাইনে image লেয়ার হিসেবে বসে (fit: fill)।
 */
const toUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/**
 * কোণার অলংকার-কেন্দ্র (c,c) ঘিরে concentric বাঁকা কোণা - মার্জিন m-এর রেখা, কেন্দ্র থেকে R ব্যাসার্ধের চাপ।
 * m = c হলে চাপ ঠিক কোণার কেন্দ্রে; বড় m-এ রেখা ভেতরে সরে, চাপের সংযোগ-বিন্দু s = √(R² − (m−c)²)।
 */
const concave = (w: number, h: number, m: number, c: number, R: number) => {
  const s = Math.sqrt(R * R - (m - c) * (m - c));
  const f = (n: number) => n.toFixed(2);
  return (
    `M${f(c + s)},${m} H${f(w - c - s)} A${R},${R} 0 0 0 ${w - m},${f(c + s)} V${f(h - c - s)} ` +
    `A${R},${R} 0 0 0 ${f(w - c - s)},${h - m} H${f(c + s)} A${R},${R} 0 0 0 ${m},${f(h - c - s)} ` +
    `V${f(c + s)} A${R},${R} 0 0 0 ${f(c + s)},${m} Z`
  );
};

/** ডিজাইন ১: সোনালি গ্রেডিয়েন্ট ফ্রেম - concentric বাঁকা কোণা, নীল সরু রেখা, কোণায় রিং-অলংকার, চার পাশের মাঝে হিরা। */
export const goldBlueBorderUri = (w: number, h: number): string => {
  const c = 22; // কোণার অলংকার-কেন্দ্র (পাতার কিনারা থেকে)
  const corner = (cx: number, cy: number) =>
    `<g transform="translate(${cx} ${cy})">
      <circle r="9" fill="url(#g)"/>
      <circle r="15" fill="none" stroke="url(#g)" stroke-width="1.6"/>
      <circle r="3.5" fill="#fff"/>
    </g>`;
  const diamond = (cx: number, cy: number, sz: number, fill: string) =>
    `<rect x="${cx - sz / 2}" y="${cy - sz / 2}" width="${sz}" height="${sz}" fill="${fill}" transform="rotate(45 ${cx} ${cy})"/>`;
  const mid = (cx: number, cy: number) => `${diamond(cx, cy, 16, "#1e3a8a")}${diamond(cx, cy, 8, "#e9c75d")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e9c75d"/><stop offset=".5" stop-color="#b8862b"/><stop offset="1" stop-color="#8a6417"/>
    </linearGradient>
  </defs>
  <path d="${concave(w, h, c, c, 48)}" fill="none" stroke="url(#g)" stroke-width="5" stroke-linejoin="round"/>
  <path d="${concave(w, h, c + 13, c, 58)}" fill="none" stroke="#1e3a8a" stroke-width="1.6"/>
  <path d="${concave(w, h, c + 21, c, 66)}" fill="none" stroke="url(#g)" stroke-width="1.2"/>
  ${corner(c, c)}${corner(w - c, c)}${corner(c, h - c)}${corner(w - c, h - c)}
  ${mid(w / 2, c)}${mid(w / 2, h - c)}${mid(c, h / 2)}${mid(w - c, h / 2)}
</svg>`;
  return toUri(svg);
};

/**
 * ডিজাইন ২: জলপাই-সোনালি গ্রিক-কি (meander) বর্ডার - প্রতিটি পাশে পূর্ণসংখ্যক মোটিফ, তাই কোণায় ঠিক মিলে যায়।
 * কোণায় বর্গ-মোটিফ, ব্যান্ডের ভেতরে সোনালি সরু রেখা।
 */
export const creamKeyBorderUri = (w: number, h: number): string => {
  const o = 10; // বাইরের মার্জিন
  const B = 30; // ব্যান্ডের প্রস্থ
  const olive = "#7a5f12";
  const gold = "#b8892b";
  const e = o + B; // ব্যান্ডের ভেতরের কিনারা
  const g = 4; // key-grid একক
  const P = 6 * g; // একটি মোটিফের পর্যায়
  const keyH = 5 * g; // মোটিফের উচ্চতা

  /**
   * len দৈর্ঘ্যের পাশে n সংখ্যক key - বেসলাইনসহ একটানা পথ। অবস্থান সরাসরি হিসাব করা (transform ছাড়া), তাই নিখুঁত।
   * kind: "h" = উপর/নিচের পাশ; "l" = বাম পাশ (৯০° ঘোরানো); "r" = ডান পাশ (আয়না-প্রতিফলন, বেসলাইন ভেতরের দিকে)।
   */
  const strip = (len: number, kind: "h" | "l" | "r", ox: number, oy: number) => {
    const n = Math.round(len / P);
    const u = len / (n * P); // দৈর্ঘ্য বরাবর সামান্য স্কেল - পূর্ণ দৈর্ঘ্যে আঁটাতে
    const pt = (t: number, a: number) => {
      const T = t * u;
      if (kind === "h") return `${(ox + T).toFixed(2)},${(oy + a).toFixed(2)}`;
      if (kind === "l") return `${(ox + a).toFixed(2)},${(oy + T).toFixed(2)}`;
      return `${(ox + keyH - a).toFixed(2)},${(oy + T).toFixed(2)}`;
    };
    let d = `M${pt(0, keyH)} L${pt(n * P, keyH)}`;
    for (let i = 0; i < n; i++) {
      const x = i * P;
      d += ` M${pt(x, keyH)} L${pt(x, 0)} L${pt(x + 5 * g, 0)} L${pt(x + 5 * g, 4 * g)} L${pt(x + 2 * g, 4 * g)} L${pt(x + 2 * g, 2 * g)} L${pt(x + 3 * g, 2 * g)}`;
    }
    return `<path d="${d}" fill="none" stroke="${olive}" stroke-width="2.4" stroke-linejoin="miter" stroke-linecap="butt"/>`;
  };
  const pad = (B - keyH) / 2; // ব্যান্ডে মোটিফ মাঝখানে বসানো
  const hLen = w - 2 * e;
  const vLen = h - 2 * e;

  const sq = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})">
      <rect width="${B}" height="${B}" fill="#fbf3d6" stroke="${olive}" stroke-width="2.4"/>
      <rect x="6" y="6" width="${B - 12}" height="${B - 12}" fill="none" stroke="${gold}" stroke-width="1.6"/>
      <rect x="11" y="11" width="${B - 22}" height="${B - 22}" fill="${olive}"/>
    </g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect x="${o}" y="${o}" width="${w - 2 * o}" height="${h - 2 * o}" fill="none" stroke="${olive}" stroke-width="3"/>
  <rect x="${e}" y="${e}" width="${w - 2 * e}" height="${h - 2 * e}" fill="none" stroke="${olive}" stroke-width="3"/>
  ${strip(hLen, "h", e, o + pad)}${strip(hLen, "h", e, h - o - B + pad)}
  ${strip(vLen, "l", o + pad, e)}${strip(vLen, "r", w - o - B + pad, e)}
  ${sq(o, o)}${sq(w - o - B, o)}${sq(o, h - o - B)}${sq(w - o - B, h - o - B)}
  <rect x="${e + 7}" y="${e + 7}" width="${w - 2 * e - 14}" height="${h - 2 * e - 14}" fill="none" stroke="${gold}" stroke-width="1.5"/>
</svg>`;
  return toUri(svg);
};

/**
 * ডিজাইন ৩: সোনালি ফুলেল-কোণা ফ্রেম (রেফারেন্স সনদের মতো) - মোটা সোনালি বাইরের রেখা, ভেতরে সরু রেখা ও মুক্তা-বিন্দু,
 * চার কোণায় মোটা ব্র্যাকেট + concentric চাপের কুণ্ডলী, প্রতিটি পাশের মাঝে পাতা-অলংকার।
 */
export const goldFloralBorderUri = (w: number, h: number): string => {
  const o = 14; // বাইরের রেখার মার্জিন
  const L = 120; // কোণার ব্র্যাকেটের দৈর্ঘ্য
  // বাম-উপরের কোণা (মূল), বাকিগুলো আয়না-প্রতিফলনে
  const cornerShape = `
    <path d="M${o},${o + L} V${o + 22} Q${o},${o} ${o + 22},${o} H${o + L}" fill="none" stroke="url(#g)" stroke-width="9" stroke-linecap="round"/>
    <path d="M${o + 12},${o + L - 24} V${o + 32} Q${o + 12},${o + 12} ${o + 32},${o + 12} H${o + L - 24}" fill="none" stroke="url(#g)" stroke-width="2"/>
    <path d="M${o + 30},${o + 78} A48,48 0 0 1 ${o + 78},${o + 30}" fill="none" stroke="url(#g)" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M${o + 30},${o + 62} A32,32 0 0 1 ${o + 62},${o + 30}" fill="none" stroke="url(#g)" stroke-width="2" stroke-linecap="round"/>
    <circle cx="${o + 30}" cy="${o + 30}" r="7" fill="url(#g)"/>
    <circle cx="${o + 30}" cy="${o + 30}" r="2.6" fill="#fff"/>
    <circle cx="${o + L + 10}" cy="${o}" r="4" fill="url(#g)"/>
    <circle cx="${o}" cy="${o + L + 10}" r="4" fill="url(#g)"/>`;
  const mirror = (sx: number, sy: number) =>
    `<g transform="translate(${sx < 0 ? w : 0} ${sy < 0 ? h : 0}) scale(${sx} ${sy})">${cornerShape}</g>`;
  // পাশের মাঝের পাতা-অলংকার: দুই পাশে ছোট পাতা + মাঝে হিরা
  const leaf = (cx: number, cy: number, rot: number) =>
    `<path d="M0,0 C8,-10 22,-10 30,0 C22,10 8,10 0,0 Z" fill="url(#g)" transform="translate(${cx} ${cy}) rotate(${rot})"/>`;
  const mid = (cx: number, cy: number, vertical: boolean) => {
    const r = vertical ? 90 : 0;
    return `<g>
      ${leaf(cx, cy, r)}${leaf(cx, cy, r + 180)}
      <rect x="${cx - 7}" y="${cy - 7}" width="14" height="14" fill="#1e3a8a" transform="rotate(45 ${cx} ${cy})"/>
      <circle cx="${cx}" cy="${cy}" r="3" fill="#f5d76e"/>
    </g>`;
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f0d27a"/><stop offset=".5" stop-color="#c8962c"/><stop offset="1" stop-color="#9a6f12"/>
    </linearGradient>
  </defs>
  <rect x="${o}" y="${o}" width="${w - 2 * o}" height="${h - 2 * o}" fill="none" stroke="url(#g)" stroke-width="4"/>
  <rect x="${o + 12}" y="${o + 12}" width="${w - 2 * (o + 12)}" height="${h - 2 * (o + 12)}" fill="none" stroke="url(#g)" stroke-width="1.4"/>
  <rect x="${o + 20}" y="${o + 20}" width="${w - 2 * (o + 20)}" height="${h - 2 * (o + 20)}" fill="none" stroke="#c8962c" stroke-width="2.2" stroke-dasharray="0.1 6" stroke-linecap="round"/>
  ${mirror(1, 1)}${mirror(-1, 1)}${mirror(1, -1)}${mirror(-1, -1)}
  ${mid(w / 2, o + 1, false)}${mid(w / 2, h - o - 1, false)}${mid(o + 1, h / 2, true)}${mid(w - o - 1, h / 2, true)}
</svg>`;
  return toUri(svg);
};
