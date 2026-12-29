import { useState } from "react";
import { IdCard } from "lucide-react";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { defineText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import type { ServerPdfExportConfig } from "../../components/common/DataExportPrintActions";
import type { PvcPaperSize } from "../../components/Report/documents/engine/pvcCard";
import api from "../../services/api";
import ReportHeaderMenu from "./ReportHeaderMenu";

const pvcText = defineText({
  bn: {
    button: "PVC কার্ড PDF",
    hint: (n: string) => `নিচের তালিকার ${n} জনের কার্ড, বাছাই করা ডিজাইনে। প্রতি পাতায় কার্ডের একটি পাশ, আসল মাপে।`,
    withBack: "পিছনের পাশসহ",
    press: "প্রেসের জন্য (ব্লিডসহ)",
    pressHint: "৬০ × ৯২ মিমি। চারপাশে ৩ মিমি বাড়তি রং, ছাপার পর কাটা হবে",
    printer: "PVC কার্ড প্রিন্টারের জন্য",
    printerHint: "৫৪ × ৮৫.৬ মিমি। হুবহু কার্ডের মাপ",
    note: "প্রিন্টে Actual size / ১০০% রাখবেন। বেশি কার্ড হলে শ্রেণি ধরে ধরে নামান।",
    working: "PVC কার্ডের PDF তৈরি হচ্ছে...",
    done: "PVC কার্ডের PDF ডাউনলোড শুরু হয়েছে",
    failed: "PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।",
  },
  en: {
    button: "PVC card PDF",
    hint: (n) => `Cards for the ${n} people listed below, in the selected design. One card side per page, at real size.`,
    withBack: "Include back side",
    press: "For a print shop (with bleed)",
    pressHint: "60 × 92 mm. 3 mm extra colour on every side, trimmed after printing",
    printer: "For a PVC card printer",
    printerHint: "54 × 85.6 mm. Exact card size",
    note: "Print at Actual size / 100%. For many cards, download class by class.",
    working: "Creating the PVC card PDF...",
    done: "PVC card PDF download started",
    failed: "Could not create the PDF. Please try again.",
  },
});

type Props = {
  count: number;
  exportConfig: ServerPdfExportConfig;
  /** Back design to pair with the front; undefined in back-side mode, where the toolbar's own choice applies. */
  backId?: number;
  disabled?: boolean;
};

const PvcCardPdfButton = ({ count, exportConfig, backId, disabled }: Props) => {
  const t = useText(pvcText);
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [withBack, setWithBack] = useState(true);

  if (count === 0) return null;

  const download = async (size: PvcPaperSize) => {
    setBusy(true);
    const toast = useToastStore.getState();
    const toastId = toast.show(t.working, "info", { duration: 0, loading: true });
    try {
      const response = await api.post(
        "/reports/export-pdf",
        {
          reports_page: exportConfig.reportsPage,
          report_key: exportConfig.reportKey,
          ...exportConfig.filters,
          cards_per_page: "1",
          ...(backId === undefined ? {} : { id_pair: withBack ? String(backId) : "none" }),
          paper_size: size,
          orientation: "portrait",
          file_name: size === "cr80" ? "pvc-id-cards" : "pvc-id-cards-press-bleed",
        },
        { timeout: 180_000 },
      );
      const downloadId = response.data?.downloadId;
      if (!downloadId) throw new Error("Empty PDF response");

      // A real URL, not a blob: one - see downloadServerPdf in DataExportPrintActions.
      const link = document.createElement("a");
      link.href = `${API_BASE_URL}/reports/export-pdf/${downloadId}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.update(toastId, { message: t.done, type: "success", loading: false, duration: 6000 });
    } catch (error: any) {
      logger.error("PVC card PDF failed:", error);
      toast.update(toastId, {
        message: error?.response?.data?.message || t.failed,
        type: "error",
        loading: false,
        duration: 0,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ReportHeaderMenu
      icon={IdCard}
      label={t.button}
      busy={busy}
      disabled={disabled}
      hint={t.hint(localizeDigits(count, lang))}
      options={[
        { key: "press", label: t.press, hint: t.pressHint, onSelect: () => download("cr80-bleed") },
        { key: "printer", label: t.printer, hint: t.printerHint, onSelect: () => download("cr80") },
      ]}
      note={t.note}
    >
      {backId !== undefined && (
        <label className="mb-1 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
          <input type="checkbox" checked={withBack} onChange={(event) => setWithBack(event.target.checked)} />
          {t.withBack}
        </label>
      )}
    </ReportHeaderMenu>
  );
};

export default PvcCardPdfButton;
