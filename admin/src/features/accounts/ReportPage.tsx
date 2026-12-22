import { useEffect, useMemo, useState } from "react";
import { cachedGet } from "../../services/api";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import DataExportPrintActions, { Orientation, PaperSize } from "../../components/common/DataExportPrintActions";
import PaginatedReportPreview from "../../components/Report/PaginatedReportPreview";
import { ReportMenuItem } from "../../features/reports/types";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { formatDateInput, money } from "./accountHelpers";
import { accountsPrintText, accountsText } from "./accounts.text";
import { displayDate, periodLabel } from "./accountPrint";

type Row = {
  period?: string | number;
  fund?: string;
  category?: string;
  total_income: number | string;
  total_expense: number | string;
};

const filters = [
  { key: "daily", type: "daily", groupBy: "period" },
  { key: "monthly", type: "monthly", groupBy: "period" },
  { key: "yearly", type: "yearly", groupBy: "period" },
  { key: "byFund", type: "monthly", groupBy: "fund" },
  { key: "byCategory", type: "monthly", groupBy: "category" },
  { key: "fundCategory", type: "monthly", groupBy: "fund_category" },
] as const;

type RangeKey = "all" | "thisMonth" | "lastMonth" | "thisYear" | "";

const rangeFor = (key: RangeKey): { from: string; to: string } => {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (key === "thisMonth") return { from: formatDateInput(new Date(y, m, 1)), to: formatDateInput(now) };
  if (key === "lastMonth") {
    return { from: formatDateInput(new Date(y, m - 1, 1)), to: formatDateInput(new Date(y, m, 0)) };
  }
  if (key === "thisYear") return { from: formatDateInput(new Date(y, 0, 1)), to: formatDateInput(now) };
  return { from: "", to: "" };
};

const RANGE_KEYS = ["all", "thisMonth", "lastMonth", "thisYear"] as const;

type PrintRow = {
  period?: string;
  fund?: string;
  category?: string;
  income: number;
  expense: number;
  balance: number;
  __bold?: boolean;
};

