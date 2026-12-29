import { ReportWatermark } from "../../ReportBranding";
import DocumentPreview from "@madrasha/shared-ui/src/components/DocumentDesigner/DocumentPreview";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { usePageContentBoxMm, usePageSheetMm } from "../../pagination/PageGeometryContext";
import { PX_TO_MM, computeContentGrid, computeFillScale, computePaperSplit, computeSingleScale } from "./cardSheetLayout";

type Row = Record<string, any>;

/** ওয়াটারমার্ক তথ্য-ফিল্ডের ঠিক মাঝ থেকে এতটা (কার্ডের উচ্চতার %) ওপরে - চোখে বেশি মানানসই। */
const WATERMARK_LIFT_PCT = 6;
/** আইডি কার্ডে লোগো বড় (প্রায় পুরো প্রস্থ) - তথ্য-তালিকা কার্ডের একদম নিচে, তাই বেশি তোলা, নইলে নিচে কেটে যায়। */
const ID_CARD_WATERMARK_LIFT_PCT = 10;

/** নির্দিষ্ট স্কেলে আঁকা ক্যানভাস - বাইরের বক্সের মাপ স্কেল-করা মাপেই থাকে (CSS transform লেআউট বদলায় না, তাই আলাদা র‍্যাপার)। */
export const ScaledCanvas = ({
  layout,
  row,
  scale,
  scaleY = scale,
  className,
  watermark = false,
}: {
  layout: DocumentLayout;
  row: Row;
  /** অনুভূমিক স্কেল (আর `scaleY` না দিলে উল্লম্বও)। */
  scale: number;
  /** উল্লম্ব স্কেল - পূর্ণ-জায়গা মোডে সামান্য আলাদা হতে পারে (দেখুন computeFillScale)। */
  scaleY?: number;
  className?: string;
  /** কার্ডের ঠিক মাঝে প্রতিষ্ঠানের ওয়াটারমার্ক (প্রবেশপত্র) - কার্ডের জমিনের ওপরে হালকা (multiply) করে। */
  watermark?: boolean;
}) => (
  <div
    className={className}
    style={{
      position: "relative",
      width: layout.width * scale,
      height: layout.height * scaleY,
      overflow: "hidden",
      // ভেতরের ক্যানভাস আসল মাপেই লেআউট নেয় (transform শুধু দেখায় ছোট)। Chrome প্রিন্টে overflow:hidden থাকলেও
      // সেই চওড়া মাপ গুনে পুরো পাতা ছোট করে ফেলে (A5-এ ~৮৩%) - contain দিলে গোনে না।
      contain: "strict",
      flex: "none",
    }}
  >
    {Math.abs(scaleY - scale) < 1e-6 ? (
      <DocumentPreview layout={layout} row={row} zoom={scale} />
    ) : (
      <div style={{ transform: `scaleY(${scaleY / scale})`, transformOrigin: "top left" }}>
        <DocumentPreview layout={layout} row={row} zoom={scale} />
      </div>
    )}
    {watermark && (
      <div
        className="report-card-watermark"
        data-kind={layout.kind}
        aria-hidden="true"
        // মাপ পুরো কার্ডের সমান (লোগো আগের মতোই বড়), শুধু কেন্দ্রটা সরে ডিজাইনের তথ্য-ফিল্ডের
        // জায়গার (watermarkBox) মাঝে - % এ, তাই যেকোনো স্কেলে একই জায়গায়।
        style={
          layout.watermarkBox
            ? {
                left: `${((layout.watermarkBox.x + layout.watermarkBox.width / 2) / layout.width) * 100 - 50}%`,
                top: `${((layout.watermarkBox.y + layout.watermarkBox.height / 2) / layout.height) * 100 - 50 - (layout.kind === "id-card" ? ID_CARD_WATERMARK_LIFT_PCT : WATERMARK_LIFT_PCT)}%`,
                width: "100%",
                height: "100%",
              }
            : undefined
        }
      >
        <ReportWatermark />
      </div>
    )}
  </div>
);

