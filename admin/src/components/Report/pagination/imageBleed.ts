import type { BrandingPayload } from "../../../services/brandingApi";
import type { ReportMenuItem } from "../../../features/reports/types";
import { getPrintableConfig } from "./printableConfig";

/** কাস্টম হেডার বা ফুটারের ছবি আসলেই ছাপা হচ্ছে (প্রেস পেপার মোডে নয়)। */
const printsBrandImage = (branding: BrandingPayload | null | undefined) =>
  !!branding?.report_header_footer_enabled &&
  branding.report_print_mode !== "letterhead" &&
  !!(branding.report_header_image || branding.report_footer_image);

/** হেডারের ছবি থাকলে "নিচ" মার্জিন = ছবি আর তার নিচের লেখার মাঝের ফাঁক। */
export const bottomMarginIsHeaderGap = (report: ReportMenuItem, branding: BrandingPayload | null | undefined) =>
  usesImageBleed(report, branding) && !!branding?.report_header_image;

/** "ডকুমেন্ট সমূহ": প্রতিটির নিজের আলাদা ডিজাইন - রিপোর্টের কাস্টম হেডার/ফুটার এগুলোতে বসে না। */
const DOCUMENTS =
  /^(admission-form|admit-card|marksheet$|id-card$|certificate$|testimonial$|transfer-letter$|notice-board$|book-label$)/;
export const isDocumentPrintable = (printable?: string) => DOCUMENTS.test(printable ?? "");

/**
 * এই রিপোর্টে হেডার/ফুটারের ছবি কিনারা পর্যন্ত যায় কি না। হলে ইউজারের মার্জিন (ডিফল্ট ০) মানে কাগজের
 * কিনারা থেকে ছবির দূরত্ব (নিচের মার্জিন বাদে - সেটা হেডারের ছবির নিচের ফাঁক, দেখুন
 * bottomMarginIsHeaderGap; শুধু ফুটারের ছবি থাকলে লেখা ও ফুটারের মাঝের ফাঁক), আর লেখা-টেবিল তার ভেতরে স্বাভাবিক মার্জিনটুকু (getDefaultPageMargins)
 * রেখে বসে। না হলে (সুইচ বন্ধ, প্রেস পেপার, ২ কলামের শিট, ডকুমেন্ট) সব আগের নিয়মে।
 */
export const usesImageBleed = (report: ReportMenuItem, branding: BrandingPayload | null | undefined) =>
  printsBrandImage(branding) &&
  !isDocumentPrintable(report.printable) &&
  getPrintableConfig(report).columnsPerPage !== 2;
