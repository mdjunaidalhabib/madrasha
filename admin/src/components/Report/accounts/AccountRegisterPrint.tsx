import { useMemo } from "react";
import { formatNumber, localizeDigits, usePrintLang, usePrintText } from "@madrasha/shared-ui/src/i18n";
import type { ReportMenuItem } from "../../../features/reports/types";
import { accountsPrintText } from "../../../features/accounts/accounts.text";
import { amountInWords } from "../../../features/accounts/amountInWords";
import { useReportText } from "../useReportText";
import SignatureImage, { useSignatureCaption } from "../SignatureImage";
import "./account-print.css";

/**
 * হিসাব বিভাগের সব তালিকা-প্রিন্ট (লেনদেন রেজিস্টার, আয়/ব্যয় রেজিস্টার, আয়-ব্যয় বিবরণী)
 * এই একটা printable দিয়ে ছাপা হয় - কোন কলাম আসবে তা report.columns ঠিক করে।
 *
 * কলাম key-এর নিয়ম:
 *  - "serial": ক্রমিক নং (সাবটোটাল সারি বাদে গোনা হয়)
 *  - "income" / "expense" / "balance": সংখ্যা (number), ডানে সাজানো, শেষ পাতায় মোট
 *  - বাকি সব: লেখা, অঙ্ক ছাপার ভাষায় রূপান্তরিত
 * সারিতে `__bold: true` = সাবটোটাল (যেমন ফান্ডের মোট) - মোট হিসাবে ধরা হয় না।
 *
 * পাতা ভাগ (PaginatedReportPreview) tbody-এর প্রতিটি tr-কে একটা ডেটা সারি ধরে, তাই
 * মোটের সারি tfoot-এ আর সারাংশ+স্বাক্ষর .report-block-signature-এ - দুটোই শেষ পাতায়।
 */

const MONEY_KEYS = new Set(["income", "expense", "balance"]);
const CENTER_KEYS = new Set(["serial", "date", "doc_no", "method", "period"]);

type Props = {
  report: ReportMenuItem;
  rows: Record<string, any>[];
  /** The whole report's rows (all pages) - totals must not depend on which page this is. */
  groupRows: Record<string, any>[];
  startIndex?: number;
  isFirstPage?: boolean;
  isLastPage?: boolean;
};

const num = (value: unknown) => Number(value || 0);

