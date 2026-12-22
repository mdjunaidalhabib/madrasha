import { useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import DataExportPrintActions, { Orientation, PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import type { ReportMenuItem } from "../reports/types";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { accountsText } from "./accounts.text";

type Props = {
  open: boolean;
  onClose: () => void;
  /** printable "account-register" report (title, subtitle, printMeta, columns). */
  report: ReportMenuItem;
  rows: Record<string, any>[];
  /** Excel export rows/columns - default to the printed ones. */
  exportRows?: Record<string, any>[];
  fileName: string;
};

/**
 * হিসাব বিভাগের তালিকা প্রিন্টের পূর্বরূপ: কাগজ (A4/A5) ও ওরিয়েন্টেশন বেছে নিয়ে প্রিন্ট/Excel।
 * পাতা ভাগ, ব্র্যান্ড হেডার/ফুটার, ওয়াটারমার্ক - সব সাধারণ রিপোর্টের মতোই (PaginatedReportPreview)।
 */
export default function AccountPrintPreviewModal({ open, onClose, report, rows, exportRows, fileName }: Props) {
  const t = useText(accountsText);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  if (!open) return null;

  return (
    <Modal open={open} title={t.printPreview(report.title)} onClose={onClose} maxWidthClassName="max-w-5xl">
      <div className="no-print mb-3 flex justify-end">
        <DataExportPrintActions
          title={report.title}
          columns={report.columns}
          data={exportRows ?? rows}
          fileName={fileName}
          paperSize={paperSize}
          orientation={orientation}
          onPaperSizeChange={setPaperSize}
          onOrientationChange={setOrientation}
        />
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
        <div className="print-preview-wrap">
          <PaginatedReportPreview
            loading={false}
            report={report}
            rows={rows}
            paperSize={paperSize}
            orientation={orientation}
          />
        </div>
      </div>
    </Modal>
  );
}
