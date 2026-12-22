import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { localizeDigits, useLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import DataExportPrintActions, { type Orientation, type PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import type { ReportMenuItem } from "../reports/types";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorArea, DonorCollectionGroupBy, DonorCollectionRow, DonorCollector } from "./donorMember.types";
import { displayDate, monthLabel, taka, todayDhaka } from "./donorMemberFormat";
import { btn, field, MetricTile, PageHeading, panel, SelectField } from "./components/DonorBits";

const GROUPS: DonorCollectionGroupBy[] = ["month", "type", "area", "collector"];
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

export default function DonorCollectionReportPage() {
  const t = useText(donorMemberText);
  const r = t.reports;
  const p = usePrintText(donorMemberText);
  const pr = p.reports;
  const o = useText(donorOpsText).common;
  const lang = useLang();

  const initial = rangeFor("thisYear");
  const [preset, setPreset] = useState<Preset>("thisYear");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [groupBy, setGroupBy] = useState<DonorCollectionGroupBy>("month");
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [areaId, setAreaId] = useState("");
  const [collectorId, setCollectorId] = useState("");
  const [rows, setRows] = useState<DonorCollectionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  const invalidRange = !!from && !!to && from > to;

  useEffect(() => {
    donorMemberApi.areas().then((list) => setAreas(list.filter((a) => a.id))).catch(() => undefined);
    donorMemberApi.collectors().then(setCollectors).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (invalidRange) return;
    let cancelled = false;
    setLoading(true);
    donorMemberApi
      .collectionReport({
        from: from || undefined,
        to: to || undefined,
        groupBy,
        areaId: areaId ? Number(areaId) : undefined,
        collectorId: collectorId ? Number(collectorId) : undefined,
      })
      .then((res) => {
        if (cancelled) return;
        setRows(res.rows);
        setTotal(res.total);
        setError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setTotal(0);
        setError(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [from, to, groupBy, areaId, collectorId, invalidRange]);

  const applyPreset = (key: Preset) => {
    const range = rangeFor(key);
    setPreset(key);
    setFrom(range.from);
    setTo(range.to);
  };

  const receipts = useMemo(() => rows.reduce((sum, row) => sum + row.count, 0), [rows]);

  const rowLabel = (row: DonorCollectionRow) => {
    if (groupBy === "month" && /^\d{4}-\d{2}/.test(row.key || "")) return monthLabel(row.key.slice(0, 7), p, "en") || row.label;
    return row.label || row.key || pr.unassigned;
  };

  const columns = useMemo(
    () => [
      { header: pr.col.serial, key: "serial" },
      { header: pr.group[groupBy] || pr.col.group, key: "label" },
      { header: pr.col.count, key: "period" },
      { header: pr.col.amountTk, key: "income" },
    ],
    [pr, groupBy],
  );

  const printRows = useMemo(
    () => rows.map((row, index) => ({ id: row.key || index, label: rowLabel(row), period: String(row.count), income: row.amount })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, groupBy, p],
  );
  const exportRows = useMemo(() => printRows.map((row, index) => ({ ...row, serial: index + 1 })), [printRows]);

  const periodText = from && to ? `${displayDate(from, "en")} – ${displayDate(to, "en")}` : from ? displayDate(from, "en") : to ? displayDate(to, "en") : pr.allTime;

  const areaName = areas.find((a) => String(a.id) === areaId)?.name;
  const collectorName = collectors.find((c) => String(c.id) === collectorId)?.name;

  const report: ReportMenuItem = useMemo(
    () => ({
      key: `donor-member-collection-${groupBy}`,
      title: pr.collectionTitle,
      subtitle: pr.group[groupBy] || "",
      endpoint: "/donor-members/reports/collection",
      printable: "account-register",
      columns,
      printSummaryLabel: pr.totalCollected,
      printMeta: [
        { label: pr.meta.period, value: periodText },
        ...(areaName ? [{ label: pr.meta.area, value: areaName }] : []),
        ...(collectorName ? [{ label: pr.meta.collector, value: collectorName }] : []),
        { label: pr.meta.printedOn, value: displayDate(todayDhaka(), "en") },
      ],
    }),
    [pr, columns, groupBy, periodText, areaName, collectorName],
  );

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <div className="no-print">
        <PageHeading
          title={r.collectionTitle}
          subtitle={r.collectionSubtitle}
          backTo="/donor-members"
          backLabel={t.common.backToList}
          actions={
            <Link to="/donor-members/reports/dues" className={btn.secondary}>
              <AlertCircle size={16} aria-hidden="true" />
              {r.duesTitle}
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
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            {r.groupBy}
            <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
              {GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupBy(g)}
                  className={`h-9 rounded-lg px-3.5 text-sm transition ${
                    groupBy === g ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200" : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                  }`}
                >
                  {r.group[g]}
                </button>
              ))}
            </div>
          </div>
          {areas.length > 0 && (
            <div className="w-full sm:w-44">
              <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{o.area}</span>
              <SelectField value={areaId} onChange={setAreaId} ariaLabel={o.area}>
                <option value="">{r.all}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          {collectors.length > 0 && (
            <div className="w-full sm:w-44">
              <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{o.collector}</span>
              <SelectField value={collectorId} onChange={setCollectorId} ariaLabel={o.collector}>
                <option value="">{r.all}</option>
                {collectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          <div className="ms-auto">
            <DataExportPrintActions
              title={pr.collectionTitle}
              columns={columns}
              data={exportRows}
              fileName={`donor-collection-${groupBy}-${from || "all"}-${to || "all"}`}
              paperSize={paperSize}
              orientation={orientation}
              onPaperSizeChange={setPaperSize}
              onOrientationChange={setOrientation}
            />
          </div>
        </div>
        {invalidRange && <p className="text-sm text-rose-600 dark:text-rose-400">{r.invalidRange}</p>}
      </section>

      <div className="no-print grid grid-cols-2 gap-3">
        <MetricTile label={r.totalCollected} value={taka(total, lang)} tone="emerald" loading={loading} />
        <MetricTile label={r.totalReceipts} value={localizeDigits(receipts, lang)} tone="teal" loading={loading} />
      </div>

      {error && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-600 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">{r.loadFailed}</div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="print-preview-wrap">
          <PaginatedReportPreview loading={loading} report={report} rows={printRows} paperSize={paperSize} orientation={orientation} />
        </div>
      </div>
    </div>
  );
}
