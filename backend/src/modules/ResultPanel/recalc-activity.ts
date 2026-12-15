/**
 * Activity-log text for one পুনঃগণনা run (POST /results/recalculate).
 *
 * A run can touch many result sessions, so it is ONE log row: a headline with
 * the outcome, then the sessions grouped by what happened to them - each one
 * named "পরীক্ষা — শ্রেণি" with how many students' results changed. Four
 * leading spaces nest a line under its group in the admin log UI.
 */

export type RecalcLogEntry = {
  exam_name: string;
  class_name: string;
  outcome: "UPDATED" | "UNCHANGED" | "WOULD_UPDATE" | "SKIPPED" | "FAILED";
  is_published: boolean;
  changed_students: number;
  total_students: number;
  skip_reason?: string;
};

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);

const REASONS: Record<string, string> = {
  MANUAL_RECALCULATE: "নির্দিষ্ট একটি ফলাফল পুনঃগণনা",
  BULK_RECALCULATE: "সব প্রসেসকৃত ফলাফল পুনঃগণনা",
  SUBJECT_CONFIG_CHANGE: "বিষয়ের নম্বর/সেটিং পরিবর্তন",
};

const SKIP_REASONS: Record<string, string> = {
  NOT_PROCESSED: "এখনো প্রসেস হয়নি",
  INCOMPLETE_MARKS: "নম্বর অসম্পূর্ণ",
};

const sessionName = (r: RecalcLogEntry) => `${r.exam_name} — ${r.class_name}`;

export function describeRecalculation(results: RecalcLogEntry[], reason: string): string {
  const of = (outcome: RecalcLogEntry["outcome"]) => results.filter((r) => r.outcome === outcome);
  const updated = of("UPDATED");
  const failed = of("FAILED");
  const changedStudents = updated.reduce((sum, r) => sum + r.changed_students, 0);

  const headline = updated.length
    ? `${bn(updated.length)}টি ফলাফল আপডেট হয়েছে — মোট ${bn(changedStudents)} জনের ফলাফল বদলেছে`
    : "কোনো ফলাফল আপডেট হয়নি";

  const lines = [headline];
  if (REASONS[reason]) lines.push(`কারণ: ${REASONS[reason]}`);

  const group = (label: string, rows: RecalcLogEntry[], detail: (r: RecalcLogEntry) => string | null) => {
    if (!rows.length) return;
    lines.push(`• ${label} — ${bn(rows.length)}টি`);
    rows.forEach((r, i) => {
      const extra = detail(r);
      lines.push(`    ${bn(i + 1)}. ${sessionName(r)}${extra ? ` (${extra})` : ""}`);
    });
  };

  group("আপডেট হয়েছে", updated, (r) =>
    [`${bn(r.total_students)} জনের মধ্যে ${bn(r.changed_students)} জনের ফলাফল বদলেছে`, r.is_published ? "প্রকাশিত" : null]
      .filter(Boolean)
      .join(", "),
  );
  group("প্রকাশিত, তাই পরিবর্তন প্রয়োগ করা হয়নি", of("WOULD_UPDATE"), (r) =>
    `${bn(r.changed_students)} জনের ফলাফল বদলাত`,
  );
  group("ব্যর্থ হয়েছে", failed, () => null);
  group("বাদ পড়েছে", of("SKIPPED"), (r) => (r.skip_reason ? SKIP_REASONS[r.skip_reason] ?? null : null));
  group("কোনো পরিবর্তন লাগেনি", of("UNCHANGED"), () => null);

  return lines.join("\n");
}
