import { useDocumentLayout, useBrandedRows, useBackLayout } from "./engine/useDocumentLayout";
import { useIdCardBackRows } from "./engine/useIdCardBackRows";
import { isDonorIdCardRow, useIdCardPersonRows } from "./engine/useIdCardPersonRows";
import { useSelectedTemplateOverrideStore } from "../../../store/selectedTemplateOverrideStore";
import { DEFAULT_ID_CARD_BACK_ID } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import { ID_CARD_SIGNATURE_TAG } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/idCardDesigns";
import { ATTENDANCE_QR_TAG } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/kit";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { useIdCardBackStore } from "../../../store/idCardBackStore";
import { useBrandingStore } from "../../../store/brandingStore";

/**
 * আইডি কার্ডের যে পাশ(গুলো) ছাপা হবে তার ডিজাইন ও টোকেন-ভরা row - কাগজে ছাপা (IdCardGrid) ও PVC কার্ড PDF
 * (PvcCardDocument) দুটোই এখান থেকে নেয়, তাই কার্ড সব জায়গায় একই থাকে।
 */
export const useIdCardSides = (rows: Record<string, any>[], templateId?: number | null, backOnly?: boolean) => {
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
  // কিছু সামনের ডিজাইনেও প্রতিষ্ঠান প্রধানের স্বাক্ষর থাকে - তখন পিছন ছাড়াও স্বাক্ষরের টোকেন লাগে।
  const frontHasSignature = !!frontLayout?.layers.some((layer) => layer.tag === ID_CARD_SIGNATURE_TAG);
  const brandedRows = useIdCardBackRows(
    useBrandedRows(useIdCardPersonRows(rows)),
    !!(chosenBack || pairLayout) || frontHasSignature,
  );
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

  return {
    rows: brandedRows,
    /** সামনে, তারপর (থাকলে) পিছনে। */
    sides: loaded ? [layout, secondLayout].filter((side): side is DocumentLayout => !!side) : [],
    watermark: !isLetterhead,
  };
};
