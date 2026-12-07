import { createContext, useContext } from "react";
import type { PaperSize, Orientation, PageMargins } from "../../common/DataExportPrintActions";
import { getPaperHeightMm, getPaperWidthMm } from "./pageGeometry";
import { getFooterBandReserveMm } from "../ReportBranding";
import { useBrandingStore } from "../../../store/brandingStore";

export type PageGeometry = {
  paperSize: PaperSize;
  orientation: Orientation;
  margins: PageMargins;
  /** পূর্ণ-পাতা ডিজাইন (যেমন মার্কশিট ট্রান্সক্রিপ্ট): ব্র্যান্ড ফুটার আঁকা হয় না, তাই তার জায়গা রাখা হয় না। */
  fullBleed?: boolean;
  /** আসল পাতার মাপ paperSize-এর মাপ থেকে আলাদা হলে (A4 ল্যান্ডস্কেপ ২-আপের অর্ধেক = ১৪৮.৫ × ২১০, A5 নয়
   * ১৪৮) - প্রবেশপত্র কার্ড যাতে অর্ধেকের কিনারা পর্যন্ত ভরে, ডানে ০.৫ মিমি সাদা না থাকে। */
  paperWidthMm?: number;
  paperHeightMm?: number;
};

/**
 * PaginatedReportPreview যে কাগজ/মার্জিনে পাতা আঁকছে সেটা ভেতরের ডকুমেন্ট
 * কম্পোনেন্টগুলোকে (কার্ড শিট, ফিট-টু-পেজ ক্যানভাস) জানায় - যাতে কার্ড বা
 * সনদ কনটেন্ট-বক্সের মধ্যে ঠিক মাপে বসে। ReportContent-এর প্রপ ড্রিলিং ছাড়াই।
 */
export const PageGeometryContext = createContext<PageGeometry | null>(null);

export type ContentBoxMm = { width: number; height: number };

/** পাতার ব্যবহারযোগ্য কনটেন্ট-বক্স (mm) - কাগজ − মার্জিন − ফুটার-ব্যান্ড। Provider না থাকলে null। */
export const usePageContentBoxMm = (): ContentBoxMm | null => {
  const geometry = useContext(PageGeometryContext);
  const branding = useBrandingStore((s) => s.branding);
  if (!geometry) return null;

  const { paperSize, orientation, margins, fullBleed } = geometry;
  return {
    width: (geometry.paperWidthMm ?? getPaperWidthMm(paperSize, orientation)) - margins.left - margins.right,
    // 0.5mm সেফটি: পূর্ণ উচ্চতার বক্স কখনো পাতা ছাপিয়ে বাড়তি ফাঁকা পাতা না বানায়।
    height:
      (geometry.paperHeightMm ?? getPaperHeightMm(paperSize, orientation)) -
      margins.top -
      margins.bottom -
      (fullBleed ? 0 : getFooterBandReserveMm(branding)) -
      0.5,
  };
};

export type PageSheetMm = {
  /** পুরো কাগজের মাপ (মার্জিনসহ)। */
  paperWidth: number;
  paperHeight: number;
  /** কনটেন্ট-বক্সের বাঁ/উপরের কোণ কাগজের কোণ থেকে কত দূরে। */
  offsetLeft: number;
  offsetTop: number;
  /** কার্ডের চারপাশে ন্যূনতম ফাঁকা - সবচেয়ে বড় মার্জিন (নিচেরটা ফুটার-ব্যান্ডসহ)। */
  margin: number;
  /** প্রতিটি দিকের আসল মার্জিন (নিচেরটা ফুটার-ব্যান্ডসহ) - ০.৫ মিমি সেফটি ছাড়া। পূর্ণ-জায়গা (fill) কার্ড
   * এটা দিয়ে মাপে, যাতে মার্জিন ০ হলে কিনারায় সরু সাদা দাগ না থাকে (পাতা overflow:hidden, বাড়তি পাতা হয় না)। */
  exact: { top: number; right: number; bottom: number; left: number };
};

/** কাগজ-ভিত্তিক মাপ (কার্ড শিটের ভাগ করা টুকরোর জন্য)। Provider না থাকলে null। */
export const usePageSheetMm = (): PageSheetMm | null => {
  const geometry = useContext(PageGeometryContext);
  const branding = useBrandingStore((s) => s.branding);
  if (!geometry) return null;

  const { paperSize, orientation, margins } = geometry;
  const exactBottom = margins.bottom + getFooterBandReserveMm(branding);
  const bottom = exactBottom + 0.5;
  return {
    paperWidth: geometry.paperWidthMm ?? getPaperWidthMm(paperSize, orientation),
    paperHeight: geometry.paperHeightMm ?? getPaperHeightMm(paperSize, orientation),
    offsetLeft: margins.left,
    offsetTop: margins.top,
    margin: Math.max(margins.top, margins.right, bottom, margins.left),
    exact: { top: margins.top, right: margins.right, bottom: exactBottom, left: margins.left },
  };
};