/**
 * সনদ/প্রত্যয়ন/ছাড়পত্র/মার্কশিটের টেমপ্লেট - পাতার কনটেন্ট-বক্সে ঠিক আঁটে এমন
 * স্কেলে (কখনো বড় নয়) এবং অনুভূমিকভাবে মাঝখানে আঁকে। ডিজাইন কাগজের চেয়ে বড়
 * হলে ডান/নিচ থেকে কেটে যাওয়ার বদলে ছোট হয়ে আঁটে।
 */
export const FittedCanvas = ({ layout, row }: { layout: DocumentLayout; row: Row }) => {
  const box = usePageContentBoxMm();
  const scale = box
    ? Math.min(box.width / (layout.width * PX_TO_MM), box.height / (layout.height * PX_TO_MM), 1)
    : 1;

  return (
    <div className="print-page-break" style={{ display: "flex", justifyContent: "center" }}>
      <ScaledCanvas layout={layout} row={row} scale={scale} />
    </div>
  );
};

type CardSheetProps = {
  layout: DocumentLayout;
  /** এই পাতার কার্ডগুলো (≤ perPage)। */
  rows: Row[];
  perPage: number;
  /** আইডি কার্ডের পিছনের পাতা - থাকলে (একক শিক্ষার্থী, "দুই পাশ") প্রথম row-র সামনে + পিছন জোড়া বেঁধে মাঝখানে বসে, পাতা ভাগ হয় না। */
  backLayout?: DocumentLayout | null;
  /** প্রবেশপত্র: কার্ড মার্জিনের ভেতরের পুরো জায়গা জুড়ে বসে (আসল মাপের চেয়ে বড়ও হয়) - মার্জিন ০ হলে
   * কাগজ/অর্ধেকের কিনারা পর্যন্ত, চারপাশে কোনো ফাঁকা থাকে না। না দিলে আগের মতো (≤ ১০০%, মাঝখানে)। */
  fill?: boolean;
  /** প্রতিটি কার্ডের মাঝে প্রতিষ্ঠানের ওয়াটারমার্ক (প্রবেশপত্র) - পাতার মাঝে একটি নয়। */
  watermark?: boolean;
};

const GUIDE = "0.25mm dashed #b8b8b8";

/** পূর্ণ-জায়গা (fill) কার্ড মার্জিন-০ কিনারায় এতটা বাইরে যায় ("bleed") - কার্ড আর পাতা হুবহু সমান মাপে হলে
 * স্কেল/রাউন্ডিংয়ে কিনারায় আধা-পিক্সেলের হালকা সাদা দাগ থাকে; বাড়তিটুকু পাতার overflow:hidden কেটে দেয়। */
const FILL_BLEED_MM = 0.5;

/** সামনে ও পিছনের মাঝের ফাঁক (mm) - কাছাকাছি, কিন্তু ছাঁটার মতো যথেষ্ট জায়গা রেখে। A5 পোর্ট্রেট
 * (কাগজের প্রস্থ ≤ ১৫০ মিমি; A4 ল্যান্ডস্কেপের ২-আপ অর্ধেকও) জায়গা কম, তাই ফাঁক ছোট। */
const PAIR_GAP_MM = 12;
const PAIR_GAP_A5_PORTRAIT_MM = 6;
const A5_PORTRAIT_MAX_PAPER_WIDTH_MM = 150;

/**
 * সামনে + পিছনের জোড়া ("দুই পাশ"): পাতা ভাগ হয় না, কাটার-রেখাও নেই - দুটি কার্ড পাশাপাশি/উপর-নিচে
 * কাছাকাছি (PAIR_GAP_MM ফাঁকে) একটি জোড়া হয়ে পাতার কনটেন্ট-বক্সের মাঝখানে বসে। পোর্ট্রেটে উপরে সামনে,
 * নিচে পিছনে; ল্যান্ডস্কেপে সামনে বাঁয়ে, পিছন ডানে (যেটায় কার্ড বড় থাকে সেটাই, সমান হলে পাতার দিক অনুযায়ী)।
 */
