import { useEffect, useRef, useState } from "react";
import DocumentPreview from "@madrasha/shared-ui/src/components/DocumentDesigner/DocumentPreview";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { useBrandingStore } from "../../../store/brandingStore";
import { isLogoBadgeSettled } from "../../../store/logoBadgeStore";
import { useIdCardBackStore } from "../../../store/idCardBackStore";
import { ScaledCanvas } from "./engine/CardSheet";
import { bleedLayoutOf, pvcBleedPx, type PvcPaperSize } from "./engine/pvcCard";
import { useIdCardSides } from "./useIdCardSides";

type Row = Record<string, any>;

/**
 * Bleed = copies of the card flipped outwards over each edge and corner, so colour bands run on past
 * the cut. Stretched 2×, or an 8 px band would end inside the 12 px bleed. The first copy is the card
 * itself slightly enlarged: it sits under the seams, which would otherwise show as hairlines.
 *
 * Only transforms move the copies. Positioned outside the page box they would be split by the page
 * break, and the bleed would go missing from every page after the first.
 */
const BLEED_COPIES = [
  { transform: "scale(1.02)", transformOrigin: "center" },
  ...[-1, 0, 1]
    .flatMap((x) => [-1, 0, 1].map((y) => ({ x, y })))
    .filter(({ x, y }) => x || y)
    .map(({ x, y }) => ({
      transform: `scale(${x ? -2 : 1}, ${y ? -2 : 1})`,
      transformOrigin: `${x < 0 ? "left" : "right"} ${y < 0 ? "top" : "bottom"}`,
    })),
];

const PvcCardPage = ({
  layout,
  row,
  bleed,
  watermark,
}: {
  layout: DocumentLayout;
  row: Row;
  bleed: number;
  watermark: boolean;
}) => {
  const { width, height } = layout;
  const backgroundColor = layout.background?.color ?? "#ffffff";
  // With bleed, the page and the inset sheet below paint the card's ground: painted by the card itself,
  // its anti-aliased edge shows as a pale hairline between the card and the bleed.
  const cardLayout = bleed ? { ...layout, background: undefined } : layout;
  const bleedLayout = bleed ? bleedLayoutOf(layout) : null;

  return (
    <div
      data-pvc-page=""
      style={{
        position: "relative",
        width: width + bleed * 2,
        height: height + bleed * 2,
        overflow: "hidden",
        breakAfter: "page",
        breakInside: "avoid",
        backgroundColor,
      }}
    >
      {bleedLayout &&
        BLEED_COPIES.map((copy, index) => (
          <div key={index} aria-hidden="true" style={{ position: "absolute", left: bleed, top: bleed, ...copy }}>
            <DocumentPreview layout={bleedLayout} row={row} />
          </div>
        ))}
      {bleedLayout && (
        <div
          style={{
            position: "absolute",
            left: bleed + 1,
            top: bleed + 1,
            width: width - 2,
            height: height - 2,
            backgroundColor,
          }}
        />
      )}
      <div style={{ position: "absolute", left: bleed, top: bleed }}>
        <ScaledCanvas layout={cardLayout} row={row} scale={1} watermark={watermark} />
      </div>
    </div>
  );
};

const READY_POLL_MS = 150;
/** Below the exporter's own 60 s wait: a broken photo must not block the whole batch. */
const READY_MAX_WAIT_MS = 45_000;

type Props = {
  rows: Row[];
  loading: boolean;
  size: PvcPaperSize;
  templateId?: number | null;
  backOnly?: boolean;
};

/**
 * Print-route only (server PDF export): one PDF page per card side, front then back for each person -
 * the order duplex PVC printers expect.
 */
const PvcCardDocument = ({ rows, loading, size, templateId, backOnly }: Props) => {
  const { rows: cardRows, sides, watermark } = useIdCardSides(rows, templateId, backOnly);
  const areaRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  // The exporter prints as soon as data-report-ready is "true": hold it until branding, card
  // settings, fonts and every photo are in, since a card printed without its photo is wasted plastic.
  useEffect(() => {
    setReady(false);
    if (loading) return;
    const startedAt = Date.now();
    let cancelled = false;
    let timer = 0;
    const settled = () =>
      useBrandingStore.getState().loaded &&
      useIdCardBackStore.getState().loaded &&
      isLogoBadgeSettled() &&
      document.fonts.status === "loaded" &&
      Array.from(areaRef.current?.querySelectorAll("img") ?? []).every((img) => img.complete);
    const poll = (settledBefore: boolean) => {
      if (cancelled) return;
      const now = settled();
      // Twice in a row, so a store update has had time to render its images.
      if ((now && settledBefore) || Date.now() - startedAt > READY_MAX_WAIT_MS) setReady(true);
      else timer = window.setTimeout(() => poll(now), READY_POLL_MS);
    };
    timer = window.setTimeout(() => poll(false), READY_POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loading, rows.length]);

  return (
    <div data-report-ready={ready ? "true" : "false"}>
      <div
        ref={areaRef}
        className="print-area print-pages"
        style={{
          display: "block",
          minWidth: 0,
          zoom: 1,
          color: "#0f172a",
          fontFamily: "var(--font-report-body)",
          fontWeight: 500,
          lineHeight: 1.35,
        }}
      >
        {cardRows.flatMap((row, index) =>
          sides.map((layout, side) => (
            <PvcCardPage
              key={`${row.student_id ?? row.id ?? index}-${side}`}
              layout={layout}
              row={row}
              bleed={pvcBleedPx(size)}
              watermark={watermark}
            />
          )),
        )}
      </div>
    </div>
  );
};

export default PvcCardDocument;
