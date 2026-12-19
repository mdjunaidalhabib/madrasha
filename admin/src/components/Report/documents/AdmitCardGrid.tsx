import { useDocumentLayout, useBrandedRows } from "./engine/useDocumentLayout";
import { CardSheet } from "./engine/CardSheet";
import { useBrandingStore } from "../../../store/brandingStore";

type AdmitCardGridProps = {
  /** এই পাতার প্রবেশপত্রগুলো (≤ cardsPerSheet) - পাতা ভাগ করে PaginatedReportPreview। */
  rows: Record<string, any>[];
  // Explicit design chosen from the Reports screen (ReportFilterBar): positive
  // = DB template, negative = built-in design. Null/undefined = the plain
  // default design.
  templateId?: number | null;
  // পাতায় কয়টি প্রবেশপত্র (১ বা ২) - resolveCardsPerSheet থেকে।
  cardsPerSheet?: number | null;
};

/**
 * প্রতিটি পাতা একটি "শিট": প্রবেশপত্র ১৯০ × ১৩২ মিমি (A4-এর প্রায় অর্ধেক) - A4
 * পোর্ট্রেটে উপর-নিচ ২টি, A5 ল্যান্ডস্কেপে ১টি ঠিক মাপে বসে; ২টি বেছে নিলে ছোট
 * কাগজেও স্কেল করে আঁটে (দেখুন CardSheet)।
 */
const AdmitCardGrid = ({ rows, templateId, cardsPerSheet }: AdmitCardGridProps) => {
  const { layout, loaded } = useDocumentLayout("ADMIT_CARD", templateId);
  const brandedRows = useBrandedRows(rows);
  const branding = useBrandingStore((s) => s.branding);
  // "লেটারহেড" মোডে কাগজ আগেই ছাপানো - কোনো ওয়াটারমার্ক নয় (পাতার ওয়াটারমার্কের নিয়মের মতোই)।
  const isLetterhead =
    !!branding?.report_header_footer_enabled && branding?.report_print_mode === "letterhead";

  if (!layout || !loaded) return null;

  // fill: কার্ড মার্জিনের ভেতরের পুরো জায়গা জুড়ে - রেডিমেড ডিজাইনে (মার্জিন ০) কাগজের কিনারা পর্যন্ত।
  // watermark: পাতার মাঝে নয়, প্রতিটি প্রবেশপত্রের ঠিক মাঝে।
  return (
    <CardSheet layout={layout} rows={brandedRows} perPage={cardsPerSheet || 1} fill watermark={!isLetterhead} />
  );
};

export default AdmitCardGrid;
