import { PaperSize, Orientation, PageMargins } from "../../common/DataExportPrintActions";
import { isPlainAdmitCardDesign } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admitCardDesigns";

/** প্রবেশপত্র ও পরীক্ষার নিয়মাবলী - একই ডিজাইন, মাপ, মার্জিন ও শিট-বিন্যাস। */
export const isAdmitCardSheet = (printable?: string) =>
  printable === "admit-card" || printable === "admit-card-with-rules";

export const MM_TO_CSS_PX = 96 / 25.4;

// Used only for the preview-scale-to-fit calculation (how much to zoom the
// on-screen page so it fits the viewport) - never for content-height budget
// math. Content budgets read the real measured `clientHeight` of a
// `.print-page-preview` element instead, so they can never drift from the
// default padding rules in index.css.
export const getPaperWidthMm = (paperSize: PaperSize, orientation: Orientation) => {
  if (paperSize === "a4") return orientation === "portrait" ? 210 : 297;
  return orientation === "portrait" ? 148 : 210;
};

export const getPaperHeightMm = (paperSize: PaperSize, orientation: Orientation) => {
  if (paperSize === "a4") return orientation === "portrait" ? 297 : 210;
  return orientation === "portrait" ? 210 : 148;
};

// Default margins (mm): 14mm (A4) / 12mm (A5) on top, 10mm on other sides.
// Independently adjustable per side (see DataExportPrintActions' margin
// panel) so a report with, say, extra room reserved for a binding hole on
// the left doesn't have to also waste that space on the right.
export const getDefaultPageMargins = (paperSize: PaperSize): PageMargins => {
  return { top: paperSize === "a5" ? 12 : 14, right: 10, bottom: 10, left: 10 };
};

// প্রবেশপত্রের "সাধারণ" ডিজাইনের চার পাশের ডিফল্ট মার্জিন (mm) - সাধারণ রিপোর্টের ১০-১৪ মিমির চেয়ে কম,
// যাতে A4 পোর্ট্রেটের অর্ধেকে কার্ড পুরো ১০০% মাপে বসে (১০/১৪ মিমিতে ~৯১%-এ ছোট হয়ে যেত)।
const ADMIT_CARD_PLAIN_MARGIN_MM = 5;

// Per-report default margins (what ReportShell starts with and "ডিফল্ট সেট" resets to).
export const getReportDefaultMargins = (
  paperSize: PaperSize,
  printable?: string,
  templateId?: number | null,
  /** কাস্টম হেডার/ফুটারের ছবি কিনারা পর্যন্ত (usesImageBleed) - ডিফল্ট মার্জিন ০। */
  imageBleed = false,
): PageMargins => {
  if (imageBleed) return { top: 0, right: 0, bottom: 0, left: 0 };
  // ভর্তি ফরমের নিজস্ব ডিজাইন পুরো পাতা জুড়ে (হেডার ব্যান্ডসহ) - তাই ডিফল্ট মার্জিন ০।
  // সনদ (certificate) - একই কারণে পূর্ণ-পাতা ডিজাইন, মার্জিন ০।
  if (printable?.startsWith("admission-form") || printable === "certificate") return { top: 0, right: 0, bottom: 0, left: 0 };
  // প্রবেশপত্র: সাধারণ ডিজাইনে চার পাশে অল্প মার্জিন, বাকি (রঙিন) ডিজাইনগুলোতে কোনো মার্জিন নেই।
  if (isAdmitCardSheet(printable)) {
    const m = isPlainAdmitCardDesign(templateId) ? ADMIT_CARD_PLAIN_MARGIN_MM : 0;
    return { top: m, right: m, bottom: m, left: m };
  }
  const margins = getDefaultPageMargins(paperSize);
  return margins;
};