export default function ReportPage() {
  const t = useText(accountsText);
  const p = usePrintText(accountsPrintText);
  const [active, setActive] = useState<(typeof filters)[number]>(filters[1]);
  const [rangeKey, setRangeKey] = useState<RangeKey>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  const applyRange = (key: (typeof RANGE_KEYS)[number]) => {
    const range = rangeFor(key);
    setRangeKey(key);
    setFrom(range.from);
    setTo(range.to);
  };

  const isFundCategory = active.groupBy === "fund_category";
  const isPeriod = active.groupBy === "period";

  // ছাপায় সময়ের লেবেল: দিন = DD-MM-YYYY, মাস = "ডিসেম্বর ২০২৬", বছর = "২০২৬"।
  const periodText = (value: Row["period"]) => {
    if (value === null || value === undefined || value === "") return p.unassigned;
    const s = String(value);
    if (active.key === "daily") return displayDate(s);
    if (active.key === "monthly") {
      const [y, mm] = s.split("-");
      const month = p.months[Number(mm) - 1];
      return month && y ? `${month} ${y}` : s;
    }
    if (active.key === "yearly") return String(Math.trunc(Number(s)) || s);
    return s;
  };

  const columns = useMemo(() => {
    const money3 = [
      { header: p.incomeTk, key: "income" },
      { header: p.expenseTk, key: "expense" },
      { header: p.balanceTk, key: "balance" },
    ];
    if (isFundCategory) {
      return [
        { header: p.serial, key: "serial" },
        { header: p.fund, key: "fund" },
        { header: p.category, key: "category" },
        ...money3,
      ];
    }
    const label = active.groupBy === "fund" ? p.fund : active.groupBy === "category" ? p.category : p.description;
    return [{ header: p.serial, key: "serial" }, { header: label, key: "period" }, ...money3];
  }, [isFundCategory, active.groupBy, p]);

  const reportMeta: ReportMenuItem = useMemo(
    () => ({
      key: "income-expense-report",
      title: p.statementTitle,
      subtitle: p.statementSubtitle(p.reportFilters[active.key]),
      endpoint: "/accounts/report",
      printable: "account-register",
      columns,
      printMeta: [
        { label: p.period, value: periodLabel(p, from, to) },
        { label: p.printedOn, value: displayDate(formatDateInput(new Date())) },
      ],
    }),
    [columns, active.key, p, from, to],
  );

  // ফান্ড ও খাত বিস্তারিত মোডে প্রতিটি ফান্ডের খাতগুলো আগে, তারপর সেই ফান্ডের
  // বোল্ড "ফান্ডের মোট" সারি - সর্বমোট হিসাবে সাবটোটাল সারি ধরা হয় না।
  const printRows = useMemo<PrintRow[]>(() => {
    const amounts = (row: Row) => {
      const income = Number(row.total_income || 0);
      const expense = Number(row.total_expense || 0);
      return { income, expense, balance: income - expense };
    };

    if (!isFundCategory) {
      return rows.map((row) => ({ period: isPeriod ? periodText(row.period) : String(row.period || p.unassigned), ...amounts(row) }));
    }

    const fundOrder: string[] = [];
    const byFund = new Map<string, Row[]>();
    rows.forEach((row) => {
      const fund = row.fund || p.unassigned;
      if (!byFund.has(fund)) {
        byFund.set(fund, []);
        fundOrder.push(fund);
      }
      byFund.get(fund)!.push(row);
    });

    const result: PrintRow[] = [];
    fundOrder.forEach((fund) => {
      const categoryRows = byFund.get(fund)!;
      let income = 0;
      let expense = 0;
      categoryRows.forEach((row, index) => {
        const a = amounts(row);
        income += a.income;
        expense += a.expense;
        result.push({ fund: index === 0 ? fund : "", category: row.category || p.unassigned, ...a });
      });
      result.push({ fund: "", category: `${p.fundTotal} (${fund})`, income, expense, balance: income - expense, __bold: true });
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, isFundCategory, isPeriod, active.key, p]);

  const exportRows = useMemo(() => {
    let serial = 0;
    return printRows.map((row) => ({ ...row, serial: row.__bold ? "" : ++serial }));
  }, [printRows]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          acc.income += Number(row.total_income || 0);
          acc.expense += Number(row.total_expense || 0);
          return acc;
        },
        { income: 0, expense: 0 },
      ),
    [rows],
  );

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError("");
        const params = new URLSearchParams({ type: active.type, groupBy: active.groupBy });
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        const res = await cachedGet(`/accounts/report?${params.toString()}`);
        const data = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];
        setRows(data);
      } catch (err) {
        logger.error("Accounts report load failed:", err);
        setRows([]);
        setError(t.reportLoadFailed);
      } finally {
        setLoading(false);
      }
    })();
  }, [active, from, to]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <PageHeader title={t.incomeExpenseReport} subtitle={t.reportSubtitle} />
        <DataExportPrintActions
          title={p.statementTitle}
          columns={columns}
          data={exportRows}
          fileName={`income-expense-${active.key}-${from || "all"}-${to || "all"}`}
          paperSize={paperSize}
          orientation={orientation}
          onPaperSizeChange={setPaperSize}
          onOrientationChange={setOrientation}
        />
      </div>

      <div className="no-print flex flex-wrap gap-2">
        {filters.map((filter) => (
          <Button
            key={`${filter.type}-${filter.groupBy}-${filter.key}`}
            variant={active.key === filter.key ? "primary" : "secondary"}
            onClick={() => setActive(filter)}
          >
            {t.reportFilters[filter.key]}
          </Button>
        ))}
      </div>

      <div className="no-print flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div>
          <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">{t.reportRange}</span>
          <div className="flex flex-wrap gap-2">
            {RANGE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyRange(key)}
                className={`h-10 rounded-full px-3.5 text-sm font-medium transition ${
                  rangeKey === key
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {t.rangePresets[key]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">{t.startDate}</label>
          <Input
            type="date"
            className="h-10 w-40"
            value={from}
            onChange={(e) => {
              setRangeKey("");
              setFrom(e.target.value);
            }}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">{t.endDate}</label>
          <Input
            type="date"
            className="h-10 w-40"
            value={to}
            onChange={(e) => {
              setRangeKey("");
              setTo(e.target.value);
            }}
          />
        </div>
      </div>

      <div className="no-print grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.totalIncome}</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{money(totals.income)}</p>
        </div>
        <div className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.totalExpense}</p>
          <p className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">{money(totals.expense)}</p>
        </div>
        <div className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.balance}</p>
          <p className="mt-2 text-2xl font-bold text-blue-700 dark:text-blue-400">
            {money(totals.income - totals.expense)}
          </p>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-600 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="print-preview-wrap">
          <PaginatedReportPreview
            loading={loading}
            report={reportMeta}
            rows={printRows}
            paperSize={paperSize}
            orientation={orientation}
          />
        </div>
      </div>
    </div>
  );
}
