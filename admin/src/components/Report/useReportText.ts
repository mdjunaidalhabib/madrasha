import { useEffect } from "react";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { useBrandingStore } from "../../store/brandingStore";
import { reportText } from "./report.text";

/** Apply the institution's saved head-signature caption to printed reports. */
export function useReportText() {
  const text = usePrintText(reportText);
  const signature = useBrandingStore((s) => s.branding?.report_brand_layout?.signature_text)?.trim();
  const labels = useBrandingStore((s) => s.branding?.report_signatures?.labels);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useEffect(() => { void fetchBranding(); }, [fetchBranding]);
  const examController = labels?.exam_controller?.trim();
  const classTeacher = labels?.class_teacher?.trim();
  if (!signature && !examController && !classTeacher) return text;
  return {
    ...text,
    sign: {
      ...text.sign,
      ...(signature ? { head: signature, headSeal: signature } : {}),
      ...(examController ? { examController } : {}),
      ...(classTeacher ? { classTeacher } : {}),
    },
  };
}
