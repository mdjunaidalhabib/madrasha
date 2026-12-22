import type { ReportMenuItem } from "../reports/types";
import { AccountRow, AccountType, formatDateInput, partyName, toDateInput } from "./accountHelpers";
import type { accountsPrintText } from "./accounts.text";

type PrintText = (typeof accountsPrintText)["bn"];

/** YYYY-MM-DD -> DD-MM-YYYY (প্রিন্টে প্রচলিত রূপ); ফাঁকা হলে ফাঁকা। */
export const displayDate = (iso: string | null | undefined) => {
  const d = (iso || "").slice(0, 10);
  const [y, m, day] = d.split("-");
  return y && m && day ? `${day}-${m}-${y}` : "";
};

/** সময়কালের লেখা: দুই তারিখ / শুধু শুরু / শুধু শেষ / কোনোটাই নয়। */
export const periodLabel = (p: PrintText, from?: string, to?: string) => {
  if (from && to) return from === to ? displayDate(from) : p.periodRange(displayDate(from), displayDate(to));
  if (from) return p.from(displayDate(from));
  if (to) return p.until(displayDate(to));
  return p.allTime;
};

export type LedgerFilters = {
  type?: "" | AccountType;
  from?: string;
  to?: string;
  fund?: string;
  category?: string;
  /** Replaces the period-based subtitle (e.g. "সর্বশেষ ৮ টি এন্ট্রি"). */
  subtitle?: string;
};

/**
 * লেনদেনের তালিকা থেকে "account-register" প্রিন্ট: তারিখ অনুযায়ী পুরোনো থেকে নতুন ক্রমে,
 * ধরন অনুযায়ী আয়/ব্যয়/দুটোর কলাম, শেষ পাতায় মোট-সারাংশ-স্বাক্ষর।
 */
export const buildLedgerPrint = (rows: AccountRow[], filters: LedgerFilters, p: PrintText) => {
  const type = filters.type || "";
  const title = type === "income" ? p.ledgerIncome : type === "expense" ? p.ledgerExpense : p.ledgerAll;

  const columns = [
    { header: p.serial, key: "serial" },
    { header: p.date, key: "date" },
    { header: type === "income" ? p.receiptNo : type === "expense" ? p.voucherNo : p.docNo, key: "doc_no" },
    { header: type === "income" ? p.donorName : type === "expense" ? p.receiverName : p.party, key: "party" },
    { header: p.fundCategory, key: "fund_category" },
    { header: p.method, key: "method" },
    ...(type !== "expense" ? [{ header: p.incomeTk, key: "income" }] : []),
    ...(type !== "income" ? [{ header: p.expenseTk, key: "expense" }] : []),
  ];

  const sorted = [...rows].sort((a, b) => {
    const da = `${toDateInput(a.entryDate)} ${a.entryTime || ""}`;
    const db = `${toDateInput(b.entryDate)} ${b.entryTime || ""}`;
    return da === db ? a.id - b.id : da < db ? -1 : 1;
  });

  const printRows = sorted.map((row, index) => {
    const amount = Number(row.amount || 0);
    return {
      id: row.id,
      serial: index + 1,
      date: displayDate(row.entryDate),
      doc_no: (row.type === "income" ? row.receiptNo : row.voucherNo) || "-",
      party: partyName(row),
      party_sub: row.mobile || "",
      fund_category: [row.fund, row.category].filter(Boolean).join(" / ") || "-",
      method: (row.paymentMethod && p.methodNames[row.paymentMethod.toUpperCase()]) || row.paymentMethod || "-",
      income: row.type === "income" ? amount : 0,
      expense: row.type === "expense" ? amount : 0,
    };
  });

  const meta = [
    { label: p.period, value: periodLabel(p, filters.from, filters.to) },
    { label: p.entryType, value: type === "income" ? p.income : type === "expense" ? p.expense : p.allTypes },
    ...(filters.fund ? [{ label: p.fund, value: filters.fund }] : []),
    ...(filters.category ? [{ label: p.category, value: filters.category }] : []),
    { label: p.printedOn, value: displayDate(formatDateInput(new Date())) },
  ];

  const report: ReportMenuItem = {
    key: `account-ledger-${type || "all"}`,
    title,
    subtitle: filters.subtitle || "",
    endpoint: "/accounts",
    printable: "account-register",
    columns,
    printMeta: meta,
  };

  return { report, rows: printRows };
};