export default function AccountRegisterPrint({
  report,
  rows,
  groupRows,
  startIndex = 0,
  isFirstPage = true,
  isLastPage = true,
}: Props) {
  const p = usePrintText(accountsPrintText);
  const r = useReportText();
  const { lang } = usePrintLang();
  const headCaption = useSignatureCaption("head", r.sign.head);
  const columns = report.columns;
  const keys = new Set(columns.map((c) => c.key));
  const hasIncome = keys.has("income");
  const hasExpense = keys.has("expense");

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let count = 0;
    groupRows.forEach((row) => {
      if (row.__bold) return;
      income += num(row.income);
      expense += num(row.expense);
      count += 1;
    });
    return { income, expense, net: income - expense, count };
  }, [groupRows]);

  // ক্রমিক নং: এই পাতার আগের সব (সাবটোটাল নয় এমন) সারি গুনে শুরু।
  const serialBase = useMemo(
    () => groupRows.slice(0, startIndex).filter((row) => !row.__bold).length,
    [groupRows, startIndex],
  );

  const money = (value: unknown) => formatNumber(num(value), lang);
  const text = (value: unknown) => {
    const s = value === null || value === undefined || value === "" ? "-" : String(value);
    return localizeDigits(s, lang);
  };

  const firstMoneyIndex = columns.findIndex((c) => MONEY_KEYS.has(c.key));
  const labelSpan = firstMoneyIndex > 0 ? firstMoneyIndex : 1;

  let serial = serialBase;
  const both = hasIncome && hasExpense;
  const wordsAmount = both ? totals.net : hasIncome ? totals.income : totals.expense;

  return (
    <div className="account-print w-full min-w-0 bg-white text-black">
      {isFirstPage && (
        <div className="report-block-heading account-print-heading">
          <h1 className="account-print-title">{report.title}</h1>
          {report.subtitle && <p className="account-print-subtitle">{report.subtitle}</p>}
          {!!report.printMeta?.length && (
            <div className="account-print-meta">
              {report.printMeta.map((item) => (
                <span key={item.label}>
                  <b>{item.label}:</b> {text(item.value)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <table className="account-print-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={`${MONEY_KEYS.has(column.key) ? "is-money" : ""} ${
                  column.key === "serial" ? "is-serial" : ""
                } ${column.className || ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            if (!row.__bold) serial += 1;
            return (
              <tr key={`${row.id ?? "row"}-${startIndex + index}`} className={row.__bold ? "is-subtotal" : ""}>
                {columns.map((column) => {
                  const key = column.key;
                  if (key === "serial") {
                    return (
                      <td key={key} className="is-center is-serial">
                        {row.__bold ? "" : formatNumber(serial, lang)}
                      </td>
                    );
                  }
                  if (MONEY_KEYS.has(key)) {
                    const value = num(row[key]);
                    const blank = key !== "balance" && value === 0 && !row.__bold;
                    return (
                      <td
                        key={key}
                        className={`is-money ${key === "balance" && value < 0 ? "is-negative" : ""}`}
                      >
                        {blank ? "-" : money(value)}
                      </td>
                    );
                  }
                  return (
                    <td key={key} className={CENTER_KEYS.has(key) ? "is-center" : "is-text"}>
                      {text(row[key])}
                      {key === "party" && row.party_sub && (
                        <span className="account-print-sub">{text(row.party_sub)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {isLastPage && (
          <tfoot>
            <tr>
              <td colSpan={labelSpan} className="is-total-label">
                {p.total}
              </td>
              {columns.slice(labelSpan).map((column) => (
                <td key={column.key} className={MONEY_KEYS.has(column.key) ? "is-money" : ""}>
                  {column.key === "income"
                    ? money(totals.income)
                    : column.key === "expense"
                      ? money(totals.expense)
                      : column.key === "balance"
                        ? money(totals.net)
                        : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>

      {isLastPage && (
        <div className="report-block-signature account-print-footer">
          <div className={`account-print-summary ${both ? "is-three" : ""}`}>
            <div>
              <span>{p.entryCount}</span>
              <strong>{p.entriesUnit(formatNumber(totals.count, lang))}</strong>
            </div>
            {hasIncome && (
              <div className="is-income">
                <span>{report.printSummaryLabel ?? `${p.total} ${p.income}`}</span>
                <strong>৳ {money(totals.income)}</strong>
              </div>
            )}
            {hasExpense && (
              <div className="is-expense">
                <span>{p.total} {p.expense}</span>
                <strong>৳ {money(totals.expense)}</strong>
              </div>
            )}
            {both && (
              <div className={totals.net < 0 ? "is-expense" : "is-net"}>
                <span>
                  {p.netBalance} ({totals.net < 0 ? p.deficit : p.surplus})
                </span>
                <strong>৳ {money(Math.abs(totals.net))}</strong>
              </div>
            )}
          </div>

          <p className="account-print-words">
            <b>{p.inWords}:</b> {amountInWords(wordsAmount, lang)}
            {both && totals.net < 0 ? ` (${p.deficit})` : ""}
          </p>

          <div className="account-print-signatures">
            <div>
              <span className="account-print-sign-line">{p.preparedBy}</span>
            </div>
            <div>
              <span className="account-print-sign-line">{p.checkedBy}</span>
            </div>
            <div>
              <SignatureImage source="head" />
              <span className="account-print-sign-line">{headCaption}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
