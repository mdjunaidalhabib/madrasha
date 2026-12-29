import { CardSheet } from "./engine/CardSheet";
import { useIdCardSides } from "./useIdCardSides";

type IdCardGridProps = {
  rows: Record<string, any>[];
  // Explicit design chosen from the Reports screen (ReportFilterBar): positive
  // = DB template, negative = built-in design. Null/undefined = the plain
  // default design.
  templateId?: number | null;
  // Cards on this page - decided once for the whole report by
  // PaginatedReportPreview (see resolveCardsPerSheet): 1 = one centered card,
  // 2 = paper split in two, more = the paper divided into equal cells.
  cardsPerSheet?: number | null;
  // "আইডি কার্ড ব্যাক" report: the chosen back design IS the card (no front).
  backOnly?: boolean;
};

/**
 * Renders each row through the chosen ID_CARD design (default: the plain
 * built-in one) via the generic DocumentDesigner engine, as a "sheet": one
 * centered card per page ("একক শিক্ষার্থী"), or - "সকল শিক্ষার্থী" - the whole
 * paper (margins included) divided into equal cells like the admit card, each
 * card centered in its cell with dotted cut lines along the cell borders (see
 * CardSheet / computeContentGrid).
 *
 * Single-student mode + a chosen back design (pairBackId): each page shows the
 * front and the back together - portrait: front on top / back below; landscape:
 * side by side (see CardPairSheet).
 *
 * "আইডি কার্ড ব্যাক" report (backOnly): the chosen back design takes the
 * front's place, with the same sheet layout.
 */
const IdCardGrid = ({ rows, templateId, cardsPerSheet, backOnly }: IdCardGridProps) => {
  const { rows: cardRows, sides, watermark } = useIdCardSides(rows, templateId, backOnly);
  const [layout, backLayout] = sides;
  if (!layout) return null;

  // watermark: পাতার মাঝে নয়, প্রতিটি কার্ডের তথ্য-অংশে (প্রবেশপত্রের মতোই)।
  return (
    <CardSheet
      layout={layout}
      rows={cardRows}
      perPage={cardsPerSheet || 1}
      backLayout={backLayout}
      watermark={watermark}
    />
  );
};

export default IdCardGrid;
