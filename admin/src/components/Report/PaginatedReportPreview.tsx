import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ReportMenuItem } from "../../features/reports/types";
import { PaperSize, Orientation, PageMargins } from "../common/DataExportPrintActions";
import {
  getCustomHeaderImage,
  getDocumentBranding,
  getFooterBandReserveMm,
  ReportBackground,
  ReportBrandFooter,
  ReportBrandHeader,
  ReportWatermark,
} from "./ReportBranding";
import ReportContent from "./ReportContent";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { getPrintText, usePrintLang, useText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "./report.text";
import { reportUiText } from "./reportUi.text";
import { MM_TO_CSS_PX, getPaperWidthMm, getPaperHeightMm, getDefaultPageMargins, getReportDefaultMargins, isAdmitCardSheet, isTranscriptMarksheet, isTwoUpSheet } from "./pagination/pageGeometry";
import { paginateBlocks, type MeasuredBlock } from "./pagination/paginateBlocks";
import { splitTextToFit } from "./pagination/splitTextToFit";
import { getPrintableConfig, isPerSubjectExamSheet } from "./pagination/printableConfig";
import { useSelectedTemplateOverrideStore } from "../../store/selectedTemplateOverrideStore";
import { PageGeometryContext } from "./pagination/PageGeometryContext";
import { PX_TO_MM, computeContentGrid, resolveCardsPerSheet } from "./documents/engine/cardSheetLayout";
import { useBackLayout, useDocumentLayout } from "./documents/engine/useDocumentLayout";
import {
  DEFAULT_ID_CARD_BACK_ID,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import { useBrandingStore } from "../../store/brandingStore";
import { useLogoBadge } from "../../store/logoBadgeStore";
import { useIdCardBackStore } from "../../store/idCardBackStore";
import { bottomMarginIsHeaderGap, isDocumentPrintable, usesImageBleed } from "./pagination/imageBleed";
import { useImageAspect } from "../../store/imageAspectStore";
import { useNoticeBoardReportStore } from "../../store/noticeBoardReportStore";
import { isMarksheetWatermarkVisible } from "./student/marksheetSignatures";

type PaginatedReportPreviewProps = {
  loading: boolean;
  report: ReportMenuItem;
  rows: Record<string, any>[];
  selectedDivisionName?: string;
  /** Id of the single selected division (null/omitted = all divisions); lets the result legend pick that division's own grade scale. */
  selectedDivisionId?: number | null;
  selectedClassName?: string;
  /** academic-result only: repeat the column heading (subject names) on every page, not just the first. */
  repeatTableHeader?: boolean;
  /** two-column layout only: drop the "পরীক্ষা নিয়ন্ত্রকের স্বাক্ষর" line to save space. */
  hideSignature?: boolean;
  hideBrandHeader?: boolean;
  paperSize: PaperSize;
  orientation: Orientation;
  /** পেজের চার পাশের মার্জিন (mm) - না দিলে paperSize অনুযায়ী ডিফল্ট (a5=7mm, a4=10mm, চার পাশে সমান) ব্যবহৃত হয়, DataExportPrintActions-এর সাথে সামঞ্জস্যপূর্ণ। */
  margins?: PageMargins;
  /** Context-aware "no rows yet" message (e.g. "বিভাগ নির্বাচন করুন") - see ReportContent's emptyMessage. */
  emptyMessage?: string;
};

type ReportDensity = "comfortable" | "compact" | "dense" | "ultra-dense";

type ResolvedPage = {
  key: string;
  rows: Record<string, any>[];
  startIndex: number;
  // Only the very first physical page of a group (exam/class/year context
  // for grouped types, or the whole report for ungrouped ones) shows the
  // institution brand header - matches the pre-rewrite behaviour exactly.
  isFirstPageOfGroup: boolean;
  // Whether THIS physical page is where its record/group's own heading
  // renders (independent of isFirstPageOfGroup - every blocks-kind record
  // gets its own heading on its own first page, not just the report's).
  isFirstPage: boolean;
  isLastPage: boolean;
  density: ReportDensity;
  // Single-record free-text types (testimonial/certificate/transfer-letter)
  // only: the pre-sliced body text that belongs on this specific physical
  // page, when the full body didn't fit on one page.
  bodyTextOverride?: string;
  // academic-result only: pass/fail/absent counts for the WHOLE group (this
  // class's this exam), not just this physical page's row slice.
  resultStats?: ResultStats;
  // Every row of the group this page belongs to (table kind) - lets a print
  // component derive group-wide things (e.g. the result sheet's subject
  // columns) instead of only what this page's slice happens to contain.
  groupRows?: Record<string, any>[];
  // columnsPerPage:2 only: true when this chunk starts a fresh column
  // rather than continuing to pack below the previous chunk in the same
  // column - see packColumnsAcrossGroups.
  startsNewColumn?: boolean;
};

// Kept unused on purpose (a sliver of every page's budget) so the last row
// or card lands a hair short of the page's bottom padding instead of
// touching it right at the measured limit.
const SAFETY_MARGIN_RATIO = 0.01;
// Continuation pages render without a heading/thead - just the small top
// margin every print component adds in its place (Tailwind `mt-6` = 24px),
// applied uniformly whenever `isFirstPage` is false.
const CONTINUATION_TOP_OFFSET_PX = 24;
// Widow/orphan control for the result sheet: the last page of a class always
// carries at least this many students (see paginateBlocks.minLastPageBlocks).
const MIN_LAST_PAGE_RESULT_ROWS = 3;
// Horizontal space reserved between the two columns of a columnsPerPage:2
// report (two-column layout) - a thin divider line renders
// centered in this gap so cutting straight down the middle leaves an equal
// blank margin on both halves instead of shaving one side's content close.
const TWO_COLUMN_GAP_PX = 48;
// Vertical space reserved between two classes stacked in the same column of
// a columnsPerPage:2 report - a thin divider line renders centered in this
// gap too, matching TWO_COLUMN_GAP_PX's vertical-cut divider, so there's
// blank paper to cut through between classes as well as between columns.
const COLUMN_CLASS_GAP_PX = 40;
// marksheet/admit-card ল্যান্ডস্কেপ ২-আপ: প্রতিটি লজিক্যাল A5 পোর্ট্রেট পাতা (১৪৮×২১০) একটি "টাইল"-এ
// বসে। A4 ল্যান্ডস্কেপে টাইল ১৪৮.৫×২১০ (স্কেল ১), A5 ল্যান্ডস্কেপে ১০৫×১৪৮ (স্কেল ১৪৮/২১০)।
// টাইলের চার পাশে সমান মার্জিন থাকে, তাই মাঝখানে কাটলে দুই টুকরোতেই চার পাশে সমান জায়গা।
const TWO_UP_TILE_A4 = { widthMm: 148.5, heightMm: 210, scale: 1 };
const TWO_UP_TILE_A5 = { widthMm: 105, heightMm: 148, scale: 148 / 210 };

// The report face (shared-ui utils/reportFontFace.ts @font-face) is a single static Regular file, so
// any font-weight in the report renders at the same thin stroke - but the
// fallback Bangla fonts painted while it downloads have real Bold faces and
// look far heavier. Pages stay hidden until it's loaded (see fontReady) so
// that heavier fallback text is never shown. Weight 500 = the page's base
// weight; the face is declared 400-700, so this single probe covers them all.
const REPORT_FONT_FAMILY = "Kalpurush Report";
const REPORT_FONT_PROBE = `500 16px "${REPORT_FONT_FAMILY}"`;
const REPORT_FONT_SAMPLE = "অআকখ";
// Upper bound on the wait when the font request hangs (a failed/blocked
// request rejects on its own, well before this) - after this the report shows
// in the fallback font rather than staying blank.
const REPORT_FONT_MAX_WAIT_MS = 4000;

// Reads the FontFace's own status instead of document.fonts.check(): Chromium's
// check() answers true even while the face is still "unloaded"/"loading",
// which left the gate open for exactly the window it exists to cover.
const isReportFontLoaded = () => {
  if (typeof document === "undefined" || !("fonts" in document)) return true;

  let declared = false;
  let loaded = false;
  document.fonts.forEach((face) => {
    if (face.family.replace(/["']/g, "") !== REPORT_FONT_FAMILY) return;
    declared = true;
    if (face.status === "loaded") loaded = true;
  });

  // Not declared at all (stylesheet missing) means there's nothing to wait for.
  return !declared || loaded;
};

const getPaperWidthPx = (paperSize: PaperSize, orientation: Orientation) =>
  getPaperWidthMm(paperSize, orientation) * MM_TO_CSS_PX;

const getPaperHeightPx = (paperSize: PaperSize, orientation: Orientation) =>
  getPaperHeightMm(paperSize, orientation) * MM_TO_CSS_PX;

const parseSubjects = (row: Record<string, any>) => {
  if (Array.isArray(row?.subjects)) return row.subjects;
  if (typeof row?.subjects !== "string") return [];
  try {
    const parsed = JSON.parse(row.subjects);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// One student row per subject, tagged with __subject_name (and `subjects`
// narrowed to that one subject) so printableConfig's per-subject exam sheet
// group key can split them into one heading+table per subject (see the
// comment where this is called).
const expandRowsBySubject = (allRows: Record<string, any>[]) => {
  const expanded: Record<string, any>[] = [];
  allRows.forEach((row) => {
    const subjects = parseSubjects(row);
    if (!subjects.length) {
      expanded.push(row);
      return;
    }
    subjects.forEach((subject: Record<string, any>, index: number) => {
      expanded.push({
        ...row,
        subjects: [subject],
        __subject_name: subject.subject_name || getPrintText(reportText).subjectN(toBanglaDigits(index + 1)),
      });
    });
  });
  return expanded;
};

const getEffectiveColumnCount = (report: ReportMenuItem, rows: Record<string, any>[]) => {
  if (report.printable !== "academic-result") return report.columns.length;

  const subjects = new Set<string>();
  rows.forEach((row) => {
    parseSubjects(row).forEach((subject: Record<string, any>, index: number) => {
      subjects.add(String(subject.book_id ?? subject.subject_name ?? index));
    });
  });

  return report.columns.length + subjects.size;
};

// Computed once per GROUP (not per already-chunked page) so every physical
// page belonging to the same exam/class/year context renders at the same
// font size - the old per-page-chunk version was circular (density decided
// capacity, capacity decided the chunked row count density then read back).
const getDensity = (
  report: ReportMenuItem,
  groupRows: Record<string, any>[],
  paperSize: PaperSize,
  orientation: Orientation,
): ReportDensity => {
  const columns = getEffectiveColumnCount(report, groupRows);
  const a5Penalty = paperSize === "a5" ? 2 : 0;
  const portraitPenalty = orientation === "portrait" ? 1 : 0;
  const densityScore = columns + a5Penalty + portraitPenalty;

  if (densityScore >= 18) return "ultra-dense";
  if (densityScore >= 14) return "dense";
  if (densityScore >= 10 || groupRows.length >= 18) return "compact";
  return "comfortable";
};

type ResultStats = { total: number; pass: number; fail: number; absent: number };

// Computed from the GROUP's full row set (every row belonging to this
// class/exam, before pagination slices it across physical pages) - not from
// a single page's `rows`, otherwise "কতজন পাশ" would only reflect whatever
// students happened to land on that one printed page.
const getResultStats = (groupRowsData: Record<string, any>[]): ResultStats => {
  let pass = 0;
  let fail = 0;
  let absent = 0;

  groupRowsData.forEach((row) => {
    const status = String(row?.status || "").toUpperCase();
    if (status === "PASS") pass += 1;
    else if (status === "FAIL") fail += 1;
    else if (status === "ABSENT") absent += 1;
  });

  return { total: groupRowsData.length, pass, fail, absent };
};

const groupRows = (rows: Record<string, any>[], getGroupKey: (row: Record<string, any>) => string) => {
  const map = new Map<string, Record<string, any>[]>();
  rows.forEach((row) => {
    const key = getGroupKey(row);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(row);
  });
  return Array.from(map.values());
};

// ---- table-kind measurement (academic-result, result-notice, attendance
// registers, student/guardian/teacher lists, exam sheets, default table) ----

type TableGroupMeasurement = {
  // Distance from the page's content-top to the first data row's own top -
  // measured as a position delta (not a sum of each block's own
  // getBoundingClientRect().height) so it automatically captures the brand
  // header, heading, thead AND every margin between them (Tailwind's
  // `my-6`/`mt-10`/etc. add margin that sits OUTSIDE an element's own
  // measured height and would otherwise be silently dropped).
  firstRowOffsetPx: number;
  // Distance from the last data row's bottom to the footer's bottom -same
  // position-delta trick, so it captures the footer's own `mt-*` margin
  // plus its height in one measurement instead of just the box height.
  footerReservePx: number;
  rowHeightsPx: number[];
};

// স্বাক্ষর-ব্লক, যদি সত্যিই দেখা যায় - "স্বাক্ষর লুকাও" চালু থাকলে সাধারণ স্বাক্ষর লুকানো,
// কিন্তু মার্কশিটের স্বাক্ষর (.marksheet-signatures) নিজস্ব সেটিং মানে, তাই তখনও মাপে ধরা হয়।
const getVisibleSignatureEl = (container: HTMLElement): HTMLElement | null => {
  const hidden = !!container.querySelector(".report-signature-hidden");
  return container.querySelector<HTMLElement>(
    hidden ? ".report-block-signature.marksheet-signatures" : ".report-block-signature",
  );
};

const measureTableGroupContainer = (
  container: HTMLElement,
  paddingTopPx: number,
): TableGroupMeasurement => {
  const footerEl = getVisibleSignatureEl(container);
  const dataRows = Array.from(container.querySelectorAll("tbody tr"));
  const containerTop = container.getBoundingClientRect().top;
  const firstRow = dataRows[0];
  const lastRow = dataRows[dataRows.length - 1];

  const firstRowOffsetPx = firstRow
    ? firstRow.getBoundingClientRect().top - containerTop - paddingTopPx
    : 0;

  const footerReservePx =
    footerEl && lastRow
      ? footerEl.getBoundingClientRect().bottom - lastRow.getBoundingClientRect().bottom
      : 0;

  return {
    firstRowOffsetPx,
    footerReservePx,
    rowHeightsPx: dataRows.map((tr) => tr.getBoundingClientRect().height),
  };
};

const paginateTableGroup = (
  measurement: TableGroupMeasurement,
  groupRowsData: Record<string, any>[],
  availableHeightPx: number,
  continuationOffsetPx: number,
  minLastPageRows = 0,
): Record<string, any>[][] => {
  const safetyPx = availableHeightPx * SAFETY_MARGIN_RATIO;
  const firstPageBudgetPx = availableHeightPx - measurement.firstRowOffsetPx - safetyPx;
  const continuationPageBudgetPx = availableHeightPx - continuationOffsetPx - safetyPx;

  const blocks: MeasuredBlock[] = measurement.rowHeightsPx.map((heightPx, i) => ({
    id: String(i),
    heightPx,
  }));

  const pageIdGroups = paginateBlocks(blocks, {
    firstPageBudgetPx,
    continuationPageBudgetPx,
    footerReservePx: measurement.footerReservePx,
    minLastPageBlocks: minLastPageRows,
  });

  return pageIdGroups.map((ids) => ids.map((id) => groupRowsData[Number(id)]));
};

// ---- columnsPerPage:2 measurement (two-column layout): a
// continuous top-to-bottom packer across ALL groups combined, not one
// column per group. A class starts wherever the current column still has
// room left - several small classes share a column instead of each one
// wasting the rest of a column - and only moves to a fresh column when it
// genuinely doesn't fit what's left. A class too big for one column still
// spills into the next; only that class's true first chunk shows the
// heading and only its true last chunk shows the footer (see ColumnChunk
// below) - a spillover chunk repeats neither, it just continues the table. ----

type ColumnChunk = {
  groupIndex: number;
  rows: Record<string, any>[];
  startsNewColumn: boolean;
  // Whether this chunk is where its class's own heading (brand header +
  // exam/class/subject line) belongs - only the class's very first chunk,
  // even when that class's later chunks each start a fresh column. Spillover
  // chunks of the same class repeat neither the heading nor the signature -
  // only the class's true first/last chunk get those, wherever they land.
  isFirstChunkOfGroup: boolean;
  // Whether this chunk is where its class's signature line belongs - only
  // the class's very last chunk (see isFirstChunkOfGroup above).
  isLastChunkOfGroup: boolean;
};

const packColumnsAcrossGroups = (
  groups: Record<string, any>[][],
  measurements: TableGroupMeasurement[],
  availableHeightPx: number,
  // Top overhead a chunk that ISN'T its group's first chunk carries instead
  // of the full heading - same "real continuation page" measurement the
  // single-column table path uses (see CONTINUATION_PROBE_KEY). Only a
  // group's true first chunk (isFirstChunkOfGroup) reserves the full
  // heading+brand-header height; a group's true last chunk (and only that
  // one, once it's known) reserves the footer/signature height - matching
  // what each chunk actually renders after the isFirstPage/isLastPage fix,
  // instead of every chunk reserving both regardless.
  continuationOffsetPx: number,
): ColumnChunk[] => {
  const safetyPx = availableHeightPx * SAFETY_MARGIN_RATIO;
  const freshColumnBudgetPx = availableHeightPx - safetyPx;
  const chunks: ColumnChunk[] = [];
  let remainingPx = freshColumnBudgetPx;
  let isFirstChunkOfColumn = true;

  groups.forEach((groupRowsData, groupIndex) => {
    const measurement = measurements[groupIndex];
    const footerReservePx = measurement.footerReservePx;

    let rowIndex = 0;
    let isFirstChunkOfThisGroup = true;
    while (rowIndex < groupRowsData.length) {
      const headingOverheadPx = isFirstChunkOfThisGroup ? measurement.firstRowOffsetPx : continuationOffsetPx;

      // A class only ever splits across columns when it's too big for one
      // column on its own - never just to top off a little leftover space
      // below a previous class. So before packing anything, check whether
      // the REST of this class (not just its next row) fits in what's left
      // here; if it doesn't, hop to a fresh column first (where it either
      // fits whole, or - if it's genuinely bigger than a full column - at
      // least starts filling from a clean top instead of a cramped corner).
      if (!isFirstChunkOfColumn) {
        const remainingRowsHeightPx = measurement.rowHeightsPx
          .slice(rowIndex)
          .reduce((sum, h) => sum + h, 0);
        const budgetHerePx = remainingPx - COLUMN_CLASS_GAP_PX - headingOverheadPx - footerReservePx;

        if (remainingRowsHeightPx > budgetHerePx) {
          remainingPx = freshColumnBudgetPx;
          isFirstChunkOfColumn = true;
        }
      }

      // Between two classes sharing a column, reserve a visible gap (see
      // COLUMN_CLASS_GAP_PX) so there's blank paper to cut through between
      // them, not just between the two side-by-side columns.
      const gapPx = isFirstChunkOfColumn ? 0 : COLUMN_CLASS_GAP_PX;
      // Footer isn't reserved up front here (mirrors paginateBlocks' same
      // choice) - reserving it on every chunk would waste a footer's worth
      // of space on every non-last chunk of a spilled class. Whether it
      // actually fits alongside THIS chunk's rows is resolved below, once
      // it's known this chunk reaches the group's last row.
      const rowBudgetPx = remainingPx - gapPx - headingOverheadPx;

      // If this is a fresh column and even the budget above doesn't cover
      // one row (a class bigger than a whole column), there's nothing more
      // to do here - the `chunkRows.length > 0` guard below still forces at
      // least one row through regardless, so this always makes progress.

      const chunkRows: Record<string, any>[] = [];
      let usedPx = 0;
      while (rowIndex < groupRowsData.length) {
        const heightPx = measurement.rowHeightsPx[rowIndex];
        if (chunkRows.length > 0 && usedPx + heightPx > rowBudgetPx) break;
        chunkRows.push(groupRowsData[rowIndex]);
        usedPx += heightPx;
        rowIndex += 1;
      }

      const reachesGroupEnd = rowIndex >= groupRowsData.length;
      const footerFitsHere = reachesGroupEnd && usedPx + footerReservePx <= rowBudgetPx;

      chunks.push({
        groupIndex,
        rows: chunkRows,
        startsNewColumn: isFirstChunkOfColumn,
        isFirstChunkOfGroup: isFirstChunkOfThisGroup,
        isLastChunkOfGroup: footerFitsHere,
      });
      remainingPx -= gapPx + headingOverheadPx + usedPx + (footerFitsHere ? footerReservePx : 0);
      isFirstChunkOfColumn = false;
      isFirstChunkOfThisGroup = false;

      if (reachesGroupEnd && !footerFitsHere) {
        // The signature doesn't fit alongside the group's last content chunk
        // - give it a fresh column of its own (a dedicated footer-only
        // chunk) rather than pulling rows back off the chunk already packed
        // above, matching paginateBlocks' same footer-overflow handling.
        chunks.push({
          groupIndex,
          rows: [],
          startsNewColumn: true,
          isFirstChunkOfGroup: false,
          isLastChunkOfGroup: true,
        });
        remainingPx = freshColumnBudgetPx - continuationOffsetPx - footerReservePx;
        isFirstChunkOfColumn = false;
      }
    }
  });

  return chunks;
};

// ---- grid-kind measurement (id-card, admit-card) ----

type GridMeasurement = {
  // Position delta from content-top to the first card's own top - captures
  // the brand header's height AND its `margin-bottom` (index.css) in one
  // measurement, the same way table-kind's firstRowOffsetPx does.
  firstCardOffsetPx: number;
  cardRows: { heightPx: number; cardIndices: number[] }[];
};

const measureGridContainer = (container: HTMLElement, paddingTopPx: number): GridMeasurement => {
  const cards = Array.from(container.querySelectorAll<HTMLElement>(".print-page-break"));
  const containerTop = container.getBoundingClientRect().top;

  const cardRows: { heightPx: number; cardIndices: number[] }[] = [];
  let currentTop: number | null = null;

  cards.forEach((card, index) => {
    const rect = card.getBoundingClientRect();
    if (currentTop === null || Math.abs(rect.top - currentTop) > 2) {
      cardRows.push({ heightPx: rect.height, cardIndices: [index] });
      currentTop = rect.top;
    } else {
      const row = cardRows[cardRows.length - 1];
      row.heightPx = Math.max(row.heightPx, rect.height);
      row.cardIndices.push(index);
    }
  });

  const firstCardOffsetPx = cards[0]
    ? cards[0].getBoundingClientRect().top - containerTop - paddingTopPx
    : 0;

  return { firstCardOffsetPx, cardRows };
};

const paginateGrid = (measurement: GridMeasurement, availableHeightPx: number): number[][] => {
  const safetyPx = availableHeightPx * SAFETY_MARGIN_RATIO;
  const firstPageBudgetPx = availableHeightPx - measurement.firstCardOffsetPx - safetyPx;
  const continuationPageBudgetPx = availableHeightPx - safetyPx;

  const blocks: MeasuredBlock[] = measurement.cardRows.map((row, i) => ({
    id: String(i),
    heightPx: row.heightPx,
  }));

  const pageIdGroups = paginateBlocks(blocks, { firstPageBudgetPx, continuationPageBudgetPx });

  return pageIdGroups.map((ids) => ids.flatMap((id) => measurement.cardRows[Number(id)].cardIndices));
};

// ---- blocks-kind measurement (marksheet, certificate, testimonial,
// transfer-letter): each row is its own independent physical document that
// almost always fits one page, but must flow onto a continuation page
// instead of being clipped when it doesn't. ----

type RecordPage = {
  isFirstPage: boolean;
  isLastPage: boolean;
  bodyTextOverride?: string;
};

const measureAndSplitRecord = (
  container: HTMLElement,
  paddingTopPx: number,
  verticalPaddingPx: number,
  firstPageBudgetPx: number,
  continuationBudgetPx: number,
): RecordPage[] => {
  const containerTop = container.getBoundingClientRect().top;
  const naturalHeightPx = container.getBoundingClientRect().height - verticalPaddingPx;

  if (naturalHeightPx <= firstPageBudgetPx) {
    return [{ isFirstPage: true, isLastPage: true }];
  }

  const footerEl = getVisibleSignatureEl(container);
  const bodyEl = container.querySelector<HTMLElement>(".report-block-body");
  const contentOnlyHeightPx = footerEl
    ? footerEl.getBoundingClientRect().top - containerTop - paddingTopPx
    : naturalHeightPx;
  // The gap between content and footer (from the footer's own `mt-*`
  // margin, e.g. LetterDocument's footer) collapses into the space BEFORE
  // the footer's box rather than being part of its own measured height, so
  // "total natural height minus content-only height" is what actually needs
  // reserving - not just footerEl's own getBoundingClientRect().height.
  const footerReservePx = footerEl ? naturalHeightPx - contentOnlyHeightPx : 0;

  if (!bodyEl) {
    // No splittable free-text body (marksheet's fixed heading/info/table
    // sequence) - the only thing that can move to a continuation page is
    // the footer/signature block.
    if (contentOnlyHeightPx <= firstPageBudgetPx) {
      return [
        { isFirstPage: true, isLastPage: false },
        { isFirstPage: false, isLastPage: true },
      ];
    }
    // Even the content alone doesn't fit and there's no text block left to
    // split further - render it whole rather than silently losing data.
    return [{ isFirstPage: true, isLastPage: true }];
  }

  const fullBodyText = bodyEl.textContent || "";
  const headingHeightPx = bodyEl.getBoundingClientRect().top - containerTop - paddingTopPx;

  const measure = (candidate: string) => {
    const original = bodyEl.textContent;
    bodyEl.textContent = candidate;
    const height = bodyEl.getBoundingClientRect().height;
    bodyEl.textContent = original;
    return height;
  };

  const pages: RecordPage[] = [];
  let remainder = fullBodyText;
  let isFirst = true;

  for (;;) {
    const pageBudgetPx = isFirst ? firstPageBudgetPx - headingHeightPx : continuationBudgetPx;
    const budgetWithFooterPx = pageBudgetPx - footerReservePx;

    if (measure(remainder) <= budgetWithFooterPx) {
      pages.push({ isFirstPage: isFirst, isLastPage: true, bodyTextOverride: remainder });
      break;
    }

    const { fits, remainder: rest } = splitTextToFit(remainder, pageBudgetPx, measure);

    if (!rest || rest === remainder) {
      // Couldn't make forward progress (budget smaller than a single word) -
      // stop here instead of looping forever.
      pages.push({ isFirstPage: isFirst, isLastPage: true, bodyTextOverride: remainder });
      break;
    }

    pages.push({ isFirstPage: isFirst, isLastPage: false, bodyTextOverride: fits });
    remainder = rest;
    isFirst = false;
  }

  return pages;
};

const PaginatedReportPreview = ({
  loading,
  report,
  rows: rawRows,
  selectedDivisionName = "",
  selectedDivisionId = null,
  selectedClassName = "",
  repeatTableHeader = false,
  hideSignature = true,
  hideBrandHeader = false,
  paperSize: sheetPaperSize,
  orientation: sheetOrientation,
  margins: marginsProp,
  emptyMessage,
}: PaginatedReportPreviewProps) => {
  // Printed pages follow the institution default language (and its direction);
  // the "preparing" notice is on-screen chrome in the user UI language.
  const ui = useText(reportUiText);
  const { lang: printLang, dir: printDir } = usePrintLang();
  // A4 ল্যান্ডস্কেপে মার্কশিট = এক কাগজে ২টি A5 (পোর্ট্রেট) মার্কশিট পাশাপাশি। প্রতিটি মার্কশিট
  // এখানে A5 পোর্ট্রেট "লজিক্যাল পাতা" - পেজিনেশন/মাপ/ফন্ট সব A5-এর মতোই হয়; শুধু ভৌত কাগজ
  // (প্রিভিউ স্কেল, প্রিন্ট সাইজ) sheetPaperSize/sheetOrientation থেকে আসে।
  // প্রবেশপত্রও একইভাবে: A4 ল্যান্ডস্কেপ = ২টি A5 পোর্ট্রেট পাতা পাশাপাশি, প্রতিটিতে উপর-নিচ ২টি প্রবেশপত্র (মোট ৪টি)।
  // A5 ল্যান্ডস্কেপেও একই: ২টি A5 পোর্ট্রেট পাতা ০.৭০৫ স্কেলে ছোট করে (প্রতিটি ১০৫×১৪৮মিমি টাইলে) পাশাপাশি।
  // প্রবেশপত্র/নিয়মাবলী শুধু A4 ল্যান্ডস্কেপে ২-আপ; A5 ল্যান্ডস্কেপে ঠিক ১টি (১০০% মাপে) - মার্কশিটের নিয়ম আলাদা।
  // আইডি কার্ডও A4 ল্যান্ডস্কেপে "একক শিক্ষার্থী" মোডে একই: দুই A5 পোর্ট্রেট পাতা পাশাপাশি, প্রতিটিতে একজনের
  // (দুই পাশ হলে উপরে সামনে + নিচে পিছনে)। "সকল শিক্ষার্থী" মোডে কাগজ নিজেই ঘরে ভাগ হয়, তাই ২-আপ নয়।
  const idCardSingleMode = useSelectedTemplateOverrideStore((s) => s.cardsPerPage) === "1";
  const marksheetTwoUp = isTwoUpSheet(report.printable, sheetPaperSize, sheetOrientation, idCardSingleMode);
  const twoUpTile = sheetPaperSize === "a4" ? TWO_UP_TILE_A4 : TWO_UP_TILE_A5;
  const paperSize: PaperSize = marksheetTwoUp ? "a5" : sheetPaperSize;
  const orientation: Orientation = marksheetTwoUp ? "portrait" : sheetOrientation;
  // টাইপোগ্রাফি প্রোফাইল (data-paper-size/data-orientation + density): ফন্ট সাইজের CSS এগুলো
  // দেখেই বসে, ভৌত পাতার মাপ নয় (সেটা html[data-print-size]-এ)। ২ কলামের স্বাক্ষর ও নম্বরপত্রে
  // A5 ল্যান্ডস্কেপের প্রস্থ (২১০মিমি) A4 পোর্ট্রেটের সমান - তাই প্রতিটি কলাম হুবহু A4 পোর্ট্রেটের
  // মাপের ফন্টে ছাপা হয়; শুধু পাতার উচ্চতা (পেজিনেশন) আসল A5 ল্যান্ডস্কেপের।
  const twoColA4Type =
    report.pageColumns === 2 && paperSize === "a5" && orientation === "landscape";
  const typePaperSize: PaperSize = twoColA4Type ? "a4" : paperSize;
  const typeOrientation: Orientation = twoColA4Type ? "portrait" : orientation;
  // "একাডেমিক ট্রান্সক্রিপ্ট" মার্কশিট: নকশা-করা বর্ডার মার্জিনের (ডিফল্ট ০) ভেতরের পুরো জায়গা জুড়ে - ব্র্যান্ড হেডার/ব্যাকগ্রাউন্ড বন্ধ।
  const selectedDesignId = useSelectedTemplateOverrideStore((s) => s.templateId);
  const fullBleedMarksheet = isTranscriptMarksheet(report.printable, selectedDesignId);
  // কাস্টম হেডার/ফুটারের ছবি থাকলে ইউজারের মার্জিন ছবিসহ পুরো পাতাকে সরায়, আর লেখার চারপাশে তার
  // ভেতরে স্বাভাবিক মার্জিনটুকু যোগ হয় (ছবি শুধু সেই ভেতরের অংশটুকু পেরিয়ে যায় - --report-bleed-*)।
  const imageBleed = useBrandingStore((s) => usesImageBleed(report, s.branding)) && !fullBleedMarksheet;
  // হেডারের ছবি থাকলে "নিচ" মার্জিন পাতার নিচে নয়, হেডারের ঠিক নিচে ফাঁক দেয় (--report-header-gap)।
  const bottomIsHeaderGap = useBrandingStore((s) => bottomMarginIsHeaderGap(report, s.branding));
  const headerGapMm = bottomIsHeaderGap ? marginsProp?.bottom ?? 0 : 0;
  const { margins, userMargins } = useMemo(() => {
    const zero: PageMargins = { top: 0, right: 0, bottom: 0, left: 0 };
    const same = (m: PageMargins) => ({ margins: m, userMargins: m });
    // ২-আপ মোডে ইউজারের মার্জিন প্রতিটি অর্ধেকের চার দিকে বসে। অর্ধেক পাতা ছোট করে আঁকা হলে (A5 কাগজ)
    // সেই স্কেল দিয়ে ভাগ - ছাপায় যেন ঠিক যত মিমি দেওয়া তত মিমিই হয়।
    if (marksheetTwoUp) {
      const m =
        marginsProp ??
        getReportDefaultMargins(sheetPaperSize, report.printable, selectedDesignId, false, { twoUp: true });
      const k = twoUpTile.scale;
      return same({ top: m.top / k, right: m.right / k, bottom: m.bottom / k, left: m.left / k });
    }
    const base = getDefaultPageMargins(paperSize);
    if (!imageBleed) return same(marginsProp ?? (fullBleedMarksheet ? zero : base));
    const asked = marginsProp ?? zero;
    const user = bottomIsHeaderGap ? { ...asked, bottom: 0 } : asked;
    return {
      userMargins: user,
      margins: {
        top: user.top + base.top,
        right: user.right + base.right,
        bottom: user.bottom + base.bottom,
        left: user.left + base.left,
      },
    };
  }, [
    fullBleedMarksheet,
    marksheetTwoUp,
    twoUpTile,
    marginsProp,
    paperSize,
    sheetPaperSize,
    report.printable,
    selectedDesignId,
    imageBleed,
    bottomIsHeaderGap,
  ]);
  // ফুটারের ছবি সবসময় কাগজের নিচেই থাকে।
  const footerBottomMm = imageBleed ? 0 : userMargins.bottom;
  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [previewScale, setPreviewScale] = useState(1);
  const [resolvedPages, setResolvedPages] = useState<ResolvedPage[] | null>(null);
  // True once pagination has been measured AFTER fonts finished loading (see
  // the effect below) - not just after the synchronous first pass, which
  // can run against fallback-font metrics and produce a different row count
  // than the font that actually ends up painted. `data-report-ready` (what
  // the server-side PDF export's Playwright script waits for, see
  // report-export.service.ts) must not fire on that first, possibly-wrong
  // pass - a real, reproduced bug: the exported PDF's per-page footer
  // ("পৃষ্ঠা: X/Y") would end up positioned right under a shorter/taller
  // block of content than the page was actually paginated for.
  const [pagesSettled, setPagesSettled] = useState(false);
  // Sync initial value (not always-false) so a font that's already loaded -
  // every mount after the first - never hides the pages for even one frame.
  const [fontReady, setFontReady] = useState(isReportFontLoaded);

  useEffect(() => {
    if (fontReady) return;

    let cancelled = false;
    const markReady = () => {
      if (!cancelled) setFontReady(true);
    };
    const timer = window.setTimeout(markReady, REPORT_FONT_MAX_WAIT_MS);
    document.fonts.load(REPORT_FONT_PROBE, REPORT_FONT_SAMPLE).then(markReady, markReady);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fontReady]);

  // স্বাক্ষরপত্র, নম্বরপত্র ও স্বাক্ষর-নম্বরপত্র print one table PER SUBJECT
  // ("সকল কিতাব" = প্রতিটি কিতাবের আলাদা পাতা), not one wide table with a
  // subject column each - so each incoming student row is expanded
  // into one row per subject before grouping/pagination ever sees it. Every
  // other printable type passes rows through untouched.
  const rows = useMemo(
    () =>
      isPerSubjectExamSheet(report.printable)
        ? expandRowsBySubject(rawRows)
        : rawRows,
    [rawRows, report.printable],
  );

  const cardsPerPageOption = useSelectedTemplateOverrideStore((s) => s.cardsPerPage);
  // আইডি কার্ডের পিছনের পাতা বাছা থাকলে গ্রিডের ঘর/শিটের বিন্যাস বদলায় - পুনঃমাপের জন্য নিচের deps-এ আছে।
  const idCardBackId = useSelectedTemplateOverrideStore((s) => s.idCardBackId);

  const savedBranding = useBrandingStore((s) => s.branding);
  // ডকুমেন্টের নিজের ডিজাইন আছে - রিপোর্টের কাস্টম হেডার/ফুটার (ও তার জায়গা) সেখানে বাদ।
  const isDocument = isDocumentPrintable(report.printable);
  const branding = useMemo(
    () => (isDocument ? getDocumentBranding(savedBranding) : savedBranding),
    [isDocument, savedBranding],
  );
  // কাস্টম হেডার ছবির উচ্চতা তার অনুপাত থেকে আসে - জানা হলে পাতা আবার ভাগ হয় (নিচের deps)।
  const { aspect: headerAspect, settled: headerSettled } = useImageAspect(getCustomHeaderImage(branding));
  // মার্কশিট সেটিং-এ "ওয়াটারমার্ক দেখাবে" বন্ধ থাকলে সাধারণ মার্কশিটেও ওয়াটারমার্ক নয়।
  // প্রবেশপত্র/আইডি কার্ড: পাতার মাঝে একটি ওয়াটারমার্ক নয় (একাধিক কার্ডের পাতায় সেটা কার্ডগুলোর মাঝে পড়ে) -
  // প্রতিটি কার্ডের মাঝে আলাদা ওয়াটারমার্ক CardSheet নিজেই আঁকে।
  const hideMarksheetWatermark =
    (report.printable === "marksheet" && !isMarksheetWatermarkVisible(branding?.marksheet_fields)) ||
    isAdmitCardSheet(report.printable) ||
    report.printable === "id-card";
  // "লেটারহেড" print mode: the physical paper is already pre-printed at a
  // press, so nothing decorative (logo/background/watermark/header/footer)
  // should print - only the main content text.
  const isLetterhead =
    !!branding?.report_header_footer_enabled && branding?.report_print_mode === "letterhead";

  const config = getPrintableConfig(report);
  // id-card (one student / "প্রতি পাতায় ১টি") and admit-card render as "sheets":
  // each page is split into equal cells and every card is scaled to sit
  // centered in its own cell. Sheet pages are pure arithmetic (rows / perSheet)
  // so they need no off-screen measurement. null = the ordinary flow grid.
  // আইডি কার্ডে কাগজ (মার্জিনসহ) সমান ঘরে ভাগ হয় (প্রবেশপত্রের মতো) - কয়টি ঘর আঁটে তা কার্ডের
  // মাপ থেকে হিসাব হয়, তাই এখানেই কার্ডের লেআউট (সামনের ডিজাইন, বা "আইডি কার্ড ব্যাক" রিপোর্টে পিছনের) লাগে।
  const isIdCard = report.printable === "id-card";
  const { settled: logoBadgeSettled } = useLogoBadge();
  const idCardSettingsLoaded = useIdCardBackStore((s) => s.loaded);
  const idCardTemplateId = useSelectedTemplateOverrideStore((s) => s.templateId);
  const idCardFront = useDocumentLayout("ID_CARD", isIdCard && !report.backOnly ? idCardTemplateId : null).layout;
  const idCardBack = useBackLayout(isIdCard && report.backOnly ? (idCardBackId ?? DEFAULT_ID_CARD_BACK_ID) : null);
  const idCardLayout = report.backOnly ? idCardBack : idCardFront;
  // পুরস্কার বই-লেবেলও আইডি কার্ডের মতো কাগজ-ভাগ করা শিট - ঘর-সংখ্যা লেবেলের ডিজাইনের মাপ থেকে।
  const isBookLabel = report.printable === "book-label";
  const bookLabelLayout = useDocumentLayout("BOOK_LABEL", isBookLabel ? idCardTemplateId : null).layout;
  const gridCardLayout = isBookLabel ? bookLabelLayout : idCardLayout;
  const idCardGridCount = useMemo(() => {
    if (!(isIdCard || isBookLabel) || !gridCardLayout) return 1;
    // মার্জিনের ভেতরের জায়গা ভাগ হয় - CardSheet-এর সাথে একই হিসাব।
    const grid = computeContentGrid(
      getPaperWidthMm(paperSize, orientation) - margins.left - margins.right,
      getPaperHeightMm(paperSize, orientation) - margins.top - (margins.bottom + getFooterBandReserveMm(branding)),
      gridCardLayout.width * PX_TO_MM,
      gridCardLayout.height * PX_TO_MM,
    );
    return grid.cols * grid.rows;
  }, [isIdCard, isBookLabel, gridCardLayout, paperSize, orientation, margins, branding]);
  const cardsPerSheet =
    config.kind === "grid"
      ? resolveCardsPerSheet(
          report.printable,
          cardsPerPageOption,
          rows.length,
          paperSize,
          orientation,
          false,
          idCardGridCount,
        )
      : null;
  // Marksheet always carries the madrasa logo/name header even on the
  // "ডকুমেন্ট সমূহ" page (hideBrandHeader=true there) - unlike id-card/
  // admit-card/certificate etc. which already brand themselves via their
  // own document-designer template, the marksheet's hardcoded fallback
  // layout (MarksheetList) has no such built-in branding of its own.
  // Letterhead no longer excludes the brand header here - ReportBrandHeader
  // itself renders a blank HEADER_BAND_MM-tall spacer in that mode (instead
  // of the logo/name/address or a custom image), so the space is still
  // correctly reserved via the exact same measured-DOM-height mechanism as
  // every other header variant.
  // notice-board joins marksheet here for the same reason a wall notice
  // needs the letterhead (madrasa name/address/logo) to always show, even
  // though this whole report page otherwise hides it via hideBrandHeader.
  // নোটিশ বোর্ডে মাদরাসা প্যাড (NoticePadFrame) বাছা থাকলে প্যাডই হেডার/ফুটার/ওয়াটারমার্ক আঁকে -
  // তাই সাধারণ ব্র্যান্ড হেডার, ফুটার, ব্যাকগ্রাউন্ড ও ওয়াটারমার্ক বন্ধ (নাহলে দুই হেডার একসাথে ছাপা হতো)।
  const noticePadDesign = useNoticeBoardReportStore((s) => s.padDesign);
  const usesNoticePad = report.printable === "notice-board" && noticePadDesign !== "plain";
  const showBrandAtAll =
    !usesNoticePad &&
    !fullBleedMarksheet &&
    (report.printable === "marksheet" || report.printable === "notice-board" || !hideBrandHeader) &&
    report.printable !== "id-card";
  // Each marksheet is a standalone per-student document, so every one carries
  // the madrasa name/address header - not just the report's very first page.
  const brandOnEveryRecord = report.printable === "marksheet";
  const columnsPerPage = config.columnsPerPage ?? 1;
  const horizontalPaddingPx = (margins.left + margins.right) * MM_TO_CSS_PX;
  // Content width of ONE column in a columnsPerPage:2 report - the page's
  // full content width (paper width minus its own left/right padding) split
  // in half around the divider gap. Off-screen measurement below renders at
  // this width (not the full page width) so wrapped student names measure
  // the same row height they'll actually take up in the narrower column.
  const columnContentWidthPx =
    columnsPerPage === 2
      ? (getPaperWidthPx(paperSize, orientation) - horizontalPaddingPx - TWO_COLUMN_GAP_PX) / 2
      : null;
  const measurementWidthPx =
    columnsPerPage === 2 && columnContentWidthPx !== null
      ? columnContentWidthPx + horizontalPaddingPx
      : getPaperWidthPx(paperSize, orientation);

  const groups = useMemo(() => {
    if (config.kind !== "table" || !rows.length) return [];
    return groupRows(rows, config.getGroupKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, report.printable, config.kind]);

  type MeasureTarget = {
    key: string;
    rows: Record<string, any>[];
    showBrand: boolean;
    density: ReportDensity;
    // Defaults to true/true (a group/record's natural full render) for
    // every target except the continuation-offset probe below, which needs
    // isFirstPage=false to measure what a REAL continuation page's top
    // overhead actually is instead of guessing a fixed px value.
    isFirstPage?: boolean;
    isLastPage?: boolean;
    resultStats?: ResultStats;
    subjectSourceRows?: Record<string, any>[];
  };

  const CONTINUATION_PROBE_KEY = "table-continuation-probe";

  const measureTargets: MeasureTarget[] = useMemo(() => {
    if (loading || !rows.length) return [];

    if (config.kind === "table") {
      // Includes resultStats so the off-screen measurement reflects the
      // stats box's real height - otherwise firstRowOffsetPx would be
      // under-measured and the real first page's table could start too high,
      // colliding with the box actually rendered above it.
      const tableTargets = groups.map((groupRowsData, i) => ({
        key: `table-${i}`,
        rows: groupRowsData,
        showBrand: showBrandAtAll,
        density: getDensity(report, groupRowsData, typePaperSize, typeOrientation),
        resultStats:
          report.printable === "academic-result" ? getResultStats(groupRowsData) : undefined,
        subjectSourceRows: groupRowsData,
      }));

      // One extra off-screen probe (not tied to any real group) rendered
      // with isFirstPage=false so the effect can measure exactly how much
      // top overhead a continuation page has - reading it from the DOM
      // instead of assuming every table-kind component uses the same
      // hardcoded margin utility.
      //
      // When the column heading repeats on every page, a continuation page's
      // top overhead depends on that class's own subject names (their
      // vertical text sets the header height), so each class gets its own
      // probe. Otherwise one shared probe is enough.
      if (repeatTableHeader && report.printable === "academic-result") {
        return [
          ...tableTargets,
          ...groups.map((groupRowsData, i) => ({
            key: `${CONTINUATION_PROBE_KEY}-${i}`,
            rows: [groupRowsData[0]],
            showBrand: false,
            density: getDensity(report, groupRowsData, typePaperSize, typeOrientation),
            isFirstPage: false,
            isLastPage: false,
            subjectSourceRows: groupRowsData,
          })),
        ];
      }

      return [
        ...tableTargets,
        {
          key: CONTINUATION_PROBE_KEY,
          rows: [rows[0]],
          showBrand: false,
          density: getDensity(report, groups[0] ?? rows, typePaperSize, typeOrientation),
          isFirstPage: false,
          isLastPage: false,
        },
      ];
    }

    if (config.kind === "grid") {
      if (cardsPerSheet) return [];
      return [{ key: "grid", rows, showBrand: showBrandAtAll, density: "comfortable" }];
    }

    // "single" always renders as exactly one page from the full row set (see
    // the runMeasurement effect below) with no per-row/per-group height
    // measurement needed to decide that.
    if (config.kind === "single") return [];

    return rows.map((row, i) => ({
      key: `blocks-${i}`,
      rows: [row],
      showBrand: showBrandAtAll && (brandOnEveryRecord || i === 0),
      density: "comfortable",
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, rows, report, paperSize, orientation, groups, config.kind, showBrandAtAll, brandOnEveryRecord, cardsPerSheet]);

  useLayoutEffect(() => {
    if (loading || !rows.length) {
      setResolvedPages(null);
      setPagesSettled(true); // nothing to paginate - not blocked on font load
      return;
    }

    let cancelled = false;
    setPagesSettled(false);

    const runMeasurement = () => {
      if (cancelled) return;

      const paddingTopPx = margins.top * MM_TO_CSS_PX;
      const verticalPaddingPx = (margins.top + margins.bottom) * MM_TO_CSS_PX;
      // ReportBrandFooter is absolutely positioned (tucked into the bottom
      // margin, like the page-number footer) rather than sitting in normal
      // flow, so - unlike the header - its height is never picked up by any
      // of the firstRowOffsetPx/firstCardOffsetPx/footerReservePx DOM
      // measurements below. Reserve it here instead, the one place that
      // feeds every page kind's height budget, whenever it will actually
      // render something - an uploaded footer image, letterhead's blank
      // spacer, or the default text footer (see ReportBrandFooter /
      // getFooterBandReserveMm) - never for the "enabled but nothing set
      // yet" case, which correctly stays a real zero-height blank.
      const footerBandReservedPx = fullBleedMarksheet ? 0 : getFooterBandReserveMm(branding) * MM_TO_CSS_PX;
      const availableHeightPx =
        getPaperHeightPx(paperSize, orientation) - verticalPaddingPx - footerBandReservedPx;

      const nextPages: ResolvedPage[] = [];
      let globalStartIndex = 0;
      let isVeryFirstPage = true;

      if (config.kind === "table") {
        const getContinuationOffsetPx = (groupIndex: number) => {
          const probeContainer =
            measureRefs.current.get(`${CONTINUATION_PROBE_KEY}-${groupIndex}`) ??
            measureRefs.current.get(CONTINUATION_PROBE_KEY);
          return probeContainer
            ? measureTableGroupContainer(probeContainer, paddingTopPx).firstRowOffsetPx
            : CONTINUATION_TOP_OFFSET_PX;
        };
        const continuationOffsetPx = getContinuationOffsetPx(0);

        if (columnsPerPage === 2) {
          const measurements = groups.map((_, groupIndex) => {
            const container = measureRefs.current.get(`table-${groupIndex}`);
            return container ? measureTableGroupContainer(container, paddingTopPx) : null;
          });

          if (measurements.every((m): m is TableGroupMeasurement => m !== null)) {
            const chunks = packColumnsAcrossGroups(groups, measurements, availableHeightPx, continuationOffsetPx);

            chunks.forEach((chunk, chunkIndex) => {
              const groupRowsData = groups[chunk.groupIndex];
              const resultStats =
                report.printable === "academic-result" ? getResultStats(groupRowsData) : undefined;

              nextPages.push({
                key: `${report.key}-table-${chunk.groupIndex}-${chunkIndex}`,
                rows: chunk.rows,
                startIndex: globalStartIndex,
                isFirstPageOfGroup: chunk.isFirstChunkOfGroup,
                isFirstPage: chunk.isFirstChunkOfGroup,
                isLastPage: chunk.isLastChunkOfGroup,
                density: getDensity(report, groupRowsData, typePaperSize, typeOrientation),
                resultStats,
                groupRows: groupRowsData,
                startsNewColumn: chunk.startsNewColumn,
              });
              globalStartIndex += chunk.rows.length;
            });
          }
        } else {
          groups.forEach((groupRowsData, groupIndex) => {
            const container = measureRefs.current.get(`table-${groupIndex}`);
            if (!container) return;

            const measurement = measureTableGroupContainer(container, paddingTopPx);
            const producedPages = paginateTableGroup(
              measurement,
              groupRowsData,
              availableHeightPx,
              getContinuationOffsetPx(groupIndex),
              report.printable === "academic-result" ? MIN_LAST_PAGE_RESULT_ROWS : 0,
            );
            const resultStats =
              report.printable === "academic-result" ? getResultStats(groupRowsData) : undefined;

            producedPages.forEach((pageRows, pageIndexInGroup) => {
              nextPages.push({
                key: `${report.key}-table-${groupIndex}-${pageIndexInGroup}`,
                rows: pageRows,
                startIndex: globalStartIndex,
                isFirstPageOfGroup: pageIndexInGroup === 0,
                isFirstPage: pageIndexInGroup === 0,
                isLastPage: pageIndexInGroup === producedPages.length - 1,
                density: getDensity(report, groupRowsData, typePaperSize, typeOrientation),
                resultStats,
                groupRows: groupRowsData,
              });
              globalStartIndex += pageRows.length;
            });
          });
        }
      } else if (config.kind === "grid" && cardsPerSheet) {
        for (let start = 0, pageIndex = 0; start < rows.length; start += cardsPerSheet, pageIndex += 1) {
          nextPages.push({
            key: `${report.key}-sheet-${pageIndex}`,
            rows: rows.slice(start, start + cardsPerSheet),
            startIndex: start,
            isFirstPageOfGroup: pageIndex === 0,
            isFirstPage: true,
            isLastPage: true,
            density: "comfortable",
          });
        }
      } else if (config.kind === "grid") {
        const container = measureRefs.current.get("grid");
        if (container) {
          const measurement = measureGridContainer(container, paddingTopPx);
          const producedPages = paginateGrid(measurement, availableHeightPx);

          producedPages.forEach((cardIndices, pageIndex) => {
            nextPages.push({
              key: `${report.key}-grid-${pageIndex}`,
              rows: cardIndices.map((i) => rows[i]),
              startIndex: 0,
              isFirstPageOfGroup: pageIndex === 0,
              isFirstPage: true,
              isLastPage: true,
              density: "comfortable",
            });
          });
        }
      } else if (config.kind === "single") {
        // admit-card-with-rules: always exactly one page (the exam rules
        // notice), never one page per student - see ReportContent's routing
        // for this printable and AdmitCardRulesPage.
        // A4 ল্যান্ডস্কেপে (দুই A5 অর্ধেক) নিয়মাবলী দুই অর্ধেকেই ছাপা হয় - পাতা দ্বিগুণ।
        const copies = marksheetTwoUp && report.printable === "admit-card-with-rules" ? 2 : 1;
        for (let copy = 0; copy < copies; copy += 1) {
          nextPages.push({
            key: copy === 0 ? `${report.key}-single` : `${report.key}-single-${copy + 1}`,
            rows,
            startIndex: 0,
            isFirstPageOfGroup: true,
            isFirstPage: true,
            isLastPage: true,
            density: "comfortable",
          });
        }
      } else {
        const continuationBudgetPx = availableHeightPx - CONTINUATION_TOP_OFFSET_PX;
        const firstContainer = measureRefs.current.get("blocks-0");
        const brandHeightPx =
          showBrandAtAll && firstContainer
            ? firstContainer.querySelector(".report-brand-header")?.getBoundingClientRect().height ?? 0
            : 0;

        rows.forEach((row, rowIndex) => {
          const container = measureRefs.current.get(`blocks-${rowIndex}`);
          if (!container) return;

          const firstPageBudgetPx =
            rowIndex === 0 || brandOnEveryRecord ? availableHeightPx - brandHeightPx : availableHeightPx;
          const recordPages = measureAndSplitRecord(
            container,
            paddingTopPx,
            verticalPaddingPx,
            firstPageBudgetPx,
            continuationBudgetPx,
          );

          recordPages.forEach((recordPage, pageIndexInRecord) => {
            nextPages.push({
              key: `${report.key}-blocks-${rowIndex}-${pageIndexInRecord}`,
              rows: [row],
              startIndex: 0,
              isFirstPageOfGroup: isVeryFirstPage,
              isFirstPage: recordPage.isFirstPage,
              isLastPage: recordPage.isLastPage,
              density: "comfortable",
              bodyTextOverride: recordPage.bodyTextOverride,
            });
            isVeryFirstPage = false;
          });
        });
      }

      setResolvedPages(
        nextPages.length
          ? nextPages
          : [
              {
                key: `${report.key}-empty`,
                rows: [],
                startIndex: 0,
                isFirstPageOfGroup: true,
                isFirstPage: true,
                isLastPage: true,
                density: "comfortable",
              },
            ],
      );
    };

    runMeasurement();

    if (typeof document !== "undefined" && "fonts" in document) {
      document.fonts.ready
        .then(() => {
          if (cancelled) return;
          runMeasurement();
          setPagesSettled(true);
        })
        .catch(() => {
          if (!cancelled) setPagesSettled(true);
        });
    } else {
      setPagesSettled(true);
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loading,
    rows,
    report,
    paperSize,
    orientation,
    margins,
    groups,
    config.kind,
    showBrandAtAll,
    brandOnEveryRecord,
    measureTargets,
    cardsPerSheet,
    idCardBackId,
    branding,
    headerAspect,
    repeatTableHeader,
    hideSignature,
  ]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateScale = () => {
      const availableWidth = Math.max(240, viewport.clientWidth - 16);
      const paperWidth = getPaperWidthPx(sheetPaperSize, sheetOrientation);
      const nextScale = Math.min(1, availableWidth / paperWidth);
      setPreviewScale(Number(nextScale.toFixed(3)));
    };

    updateScale();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScale) : null;
    observer?.observe(viewport);
    window.addEventListener("resize", updateScale);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [sheetOrientation, sheetPaperSize]);

  // `.print-page-preview`'s own fixed width/height (both the screen-mode
  // rule and the `@media print` one, in index.css) only apply under
  // `html[data-print-size][data-print-orientation]` - normally set by
  // DataExportPrintActions' applyPreviewSettings effect. The standalone
  // print route (ReportShell's printMode, what the server-side PDF export
  // in report-export.service.ts navigates a headless browser to) renders
  // this component directly, without DataExportPrintActions ever mounting -
  // so those attributes were never set there, `.print-page-preview` fell
  // back to an unconstrained/auto height, and the `position: absolute;
  // bottom: 2mm` page-number footer ended up anchored to that shrunk
  // height (right under the content) instead of the true physical page
  // bottom. Setting it here too - redundant with DataExportPrintActions in
  // the interactive view, but the only place that covers printMode.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-print-size", sheetPaperSize);
    document.documentElement.setAttribute("data-print-orientation", sheetOrientation);
  }, [sheetPaperSize, sheetOrientation]);

  const scaleStyle = { "--report-preview-scale": previewScale } as CSSProperties;
  // প্রবেশপত্র ২-আপ: প্রতিটি অর্ধেকের আসল মাপ টাইলের (A4 ল্যান্ডস্কেপে ১৪৮.৫ × ২১০), A5-এর ১৪৮ নয় - কার্ড
  // যাতে অর্ধেকের কিনারা পর্যন্ত ভরে।
  // প্রবেশপত্র নিজেই পুরো পাতা জুড়ে - প্রেস পেপার মোডেও ফুটারের জায়গা কেটে কার্ড ছোট করা হয় না।
  const footerReserveMm =
    fullBleedMarksheet || isAdmitCardSheet(report.printable) ? 0 : getFooterBandReserveMm(branding);
  const pageGeometry = useMemo(
    () => ({
      paperSize,
      orientation,
      margins,
      footerReserveMm,
      ...(marksheetTwoUp
        ? { paperWidthMm: twoUpTile.widthMm / twoUpTile.scale, paperHeightMm: twoUpTile.heightMm / twoUpTile.scale }
        : {}),
    }),
    [paperSize, orientation, margins, footerReserveMm, marksheetTwoUp, twoUpTile],
  );

  const statusPage: ResolvedPage = {
    key: `${report.key}-status`,
    rows: [],
    startIndex: 0,
    isFirstPageOfGroup: true,
    isFirstPage: true,
    isLastPage: true,
    density: "comfortable",
  };

  const fallbackPages: ResolvedPage[] = rows.length
    ? [
        {
          key: `${report.key}-fallback`,
          rows,
          startIndex: 0,
          isFirstPageOfGroup: true,
          isFirstPage: true,
          isLastPage: true,
          density: getDensity(report, rows, typePaperSize, typeOrientation),
          resultStats: report.printable === "academic-result" ? getResultStats(rows) : undefined,
          groupRows: rows,
        },
      ]
    : [statusPage];

  const pages = loading || !rows.length ? [statusPage] : resolvedPages ?? fallbackPages;

  // Signals "fully rendered, safe to screenshot/print" - used by the
  // server-side PDF export (see backend report-export.service.ts), which
  // navigates a headless browser to this same preview and waits for this
  // attribute before calling page.pdf(). True once either there's nothing to
  // paginate (loading finished, no rows) or the off-screen measurement pass
  // has actually produced resolvedPages - not just "loading is false", since
  // resolvedPages starts null and is filled in asynchronously after
  // `document.fonts.ready` (see the useLayoutEffect above).
  const isReportReady =
    !loading &&
    fontReady &&
    headerSettled &&
    // আইডি কার্ডের তারিখ/স্বাক্ষর সেটিং থেকে আসে - আগে PDF হলে ভুল ডিফল্ট ছাপা হতো।
    (!isIdCard || idCardSettingsLoaded) &&
    (!(isIdCard || isAdmitCardSheet(report.printable)) || logoBadgeSettled) &&
    (rows.length === 0 || (resolvedPages !== null && pagesSettled));

  // columnsPerPage:2 only: fold the flat chunk sequence back into columns
  // (a column can hold several stacked chunks when classes packed together -
  // see packColumnsAcrossGroups) so each one renders as a vertical stack
  // inside its own column div, sharing a single letterhead at the top.
  const twoColColumns =
    columnsPerPage === 2
      ? pages.reduce<ResolvedPage[][]>((columns, page) => {
          if (page.startsNewColumn || columns.length === 0) columns.push([page]);
          else columns[columns.length - 1].push(page);
          return columns;
        }, [])
      : null;

  // marksheetTwoUp only: ২টি করে A5 লজিক্যাল পাতা এক ভৌত A4 ল্যান্ডস্কেপ কাগজে।
  const twoUpSheets = marksheetTwoUp
    ? Array.from({ length: Math.ceil(pages.length / 2) }, (_, i) => pages.slice(i * 2, i * 2 + 2))
    : null;

  const renderPageSection = (page: ResolvedPage, pageIndex: number, className: string) => {
    const showsBrandHeader =
      showBrandAtAll && (page.isFirstPageOfGroup || (brandOnEveryRecord && page.isFirstPage));

    return (
      <section
        key={page.key}
        className={
          // প্রিন্টের সময় DataExportPrintActions শুধু ইউজারের মার্জিন বসায়, আর ২-আপ অর্ধেকে CSS-এর নিজস্ব
          // প্যাডিং আছে - দুই ক্ষেত্রেই এখানকার আসল প্যাডিং যেন জেতে।
          marksheetTwoUp || imageBleed ? `${className} report-own-margins` : className
        }
        data-report={report.printable || "table"}
        data-paper-size={typePaperSize}
        data-orientation={typeOrientation}
        data-density={page.density}
        style={
          {
            padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
            "--report-margin-top": `${userMargins.top}mm`,
            "--report-bleed-top": `${margins.top - userMargins.top}mm`,
            "--report-margin-bottom": `${footerBottomMm}mm`,
            "--report-header-gap": `${headerGapMm}mm`,
            "--report-bleed-bottom": `${margins.bottom - userMargins.bottom}mm`,
            "--report-margin-left": `${userMargins.left}mm`,
            "--report-bleed-left": `${margins.left - userMargins.left}mm`,
            "--report-margin-right": `${userMargins.right}mm`,
            "--report-bleed-right": `${margins.right - userMargins.right}mm`,
            "--report-page-padding": `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
            // ব্র্যান্ড ফুটারের জায়গা - নিচে-বসা স্বাক্ষর (সাধারণ মার্কশিট) যেন ফুটারের ওপর না পড়ে।
            "--report-footer-reserve": `${usesNoticePad || fullBleedMarksheet ? 0 : getFooterBandReserveMm(branding)}mm`,
          } as CSSProperties
        }
      >
        {!isLetterhead && !usesNoticePad && !fullBleedMarksheet && (
          <>
            <ReportBackground />
            {!hideMarksheetWatermark && <ReportWatermark />}
          </>
        )}
        {!usesNoticePad && !fullBleedMarksheet && <ReportBrandFooter brandingOverride={branding} />}
        {showsBrandHeader && <ReportBrandHeader brandingOverride={branding} />}
        <div className="report-content-body">
          <ReportContent
            loading={loading}
            report={report}
            rows={page.rows}
            selectedDivisionName={selectedDivisionName}
            selectedDivisionId={selectedDivisionId}
            repeatTableHeader={repeatTableHeader}
            hideSignature={hideSignature}
            selectedClassName={selectedClassName}
            startIndex={page.startIndex}
            isFirstPage={page.isFirstPage}
            isLastPage={page.isLastPage}
            cardsPerSheet={cardsPerSheet}
            bodyTextOverride={page.bodyTextOverride}
            resultStats={page.resultStats}
            subjectSourceRows={page.groupRows}
            emptyMessage={emptyMessage}
          />
        </div>
      </section>
    );
  };

  return (
    <PageGeometryContext.Provider value={pageGeometry}>
      {measureTargets.length > 0 && (
        <div
          aria-hidden="true"
          lang={printLang}
          dir={printDir}
          style={{ position: "fixed", top: 0, left: "-99999px", visibility: "hidden" }}
        >
          {measureTargets.map((target) => (
            <div
              key={target.key}
              ref={(el) => {
                if (el) measureRefs.current.set(target.key, el);
                else measureRefs.current.delete(target.key);
              }}
              className="print-page-preview report-print-page bg-white"
              data-report={report.printable || "table"}
              data-paper-size={typePaperSize}
              data-orientation={typeOrientation}
              data-density={target.density}
              style={
                {
                  width: `${measurementWidthPx}px`,
                  padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
                  "--report-margin-top": `${userMargins.top}mm`,
                  "--report-bleed-top": `${margins.top - userMargins.top}mm`,
                  "--report-margin-bottom": `${footerBottomMm}mm`,
            "--report-header-gap": `${headerGapMm}mm`,
                  "--report-bleed-bottom": `${margins.bottom - userMargins.bottom}mm`,
                  "--report-margin-left": `${userMargins.left}mm`,
                  "--report-bleed-left": `${margins.left - userMargins.left}mm`,
                  "--report-margin-right": `${userMargins.right}mm`,
                  "--report-bleed-right": `${margins.right - userMargins.right}mm`,
                  height: "auto",
                  overflow: "visible",
                } as CSSProperties
              }
            >
              {target.showBrand && (
                <ReportBrandHeader
                  brandingOverride={branding}
                  compactMaxWidthPx={columnsPerPage === 2 ? columnContentWidthPx ?? undefined : undefined}
                  hideLogo={columnsPerPage === 2}
                />
              )}
              <div className="report-content-body">
                <ReportContent
                  loading={false}
                  report={report}
                  rows={target.rows}
                  selectedDivisionName={selectedDivisionName}
                  selectedDivisionId={selectedDivisionId}
                  repeatTableHeader={repeatTableHeader}
                  hideSignature={hideSignature}
                  selectedClassName={selectedClassName}
                  startIndex={0}
                  isFirstPage={target.isFirstPage ?? true}
                  cardsPerSheet={cardsPerSheet}
                  isLastPage={target.isLastPage ?? true}
                  resultStats={target.resultStats}
                  subjectSourceRows={target.subjectSourceRows}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        ref={viewportRef}
        className="print-preview-viewport"
        data-report-ready={isReportReady ? "true" : "false"}
      >
        {!fontReady && <div className="print-fonts-loading">{ui.preparing}</div>}
        <div
          lang={printLang}
          dir={printDir}
          className="print-area print-pages"
          style={scaleStyle}
          data-fonts-ready={fontReady ? "true" : "false"}
        >
          {columnsPerPage === 2 && twoColColumns
            ? Array.from({ length: Math.ceil(twoColColumns.length / 2) }, (_, physicalIndex) => {
                const left = twoColColumns[physicalIndex * 2];
                const right = twoColColumns[physicalIndex * 2 + 1];

                return (
                  <section
                    key={left?.[0]?.key ?? `${report.key}-2col-${physicalIndex}`}
                    className="print-page-preview report-print-page bg-white"
                    data-report={report.printable || "table"}
                    data-paper-size={typePaperSize}
                    data-orientation={typeOrientation}
                    data-density={left?.[0]?.density ?? right?.[0]?.density ?? "comfortable"}
                    style={
                      {
                        padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
                        "--report-margin-top": `${userMargins.top}mm`,
                        "--report-bleed-top": `${margins.top - userMargins.top}mm`,
                        "--report-margin-bottom": `${footerBottomMm}mm`,
            "--report-header-gap": `${headerGapMm}mm`,
                        "--report-bleed-bottom": `${margins.bottom - userMargins.bottom}mm`,
                        "--report-margin-left": `${userMargins.left}mm`,
                        "--report-bleed-left": `${margins.left - userMargins.left}mm`,
                        "--report-margin-right": `${userMargins.right}mm`,
                        "--report-bleed-right": `${margins.right - userMargins.right}mm`,
                      } as CSSProperties
                    }
                  >
                    {!isLetterhead && (
                      <>
                        <ReportBackground />
                        <ReportWatermark />
                      </>
                    )}
                    <ReportBrandFooter />
                    <div className="report-content-body flex">
                      <div style={{ width: columnContentWidthPx ?? undefined, flex: "none" }}>
                        {left?.map((chunk, chunkIndex) => (
                          <div key={chunk.key}>
                            {chunkIndex > 0 && (
                              <div
                                aria-hidden="true"
                                style={{ height: COLUMN_CLASS_GAP_PX, display: "flex", alignItems: "center" }}
                              >
                                <div style={{ width: "100%", height: 1, background: "#94a3b8" }} />
                              </div>
                            )}
                            {showBrandAtAll && chunk.isFirstPage && (
                              <ReportBrandHeader compactMaxWidthPx={columnContentWidthPx ?? undefined} hideLogo />
                            )}
                            <ReportContent
                              loading={loading}
                              report={report}
                              rows={chunk.rows}
                              selectedDivisionName={selectedDivisionName}
                              selectedDivisionId={selectedDivisionId}
                              repeatTableHeader={repeatTableHeader}
                              hideSignature={hideSignature}
                              selectedClassName={selectedClassName}
                              startIndex={chunk.startIndex}
                              isFirstPage={chunk.isFirstPage}
                              isLastPage={chunk.isLastPage}
                              bodyTextOverride={chunk.bodyTextOverride}
                              resultStats={chunk.resultStats}
                              subjectSourceRows={chunk.groupRows}
                              emptyMessage={emptyMessage}
                            />
                          </div>
                        ))}
                      </div>
                      <div
                        aria-hidden="true"
                        style={{ width: TWO_COLUMN_GAP_PX, flex: "none", display: "flex", justifyContent: "center" }}
                      >
                        <div style={{ width: 1, alignSelf: "stretch", background: "#94a3b8" }} />
                      </div>
                      <div style={{ width: columnContentWidthPx ?? undefined, flex: "none" }}>
                        {right?.map((chunk, chunkIndex) => (
                          <div key={chunk.key}>
                            {chunkIndex > 0 && (
                              <div
                                aria-hidden="true"
                                style={{ height: COLUMN_CLASS_GAP_PX, display: "flex", alignItems: "center" }}
                              >
                                <div style={{ width: "100%", height: 1, background: "#94a3b8" }} />
                              </div>
                            )}
                            {showBrandAtAll && chunk.isFirstPage && (
                              <ReportBrandHeader compactMaxWidthPx={columnContentWidthPx ?? undefined} hideLogo />
                            )}
                            <ReportContent
                              loading={loading}
                              report={report}
                              rows={chunk.rows}
                              selectedDivisionName={selectedDivisionName}
                              selectedDivisionId={selectedDivisionId}
                              repeatTableHeader={repeatTableHeader}
                              hideSignature={hideSignature}
                              selectedClassName={selectedClassName}
                              startIndex={chunk.startIndex}
                              isFirstPage={chunk.isFirstPage}
                              isLastPage={chunk.isLastPage}
                              bodyTextOverride={chunk.bodyTextOverride}
                              resultStats={chunk.resultStats}
                              subjectSourceRows={chunk.groupRows}
                              emptyMessage={emptyMessage}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                );
              })
            : twoUpSheets
              ? twoUpSheets.map((sheetPages, sheetIndex) => (
                  // ভৌত ল্যান্ডস্কেপ কাগজ: দুই টাইল (প্রতিটিতে একটি A5 পোর্ট্রেট পাতা, দরকারে স্কেল করা)
                  // + মাঝখানে কাটার রেখা। ইচ্ছাকৃতভাবে data-paper-size/data-orientation নেই - নইলে
                  // ল্যান্ডস্কেপ-নির্ভর ডিসেন্ডেন্ট CSS ভেতরের A5 পোর্ট্রেট পাতায় চুঁইয়ে পড়ত।
                  <div
                    key={sheetPages[0].key}
                    className="print-page-preview report-print-page marksheet-sheet bg-white"
                    style={
                      {
                        "--tile-w": `${twoUpTile.widthMm}mm`,
                        "--tile-h": `${twoUpTile.heightMm}mm`,
                        "--tile-scale": twoUpTile.scale,
                      } as CSSProperties
                    }
                  >
                    {sheetPages.map((page, i) => (
                      <div key={page.key} className="marksheet-tile">
                        <div className="marksheet-tile-scaler">
                          {renderPageSection(page, sheetIndex * 2 + i, "print-page-preview marksheet-half bg-white")}
                        </div>
                      </div>
                    ))}
                    {sheetPages.length < 2 && <div aria-hidden="true" className="marksheet-tile" />}
                    <div aria-hidden="true" className="marksheet-cut-line" />
                  </div>
                ))
              : pages.map((page, pageIndex) =>
                  renderPageSection(page, pageIndex, "print-page-preview report-print-page bg-white"),
                )}
        </div>
      </div>
    </PageGeometryContext.Provider>
  );
};

export default PaginatedReportPreview;
