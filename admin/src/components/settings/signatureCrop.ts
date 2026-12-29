/**
 * স্বাক্ষরের ছবি কাটার (crop) হিসাব - কোনো React নেই, তাই টেস্ট করা যায়।
 *
 * মান বজায় রাখার নিয়ম: কাটা হয় আসল ছবির পূর্ণ রেজোলিউশনে, ফল PNG (lossless)।
 * শুধু লম্বা দিক MAX_SIDE-এর বেশি হলে ছোট হয় - সার্ভার (branding preset) এমনিতেও
 * 2400px-এ নামায়, আর ৫০ মিমি চওড়া স্বাক্ষরে 2400px মানে ১২০০+ dpi, ছাপায় একদম ঝকঝকে।
 */

/** ছবির ভেতরের একটা আয়তক্ষেত্র, ০-১ অনুপাতে (ছবির মাপ থেকে স্বাধীন)। */
export type CropRect = { x: number; y: number; w: number; h: number };

export const FULL_RECT: CropRect = { x: 0, y: 0, w: 1, h: 1 };
export const MIN_CROP = 0.03;
export const MAX_SIDE = 2400;
/** এর চেয়ে কম চওড়া কাটা অংশ বড় করে ছাপলে ঝাপসা দেখাতে পারে। */
export const LOW_RES_WIDTH = 500;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** আয়তক্ষেত্রকে ছবির ভেতরে ও ন্যূনতম মাপে রাখে। */
export function clampRect(r: CropRect): CropRect {
  const w = clamp(r.w, MIN_CROP, 1);
  const h = clamp(r.h, MIN_CROP, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}

/** Pixel brightness 0-255 (Rec. 601). */
const luminance = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** কাগজের উজ্জ্বলতা: অস্বচ্ছ পিক্সেলের ৮৫তম পার্সেন্টাইল। ছবির বেশিরভাগ স্বচ্ছ হলে null। */
function paperLevel({ data }: Pixels): number | null {
  const hist = new Uint32Array(256);
  let opaque = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    total++;
    if (data[i + 3] < 200) continue;
    opaque++;
    hist[Math.round(luminance(data, i))]++;
  }
  if (!total || opaque / total < 0.7) return null;
  let seen = 0;
  for (let l = 0; l < 256; l++) {
    seen += hist[l];
    if (seen >= opaque * 0.85) return l;
  }
  return 255;
}

/**
 * কালির (স্বাক্ষরের) চারপাশের আয়তক্ষেত্র, একটু ফাঁকা জায়গাসহ। কিছু না পেলে null।
 */
export function findInkBounds(px: Pixels): CropRect | null {
  const { width, height } = px;
  if (!width || !height) return null;
  // কাগজ-মোছা কপিতে খুঁজি: ছায়া/অসমান আলোর ছবিতেও তখন শুধু কালিই অস্বচ্ছ থাকে।
  // আগে থেকেই স্বচ্ছ PNG হলে মোছার কিছু থাকে না, অস্বচ্ছ পিক্সেলই কালি।
  const copy = { data: new Uint8ClampedArray(px.data), width, height };
  removePaperBackground(copy, "normal");
  const { data } = copy;
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 120) {
        rows[y]++;
        cols[x]++;
      }
    }
  }
  const total = rows.reduce((sum, v) => sum + v, 0);
  // খুব কম কালি = ফাঁকা কাগজ/ঝিরঝির, স্বাক্ষর নয়।
  if (total < Math.max(8, width * height * 0.0005)) return null;
  // ধুলো/দাগ বাদ দিতে দুই পাশের সবচেয়ে বাইরের ০.৪% কালি গোনায় ধরি না (পরে প্যাডিং যোগ হয়)।
  const trim = total * 0.004;
  const edge = (a: Uint32Array, fromEnd: boolean) => {
    let seen = 0;
    for (let k = 0; k < a.length; k++) {
      const i = fromEnd ? a.length - 1 - k : k;
      seen += a[i];
      if (seen > trim) return i;
    }
    return fromEnd ? a.length - 1 : 0;
  };
  const top = edge(rows, false);
  const bottom = edge(rows, true);
  const left = edge(cols, false);
  const right = edge(cols, true);
  const padX = (right - left + 1) * 0.06 + width * 0.01;
  const padY = (bottom - top + 1) * 0.12 + height * 0.01;
  const x0 = Math.max(0, left - padX) / width;
  const y0 = Math.max(0, top - padY) / height;
  const x1 = Math.min(width, right + 1 + padX) / width;
  const y1 = Math.min(height, bottom + 1 + padY) / height;
  return clampRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}

