import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import type { FeePreviewRow } from "../../services/phase2Api";
import { admissionFeeTotalsText } from "./AdmissionFeeTotals.text";

/* ভর্তি অনুমোদনের ফি প্রিভিউ - প্রতিটা ফি কখন নেওয়া হয় আর অনুমোদন করলে এখনই
 * কত বিল হবে। হিসাব backend previewStudentFees-এর billedNowCount থেকে (আসল
 * বিলিং নিয়মেই গোনা); পুরোনো backend হলে প্রতিটা ফি একবার ধরা হয়। */

const net = (row: FeePreviewRow) => Math.max(0, row.amount - row.waivedAmount);
const nowCount = (row: FeePreviewRow) => row.billedNowCount ?? 1;

/** ফি-র নামের পাশের ছোট লেবেল: কখন নেওয়া হয় (+ মাসিক হলে এখন কয় মাসের)। */
export const AdmissionFeeWhen = ({ row }: { row: FeePreviewRow }) => {
  const t = useText(admissionFeeTotalsText);
  const lang = useLang();
  const isMonthly = row.frequency === "MONTHLY";
  const label = row.examLinked
    ? t.whenExam
    : isMonthly
      ? t.whenMonthly
      : row.admissionType
        ? t.whenAdmission
        : t.whenOnce;
  const tone = row.examLinked
    ? "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300"
    : row.admissionType
      ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
      : "bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400";
  const monthsNote =
    isMonthly && row.billedNowCount !== undefined
      ? row.billedNowCount === 0
        ? t.monthlyNotYet
        : row.billedNowCount > 1
          ? t.monthsNow(formatNumber(row.billedNowCount, lang))
          : null
      : null;
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}>
      {label}
      {monthsNote && <span className="font-normal opacity-80"> · {monthsNote}</span>}
    </span>
  );
};

/** তালিকার নিচে: "অনুমোদন করলে এখনই বিল হবে ৳X · এরপর প্রতি মাসে ৳Y"। */
export const AdmissionFeeTotals = ({ rows }: { rows: FeePreviewRow[] }) => {
  const t = useText(admissionFeeTotalsText);
  const lang = useLang();
  if (!rows.length) return null;
  const money = (v: number) => `৳${formatNumber(Math.round(v * 100) / 100, lang)}`;
  const nowTotal = rows.reduce((sum, row) => sum + net(row) * nowCount(row), 0);
  const monthlyRows = rows.filter((row) => row.frequency === "MONTHLY");
  const monthlyTotal = monthlyRows.reduce((sum, row) => sum + net(row), 0);
  const monthlyNotStarted = monthlyRows.length > 0 && monthlyRows.every((row) => row.billedNowCount === 0);
  const anyDiscount = rows.some((row) => row.waivedAmount > 0);

  return (
    <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 dark:border-blue-900/50 dark:bg-blue-950/20">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
          {t.nowTitle}
          {anyDiscount && <span className="font-normal text-blue-600/80 dark:text-blue-300/80"> ({t.discountIncluded})</span>}
        </span>
        <span className="text-base font-bold text-blue-900 dark:text-blue-100">{money(nowTotal)}</span>
      </div>
      {monthlyRows.length > 0 && (
        <div className="mt-0.5 text-[11px] text-gray-500 dark:text-slate-400">
          {monthlyNotStarted ? t.monthlyLater : t.thenMonthly(money(monthlyTotal))}
        </div>
      )}
    </div>
  );
};
