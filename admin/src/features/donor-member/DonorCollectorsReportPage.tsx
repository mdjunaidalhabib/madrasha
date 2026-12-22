import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck } from "lucide-react";
import { formatNumber, localizeDigits, useLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import DataExportPrintActions, { type Orientation, type PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import type { ReportMenuItem } from "../reports/types";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorCollectorReportRow } from "./donorMember.types";
import { displayDate, taka, todayDhaka } from "./donorMemberFormat";
import { btn, field, MetricTile, PageHeading, panel } from "./components/DonorBits";

const PRESETS = ["thisMonth", "lastMonth", "thisYear", "all"] as const;
type Preset = (typeof PRESETS)[number] | "";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const rangeFor = (key: Preset) => {
  const [y, m] = todayDhaka().split("-").map(Number);
  if (key === "thisMonth") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (key === "lastMonth") return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m - 1, 0)) };
  if (key === "thisYear") return { from: `${y}-01-01`, to: `${y}-12-31` };
  return { from: "", to: "" };
};

export default function DonorCollectorsReportPage() {
  const t = useText(donorMemberText);
  const r = t.reports;
  const o = useText(donorOpsText).reports;
  const p = usePrintText(donorMemberText).reports;
  const po = usePrintText(donorOpsText).reports;
  const lang = useLang();

  const initial = rangeFor("thisMonth");
  const [preset, setPreset] = useState<Preset>("thisMonth");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [rows, setRows] = useState<DonorCollectorReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const invalidRange = !!from && !!to && from > to;

  useEffect(() => {
    if (invalidRange) return;
    let cancelled = false;
    setLoading(true);
    donorMemberApi
      .collectorsReport({ from: from || undefined, to: to || undefined })
      .then((res) => {
        if (cancelled) return;
        setRows(res);
        setError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setError(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [from, to, invalidRange]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({ collected: sum.collected + row.collected, handed: sum.handed + row.handedOver, cash: sum.cash + row.cashInHand }),
        { collected: 0, handed: 0, cash: 0 },
      ),
    [rows],
  );

  const applyPreset = (key: Preset) => {
    const range = rangeFor(key);
    setPreset(key);
    setFrom(range.from);
    setTo(range.to);
  };

  // account-register: "income" = collected (money, totalled); the rest print as formatted text.
  const columns = useMemo(
    () => [
      { header: po.collectorsCol.serial, key: "serial" },
      { header: po.collectorsCol.collector, key: "party" },
      { header: po.collectorsCol.members, key: "period" },
      { header: po.collectorsCol.collected, key: "income" },
      { header: po.collectorsCol.handedOver, key: "handed" },
      { header: po.collectorsCol.cash, key: "cash" },
      { header: po.collectorsCol.due, key: "due" },
    ],
    [po],
  );

  const money = (value: number) => formatNumber(value, "en");
  const printRows = useMemo(
    () =>
      rows.map((row, index) => ({
        id: row.collector?.id ?? `none-${index}`,
        party: row.collector?.name || po.office,
        period: String(row.members),
        income: row.collected,
        handed: money(row.handedOver),
        cash: money(row.cashInHand),
        due: money(row.dueTotal),
      })),
    [rows, po],
  );
  const exportRows = useMemo(() => printRows.map((row, index) => ({ ...row, serial: index + 1 })), [printRows]);

  const periodText = from && to ? `${displayDate(from, "en")} – ${displayDate(to, "en")}` : from ? displayDate(from, "en") : to ? displayDate(to, "en") : p.allTime;

  const report: ReportMenuItem = useMemo(
    () => ({
      key: "donor-member-collectors",
      title: po.collectorsTitle,
      subtitle: "",
      endpoint: "/donor-members/reports/collectors",
      printable: "account-register",
      columns,
      printSummaryLabel: po.totalCollected,
      printMeta: [
        { label: p.meta.period, value: periodText },
        { label: p.meta.printedOn, value: displayDate(todayDhaka(), "en") },
      ],
    }),
    [po, p, columns, periodText],
  );

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <div className="no-print">
        <PageHeading
          title={o.collectorsTitle}
          subtitle={o.collectorsSubtitle}
          backTo="/donor-members"
          backLabel={t.common.backToList}
          actions={
            <Link to="/donor-members/reports/receipt-audit" className={btn.secondary}>
              <ClipboardCheck size={16} aria-hidden="true" />
              {o.auditTitle}
            </Link>
          }
        />
      </div>

      <section className={`no-print ${panel} space-y-4 p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`h-10 rounded-full px-4 text-sm font-medium transition ${
                preset === key
                  ? "bg-teal-700 text-white shadow-sm dark:bg-teal-600"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {r.rangePresets[key]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex w-full flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 sm:w-44">
            {r.from}
            <input
              type="date"
              className={`${field.input} ${invalidRange ? field.invalid : ""}`}
              value={from}
              onChange={(e) => {
                setPreset("");
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="flex w-full flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 sm:w-44">
            {r.to}
            <input
              type="date"
              className={`${field.input} ${invalidRange ? field.invalid : ""}`}
              value={to}
              onChange={(e) => {
                setPreset("");
                setTo(e.target.value);
              }}
            />
          </label>
          <div className="ms-auto">
            <DataExportPrintActions
              title={po.collectorsTitle}
              columns={columns}
              data={exportRows}
              fileName={`donor-collectors-${from || "all"}-${to || "all"}`}
              paperSize={paperSize}
              orientation={orientation}
              onPaperSizeChange={setPaperSize}
              onOrientationChange={setOrientation}
            />
          </div>
        </div>
        {invalidRange && <p className="text-sm text-rose-600 dark:text-rose-400">{r.invalidRange}</p>}
      </section>

      <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricTile label={o.totalCollected} value={taka(totals.collected, lang)} tone="emerald" loading={loading} />
        <MetricTile label={o.totalHanded} value={taka(totals.handed, lang)} tone="teal" loading={loading} />
        <MetricTile label={o.totalCash} value={taka(totals.cash, lang)} tone={totals.cash > 0 ? "amber" : "slate"} loading={loading} sub={localizeDigits(rows.length, lang) + " " + o.collectorsCol.collector} />
      </div>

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