/**
 * ব্যানারের (হেডার/ফুটার) চারপাশের বাড়তি সাদা বা স্বচ্ছ অংশ বাদ দিয়ে বাকি আয়তক্ষেত্র।
 * চার কোণার সবগুলো সাদা/স্বচ্ছ না হলে null - রঙিন জমিনের ব্যানারে জমিনটা ডিজাইনেরই অংশ।
 */
export function findBannerBounds({ data, width, height }: Pixels): CropRect | null {
  if (!width || !height) return null;
  const blank = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return data[i + 3] < 24 || Math.min(data[i], data[i + 1], data[i + 2]) > 235;
  };
  const corners = [blank(0, 0), blank(width - 1, 0), blank(0, height - 1), blank(width - 1, height - 1)];
  if (corners.includes(false)) return null;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (blank(x, y)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  const pad = 1; // কিনারার নরম পিক্সেলটুকু; বেশি দিলে ব্যানার টেবিলের কিনারার সাথে মেলে না
  const x0 = Math.max(0, left - pad);
  const y0 = Math.max(0, top - pad);
  const x1 = Math.min(width, right + 1 + pad);
  const y1 = Math.min(height, bottom + 1 + pad);
  return clampRect({ x: x0 / width, y: y0 / height, w: (x1 - x0) / width, h: (y1 - y0) / height });
}

export type BgStrength = "light" | "normal" | "strong";

/** কাগজের উজ্জ্বলতা থেকে কতটা নিচে স্বচ্ছ শুরু (hi) আর কোথায় পুরো অস্বচ্ছ (lo)। */
const BG_STRENGTH: Record<BgStrength, { hi: number; lo: number }> = {
  light: { hi: 10, lo: 70 }, // শুধু একদম কাগজের রং মোছে - হালকা কালি নিরাপদ
  normal: { hi: 22, lo: 90 },
  strong: { hi: 40, lo: 115 }, // ছায়া/ঝিরঝির বেশি হলে; খুব হালকা দাগ একটু পাতলা হতে পারে
};

/**
 * জায়গাভেদে কাগজের উজ্জ্বলতা: ছবিকে ছোট ছোট ঘরে ভাগ করে প্রতিটির ৮৫তম পার্সেন্টাইল,
 * তারপর পাশের ঘরগুলোর সর্বোচ্চ (কালি-ভরা ঘর যাতে "কাগজ" না ধরে), শেষে মসৃণভাবে মেলানো।
 * মোবাইলে তোলা ছবির এক পাশে ছায়া থাকলেও তাই পুরো কাগজ মোছে।
 */
