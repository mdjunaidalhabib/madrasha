import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ADMIT_RULES_LINE_HEIGHT,
  buildAdmitRulesDesign,
  type AdmitRulesContent,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admitCardDesigns";
import { withInstitutionName } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/institutionName";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import { renderTemplateText } from "@madrasha/shared-ui/src/components/DocumentDesigner/engine";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { useBrandingStore } from "../../../store/brandingStore";
import { PageGeometryContext } from "../pagination/PageGeometryContext";
import { useSignatureCaption, useSignatureImage, useSignatureScale } from "../SignatureImage";
import { useReportText } from "../useReportText";
import { documentDefaultsText } from "./documentDefaults.text";
import { CardSheet } from "./engine/CardSheet";
import { resolveCardsPerSheet } from "./engine/cardSheetLayout";
import { useBrandedRows } from "./engine/useDocumentLayout";
import { useDocumentTemplate } from "./engine/useDocumentTemplate";

type AdmitCardRulesPageProps = {
  rows: Record<string, any>[];
  /** প্রবেশপত্রের মতোই: বিল্ট-ইন ডিজাইনের id, null = ডিফল্ট ডিজাইন। */
  templateId?: number | null;
};

const MAX_BODY_PX = 22;
const MIN_BODY_PX = 6;
/** স্বাক্ষরের ছবির ১০০% উচ্চতা (৮ মিমি) ও সর্বোচ্চ বড় করার সীমা - নিয়মের লেখার জায়গা যেন থাকে। */
const SIGNATURE_PX = 30;
const SIGNATURE_MAX_SCALE = 1.6;

const NO_ROW: Record<string, any> = {};

/**
 * পরীক্ষার নিয়মাবলী - প্রবেশপত্রের হুবহু একই ডিজাইন, মাপ, মার্জিন ও শিট-বিন্যাস (CardSheet), শুধু
 * তথ্য-ফিল্ডের জায়গায় নিয়মগুলো। পাতার প্রতিটি ঘরে একই নিয়মাবলী ছাপা হয়। লেখা যত বড়/ছোটই হোক,
 * নিজের জায়গায় আঁটে এমন সবচেয়ে বড় মাপ মেপে নেওয়া হয়। শব্দ সবই অ্যাডমিন-সম্পাদনযোগ্য
 * admit_card_rules টেমপ্লেট থেকে।
 */
const AdmitCardRulesPage = ({ rows, templateId }: AdmitCardRulesPageProps) => {
  const template = useDocumentTemplate("admit_card_rules", usePrintText(documentDefaultsText).admitCardRules);
  const t = useReportText();
  const geometry = useContext(PageGeometryContext);
  const branding = useBrandingStore((s) => s.branding);
  const isLetterhead =
    !!branding?.report_header_footer_enabled && branding?.report_print_mode === "letterhead";

  const row = rows[0] ?? NO_ROW;
  const [brandedRow] = useBrandedRows(useMemo(() => [row], [row]));

  const examImage = useSignatureImage("exam_controller");
  const examScale = useSignatureScale("exam_controller", SIGNATURE_MAX_SCALE);
  const examLabel = useSignatureCaption("exam_controller", t.sign.examController);
  const headImage = useSignatureImage("head");
  const headScale = useSignatureScale("head", SIGNATURE_MAX_SCALE);
  const headLabel = useSignatureCaption("head", t.sign.head);

  const body = template.trim();
  const [bodySize, setBodySize] = useState(16);
  const content: AdmitRulesContent = {
    title: t.title.examRules,
    body,
    bodySize,
    signatures: [
      { label: examLabel, image: examImage, imageHeight: SIGNATURE_PX * examScale },
      { label: headLabel, image: headImage, imageHeight: SIGNATURE_PX * headScale },
    ],
  };
  const design = buildAdmitRulesDesign(templateId, content);
  const { width: boxWidth, height: boxHeight } = design.bodyBox;

  const measureRef = useRef<HTMLDivElement>(null);
  const ready = !!geometry;
  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const fit = () => {
      let size = MAX_BODY_PX;
      for (; size > MIN_BODY_PX; size -= 0.5) {
        el.style.fontSize = `${size}px`;
        if (el.offsetHeight <= boxHeight) break;
      }
      setBodySize(size);
    };
    fit();
    // বাংলা ফন্ট পরে লোড হলে লাইন-র‍্যাপ বদলায় - তখন আবার মাপা।
    let active = true;
    void document.fonts?.ready.then(() => active && fit());
    return () => {
      active = false;
    };
  }, [body, row, boxWidth, boxHeight, ready]);

  if (!geometry) return null;

  const perPage = resolveCardsPerSheet("admit-card", "auto", 1, geometry.paperSize, geometry.orientation) ?? 1;
  const layout: DocumentLayout = {
    id: `builtin-${design.key}`,
    kind: "admit-card",
    width: design.width,
    height: design.height,
    background: design.background,
    layers: withInstitutionName(design.layers, design.width, branding?.report_brand_layout?.admit_card_name_scale, true),
    watermarkBox: design.watermarkBox,
  };

  return (
    <>
      <div aria-hidden style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", visibility: "hidden" }}>
        <div
          ref={measureRef}
          style={{ width: boxWidth, whiteSpace: "pre-line", lineHeight: ADMIT_RULES_LINE_HEIGHT, textAlign: "left" }}
        >
          {renderTemplateText(body, row)}
        </div>
      </div>
      <CardSheet
        layout={layout}
        rows={Array.from({ length: perPage }, () => brandedRow)}
        perPage={perPage}
        fill
        watermark={!isLetterhead}
      />
    </>
  );
};

export default AdmitCardRulesPage;
