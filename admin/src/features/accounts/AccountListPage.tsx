import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pencil, Printer, Trash2 } from "lucide-react";
import api from "../../services/api";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useAccountOptions } from "./useAccountOptions";
import { AccountRow, AccountType, daysAgoInput, formatDateInput, money, partyName, toDateInput, toTimeInput } from "./accountHelpers";
import AccountReceiptModal from "./AccountReceiptModal";
import AccountEditModal from "./AccountEditModal";
import AccountPrintPreviewModal from "./AccountPrintPreviewModal";
import { buildLedgerPrint } from "./accountPrint";
import { commonText, formatNumber, useLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { accountsPrintText, accountsText } from "./accounts.text";

const datePresets = [
  { key: "all", days: null },
  { key: "today", days: 0 },
  { key: "3d", days: 3 },
  { key: "7d", days: 7 },
  { key: "15d", days: 15 },
  { key: "30d", days: 30 },
] as const;

const FieldLabel = ({ children, required = false }: { children: string; required?: boolean }) => (
  <label className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
    {children} {required && <span className="text-rose-600 dark:text-rose-400">*</span>}
  </label>
);

export default function AccountListPage() {
  const toast = useToastStore();
  const t = useText(accountsText);
  const c = useText(commonText);
  const lang = useLang();
  const { incomeFunds, expenseGroups } = useAccountOptions();
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get("type");
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"" | AccountType>(
    initialType === "income" || initialType === "expense" ? initialType : "",
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  // ফান্ডের নাম দিয়ে সরাসরি টেক্সট সার্চ - ফান্ড ড্রপডাউন শুধু বর্তমান খাত
  // সেটিংসে যা আছে তাই দেখায়, কিন্তু কোনো পুরনো/ভুলবশত তৈরি এন্ট্রির ফান্ড নাম
  // সেটিংসে না-ও থাকতে পারে (যেমন কোনো পুরনো কোড বাগের কারণে তৈরি এন্ট্রি) -
  // সেগুলো খুঁজে বের করে বাল্ক-ডিলিট করার জন্য এই ফ্রি-টেক্সট ফিল্টার দরকার।
  const [fundFilter, setFundFilter] = useState("");
  const [from, setFrom] = useState(formatDateInput(new Date()));
  const [to, setTo] = useState(formatDateInput(new Date()));
  const [activePreset, setActivePreset] = useState<string>("today");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const applyPreset = (preset: (typeof datePresets)[number]) => {
    setActivePreset(preset.key);
    if (preset.days === null) {
      setFrom("");
      setTo("");
      return;
    }
    setFrom(preset.days === 0 ? formatDateInput(new Date()) : daysAgoInput(preset.days));
    setTo(formatDateInput(new Date()));
  };

  const handleFromChange = (value: string) => {
    setActivePreset("");
    setFrom(value);
  };

  const handleToChange = (value: string) => {
    setActivePreset("");
    setTo(value);
  };

  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [printingRow, setPrintingRow] = useState<AccountRow | null>(null);
  const [listPrintOpen, setListPrintOpen] = useState(false);
  const p = usePrintText(accountsPrintText);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = {};
      if (typeFilter) params.type = typeFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (fundFilter.trim()) params.fund = fundFilter.trim();
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await api.get("/accounts", { params });
      const data = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.data) ? res.data.data : [];
      setRows(data);
    } catch (err) {
      logger.error("Accounts list load failed:", err);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, categoryFilter, fundFilter, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  // ফিল্টার বদলালে বা তালিকা রিফ্রেশ হলে আগের নির্বাচন আর প্রাসঙ্গিক থাকে না।
  useEffect(() => {
    setSelectedIds(new Set());
  }, [rows]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          const amount = Number(row.amount || 0);
          if (row.type === "income") acc.income += amount;
          else acc.expense += amount;
          return acc;
        },
        { income: 0, expense: 0 },
      ),
    [rows],
  );

  // বর্তমান ফিল্টারের সব লেনদেন রেজিস্টার আকারে প্রিন্ট (মডাল খোলা থাকলেই তৈরি হয়)।
  const ledgerPrint = useMemo(
    () =>
      listPrintOpen
        ? buildLedgerPrint(rows, { type: typeFilter, from, to, fund: fundFilter.trim(), category: categoryFilter }, p)
        : null,
    [listPrintOpen, rows, typeFilter, from, to, fundFilter, categoryFilter, p],
  );

  const categoryFilterOptions = useMemo(() => {
    if (typeFilter === "income") return incomeFunds.flatMap((f) => f.categories);
    if (typeFilter === "expense") return expenseGroups.flatMap((g) => g.categories);
    return [...new Set([...incomeFunds.flatMap((f) => f.categories), ...expenseGroups.flatMap((g) => g.categories)])];
  }, [typeFilter, incomeFunds, expenseGroups]);

  const handleTypeFilterChange = (value: "" | AccountType) => {
    setTypeFilter(value);
    setCategoryFilter("");
  };

  const closeEdit = () => setEditing(null);

  const handleDelete = (row: AccountRow) => {
    useConfirmStore.getState().show({
      title: t.deleteEntryTitle,
      message: t.deleteEntryMessage(partyName(row), money(row.amount)),
      confirmText: t.deleteConfirm,
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/accounts/${row.id}`);
          toast.push("success", t.entryDeleted);
          setRows((prev) => prev.filter((r) => r.id !== row.id));
        } catch (err: any) {
          const msg = err?.response?.data?.message || t.deleteFailed;
          toast.push("error", msg);
        }
      },
    });
  };

  // দাতা সদস্যের চাঁদা থেকে আসা এন্ট্রি এখান থেকে মোছা যায় না - বাছাইয়েও আসে না।
  const selectableRows = rows.filter((row) => !row.donorMemberNo);
  const allVisibleSelected = selectableRows.length > 0 && selectableRows.every((row) => selectedIds.has(row.id));
  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? new Set() : new Set(selectableRows.map((row) => row.id)));
  };
  const toggleSelectRow = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedTotal = useMemo(
    () => rows.filter((row) => selectedIds.has(row.id)).reduce((sum, row) => sum + Number(row.amount || 0), 0),
    [rows, selectedIds],
  );

  const handleBulkDelete = () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    useConfirmStore.getState().show({
      title: t.bulkDeleteTitle,
      message: t.bulkDeleteMessage(formatNumber(ids.length, lang), money(selectedTotal)),
      confirmText: t.deleteAll,
      danger: true,
      onConfirm: async () => {
        try {
          setBulkDeleting(true);
          const res = await api.post("/accounts/bulk-delete", { ids });
          const count = res.data?.count ?? res.data?.data?.count ?? ids.length;
          toast.push("success", t.bulkDeleted(formatNumber(count, lang)));
          setRows((prev) => prev.filter((r) => !selectedIds.has(r.id)));
          setSelectedIds(new Set());
        } catch (err: any) {
          const msg = err?.response?.data?.message || t.deleteFailed;
          toast.push("error", msg);
        } finally {
          setBulkDeleting(false);
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t.listTitle} subtitle={t.listSubtitle} />

      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {datePresets.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => applyPreset(preset)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              activePreset === preset.key
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            {t.presets[preset.key]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div>
          <FieldLabel>{t.type}</FieldLabel>
          <select
            className="h-10 w-40 rounded border px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            value={typeFilter}
            onChange={(e) => handleTypeFilterChange(e.target.value as "" | AccountType)}
          >
            <option value="">{t.presets.all}</option>
            <option value="income">{t.income}</option>
            <option value="expense">{t.expense}</option>
          </select>
        </div>
        <div>
          <FieldLabel>{t.category}</FieldLabel>
          <select
            className="h-10 w-48 rounded border px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">{t.allCategories}</option>
            {categoryFilterOptions.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel>{t.searchFund}</FieldLabel>
          <Input
            type="text"
            placeholder={t.fundNamePlaceholder}
            className="h-10 w-44"
            value={fundFilter}
            onChange={(e) => setFundFilter(e.target.value)}
          />
        </div>
        <div>
          <FieldLabel>{t.startDate}</FieldLabel>
          <Input type="date" className="h-10 w-40" value={from} onChange={(e) => handleFromChange(e.target.value)} />
        </div>
        <div>
          <FieldLabel>{t.endDate}</FieldLabel>
          <Input type="date" className="h-10 w-40" value={to} onChange={(e) => handleToChange(e.target.value)} />
        </div>
        <div className="ms-auto flex flex-wrap gap-3 text-sm">
          <span className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
            {t.totalIncome}: {money(totals.income)}
          </span>
          <span className="rounded-lg bg-rose-50 px-3 py-2 font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
            {t.totalExpense}: {money(totals.expense)}
          </span>
          <button
            type="button"
            onClick={() => setListPrintOpen(true)}
            disabled={loading || rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 font-semibold text-white shadow-sm transition hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <Printer size={16} /> {c.print}
          </button>
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 shadow-sm dark:border-rose-900/50 dark:bg-rose-950/30">
          <span className="text-sm font-medium text-rose-700 dark:text-rose-400">
            {t.selectedSummary(formatNumber(selectedIds.size, lang), money(selectedTotal))}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              {t.clearSelection}
            </button>
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={handleBulkDelete}
              className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              {bulkDeleting ? t.deleting : t.deleteSelected}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {loading ? (
          <div className="p-4">
            <SkeletonList items={6} />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title={t.noEntries} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-sm">
              <thead className="bg-slate-50 text-start text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      aria-label={t.selectAll}
                    />
                  </th>
                  <th className="px-4 py-3">{c.date}</th>
                  <th className="px-4 py-3">{t.no}</th>
                  <th className="px-4 py-3">{t.type}</th>
                  <th className="px-4 py-3">{t.fundCategory}</th>
                  <th className="px-4 py-3">{c.name}</th>
                  <th className="px-4 py-3">{c.amount}</th>
                  <th className="px-4 py-3">{t.method}</th>
                  <th className="px-4 py-3 text-end">{c.actions}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={`border-t hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800 ${
                      selectedIds.has(row.id) ? "bg-rose-50/60 dark:bg-rose-950/20" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.id)}
                        onChange={() => toggleSelectRow(row.id)}
                        disabled={!!row.donorMemberNo}
                        title={row.donorMemberNo ? t.donorMemberLocked : undefined}
                        aria-label={t.selectEntry}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                      {toDateInput(row.entryDate)} <span className="text-slate-400 dark:text-slate-500">{toTimeInput(row.entryTime)}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {(row.type === "income" ? row.receiptNo : row.voucherNo) || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          row.type === "income" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400"
                        }`}
                      >
                        {row.type === "income" ? t.income : t.expense}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {row.fund} <span className="text-slate-400 dark:text-slate-500">/ {row.category}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">
                      {partyName(row)}
                      {!!row.donorMemberNo && (
                        <Link
                          to={`/donor-members/${row.donorMemberNo}`}
                          title={t.donorMemberLocked}
                          className="ms-2 inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300"
                        >
                          {t.donorMemberLink} #{formatNumber(row.donorMemberNo, lang)}
                        </Link>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 font-semibold ${
                        row.type === "income" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {money(row.amount)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{row.paymentMethod}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPrintingRow(row)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:text-slate-500 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
                          title={row.type === "income" ? t.printReceipt : t.printVoucher}
                        >
                          <Printer size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(row)}
                          disabled={!!row.donorMemberNo}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400 dark:text-slate-500 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
                          title={row.donorMemberNo ? t.donorMemberLocked : c.edit}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          disabled={!!row.donorMemberNo}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400 dark:text-slate-500 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          title={row.donorMemberNo ? t.donorMemberLocked : c.delete}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AccountEditModal row={editing} onClose={closeEdit} onSaved={load} />
      <AccountReceiptModal row={printingRow} onClose={() => setPrintingRow(null)} />
      {ledgerPrint && (
        <AccountPrintPreviewModal
          open={listPrintOpen}
          onClose={() => setListPrintOpen(false)}
          report={ledgerPrint.report}
          rows={ledgerPrint.rows}
          fileName={`transactions-${from || "all"}-${to || "all"}`}
        />
      )}
    </div>
  );
}
