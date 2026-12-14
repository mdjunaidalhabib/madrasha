import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "../../report.text";
import { SignedLabel } from "../../SignatureImage";

/**
 * নোটিশ বোর্ড, সনদ ও প্রত্যয়ন পত্রের সাধারণ (ডিফল্ট) ডিজাইনের একই ধাঁচের অংশ - উপরে ডানে তারিখ,
 * নিচে ডানে ভিতরের দিকে স্বাক্ষর, আর শিরোনাম/লেখার একই ফন্ট-সাইজ। LetterDocument-এর `bare` মোডের সাথে ব্যবহার হয়।
 */
export const LETTER_HEADING_CLASS = "mb-8 text-center text-2xl font-bold";
export const LETTER_BODY_CLASS = "whitespace-pre-line text-lg leading-9 text-slate-800";

export const LetterDateLine = () => {
  const t = usePrintText(reportText);
  return <p className="mb-4 text-end text-sm font-semibold">{t.dateLabel} ........................</p>;
};

export const LetterSignatureFooter = ({ label }: { label: string }) => (
  <div className="mt-16 flex justify-end pe-12 text-sm font-semibold">
    <SignedLabel source="head" height="12mm" label={label} />
  </div>
);
