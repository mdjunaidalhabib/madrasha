import { CircleCheck } from "lucide-react";
import { formatNumber, localizeDigits, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { useSignatureCaption } from "../../components/Report/SignatureImage";
import {
  AmountBox,
  InfoLine,
  ReceiptFootNote,
  ReceiptMetaBoxes,
  ReceiptModalShell,
  ReceiptSignatures,
  ReceiptTitle,
} from "../../components/Report/receipt/ReceiptLayout";
import { displayDate } from "../accounts/accountPrint";
import { formatDateInput } from "../accounts/accountHelpers";
import { feeReceiptText, feeReceiptUiText } from "./fee.text";
import { feeMonthLabel, feeReceiptNo } from "./feeReceipt";

export type FeeReceiptStudent = {
  name: string;
  regNo?: string | number | null;
  className?: string | null;
  roll?: string | number | null;
  father?: string | null;
  mobile?: string | null;
};

export type FeeReceiptLine = {
  title: string;
  /** "YYYY-MM" for monthly fees. */
  month?: string | null;
  /** Invoice's full charge. */
  amount: number;
  paidNow: number;
  dueAfter: number;
};

export type FeeReceiptData = {
  /** Backend's receipt no (also stored on the ledger entries); falls back to the payment ids. */
  receiptNo?: string;
  paymentIds: number[];
  /** YYYY-MM-DD */
  paidAt: string;
  method: string;
  methodLabel?: string | null;
  transactionRef?: string | null;
  note?: string | null;
  student: FeeReceiptStudent;
  lines: FeeReceiptLine[];
};

export const FeeStudentInfo = ({ student }: { student: FeeReceiptStudent }) => {
  const p = usePrintText(feeReceiptText);
  const { lang } = usePrintLang();
  const digits = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "-" : localizeDigits(String(v), lang));
  return (
    <div className="mt-4">
      <InfoLine label={p.studentName} value={student.name || "-"} />
      <div className="grid grid-cols-3 gap-x-4">
        <InfoLine label={p.regNo} value={digits(student.regNo)} />
        <InfoLine label={p.className} value={student.className || "-"} />
        <InfoLine label={p.roll} value={digits(student.roll)} />
      </div>
      {(student.father || student.mobile) && (
        <div className="grid grid-cols-2 gap-x-4">
          {student.father && <InfoLine label={p.father} value={student.father} />}
          {student.mobile && <InfoLine label={p.mobile} value={digits(student.mobile)} />}
        </div>
      )}
    </div>
  );
};

type Props = {
  data: FeeReceiptData | null;
  onClose: () => void;
  /** সদ্য ফি গ্রহণের পর খোলা হলে উপরে সফলতার বার্তা (প্রিন্টে আসে না)। */
  justPaid?: boolean;
};

/** ফি আদায়ের মানি রশিদ - এক লেনদেনে যতগুলো ফি নেওয়া হলো সব এক রশিদে (A5)। */
export default function FeeReceiptModal({ data, onClose, justPaid = false }: Props) {
  const p = usePrintText(feeReceiptText);
  const ui = useText(feeReceiptUiText);
  const authorityCaption = useSignatureCaption("authority", p.authoritySignature);
  const { lang } = usePrintLang();
  if (!data) return null;

  const digits = (value: string) => localizeDigits(value, lang);
  const n = (value: number) => formatNumber(value, lang);
  const totals = data.lines.reduce(
    (acc, line) => ({
      amount: acc.amount + line.amount,
      paid: acc.paid + line.paidNow,
      due: acc.due + line.dueAfter,
    }),
    { amount: 0, paid: 0, due: 0 },
  );
  const methodText = [p.methods[data.method] || data.method, data.methodLabel].filter(Boolean).join(" — ");
  const cell = "border border-slate-700 px-2 py-1.5";

  return (
    <ReceiptModalShell open={!!data} modalTitle={ui.modalTitle} onClose={onClose} printLabel={ui.printNow}>
      {justPaid && (
        <div className="no-print mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
          <CircleCheck size={16} /> {ui.paidBanner}
        </div>
      )}

      <ReceiptTitle tone="income">{p.title}</ReceiptTitle>

      <ReceiptMetaBoxes
        tone="income"
        items={[
          { label: p.receiptNo, value: digits(data.receiptNo || feeReceiptNo(data.paymentIds)), strong: true },
          { label: p.date, value: digits(displayDate(data.paidAt)) },
        ]}
      />

      <FeeStudentInfo student={data.student} />

      <table className="mt-4 w-full border-collapse text-[13px]">
        <thead>
          <tr className="bg-emerald-50">
            <th className={`${cell} w-10 text-center`}>{p.serial}</th>
            <th className={`${cell} text-start`}>{p.feeDesc}</th>
            <th className={`${cell} text-end`}>{p.feeAmount}</th>
            <th className={`${cell} text-end`}>{p.paidNow}</th>
            <th className={`${cell} text-end`}>{p.dueAfter}</th>
          </tr>
        </thead>
        <tbody>
          {data.lines.map((line, index) => (
            <tr key={`${line.title}-${line.month}-${index}`}>
              <td className={`${cell} text-center`}>{n(index + 1)}</td>
              <td className={cell}>
                {line.title}
                {line.month ? ` — ${digits(feeMonthLabel(line.month, p.months))}` : ""}
              </td>
              <td className={`${cell} text-end tabular-nums`}>{n(line.amount)}</td>
              <td className={`${cell} text-end font-semibold tabular-nums`}>{n(line.paidNow)}</td>
              <td className={`${cell} text-end tabular-nums`}>{line.dueAfter > 0 ? n(line.dueAfter) : "-"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold">
            <td className={`${cell} text-end`} colSpan={2}>
              {p.total}
            </td>
            <td className={`${cell} text-end tabular-nums`}>{n(totals.amount)}</td>
            <td className={`${cell} text-end tabular-nums`}>{n(totals.paid)}</td>
            <td className={`${cell} text-end tabular-nums`}>{totals.due > 0 ? n(totals.due) : "-"}</td>
          </tr>
        </tfoot>
      </table>

      <AmountBox tone="income" label={p.totalPaid} amount={totals.paid} inWordsLabel={p.inWords}>
        <div className="flex items-center justify-between gap-3 border-t border-emerald-700 px-4 py-1.5 text-[13px]">
          <span className="font-semibold">{p.remainingDue}</span>
          <span className={`font-bold ${totals.due > 0 ? "text-rose-700" : "text-emerald-700"}`}>
            {totals.due > 0 ? `৳ ${n(totals.due)}` : p.fullyPaid}
          </span>
        </div>
      </AmountBox>

      <div className="mt-3">
        <InfoLine label={p.method} value={methodText || "-"} />
        {data.transactionRef && <InfoLine label={p.transactionRef} value={digits(data.transactionRef)} />}
        {data.note && <InfoLine label={p.note} value={data.note} />}
      </div>

      <p className="mt-3 text-center text-[13px] font-medium text-slate-700">{p.thanks}</p>

      <ReceiptSignatures
        signers={[
          { caption: p.payerSignature },
          { caption: p.collectorSignature },
          { caption: authorityCaption, source: "authority" },
        ]}
      />

      <ReceiptFootNote>
        {p.computerGenerated} {p.printedOn}: {digits(displayDate(formatDateInput(new Date())))}
      </ReceiptFootNote>
    </ReceiptModalShell>
  );
}