const CardPairSheet = ({
  layout,
  backLayout,
  row,
  watermark,
}: {
  layout: DocumentLayout;
  backLayout: DocumentLayout;
  row: Row;
  watermark: boolean;
}) => {
  const box = usePageContentBoxMm();
  const sheet = usePageSheetMm();
  if (!box || !sheet) return null;

  const gapMm = sheet.paperWidth <= A5_PORTRAIT_MAX_PAPER_WIDTH_MM ? PAIR_GAP_A5_PORTRAIT_MM : PAIR_GAP_MM;
  const cardWidthMm = layout.width * PX_TO_MM;
  const cardHeightMm = layout.height * PX_TO_MM;
  const fit = (pairWidthMm: number, pairHeightMm: number) =>
    Math.min(box.width / pairWidthMm, box.height / pairHeightMm, 1);
  const stackedScale = fit(cardWidthMm, cardHeightMm * 2 + gapMm);
  const sideScale = fit(cardWidthMm * 2 + gapMm, cardHeightMm);
  const sideBySide =
    sideScale > stackedScale + 0.001 || (Math.abs(sideScale - stackedScale) <= 0.001 && box.width > box.height);
  const scale = sideBySide ? sideScale : stackedScale;

  return (
    <div
      className="report-card-sheet"
      style={{
        display: "flex",
        flexDirection: sideBySide ? "row" : "column",
        alignItems: "center",
        justifyContent: "center",
        gap: `${gapMm * scale}mm`,
        width: `${box.width}mm`,
        height: `${box.height}mm`,
      }}
    >
      {[layout, backLayout].map((cardLayout, slot) => (
        <div key={slot} className="print-page-break">
          <ScaledCanvas layout={cardLayout} row={row} scale={scale} watermark={watermark} />
        </div>
      ))}
    </div>
  );
};

/**
 * একটি পাতা = `perPage` টি কার্ড। ১টি হলে কনটেন্ট-বক্সের মাঝখানে একটি কার্ড। ২টি হলে
 * পুরো কাগজ (মার্জিনসহ) সমান দুই অর্ধেকে ভাগ হয়, প্রতিটি কার্ড নিজের অর্ধেকের ঠিক
 * মাঝখানে বসে - চার পাশে অন্তত পাতার মার্জিন পরিমাণ ফাঁকা, আর মাঝ বরাবর কাগজ-জোড়া
 * ডটেড কাটার-রেখা; ফলে কাটলে চার পাশে (প্রায়) সমান জায়গা থাকে, যেকোনো কাগজে।
 */
