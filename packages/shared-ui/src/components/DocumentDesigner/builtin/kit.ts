import type { CSSProperties } from "react";
import type { DocumentLayer, LayerType } from "../types";

/**
 * ছোট একটি "লেয়ার বিল্ডার" - বিল্ট-ইন ডিজাইনগুলো (আইডি কার্ড, প্রবেশপত্র,
 * সনদ ...) হাতে লেয়ার JSON না লিখে এই হেল্পার দিয়ে সাজায়। প্রতিটি ডিজাইন
 * `createKit()` দিয়ে নিজের আলাদা কিট নেয়, ফলে লেয়ার id গুলো ডিজাইনের ভেতরে
 * ইউনিক থাকে এবং রেন্ডার দ্বারা একই ক্রমে তৈরি হয়।
 *
 * সব মান design-time px (Canvas-এর সাথে একই একক) - 1mm ≈ 3.78px।
 */

/** Tag on every layer of a হাজিরা QR badge (see qrBadge) - cards without attendance QR (দাতা সদস্য) drop them. */
export const ATTENDANCE_QR_TAG = "attendance-qr";

export type Align = "left" | "center" | "right";
export type VAlign = "top" | "center" | "bottom";

export type TextOpts = {
  size?: number;
  color?: string;
  bold?: boolean;
  align?: Align;
  valign?: VAlign;
  /** true হলে একাধিক লাইনে ভাঙবে; না হলে এক লাইনে থাকবে। */
  wrap?: boolean;
  lineHeight?: number;
  /** letter-spacing (px) */
  spacing?: number;
  /** flex না হয়ে সাধারণ block (অনুচ্ছেদ/justify টেক্সটের জন্য)। */
  block?: boolean;
  /** ঠিক নিচে লাগোয়া ছোট লেখা - মাপ px-এ, মূল লেখা ছোট হলে এটাও আনুপাতিক ছোট হয়। */
  sub?: { template: string; size: number; color?: string; maxWidth?: number };
  style?: CSSProperties;
};

export type BoxOpts = {
  stroke?: string;
  strokeWidth?: number;
  radius?: number | string;
  rotation?: number;
  style?: CSSProperties;
};

const JUSTIFY: Record<Align, CSSProperties["justifyContent"]> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

const ALIGN_ITEMS: Record<VAlign, CSSProperties["alignItems"]> = {
  top: "flex-start",
  center: "center",
  bottom: "flex-end",
};