function paperMap({ data, width, height }: Pixels, fallback: number) {
  const cell = Math.max(8, Math.round(Math.max(width, height) / 20));
  const gw = Math.ceil(width / cell);
  const gh = Math.ceil(height / cell);
  const hist = new Uint32Array(gw * gh * 256);
  const counts = new Uint32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / cell);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 200) continue;
      const g = gy * gw + Math.floor(x / cell);
      hist[g * 256 + Math.round(luminance(data, i))]++;
      counts[g]++;
    }
  }
  const level = new Float32Array(gw * gh);
  for (let g = 0; g < gw * gh; g++) {
    if (counts[g] < 4) {
      level[g] = fallback;
      continue;
    }
    let seen = 0;
    let l = 0;
    for (; l < 255; l++) {
      seen += hist[g * 256 + l];
      if (seen >= counts[g] * 0.85) break;
    }
    level[g] = l;
  }
  const smooth = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let best = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = gy + dy;
          const nx = gx + dx;
          if (ny >= 0 && ny < gh && nx >= 0 && nx < gw) best = Math.max(best, level[ny * gw + nx]);
        }
      }
      smooth[gy * gw + gx] = best;
    }
  }
  /** (x, y) পিক্সেলে কাগজের আনুমানিক উজ্জ্বলতা - ঘরের কেন্দ্রগুলোর মাঝে bilinear। */
  return (x: number, y: number) => {
    const fx = clamp((x + 0.5) / cell - 0.5, 0, gw - 1);
    const fy = clamp((y + 0.5) / cell - 0.5, 0, gh - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const top = smooth[y0 * gw + x0] * (1 - tx) + smooth[y0 * gw + x1] * tx;
    const bottom = smooth[y1 * gw + x0] * (1 - tx) + smooth[y1 * gw + x1] * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

/**
 * কাগজের সাদা/ধূসর পটভূমি স্বচ্ছ করে (in place) - কালি যেমন ছিল তেমনই থাকে, কিনারা নরম
 * ঢালে মেলায় যাতে খাঁজকাটা না দেখায়। ছবি আগে থেকেই স্বচ্ছ হলে কিছু করে না।
 */
export function removePaperBackground(px: Pixels, strength: BgStrength = "normal"): void {
  const paper = paperLevel(px);
  if (paper === null) return;
  const { hi: hiOff, lo: loOff } = BG_STRENGTH[strength];
  const paperAt = paperMap(px, paper);
  const { data, width, height } = px;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const local = paperAt(x, y);
      const hi = local - hiOff; // এর চেয়ে উজ্জ্বল = পুরো স্বচ্ছ
      const lo = Math.max(0, local - loOff); // এর চেয়ে গাঢ় = পুরো অস্বচ্ছ
      const keep = clamp((hi - luminance(data, i)) / Math.max(1, hi - lo), 0, 1);
      data[i + 3] = Math.round(data[i + 3] * keep);
    }
  }
}

/** ছাঁটার পর কিনারায় থেকে যাওয়া সরু সাদা/নরম রেখার মাপ (পিক্সেল)। */
const edgeInset = (width: number) => Math.ceil(width * 0.002) + 1;

/** ছবির কিনারার (সরু রেখাটুকু বাদে) বেশিরভাগ সাদা/হালকা ধূসর/স্বচ্ছ - অর্থাৎ রঙিন জমিনের ব্যানার নয়। */
function hasLightEdge({ data, width, height }: Pixels): boolean {
  const inset = Math.min(edgeInset(width), Math.floor((Math.min(width, height) - 1) / 2));
  let edge = 0;
  let light = 0;
  const visit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    edge++;
    if (data[i + 3] < 24 || Math.min(data[i], data[i + 1], data[i + 2]) > 225) light++;
  };
  for (let x = inset; x < width - inset; x++) {
    visit(x, inset);
    visit(x, height - 1 - inset);
  }
  for (let y = inset; y < height - inset; y++) {
    visit(inset, y);
    visit(width - 1 - inset, y);
  }
  return light / edge >= 0.6;
}

/**
 * ব্যানারের হালকা ধূসর/সাদা জমিন স্বচ্ছ করে (in place) - স্ক্রিনশট বা স্ক্যানের ধূসর আয়তক্ষেত্র
 * আর লোগোর সাদা বাক্স যেন কাগজে না দেখায়। শুধু রংহীন ও খুব উজ্জ্বল পিক্সেল মোছে, তাই লোগোর
 * হালকা রং থাকে।
 */
