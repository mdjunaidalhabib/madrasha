import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, UserRoundCheck } from "lucide-react";
import { localizeDigits, useLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import DataExportPrintActions, { type Orientation, type PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import type { ReportMenuItem } from "../reports/types";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorReceiptAuditRow } from "./donorMember.types";
import { displayDate, receiptBookPath, todayDhaka } from "./donorMemberFormat";
import { btn, MetricTile, PageHeading, panel } from "./components/DonorBits";

const hasProblem = (row: DonorReceiptAuditRow) => row.gaps.length > 0 || row.duplicates.length > 0;

export default function DonorReceiptAuditPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText).reports;
  const po = usePrintText(donorOpsText).reports;
  const pm = usePrintText(donorMemberText).reports;
  const lang = useLang();
  const [rows, setRows] = useState<DonorReceiptAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  useEffect(() => {
    let cancelled = false;
    donorMemberApi
      .receiptAudit()
      .then((res) => {
        if (cancelled) return;
        setRows(res);
        setError(false);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = useMemo(() => (onlyProblems ? rows.filter(hasProblem) : rows), [rows, onlyProblems]);
  const problemRows = useMemo(() => rows.filter(hasProblem), [rows]);
  const gapsTotal = useMemo(() => rows.reduce((sum, row) => sum + row.gaps.length, 0), [rows]);

  const columns = useMemo(
    () => [
      { header: po.auditCol.serial, key: "serial" },
      { header: po.auditCol.book, key: "book" },
      { header: po.auditCol.collector, key: "collector" },
      { header: po.auditCol.used, key: "used" },
      { header: po.auditCol.voided, key: "voided" },
      { header: po.auditCol.gaps, key: "gaps" },
      { header: po.auditCol.duplicates, key: "duplicates" },
    ],
    [po],
  );

  const printRows = useMemo(
    () =>
      shown.map((row, index) => ({
        id: row.bookId ?? `${row.bookNo}-${index}`,
        serial: String(index + 1),
        book: row.bookNo,
        collector: row.collector?.name || po.office,
        used: String(row.used),
        voided: String(row.voided),
        gaps: row.gaps.length ? row.gaps.join(", ") : po.none,
        duplicates: row.duplicates.length ? row.duplicates.join(", ") : po.none,
      })),
    [shown, po],
  );

  const report: ReportMenuItem = useMemo(
    () => ({
      key: "donor-member-receipt-audit",
      title: po.auditTitle,
      subtitle: `${pm.meta.printedOn}: ${displayDate(todayDhaka(), "en")}`,
      endpoint: "/donor-members/reports/receipt-audit",
      printable: "table",
      columns,
    }),
    [po, pm, columns],
  );

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <div className="no-print">
        <PageHeading
          title={o.auditTitle}
          subtitle={o.auditSubtitle}
          backTo="/donor-members"
          backLabel={t.common.backToList}
          actions={
            <Link to="/donor-members/reports/collectors" className={btn.secondary}>
              <UserRoundCheck size={16} aria-hidden="true" />
              {o.collectorsTitle}
            </Link>
          }
        />
      </div>

      <section className={`no-print ${panel} flex flex-wrap items-center gap-3 p-4`}>
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-4 w-4 accent-teal-600" />
          {o.onlyProblems}
        </label>
        <div className="ms-auto">
          <DataExportPrintActions
            title={po.auditTitle}
            columns={columns}
            data={printRows}
            fileName={`donor-receipt-audit-${todayDhaka()}`}
            paperSize={paperSize}
            orientation={orientation}
            onPaperSizeChange={setPaperSize}
            onOrientationChange={setOrientation}
          />
        </div>
      </section>

      <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricTile label={o.books} value={localizeDigits(rows.length, lang)} tone="teal" loading={loading} />
        <MetricTile label={o.problems} value={localizeDigits(problemRows.length, lang)} tone={problemRows.length ? "amber" : "slate"} loading={loading} />
        <MetricTile label={o.gapsTotal} value={localizeDigits(gapsTotal, lang)} tone={gapsTotal ? "rose" : "slate"} loading={loading} />
      </div>

      {problemRows.length > 0 && (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertTriangle size={17} aria-hidden="true" />
          {problemRows.map((row) =>
            row.bookId ? (
              <Link key={row.bookId} to={receiptBookPath(row.bookId)} className="rounded-full border border-amber-300 bg-white px-3 py-0.5 font-medium hover:underline dark:border-amber-700 dark:bg-amber-950/50">
                {localizeDigits(row.bookNo, lang)}
              </Link>
            ) : (
              <span key={row.bookNo} className="rounded-full border border-amber-300 bg-white px-3 py-0.5 font-medium dark:border-amber-700 dark:bg-amber-950/50">
                {localizeDigits(row.bookNo, lang)}
              </span>
            ),
          )}
        </div>
      )}

      {error && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-600 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">{o.loadFailed}</div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="print-preview-wrap">
          <PaginatedReportPreview loading={loading} report={report} rows={printRows} paperSize={paperSize} orientation={orientation} />
        </div>
      </div>
    </div>
  );
}
