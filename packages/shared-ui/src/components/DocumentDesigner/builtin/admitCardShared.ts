import type { Kit } from "./kit";
import type { DocumentLayer } from "../types";

/**
 * প্রবেশপত্র - ল্যান্ডস্কেপ 190 × 132 mm (718 × 499 px)।
 *
 * এই মাপে বানানোর কারণ: A4 পোর্ট্রেটে ঠিক ২টি উপর-নিচে বসে - প্রতিটি A4-এর
 * অর্ধেক - আবার A5 ল্যান্ডস্কেপে একটি ১০০% মাপে বসে। পাতার ডিফল্ট মার্জিন:
 * সাধারণ ডিজাইনে চার পাশে ৫ মিমি, বাকি ডিজাইনে ০ (দেখুন getReportDefaultMargins)।
 */
export const ADMIT_CARD_WIDTH = 718;
export const ADMIT_CARD_HEIGHT = 499;
export const W = ADMIT_CARD_WIDTH;
export const H = ADMIT_CARD_HEIGHT;
/** নামের নিচে বসা লোগোর x, আর মাঝের ঠিকানার সর্বোচ্চ চওড়া (লোগোর ওপর যেন না ওঠে)। */
export const ADMIT_LOGO_X = 68;
export const ADMIT_ADDRESS_W = W - 2 * (ADMIT_LOGO_X + 92);

/** "লেবেল ........ মান" সারি - বাম দিকে লেবেল, ডানে বোল্ড মান, নিচে বিন্দু-রেখা। */
export const fieldRow = (
  k: Kit,
  label: string,
  token: string,
  x: number,
  y: number,
  width: number,
  o: { labelW?: number; labelColor?: string; ruleColor?: string; size?: number; labelSize?: number; height?: number } = {},
) => {
  const labelW = o.labelW ?? 132;
  const height = o.height ?? 28;
  return [
    k.text(label, x, y, labelW, height, { size: o.labelSize ?? 14, color: o.labelColor ?? "#374151", align: "left" }),
    k.text(`: ${token}`, x + labelW, y, width - labelW, height, {
      size: o.size ?? 16.5,
      align: "left",
      style: { borderBottom: `1px dotted ${o.ruleColor ?? "#6b7280"}` },
    }),
  ];
};

/** "ডিফল্ট (সাধারণ)" ডিজাইনের তথ্য-ফিল্ড - কোনটা দেখাবে/কোন ক্রমে তা মাদরাসার
 * branding-এ সংরক্ষিত (দেখুন admin/.../brandingApi.ts-এর admit_card_fields,
 * backend/.../settings.constants.ts-এর ADMIT_CARD_FIELD_KEYS - এই তিন জায়গায়
 * একই কী-লিস্ট, MARKSHEET_FIELD_KEYS-এর মতোই)। চারটা বিল্ট-ইন ডিজাইনই এই একই
 * সেটিংস মেনে চলে (দেখুন buildFieldRows ও buildAdmitCardDesign)। */
export const ADMIT_CARD_FIELD_KEYS = [
  "student_name",
  "father_name",
  "class_name",
  "roll",
  "registration_no",
  "academic_year",
] as const;

export type AdmitCardFieldSetting = { key: string; visible: boolean };

export const DEFAULT_ADMIT_CARD_FIELDS: AdmitCardFieldSetting[] = ADMIT_CARD_FIELD_KEYS.map((key) => ({
  key,
  visible: true,
}));

export const FIELD_ROW_DEFS: Record<string, { label: string; token: string }> = {
  student_name: { label: "পরীক্ষার্থীর নাম", token: "{{student_name}}" },
  father_name: { label: "পিতার নাম", token: "{{father_name}}" },
  class_name: { label: "শ্রেণি", token: "{{class_name}}" },
  roll: { label: "রোল নম্বর", token: "{{roll}}" },
  registration_no: { label: "রেজি. নম্বর", token: "{{registration_no}}" },
  academic_year: { label: "শিক্ষাবর্ষ", token: "{{academic_year}}" },
};

/** কয়টা ফিল্ড দৃশ্যমান তার ওপর ভিত্তি করে `topY`-`bottomLimit` বাজেট সমান ভাগ হয়ে
 * সারির ফাঁক ও ফন্ট সাইজ বসায় - কম ফিল্ড দেখালে বাকিগুলো এমনিই বড় হয়ে আসে, ৬টাই
 * দেখালে (ডিফল্ট) যতটা বড় নিরাপদে আঁটে ততটাই। চারটা বিল্ট-ইন ডিজাইনই এই একই
 * হেল্পার ব্যবহার করে, শুধু জ্যামিতি/রং আলাদা। */
