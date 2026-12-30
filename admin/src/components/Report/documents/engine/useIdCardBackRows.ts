import { useEffect, useMemo } from "react";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "../../report.text";
import { useBrandingStore } from "../../../../store/brandingStore";
import { useIdCardBackStore } from "../../../../store/idCardBackStore";
import { defaultExpiryDate, defaultIssueDate } from "./idCardDates";

/** "2026-01-31" → "৩১/০১/২০২৬"; ফাঁকা/ভুল হলে " " (একটি স্পেস - না হলে টোকেন রেন্ডারার "—" দেখায়)। */
export const formatCardDate = (iso: string | null | undefined) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return match ? toBanglaDigits(`${match[3]}/${match[2]}/${match[1]}`) : " ";
};

/**
 * আইডি কার্ডের পিছনের পাতার টোকেন (ইস্যু/মেয়াদ তারিখ, অধ্যক্ষের পদবি ও স্বাক্ষর, হারিয়ে গেলে
 * ফেরতের ঠিকানা) প্রতিটি row-তে যোগ করে - আইডি কার্ড রিপোর্টের "কার্ড সেটিং" প্যানেলে সেভ করা
 * মান থেকে। ফেরতের ঠিকানা না দিলে মাদরাসার ফোন, ইস্যু তারিখ না দিলে আজ, মেয়াদ না দিলে শিক্ষাবর্ষের শেষ তারিখ ডিফল্ট। `enabled` = false হলে কিছু
 * fetch/যোগ করে না (পিছনের পাতা বন্ধ)।
 */
export const useIdCardBackRows = (rows: Record<string, any>[], enabled: boolean) => {
  const settings = useIdCardBackStore((s) => s.settings);
  const fetchSettings = useIdCardBackStore((s) => s.fetchSettings);
  const branding = useBrandingStore((s) => s.branding);
  const t = usePrintText(reportText);

  useEffect(() => {
    if (enabled) fetchSettings();
  }, [enabled, fetchSettings]);

  return useMemo((): Record<string, any>[] => {
    if (!enabled) return rows;

    const phone = branding?.phones?.filter(Boolean).join(", ");
    // ঠিকানা পিছনের পাতায় নামের নিচেই থাকে - এখানে আবার দিলে দুবার ছাপা হতো।
    const defaultReturn = phone ? `${t.phoneLabel} ${phone}` : "";
    // স্বাক্ষর ও পদবি ব্র্যান্ডিং সেটিং-এর "প্রতিষ্ঠান প্রধান" থেকে (কার্ড সেটিং-এ শুধু চালু/বন্ধ;
    // বন্ধ হলে IdCardGrid স্বাক্ষরের লেয়ারগুলোই বাদ দেয়)।
    const extra = {
      id_issue_date: formatCardDate(settings?.issue_date || defaultIssueDate()),
      principal_title: branding?.report_brand_layout?.signature_text?.trim() || t.headTitle,
      principal_signature: branding?.report_signatures?.head || "",
      id_lost_return: settings?.lost_return_text || defaultReturn || " ",
    };
    return rows.map((row) => ({
      ...row,
      ...extra,
      id_expiry_date: formatCardDate(settings?.expiry_date || defaultExpiryDate(settings?.sessions, row)),
    }));
  }, [rows, enabled, settings, branding, t]);
};
