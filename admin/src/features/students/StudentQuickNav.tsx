import { useCallback } from "react";
import { useText, useLang, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import ProfileQuickNav, { type QuickNavRecord } from "../../components/common/ProfileQuickNav";
import { PageNavPortal } from "../../components/common/PageNavSlot";
import { studentProfilePageText } from "./StudentProfilePage.text";
import { studentPath } from "./studentRoute";

type Props = {
  /** বর্তমান শিক্ষার্থীর DB id (resolved) */
  currentId: string | number;
  /**
   * সেশন স্কোপ: undefined = তথ্য এখনো আসেনি (লিস্ট লোড হবে না),
   * null = সেশন নেই (সব শিক্ষার্থী), সংখ্যা = ওই সেশনের শিক্ষার্থী।
   */
  sessionId: string | number | null | undefined;
  /** ফলাফলে ক্লিক করলে কোন পাতায় যাবে — যেমন "/edit", "/fees" বা "" (প্রোফাইল) */
  pathSuffix?: "" | `/${string}`;
};

/**
 * এডিট ও প্রোফাইল দুই পাতার শীর্ষে "অন্য শিক্ষার্থী খুঁজুন" বক্স।
 * নাম / রোল / রেজি. / শ্রেণি / পিতার নাম / অভিভাবকের ফোন দিয়ে খোঁজে।
 */
export default function StudentQuickNav({ currentId, sessionId, pathSuffix = "" }: Props) {
  const t = useText(studentProfilePageText);
  const lang = useLang();

  const profilePath = useCallback(
    // রেজি. নং থাকলে সেটাই URL-এ, না থাকলে `a-<id>`।
    (studentId: string | number, record?: QuickNavRecord) =>
      studentPath({ id: studentId, registration_no: record?.registration_no }, pathSuffix),
    [pathSuffix],
  );

  const metaParts = useCallback(
    (record: QuickNavRecord) => [
      (record.current_class || record.class_name || record.class) as string,
      t.roll(record.roll ? localizeDigits(record.roll as number, lang) : t.none),
      t.reg(record.registration_no ? localizeDigits(record.registration_no as number, lang) : t.none),
    ],
    [t, lang],
  );

  const extraSearchFields = useCallback(
    (record: QuickNavRecord) => [
      record.current_class as string,
      record.class_name as string,
      record.father_name as string,
    ],
    [],
  );

  const phoneFields = useCallback(
    (record: QuickNavRecord) => [record.guardian_phone as string],
    [],
  );

  const endpoint =
    sessionId === undefined ? null : sessionId ? `/students?session_id=${sessionId}` : "/students";

  // হোম › শিক্ষার্থী প্রোফাইল › এডিট — breadcrumb লাইনে, breadcrumb-এর ঠিক পাশে বসে।
  return (
    <PageNavPortal>
    <ProfileQuickNav
      className="!mb-0"
      // ছোট বক্স; placeholder ছোট রাখা হয়েছে যাতে না কাটে।
      inputWidthClassName="w-52 sm:w-60"
      endpoint={endpoint}
      currentId={currentId}
      profilePath={profilePath}
      placeholder={t.searchOther}
      ariaLabel={t.searchOtherAria}
      metaParts={metaParts}
      extraSearchFields={extraSearchFields}
      phoneFields={phoneFields}
    />
    </PageNavPortal>
  );
}