export const CardSheet = ({ layout, rows, perPage, backLayout, fill = false, watermark = false }: CardSheetProps) => {
  const box = usePageContentBoxMm();
  const sheet = usePageSheetMm();
  if (!box || !sheet) return null;

  if (backLayout && rows[0]) return <CardPairSheet layout={layout} backLayout={backLayout} row={rows[0]} watermark={watermark} />;

  const cardWidthMm = layout.width * PX_TO_MM;
  const cardHeightMm = layout.height * PX_TO_MM;
  const guide = GUIDE;

  if (perPage <= 1 && fill) {
    // পূর্ণ-জায়গা: কাগজ − আসল মার্জিন (০.৫ মিমি সেফটি ছাড়া) পুরোটা কার্ড। র‍্যাপার কনটেন্ট-বক্সের মাপেই
    // থাকে (পাতার উচ্চতা বাড়ে না), কার্ড absolute বসে - সেফটির ০.৫ মিমি পাতার overflow:hidden-এ আঁটে।
    // মার্জিন ০ যে দিকে, সেদিকে FILL_BLEED_MM বাইরে - পাতার overflow:hidden কেটে দেয়, কিনারায় সাব-পিক্সেল সাদা দাগ থাকে না।
    const bleed = (side: number) => (side <= 0 ? FILL_BLEED_MM : 0);
    const originLeftMm = -bleed(sheet.exact.left);
    const originTopMm = -bleed(sheet.exact.top);
    const areaWidthMm =
      sheet.paperWidth - sheet.exact.left - sheet.exact.right + bleed(sheet.exact.left) + bleed(sheet.exact.right);
    const areaHeightMm =
      sheet.paperHeight - sheet.exact.top - sheet.exact.bottom + bleed(sheet.exact.top) + bleed(sheet.exact.bottom);
    const { scaleX, scaleY } = computeFillScale(areaWidthMm, areaHeightMm, cardWidthMm, cardHeightMm);
    return (
      <div
        className="report-card-sheet"
        style={{ position: "relative", width: `${box.width}mm`, height: `${box.height}mm` }}
      >
        {rows[0] && (
          <div
            className="print-page-break"
            style={{
              position: "absolute",
              left: `${originLeftMm + (areaWidthMm - cardWidthMm * scaleX) / 2}mm`,
              top: `${originTopMm + (areaHeightMm - cardHeightMm * scaleY) / 2}mm`,
            }}
          >
            <ScaledCanvas layout={layout} row={rows[0]} scale={scaleX} scaleY={scaleY} watermark={watermark} />
          </div>
        )}
      </div>
    );
  }

  if (perPage <= 1) {
    const scale = computeSingleScale(box.width, box.height, cardWidthMm, cardHeightMm);
    return (
      <div
        className="report-card-sheet"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: `${box.width}mm`,
          height: `${box.height}mm`,
        }}
      >
        {rows[0] && (
          <div className="print-page-break">
            <ScaledCanvas layout={layout} row={rows[0]} scale={scale} watermark={watermark} />
          </div>
        )}
      </div>
    );
  }

  // ২টির বেশি = আইডি কার্ডের গ্রিড: পুরো কাগজ (মার্জিনসহ) সমান ঘরে ভাগ (যত কলাম × সারি আঁটে)।
  // কাগজের কোণ থেকে মাপা ঘর → কনটেন্ট-বক্সের কোণ থেকে মাপে রূপান্তর (offsetLeft/Top)।
  if (perPage > 2) {
    const grid = computeContentGrid(sheet.paperWidth, sheet.paperHeight, cardWidthMm, cardHeightMm);
    const gridScaledWidth = cardWidthMm * grid.scale;
    const gridScaledHeight = cardHeightMm * grid.scale;
    return (
      <div
        className="report-card-sheet"
        style={{ position: "relative", width: `${box.width}mm`, height: `${box.height}mm` }}
      >
        {Array.from({ length: grid.cols * grid.rows }, (_, index) => {
          const row = rows[index];
          if (!row) return null;
          const left =
            (index % grid.cols) * grid.cellWidthMm + (grid.cellWidthMm - gridScaledWidth) / 2 - sheet.offsetLeft;
          const top =
            Math.floor(index / grid.cols) * grid.cellHeightMm +
            (grid.cellHeightMm - gridScaledHeight) / 2 -
            sheet.offsetTop;
          return (
            <div
              key={index}
              className="print-page-break"
              style={{ position: "absolute", left: `${left}mm`, top: `${top}mm` }}
            >
              <ScaledCanvas layout={layout} row={row} scale={grid.scale} watermark={watermark} />
            </div>
          );
        })}
        {Array.from({ length: grid.cols - 1 }, (_, i) => (
          <div
            key={`v${i}`}
            aria-hidden
            style={{
              position: "absolute",
              top: `${-sheet.offsetTop}mm`,
              height: `${sheet.paperHeight}mm`,
              left: `${(i + 1) * grid.cellWidthMm - sheet.offsetLeft}mm`,
              borderLeft: guide,
            }}
          />
        ))}
        {Array.from({ length: grid.rows - 1 }, (_, i) => (
          <div
            key={`h${i}`}
            aria-hidden
            style={{
              position: "absolute",
              left: `${-sheet.offsetLeft}mm`,
              width: `${sheet.paperWidth}mm`,
              top: `${(i + 1) * grid.cellHeightMm - sheet.offsetTop}mm`,
              borderTop: guide,
            }}
          />
        ))}
      </div>
    );
  }

  const split = computePaperSplit(sheet.paperWidth, sheet.paperHeight, cardWidthMm, cardHeightMm, perPage, sheet.margin);
  // পূর্ণ-জায়গা মোড: টুকরো − চার পাশে আসল মার্জিন (০.৫ মিমি সেফটি ছাড়া) - পুরোটা কার্ড (ছোট/বড় দুই দিকেই)।
  const fillMarginMm = Math.max(sheet.exact.top, sheet.exact.right, sheet.exact.bottom, sheet.exact.left);
  const fillScale = fill
    ? computeFillScale(
        // মার্জিন ০ হলে চার পাশে bleed - কাগজের কিনারায় সাদা দাগ নেই, মাঝের কাটার-রেখায় দুই কার্ড সামান্য মিশে যায়।
        split.pieceWidthMm - 2 * fillMarginMm + (fillMarginMm <= 0 ? 2 * FILL_BLEED_MM : 0),
        split.pieceHeightMm - 2 * fillMarginMm + (fillMarginMm <= 0 ? 2 * FILL_BLEED_MM : 0),
        cardWidthMm,
        cardHeightMm,
      )
    : { scaleX: split.scale, scaleY: split.scale };
  const scaledWidthMm = cardWidthMm * fillScale.scaleX;
  const scaledHeightMm = cardHeightMm * fillScale.scaleY;

  return (
    <div
      className="report-card-sheet"
      style={{ position: "relative", width: `${box.width}mm`, height: `${box.height}mm` }}
    >
      {Array.from({ length: split.cols * split.rows }, (_, index) => {
        const row = rows[index];
        if (!row) return null;
        const col = index % split.cols;
        const line = Math.floor(index / split.cols);
        // কাগজের কোণ থেকে মাপা টুকরোর কেন্দ্র → কনটেন্ট-বক্সের কোণ থেকে মাপে রূপান্তর।
        const left = (col + 0.5) * split.pieceWidthMm - scaledWidthMm / 2 - sheet.offsetLeft;
        const top = (line + 0.5) * split.pieceHeightMm - scaledHeightMm / 2 - sheet.offsetTop;
        return (
          <div
            key={index}
            className="print-page-break"
            style={{ position: "absolute", left: `${left}mm`, top: `${top}mm` }}
          >
            <ScaledCanvas layout={layout} row={row} scale={fillScale.scaleX} scaleY={fillScale.scaleY} watermark={watermark} />
          </div>
        );
      })}
      {/* টুকরোর সীমানায় কাগজের এক প্রান্ত থেকে অন্য প্রান্ত পর্যন্ত কাটার-রেখা */}
      {Array.from({ length: split.cols - 1 }, (_, i) => (
        <div
          key={`v${i}`}
          aria-hidden
          style={{
            position: "absolute",
            top: `${-sheet.offsetTop}mm`,
            height: `${sheet.paperHeight}mm`,
            left: `${(i + 1) * split.pieceWidthMm - sheet.offsetLeft}mm`,
            borderLeft: guide,
          }}
        />
      ))}
      {Array.from({ length: split.rows - 1 }, (_, i) => (
        <div
          key={`h${i}`}
          aria-hidden
          style={{
            position: "absolute",
            left: `${-sheet.offsetLeft}mm`,
            width: `${sheet.paperWidth}mm`,
            top: `${(i + 1) * split.pieceHeightMm - sheet.offsetTop}mm`,
            borderTop: guide,
          }}
        />
      ))}
    </div>
  );
};

export default CardSheet;
