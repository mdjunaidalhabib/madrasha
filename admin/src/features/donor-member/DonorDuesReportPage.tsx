import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3 } from "lucide-react";
import { localizeDigits, useLang, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import DataExportPrintActions, { type Orientation, type PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import type { ReportMenuItem } from "../reports/types";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorArea, DonorCollector, DonorDuesRow, DonorMemberType } from "./donorMember.types";
import { displayDate, taka, todayDhaka } from "./donorMemberFormat";
import { btn, MetricTile, PageHeading, panel, SelectField } from "./components/DonorBits";

const MIN_MONTH_OPTIONS = [1, 2, 3, 6, 12];

export default function DonorDuesReportPage() {
  const t = useText(donorMemberText);
  const r = t.reports;
  const p = usePrintText(donorMemberText);
  const pr = p.reports;
  const o = useText(donorOpsText).common;
  const lang = useLang();
  const { lang: printLang } = usePrintLang();

  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  /** Area id, or "n:<name>" for a legacy id-less area. */
  const [area, setArea] = useState("");
  const [collectorId, setCollectorId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [minMonths, setMinMonths] = useState("");
  const [rows, setRows] = useState<DonorDuesRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  useEffect(() => {
    donorMemberApi.types().then(setTypes).catch(() => undefined);
    donorMemberApi.areas().then(setAreas).catch(() => undefined);
    donorMemberApi.collectors().then(setCollectors).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    donorMemberApi
      .duesReport({
        area: area.startsWith("n:") ? area.slice(2) : undefined,
        areaId: area && !area.startsWith("n:") ? Number(area) : undefined,
        collectorId: collectorId ? Number(collectorId) : undefined,
        typeId: typeId ? Number(typeId) : undefined, minMonths: minMonths ? Number(minMonths) : undefined })
      .then((res) => {
        if (cancelled) return;
        setRows(res.rows);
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
  }, [area, collectorId, typeId, minMonths]);

  const totalDue = useMemo(() => rows.reduce((sum, row) => sum + row.totalDue, 0), [rows]);
  const typeName = types.find((type) => String(type.id) === typeId)?.name;
  const areaValue = (a: DonorArea) => (a.id ? String(a.id) : `n:${a.name}`);
  const areaName = areas.find((a) => areaValue(a) === area)?.name;
  const collectorName = collectors.find((c) => String(c.id) === collectorId)?.name;
  const showCollector = collectors.length > 0;

  // "account-register" printable: income = the due amount column (money, totalled on the last page).
  const columns = useMemo(
    () => [
      { header: pr.col.serial, key: "serial" },
      { header: pr.col.memberNo, key: "doc_no" },
      { header: pr.col.name, key: "party" },
      { header: pr.col.area, key: "area" },
      ...(showCollector ? [{ header: pr.col.collector, key: "collector" }] : []),
      { header: pr.col.type, key: "type_name" },
      { header: pr.col.dueMonths, key: "period" },
      { header: pr.col.lastPaid, key: "date" },
      { header: pr.col.dueTk, key: "income" },
    ],
    [pr, showCollector],
  );

  const printRows = useMemo(
    () =>
      rows.map((row) => ({
        id: row.memberNo,
        doc_no: String(row.memberNo),
        party: row.name,
        party_sub: row.phone || "",
        area: row.area || "-",
        collector: row.collectorName || "-",
        type_name: row.typeName || "-",
        period: String(row.dueMonths),
        date: row.lastPaidOn ? displayDate(row.lastPaidOn, printLang) : "-",
        income: row.totalDue,
      })),
    [rows, printLang],
  );

  const exportRows = useMemo(() => printRows.map((row, index) => ({ ...row, serial: index + 1, party: row.party_sub ? `${row.party} (${row.party_sub})` : row.party })), [printRows]);

  const report: ReportMenuItem = useMemo(
    () => ({
      key: "donor-member-dues",
      title: pr.duesTitle,
      subtitle: "",
      endpoint: "/donor-members/reports/dues",
      printable: "account-register",
      columns,
      printSummaryLabel: pr.totalDue,
      printMeta: [
        { label: pr.meta.area, value: areaName || pr.all },
        ...(collectorName ? [{ label: pr.meta.collector, value: collectorName }] : []),
        { label: pr.meta.type, value: typeName || pr.all },
        ...(minMonths ? [{ label: pr.meta.minMonths, value: pr.monthsOrMore(minMonths) }] : []),
        { label: pr.meta.printedOn, value: displayDate(todayDhaka(), "en") },
      ],
    }),
    [pr, columns, areaName, collectorName, typeName, minMonths],
  );

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <div className="no-print">
        <PageHeading
          title={r.duesTitle}
          subtitle={r.duesSubtitle}
          backTo="/donor-members"
          backLabel={t.common.backToList}
          actions={
            <Link to="/donor-members/reports/collection" className={btn.secondary}>
              <BarChart3 size={16} aria-hidden="true" />
              {r.collectionTitle}
            </Link>
          }
        />
      </div>

      <section className={`no-print ${panel} flex flex-wrap items-end gap-3 p-4`}>
        <div className="w-full sm:w-48">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t.common.area}</span>
          <SelectField value={area} onChange={setArea} ariaLabel={t.common.area}>
            <option value="">{r.all}</option>
            {areas.map((a) => (
              <option key={areaValue(a)} value={areaValue(a)}>
                {a.name}
              </option>
            ))}
          </SelectField>
        </div>
        {showCollector && (
          <div className="w-full sm:w-48">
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
        <div className="w-full sm:w-48">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t.common.type}</span>
          <SelectField value={typeId} onChange={setTypeId} ariaLabel={t.common.type}>
            <option value="">{r.all}</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-full sm:w-48">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{r.minMonths}</span>
          <SelectField value={minMonths} onChange={setMinMonths} ariaLabel={r.minMonths}>
            <option value="">{r.anyMonths}</option>
            {MIN_MONTH_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {r.monthsOrMore(localizeDigits(m, lang))}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="ms-auto">
          <DataExportPrintActions
            title={pr.duesTitle}
            columns={columns}
            data={exportRows}
            fileName={`donor-dues-${todayDhaka()}`}
            paperSize={paperSize}
            orientation={orientation}
            onPaperSizeChange={setPaperSize}
            onOrientationChange={setOrientation}
          />
        </div>
      </section>

      <div className="no-print grid grid-cols-2 gap-3">
        <MetricTile label={r.totalMembers} value={localizeDigits(rows.length, lang)} tone="teal" loading={loading} />
        <MetricTile label={r.totalDue} value={taka(totalDue, lang)} tone={totalDue > 0 ? "rose" : "slate"} loading={loading} />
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
