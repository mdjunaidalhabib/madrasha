import { useMemo } from "react";
import { ADMIT_EXAM_TITLE, ADMIT_SIGN } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admitCardShared";
import type { DocumentLayer } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { useDocumentLayout, useBrandedRows } from "./engine/useDocumentLayout";
import { CardSheet } from "./engine/CardSheet";
import { useBrandingStore } from "../../../store/brandingStore";
import { useSignatureCaption, useSignatureImage, useSignatureScale } from "../SignatureImage";
import { useReportText } from "../useReportText";

type AdmitCardGridProps = {
  /** এই পাতার প্রবেশপত্রগুলো (≤ cardsPerSheet) - পাতা ভাগ করে PaginatedReportPreview। */
  rows: Record<string, any>[];
  // Explicit design chosen from the Reports screen (ReportFilterBar): positive
  // = DB template, negative = built-in design. Null/undefined = the plain
  // default design.
  templateId?: number | null;
  // পাতায় কয়টি প্রবেশপত্র (১ বা ২) - resolveCardsPerSheet থেকে।
  cardsPerSheet?: number | null;
};

/** স্বাক্ষরের ছবি ডিজাইনের ঘরে আঁটে (১০০%) - সেটিংসে এর চেয়ে বড় দিলেও তথ্য-ফিল্ডে যেন বেশি না ওঠে। */
const SIGNATURE_MAX_SCALE = 1.2;

/** পরীক্ষার নাম না থাকলে (বা API-র "—") একটি স্পেস - একেবারে ফাঁকা মান রেন্ডারার "—" দেখায়। */
const examTitle = (row: Record<string, any>) => {
  const known = (value: unknown) => (value && value !== "—" ? String(value) : "");
  const name = known(row.exam_name);
  return name ? [name, known(row.exam_year)].filter(Boolean).join(" - ") : " ";
};

/** সেটিংসের মাপ অনুযায়ী স্বাক্ষরের ছবি ছোট/বড় - নিচের কিনারা (দাগ) স্থির থাকে। */
const scaleSignature = (layer: DocumentLayer, scale: number): DocumentLayer => ({
  ...layer,
  y: layer.y + layer.height * (1 - scale),
  height: layer.height * scale,
});

/**
 * প্রতিটি পাতা একটি "শিট": প্রবেশপত্র ১৯০ × ১৩২ মিমি (A4-এর প্রায় অর্ধেক) - A4
 * পোর্ট্রেটে উপর-নিচ ২টি, A5 ল্যান্ডস্কেপে ১টি ঠিক মাপে বসে; ২টি বেছে নিলে ছোট
 * কাগজেও স্কেল করে আঁটে (দেখুন CardSheet)।
 */
const AdmitCardGrid = ({ rows, templateId, cardsPerSheet }: AdmitCardGridProps) => {
  const { layout, loaded } = useDocumentLayout("ADMIT_CARD", templateId);
  const baseRows = useBrandedRows(rows);
  const branding = useBrandingStore((s) => s.branding);
  const t = useReportText();
  const examImage = useSignatureImage("exam_controller");
  const examScale = useSignatureScale("exam_controller", SIGNATURE_MAX_SCALE);
  const examLabel = useSignatureCaption("exam_controller", t.sign.examController);
  const headImage = useSignatureImage("head");
  const headScale = useSignatureScale("head", SIGNATURE_MAX_SCALE);
  const headLabel = useSignatureCaption("head", t.sign.head);

  const brandedRows = useMemo(() => {
    const extra = {
      [ADMIT_SIGN.examImage]: examImage || "",
      [ADMIT_SIGN.examLabel]: examLabel,
      [ADMIT_SIGN.headImage]: headImage || "",
      [ADMIT_SIGN.headLabel]: headLabel,
      [ADMIT_SIGN.contact]:
        [branding?.address, branding?.phones?.find(Boolean)].filter(Boolean).join("  •  ") || " ",
    };
    return baseRows.map((row) => ({ ...row, ...extra, [ADMIT_EXAM_TITLE]: examTitle(row) }));
  }, [baseRows, branding, examImage, examLabel, headImage, headLabel]);

  const signedLayout = useMemo(() => {
    if (!layout) return null;
    const scales: Record<string, number> = { [ADMIT_SIGN.examImage]: examScale, [ADMIT_SIGN.headImage]: headScale };
    return {
      ...layout,
      layers: layout.layers.map((layer) => {
        const scale =
          layer.type === "signature" ? scales[(layer.content as { field?: string }).field ?? ""] : undefined;
        return scale ? scaleSignature(layer, scale) : layer;
      }),
    };
  }, [layout, examScale, headScale]);
  // "লেটারহেড" মোডে কাগজ আগেই ছাপানো - কোনো ওয়াটারমার্ক নয় (পাতার ওয়াটারমার্কের নিয়মের মতোই)।
  const isLetterhead =
    !!branding?.report_header_footer_enabled && branding?.report_print_mode === "letterhead";

  if (!signedLayout || !loaded) return null;

  // fill: কার্ড মার্জিনের ভেতরের পুরো জায়গা জুড়ে - রেডিমেড ডিজাইনে (মার্জিন ০) কাগজের কিনারা পর্যন্ত।
  // watermark: পাতার মাঝে নয়, প্রতিটি প্রবেশপত্রের ঠিক মাঝে।
  return (
    <CardSheet layout={signedLayout} rows={brandedRows} perPage={cardsPerSheet || 1} fill watermark={!isLetterhead} />
  );
};

export default AdmitCardGrid;
