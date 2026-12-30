import { PaperSize, Orientation, PageMargins } from "../../common/DataExportPrintActions";
import { isPlainAdmitCardDesign } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admitCardDesigns";
import { TRANSCRIPT_MARKSHEET_ID } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";

/** প্রবেশপত্র ও পরীক্ষার নিয়মাবলী - একই ডিজাইন, মাপ, মার্জিন ও শিট-বিন্যাস। */
export const isAdmitCardSheet = (printable?: string) =>
  printable === "admit-card" || printable === "admit-card-with-rules";

/** মার্কশিটের ডিফল্ট "একাডেমিক ট্রান্সক্রিপ্ট" ডিজাইন - নিজের বর্ডারসহ পুরো পাতা জুড়ে বসে। */
export const isTranscriptMarksheet = (printable?: string, templateId?: number | null) =>
  printable === "marksheet" && (templateId == null || templateId === TRANSCRIPT_MARKSHEET_ID);

/**
 * ল্যান্ডস্কেপ কাগজে দুই A5 পোর্ট্রেট পাতা পাশাপাশি: মার্কশিট (A4 ও A5), আর শুধু A4-এ প্রবেশপত্র/নিয়মাবলী
 * ও "একক শিক্ষার্থী" আইডি কার্ড।
 */
export const isTwoUpSheet = (
  printable: string | undefined,
  paperSize: PaperSize,
  orientation: Orientation,
  idCardSingle: boolean,
) =>
  orientation === "landscape" &&
  (printable === "marksheet" ||
    (paperSize === "a4" && (isAdmitCardSheet(printable) || (printable === "id-card" && idCardSingle))));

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
  /** twoUp: দেখুন isTwoUpSheet। cardGrid: এক পাতায় অনেক কার্ড/লেবেল (কাটার ফাঁকসহ ঘর)। */
  { twoUp = false, cardGrid = false }: { twoUp?: boolean; cardGrid?: boolean } = {},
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
  // পুরো পাতার মার্কশিট নিজের বর্ডার নিয়ে কিনারা পর্যন্ত যায়; কার্ডের গ্রিডে ঘরের ভেতরেই কাটার ফাঁক আছে।
  if (isTranscriptMarksheet(printable, templateId) || cardGrid) return { top: 0, right: 0, bottom: 0, left: 0 };
  // পাশাপাশি দুই পাতার প্রতিটি অর্ধেকের মার্জিন; A5 কাগজে অর্ধেক পাতা ~৭০% মাপে ছোট, তাই মার্জিনও কম।
  if (twoUp) return paperSize === "a5" ? { top: 8, right: 7, bottom: 7, left: 7 } : getDefaultPageMargins("a5");
  return getDefaultPageMargins(paperSize);
};