export const createKit = () => {
  let counter = 0;

  const base = (
    type: LayerType,
    x: number,
    y: number,
    width: number,
    height: number,
    content: unknown,
    style?: CSSProperties,
    rotation = 0,
  ): DocumentLayer => ({
    id: `${type}-${++counter}`,
    type,
    x,
    y,
    width,
    height,
    rotation,
    visible: true,
    locked: false,
    content,
    style,
  });

  /** {{token}} সহ বা সাধারণ লেখা। */
  const text = (template: string, x: number, y: number, w: number, h: number, o: TextOpts = {}) => {
    const align = o.align ?? "center";
    const style: CSSProperties = {
      fontSize: o.size ?? 12,
      color: o.color ?? "#111827",
      fontWeight: o.bold ? 700 : 400,
      lineHeight: o.lineHeight ?? 1.25,
      textAlign: align,
      letterSpacing: o.spacing,
      whiteSpace: o.wrap ? "pre-line" : "nowrap",
      ...(o.block
        ? { display: "block" }
        : {
            display: "flex",
            alignItems: ALIGN_ITEMS[o.valign ?? "center"],
            justifyContent: JUSTIFY[align],
          }),
      ...o.style,
    };
    const sub = o.sub && {
      template: o.sub.template,
      maxWidth: o.sub.maxWidth,
      style: { fontSize: `${o.sub.size / (o.size ?? 12)}em`, color: o.sub.color, fontWeight: 400, lineHeight: 1.2, marginTop: "0.12em" },
    };
    return base("text", x, y, w, h, sub ? { template, sub } : { template }, style);
  };

  const rect = (x: number, y: number, w: number, h: number, fill: string, o: BoxOpts = {}) =>
    base(
      "shape",
      x,
      y,
      w,
      h,
      { shape: "rectangle", fill, stroke: o.stroke, strokeWidth: o.strokeWidth },
      { borderRadius: o.radius, ...o.style },
      o.rotation ?? 0,
    );

  const circle = (x: number, y: number, size: number, fill: string, o: BoxOpts = {}) =>
    base(
      "shape",
      x,
      y,
      size,
      size,
      { shape: "circle", fill, stroke: o.stroke, strokeWidth: o.strokeWidth },
      o.style,
      o.rotation ?? 0,
    );

  /** অনুভূমিক রেখা। */
  const line = (x: number, y: number, w: number, color: string, thickness = 1) =>
    base("shape", x, y, w, thickness, { shape: "line", stroke: color, strokeWidth: thickness });

  /** উল্লম্ব রেখা। */
  const vline = (x: number, y: number, h: number, color: string, thickness = 1) =>
    base("shape", x, y, thickness, h, { shape: "rectangle", fill: color });

  /** ৪৫° ঘোরানো বর্গ (অলংকার)। */
  const diamond = (cx: number, cy: number, size: number, color: string) =>
    rect(cx - size / 2, cy - size / 2, size, size, color, { rotation: 45 });

  const photo = (field: string, x: number, y: number, w: number, h: number, style?: CSSProperties) =>
    base("photo", x, y, w, h, { field, fit: "cover", alt: "ছবি" }, { background: "#ffffff", ...style });

  const logo = (x: number, y: number, size: number, style?: CSSProperties) =>
    base("logo", x, y, size, size, { field: "madrasa_logo", fit: "contain", alt: "" }, style);

  /** চারপাশের সাদা/স্বচ্ছ ফাঁকা ছাড়া লোগো - বক্স পুরো ভরে (দেখুন admin-এর useLogoBadge)। */
  const fullLogo = (x: number, y: number, size: number, style?: CSSProperties) =>
    base("logo", x, y, size, size, { field: "madrasa_logo_full", fit: "contain", alt: "" }, style);

  /**
   * গোল ব্যাজে লোগো - পিছনে বৃত্ত, লোগোটা বৃত্তের ভিতরের অংশ জুড়ে গোল করে কাটা।
   * লোগো-ফাইলের চারপাশের ফাঁকা ছাঁটা থাকে (fullLogo), তাই ঘর পুরো ভরে।
   * বর্গাকার লোগো-ছবির (সাদা/রঙিন জমিনসহ) চার কোণা আর বৃত্তের বাইরে বেরোয় না।
   */
  const logoBadge = (x: number, y: number, size: number, o: { fill?: string; stroke?: string; strokeWidth?: number } = {}) => {
    const inset = o.stroke ? (o.strokeWidth ?? 1) : 0;
    return [
      circle(x, y, size, o.fill ?? "#ffffff", { stroke: o.stroke, strokeWidth: o.strokeWidth }),
      fullLogo(x + inset, y + inset, size - inset * 2, { borderRadius: "50%" }),
    ];
  };

  /** স্বাক্ষরের ছবি (স্বচ্ছ/সাদা জমিনে) - ছবি না থাকলে ফাঁকা থাকে, কোনো প্লেসহোল্ডার লেখা আসে না। */
  const signature = (field: string, x: number, y: number, w: number, h: number) =>
    base("signature", x, y, w, h, { field, fit: "contain", alt: "" });

  /** পুরো ক্যানভাস/বর্ডারের জন্য সরাসরি ছবি (data URI বা URL), টানা-মাপে (fill)। */
  const image = (src: string, x: number, y: number, w: number, h: number, style?: CSSProperties) =>
    base("image", x, y, w, h, { src, fit: "fill", alt: "" }, style);

  const qr = (field: string, x: number, y: number, size: number, style?: CSSProperties) =>
    base("qrcode", x, y, size, size, { field }, style);

  /**
   * হাজিরার QR ব্যাজ - সাদা গোলকোণা টাইল (থিম-রঙের বর্ডার + হালকা ছায়া), ভিতরে
   * `attendance_qr` (সাইন করা টোকেন, QR উপস্থিতি স্টেশন যেটা যাচাই করে)। চারপাশে
   * সাদা "কোয়ায়েট জোন" রাখা হয় যাতে ক্যামেরা সহজে পড়তে পারে। `caption` দিলে টাইলের
   * নিচে রঙিন ফিতায় ছোট লেখা (যেমন "হাজিরা QR") - টাইলের অংশ হিসেবেই আঁকা হয়।
   */
  const qrBadge = (
    x: number,
    y: number,
    size: number,
    o: { accent?: string; caption?: string; captionColor?: string; captionHeight?: number; radius?: number; shadow?: boolean } = {},
  ) => {
    const pad = Math.max(3, Math.round(size * 0.07));
    const capH = o.caption ? o.captionHeight ?? Math.max(10, Math.round(size * 0.24)) : 0;
    const radius = o.radius ?? 6;
    const accent = o.accent ?? "#0f172a";
    const layers: DocumentLayer[] = [
      rect(x, y, size, size + capH, "#ffffff", {
        stroke: accent,
        strokeWidth: 1.2,
        radius,
        style: o.shadow === false ? undefined : { boxShadow: "0 2px 6px rgba(15,23,42,0.22)" },
      }),
      qr("attendance_qr", x + pad, y + pad, size - pad * 2),
    ];
    if (o.caption) {
      layers.push(
        rect(x, y + size - 1, size, capH + 1, accent, { radius: `0 0 ${radius}px ${radius}px` }),
        text(o.caption, x, y + size - 1, size, capH + 1, {
          size: Math.max(7, Math.round(capH * 0.66 * 10) / 10),
          bold: true,
          color: o.captionColor ?? "#ffffff",
          spacing: 0.3,
        }),
      );
    }
    // One tag on the whole badge, so a card without attendance QR can drop it.
    return layers.map((layer) => ({ ...layer, tag: ATTENDANCE_QR_TAG }));
  };

  /** "ইস্যু: … | মেয়াদ: …" - এক সারিতে দুটি চিপ (আইডি কার্ডের পিছনে)। */
  const validityChips = (y: number, o: { fill: string; color: string }) =>
    [
      { x: 8, template: "ইস্যু: {{id_issue_date}}" },
      { x: 104, template: "মেয়াদ: {{id_expiry_date}}" },
    ].flatMap(({ x, template }) => [
      rect(x, y, 92, 16, o.fill, { radius: 5 }),
      text(template, x + 3, y, 86, 16, { size: 10.5, bold: true, color: o.color }),
    ]);

  return { text, validityChips, rect, circle, line, vline, diamond, photo, logo, fullLogo, logoBadge, signature, qr, qrBadge, image };
};

export type Kit = ReturnType<typeof createKit>;
