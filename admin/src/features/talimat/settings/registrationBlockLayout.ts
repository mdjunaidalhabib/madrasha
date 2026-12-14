/** রেজি. নম্বর ব্লক এডিটরের pure লজিক (React ছাড়া) - সাইজ-ভিত্তিক এডিট,
 * স্বয়ংক্রিয় ক্যাসকেড আর ভ্যালিডেশন। পেজ প্রতিটি পরিবর্তনে computeLayout()
 * নতুন করে চালায়; drafts-এ শুধু ইউজারের টাইপ করা মান থাকে, ক্যাসকেডে সরানো
 * শুরু draft-এ লেখা হয় না - তাই আগের ব্লক ছোট করলে পরেরটা নিজের আসল/টাইপ
 * করা জায়গায় ফিরে যায় (কখনো তার চেয়ে উপরে টানা হয় না)। */

export type BlockSource = {
  class_id: number;
  reg_no_start: number | null;
  reg_no_end: number | null;
  min_used_no: number | null;
  max_used_no: number | null;
};

/** ইনপুট বক্সের কাঁচা মান। size ফাঁকা = ব্লক নেই। start ফাঁকা = আগের ব্লকের পরে। */
export type BlockDraft = { start: string; size: string };

export type RowIssue =
  | { kind: "start" }
  | { kind: "size" }
  | { kind: "used"; min: number; max: number }
  /** ক্যাসকেডের পরেও কোনো অতিরিক্ত ব্লকের সাথে মিলে যাচ্ছে (সুরক্ষা-চেক)। */
  | { kind: "extra"; start: number; end: number };

/** স্থির রেঞ্জ [শুরু, শেষ] - যেমন সব শ্রেণির অতিরিক্ত ব্লক; মূল ব্লক এগুলোর
 * ভেতরে বসতে পারে না, ক্যাসকেড এগুলোর পরে ঠেলে দেয়। */
export type Obstacle = readonly [number, number];

export type RowLayout = {
  class_id: number;
  /** কার্যকর (ক্যাসকেডের পরের) ব্লক; ব্লক না থাকলে null। */
  start: number | null;
  end: number | null;
  size: number | null;
  /** আসল সংরক্ষিত ব্লক থেকে বদলেছে কি না (সেভে যাবে)। */
  changed: boolean;
  /** ক্যাসকেড ইউজারের দেওয়া/আসল শুরু নম্বরটা নিচে সরিয়েছে। */
  moved: boolean;
  /** সরানোর অন্তত একটি কারণ কোনো অতিরিক্ত ব্লক (obstacle)। */
  movedPastExtra: boolean;
  /** শুরু ফাঁকা থাকলে যে নম্বর পাবে (placeholder)। */
  autoStart: number;
  issue: RowIssue | null;
};

/** "" → null, বৈধ ধনাত্মক পূর্ণসংখ্যা → সংখ্যা, বাকি সব → "invalid"। */
export function parsePositiveInt(raw: string): number | null | "invalid" {
  const s = raw.trim();
  if (s === "") return null;
  if (!/^\d+$/.test(s)) return "invalid";
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < 1) return "invalid";
  return n;
}

export function draftFromSource(c: BlockSource): BlockDraft {
  const has = c.reg_no_start != null && c.reg_no_end != null;
  return {
    start: has ? String(c.reg_no_start) : "",
    size: has ? String(c.reg_no_end! - c.reg_no_start! + 1) : "",
  };
}

/** ক্রম অনুযায়ী (বিভাগ → শ্রেণি) ফ্ল্যাট লিস্ট ধরে ব্লক সাজায়।
 * নিয়ম: আগের কোনো ব্লকের সাথে ওভারল্যাপ হলেই শুধু শুরু নিচে সরে
 * (সাইজ একই থাকে); ফাঁক থাকলে তা রেখে দেয়। নতুন সাইজ পাওয়া শ্রেণি শুরু
 * না দিলে আগের সব ব্লকের সর্বোচ্চ শেষের পরের নম্বর পায়।
 * `obstacles` (সব শ্রেণির অতিরিক্ত ব্লক) স্থির - কোনো মূল ব্লক এগুলোর সাথে
 * মিললে সেটার শেষের পরে সরে; আগের ব্লক ও obstacle দুটোই পরিষ্কার না হওয়া
 * পর্যন্ত বারবার চেক হয়। */
export function computeLayout(
  rows: BlockSource[],
  drafts: Record<number, BlockDraft>,
  obstacles: readonly Obstacle[] = [],
): RowLayout[] {
  const placed: Array<[number, number]> = [];
  let maxEnd = 0;

  return rows.map((c) => {
    const draft = drafts[c.class_id] ?? draftFromSource(c);
    const autoStart = maxEnd + 1;
    const origHas = c.reg_no_start != null && c.reg_no_end != null;
    let issue: RowIssue | null = null;

    let size = parsePositiveInt(draft.size);
    if (size === "invalid") {
      issue = { kind: "size" };
      // ক্যাসকেড স্থির রাখতে আসল সাইজ ধরে নেওয়া হয় (সেভ বন্ধ থাকে)।
      size = origHas ? c.reg_no_end! - c.reg_no_start! + 1 : null;
    }

    let typedStart = parsePositiveInt(draft.start);
    if (size != null && typedStart === "invalid") {
      issue = issue ?? { kind: "start" };
      typedStart = null;
    }

    let start: number | null = null;
    let end: number | null = null;
    let moved = false;
    let movedPastExtra = false;
    if (size != null) {
      const wanted = typeof typedStart === "number" ? typedStart : autoStart;
      let s = wanted;
      // আগের কোনো ব্লক বা অতিরিক্ত ব্লকে পড়লে তার শেষের পরে সরাও; s শুধু
      // বাড়ে, তাই লুপ থামবেই।
      for (;;) {
        const e = s + size - 1;
        const hit = placed.find(([ps, pe]) => s <= pe && e >= ps);
        if (hit) {
          s = hit[1] + 1;
          continue;
        }
        const ob = obstacles.find(([os, oe]) => s <= oe && e >= os);
        if (!ob) break;
        s = ob[1] + 1;
        movedPastExtra = true;
      }
      start = s;
      end = s + size - 1;
      // auto-start আগের সব ব্লকের পরে, তাই সেখানে শুধু অতিরিক্ত ব্লকই সরাতে পারে।
      moved = s !== wanted;
      placed.push([start, end]);
      maxEnd = Math.max(maxEnd, end);
    }

    if (!issue && start != null && end != null) {
      const s0 = start;
      const e0 = end;
      const ob = obstacles.find(([os, oe]) => s0 <= oe && e0 >= os);
      if (ob) issue = { kind: "extra", start: ob[0], end: ob[1] };
    }

    if (!issue && c.min_used_no != null && c.max_used_no != null) {
      if (start == null || end == null || start > c.min_used_no || end < c.max_used_no) {
        issue = { kind: "used", min: c.min_used_no, max: c.max_used_no };
      }
    }

    const changed = origHas ? start !== c.reg_no_start || end !== c.reg_no_end : start != null;

    return { class_id: c.class_id, start, end, size: size ?? null, changed, moved, movedPastExtra, autoStart, issue };
  });
}

/** সেভ পেলোড - শুধু বদলানো শ্রেণি। */
export function changedBlocks(layout: RowLayout[]) {
  return layout
    .filter((r) => r.changed)
    .map((r) => ({ class_id: r.class_id, reg_no_start: r.start, reg_no_end: r.end }));
}