export const buildFieldRows = (
  k: Kit,
  fields: AdmitCardFieldSetting[],
  o: {
    x: number;
    width: number;
    topY: number;
    bottomLimit: number;
    labelW: number;
    maxSpacing?: number;
    maxValueSize?: number;
    labelColor?: string;
    ruleColor?: string;
  },
) => {
  const visibleKeys = fields.filter((f) => f.visible && FIELD_ROW_DEFS[f.key]).map((f) => f.key);
  const count = Math.max(visibleKeys.length, 1);
  const spacing = Math.min(o.maxSpacing ?? 58, (o.bottomLimit - o.topY) / count);
  const rowHeight = spacing - 6;
  const valueSize = Math.min(o.maxValueSize ?? 32, Math.round(rowHeight / 1.3));
  const labelSize = Math.round(valueSize * 0.86);
  return visibleKeys.flatMap((key, index) => {
    const def = FIELD_ROW_DEFS[key];
    return fieldRow(k, def.label, def.token, o.x, o.topY + index * spacing, o.width, {
      size: valueSize,
      labelSize,
      labelW: o.labelW,
      height: rowHeight,
      labelColor: o.labelColor,
      ruleColor: o.ruleColor,
    });
  });
};

/** পুরো প্রস্থে বসে এমন ফিল্ড; বাকিগুলো পাশাপাশি দুটো করে। */
const WIDE_FIELDS = new Set(["student_name", "father_name"]);

/** এক লাইনের লেখা বক্সে না আঁটলে ফন্ট ছোট হয় (TextLayerContent.shrinkToFit)। */
export const shrink = (layer: DocumentLayer): DocumentLayer => ({
  ...layer,
  content: { ...(layer.content as object), shrinkToFit: true },
});

/** নাম/পিতার নাম পুরো সারিতে, বাকিগুলো জোড়ায় জোড়ায় - কম উচ্চতায়ও লেখা বড় থাকে। ক্রম ও দৃশ্যমানতা
 * সেটিংস অনুযায়ী; মান বক্সে না আঁটলে কেটে না গিয়ে ফন্ট ছোট হয়। */
export const buildPairedFieldRows = (
  k: Kit,
  fields: AdmitCardFieldSetting[],
  o: { x: number; width: number; topY: number; bottomLimit: number; labelColor: string; ruleColor: string; bold?: boolean },
): DocumentLayer[] => {
  const rows: string[][] = [];
  let open: string[] | null = null;
  for (const { key, visible } of fields) {
    if (!visible || !FIELD_ROW_DEFS[key]) continue;
    if (WIDE_FIELDS.has(key)) {
      rows.push([key]);
      open = null;
    } else if (open) {
      open.push(key);
      open = null;
    } else {
      open = [key];
      rows.push(open);
    }
  }
  const gap = 22;
  const spacing = Math.min(48, (o.bottomLimit - o.topY) / Math.max(rows.length, 1));
  const height = spacing - 7;
  const size = Math.min(24, Math.round(height / 1.4));
  const labelSize = Math.round(size * 0.86);
  return rows.flatMap((row, r) => {
    // প্রথম ঘর একটু চওড়া - শ্রেণির নাম লম্বা হয়।
    const firstW = row.length > 1 ? (o.width - gap) * 0.56 : o.width;
    return row.flatMap((key, c) => {
      const def = FIELD_ROW_DEFS[key];
      const [label, value] = fieldRow(k, def.label, def.token, o.x + c * (firstW + gap), o.topY + r * spacing, c ? o.width - firstW - gap : firstW, {
        size,
        labelSize,
        labelW: Math.round(labelSize * (c === 0 ? 6.6 : 4.8)),
        height,
        labelColor: o.labelColor,
        ruleColor: o.ruleColor,
      });
      return [label, shrink({ ...value, style: { ...value.style, fontWeight: o.bold === false ? 400 : 700 } })];
    });
  });
};

/** পুরো কার্ড জোড়া SVG নকশা (ভেক্টর) - k.rect(0, 0, W, H, ...)-এর fill হিসেবে বসে। */
export const admitArtFill = (body: string) =>
  `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${body}</svg>`,
  )}") 0 0 / 100% 100% no-repeat`;

/** AdmitCardGrid প্রতিটি row-তে এই ফিল্ডগুলো দেয় (ছবি ও পদবি সেটিংস → রিপোর্ট ডিজাইন থেকে)। */
export const ADMIT_SIGN = {
  examImage: "admit_exam_signature",
  examLabel: "admit_exam_label",
  headImage: "admit_head_signature",
  headLabel: "admit_head_label",
  contact: "madrasa_contact",
} as const;

/** "পরীক্ষার নাম - সাল" - পরীক্ষা জানা না থাকলে পুরোটাই ফাঁকা (শুধু "— — ২০২৬" ছাপা হতো); AdmitCardGrid ভরে। */
export const ADMIT_EXAM_TITLE = "admit_exam_title";
export const examTitle = (layer: DocumentLayer): DocumentLayer => ({
  ...layer,
  content: { ...(layer.content as object), centerHyphen: true },
});

export type RulesSpec = {
  chrome: (k: Kit, title: string) => DocumentLayer[];
  x: number;
  width: number;
  top: number;
  /** স্বাক্ষরের দাগের y। */
  signY: number;
  ink: string;
  accent: string;
  /** লেখার পেছনের প্যানেল (ফরমাল ব্লু)। */
  panel?: { fill: string; stroke: string };
  /** স্বাক্ষরের দাগ নেই - পদবি ডিজাইনের নিজস্ব রঙিন ফিতার ওপর বোল্ডে বসে (নীল ঢেউ)। */
  signBand?: boolean;
};