function removeLightBackground({ data }: Pixels): void {
  for (let i = 0; i < data.length; i += 4) {
    const low = Math.min(data[i], data[i + 1], data[i + 2]);
    if (Math.max(data[i], data[i + 1], data[i + 2]) - low > 18) continue;
    data[i + 3] = Math.round(data[i + 3] * (1 - clamp((low - 212) / 22, 0, 1)));
  }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image decode failed"));
    img.src = src;
  });
}

/** ছবির ছোট কপি থেকে দরকারি অংশ খোঁজে (দ্রুত; অনুপাতে ফল, তাই মাপে কিছু যায় আসে না)। */
export function detectArea(img: HTMLImageElement, find: (px: Pixels) => CropRect | null, side = 600): CropRect | null {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, width, height);
  return find(ctx.getImageData(0, 0, width, height));
}

/** আসল পিক্সেলে কাটা অংশের মাপ। */
export function cropPixelSize(img: HTMLImageElement, r: CropRect) {
  return {
    width: Math.max(1, Math.round(r.w * img.naturalWidth)),
    height: Math.max(1, Math.round(r.h * img.naturalHeight)),
  };
}

/**
 * ব্যানার কাগজের কিনারা পর্যন্ত ছাপা হয়। সাদা/স্বচ্ছ জমিনের ব্যানারে তাই লোগো-লেখা কিনারায়
 * লেগে প্রিন্টারে কেটে যেত - A4-এ পাশে ~৫ মিমি ও কাগজের কিনারার দিকে ~৪ মিমি স্বচ্ছ ফাঁক যোগ হয়।
 * রঙিন জমিনের ব্যানার কিনারা পর্যন্ত যায়, শুধু ধারের সরু সাদা রেখাটুকু বাদ।
 */
function addSafeEdge(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, band: "header" | "footer") {
  const { width, height } = canvas;
  if (!hasLightEdge(ctx.getImageData(0, 0, width, height))) {
    const inset = edgeInset(width);
    if (height <= inset * 4) return canvas;
    const clean = document.createElement("canvas");
    clean.width = width - inset * 2;
    clean.height = height - inset * 2;
    clean.getContext("2d")?.drawImage(canvas, -inset, -inset);
    return clean;
  }
  const side = Math.round(width * 0.026);
  const outer = Math.round(width * 0.02);
  const padded = document.createElement("canvas");
  padded.width = width + side * 2;
  padded.height = height + outer;
  padded.getContext("2d")?.drawImage(canvas, side, band === "header" ? outer : 0);
  return padded;
}

/**
 * কাটা অংশ PNG data URL হিসেবে, পূর্ণ রেজোলিউশনে (লম্বা দিক সর্বোচ্চ `maxSide`)।
 * `background` = কতটা জোরে কাগজের পটভূমি মুছবে ("banner" = হেডার/ফুটারের হালকা জমিন); null = মুছবে না।
 */
export function renderCrop(
  img: HTMLImageElement,
  rect: CropRect,
  {
    background,
    band,
    maxSide = MAX_SIDE,
  }: { background: BgStrength | "banner" | null; band?: "header" | "footer" | null; maxSide?: number },
): string {
  const sx = rect.x * img.naturalWidth;
  const sy = rect.y * img.naturalHeight;
  const { width: sw, height: sh } = cropPixelSize(img, rect);
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: background !== null });
  if (!ctx) throw new Error("canvas 2d context unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  if (background) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (background === "banner") {
      if (hasLightEdge(data)) removeLightBackground(data);
    } else removePaperBackground(data, background);
    ctx.putImageData(data, 0, 0);
  }
  const out = band ? addSafeEdge(canvas, ctx, band) : canvas;
  const png = out.toDataURL("image/png");
  // সার্ভারের সীমা ১০ MB (base64-এ ~১৩.৩M অক্ষর)। ঝিরঝিরে ছবির বড় PNG তা ছাড়ালে প্রায়-lossless WebP।
  return png.length < 12_500_000 ? png : out.toDataURL("image/webp", 0.95);
}
