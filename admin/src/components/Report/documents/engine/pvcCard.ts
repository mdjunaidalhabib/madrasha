import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";

/**
 * PVC আইডি কার্ডের PDF: এক পাতা = এক কার্ড-পাশ।
 *   - "cr80"       → পাতা ঠিক কার্ডের মাপে (PVC কার্ড প্রিন্টার)
 *   - "cr80-bleed" → চারপাশে বাড়তি রংসহ (প্রেসে ছেপে ডাই-কাট)
 * মাপ backend-এর report-export.service.ts (PAPER_SIZE)-এর সাথে মিলতে হবে।
 */
export type PvcPaperSize = "cr80" | "cr80-bleed";

/**
 * 12 px = 3.2 mm. Whole pixels on purpose: Chromium rounds a fractional page size up, which leaves a
 * white hairline along the card edge. The card itself is 204 × 324 px (CR80: 53.98 × 85.7 mm).
 */
const PVC_BLEED_PX = 12;

export const isPvcPaperSize = (value: string | null | undefined): value is PvcPaperSize =>
  value === "cr80" || value === "cr80-bleed";

export const pvcBleedPx = (size: PvcPaperSize) => (size === "cr80-bleed" ? PVC_BLEED_PX : 0);

/**
 * Card artwork that belongs in the bleed: decorative shapes running off the card edge. Text, photo, QR
 * and inset frames stay out, so a slightly off cut never shows a second copy of them.
 */
export const bleedLayoutOf = (layout: DocumentLayout): DocumentLayout => ({
  ...layout,
  background: undefined,
  layers: layout.layers.filter(
    (layer) =>
      layer.type === "shape" &&
      (layer.x <= 0 ||
        layer.y <= 0 ||
        layer.x + layer.width >= layout.width ||
        layer.y + layer.height >= layout.height),
  ),
});
