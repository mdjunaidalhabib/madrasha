import { useDocumentLayout, useBrandedRows, useBackLayout } from "./engine/useDocumentLayout";
import { useIdCardBackRows } from "./engine/useIdCardBackRows";
import { isDonorIdCardRow, useIdCardPersonRows } from "./engine/useIdCardPersonRows";
import { useSelectedTemplateOverrideStore } from "../../../store/selectedTemplateOverrideStore";
import { DEFAULT_ID_CARD_BACK_ID } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import { ID_CARD_SIGNATURE_TAG } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/idCardDesigns";
import { ATTENDANCE_QR_TAG } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/kit";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { useIdCardBackStore } from "../../../store/idCardBackStore";
import { CardSheet } from "./engine/CardSheet";
import { useBrandingStore } from "../../../store/brandingStore";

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
  const { layout: frontLayout, loaded } = useDocumentLayout("ID_CARD", templateId);
  const backId = useSelectedTemplateOverrideStore((s) => s.idCardBackId);
  const pairBackId = useSelectedTemplateOverrideStore((s) => s.idCardPairBackId);
  const backWithFront = useSelectedTemplateOverrideStore((s) => s.idCardBackWithFront);
  const cardsPerPageOption = useSelectedTemplateOverrideStore((s) => s.cardsPerPage);
  const singleMode = cardsPerPageOption === "1";
  const chosenBack = useBackLayout(backOnly ? (backId ?? DEFAULT_ID_CARD_BACK_ID) : null);
  // "একক শিক্ষার্থী" মোডে দুই পাশ: সামনের সাথে পিছনও একই পাতায় (উপরে সামনে, নিচে পিছনে)।
  //  - আইডি কার্ড রিপোর্ট: পিছনের ডিজাইন = pairBackId (null → শুধু সামনে)
  //  - আইডি কার্ড ব্যাক রিপোর্ট: "দুই পাশ" বাছলে সামনের ডিজাইনের নিচে chosenBack
  const pairLayout = useBackLayout(!backOnly && singleMode ? pairBackId : null);
  const backWithFrontActive = !!backOnly && singleMode && backWithFront;
  const brandedRows = useIdCardBackRows(useBrandedRows(useIdCardPersonRows(rows)), !!(chosenBack || pairLayout));
  // "কার্ড সেটিং"-এ স্বাক্ষর বন্ধ: স্বাক্ষরের ছবি, রেখা ও পদবি - পুরো দলটাই কার্ড থেকে বাদ।
  const showSignature = useIdCardBackStore((s) => s.settings?.show_signature) !== false;
  // দাতা সদস্যের কার্ডে হাজিরা QR নেই (QR হাজিরা স্টেশন শুধু শিক্ষার্থী/শিক্ষক/স্টাফের) - পুরো QR ব্যাজ বাদ।
  const noAttendanceQr = rows.length > 0 && rows.every(isDonorIdCardRow);
  const isAttendanceQr = (layer: DocumentLayout["layers"][number]) =>
    layer.tag === ATTENDANCE_QR_TAG ||
    (layer.type === "qrcode" && (layer.content as { field?: string } | undefined)?.field === "attendance_qr");
  const withSignature = (l: DocumentLayout | null) => {
    if (!l) return l;
    const layers = l.layers.filter(
      (layer) => (showSignature || layer.tag !== ID_CARD_SIGNATURE_TAG) && !(noAttendanceQr && isAttendanceQr(layer)),
    );
    return layers.length === l.layers.length ? l : { ...l, layers };
  };
  // backOnly: শুধু পিছন হলে পিছনের ডিজাইনই কার্ড; দুই পাশ হলে সামনে + পিছন।
  const layout = withSignature(backOnly && !backWithFrontActive ? chosenBack : frontLayout);
  const secondLayout = withSignature(backWithFrontActive ? chosenBack : pairLayout);

  const branding = useBrandingStore((s) => s.branding);
  // "লেটারহেড" মোডে কাগজ আগেই ছাপানো - কোনো ওয়াটারমার্ক নয় (প্রবেশপত্রের মতোই)।
  const isLetterhead =
    !!branding?.report_header_footer_enabled && branding?.report_print_mode === "letterhead";

  if (!layout || !loaded) return null;

  // watermark: পাতার মাঝে নয়, প্রতিটি কার্ডের তথ্য-অংশে (প্রবেশপত্রের মতোই)।
  return (
    <CardSheet
      layout={layout}
      rows={brandedRows}
      perPage={cardsPerSheet || 1}
      backLayout={secondLayout}
      watermark={!isLetterhead}
    />
  );
};

export default IdCardGrid;
