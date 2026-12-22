import { formatNumber, localizeDigits, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { invoicePreviewText, invoiceStatusText, feeReceiptText } from "./fee.text";
import { useSignatureCaption } from "../../components/Report/SignatureImage";
import {
  AmountBox,
  ReceiptFootNote,
  ReceiptMetaBoxes,
  ReceiptModalShell,
  ReceiptSignatures,
  ReceiptTitle,
} from "../../components/Report/receipt/ReceiptLayout";
import { displayDate } from "../accounts/accountPrint";
import { formatDateInput } from "../accounts/accountHelpers";
import { FeeStudentInfo, type FeeReceiptStudent } from "./FeeReceiptModal";
import { feeMonthLabel } from "./feeReceipt";

type PrintableInvoice = {
  id: number;
  title: string;
  amount: string | number;
  paidAmount: string | number;
  waivedAmount?: string | number;
  dueDate: string;
  status: string;
  month?: string | null;
};

type Props = {
  invoice: PrintableInvoice | null;
  student: FeeReceiptStudent;
  onClose: () => void;
};

/** একটা ফি ইনভয়েসের বিল/স্টেটমেন্ট (A5): ধার্য, পরিশোধিত, মওকুফ ও বাকি। */
export default function InvoicePrintModal({ invoice, student, onClose }: Props) {
  const v = useText(invoicePreviewText);
  const p = usePrintText(feeReceiptText);
  const STATUS_LABELS = usePrintText(invoiceStatusText);
  const authorityCaption = useSignatureCaption("authority", p.authoritySignature);
  const { lang } = usePrintLang();
  if (!invoice) return null;

  const amount = Number(invoice.amount || 0);
  const paid = Number(invoice.paidAmount || 0);
  const waived = Number(invoice.waivedAmount || 0);
  const due = Math.max(amount - paid - waived, 0);
  const digits = (value: string) => localizeDigits(value, lang);
  const n = (value: number) => formatNumber(value, lang);
  const cell = "border border-slate-700 px-2 py-1.5";
  const tone = due > 0 ? "neutral" : "income";

  return (
    <ReceiptModalShell open={!!invoice} modalTitle={v.title} onClose={onClose} printLabel={v.printNow}>
      <ReceiptTitle tone={tone}>{p.invoiceTitle}</ReceiptTitle>

      <ReceiptMetaBoxes
        tone={tone}
        items={[
          { label: p.invoiceNo, value: digits(`INV-${String(invoice.id).padStart(6, "0")}`), strong: true },
          { label: p.dueDate, value: digits(displayDate(invoice.dueDate)) },
          { label: p.status, value: STATUS_LABELS[invoice.status] || invoice.status },
        ]}
      />

      <FeeStudentInfo student={student} />

      <table className="mt-4 w-full border-collapse text-[13px]">
        <thead>
          <tr className="bg-slate-100">
            <th className={`${cell} text-start`}>{p.feeDesc}</th>
            <th className={`${cell} text-end`}>{p.feeAmount}</th>
            <th className={`${cell} text-end`}>{p.previouslyPaid}</th>
            {waived > 0 && <th className={`${cell} text-end`}>{p.waived}</th>}
            <th className={`${cell} text-end`}>{p.dueAfter}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={cell}>
              {invoice.title}
              {invoice.month ? ` — ${digits(feeMonthLabel(invoice.month, p.months))}` : ""}
            </td>
            <td className={`${cell} text-end tabular-nums`}>{n(amount)}</td>
            <td className={`${cell} text-end tabular-nums`}>{paid > 0 ? n(paid) : "-"}</td>
            {waived > 0 && <td className={`${cell} text-end tabular-nums`}>{n(waived)}</td>}
            <td className={`${cell} text-end font-semibold tabular-nums`}>{due > 0 ? n(due) : "-"}</td>
          </tr>
        </tbody>
      </table>

      {due > 0 ? (
        <AmountBox tone="expense" label={p.payable} amount={due} inWordsLabel={p.inWords} />
      ) : (
        <div className="mt-5 rounded-lg border-2 border-emerald-700 bg-emerald-50 px-4 py-3 text-center text-xl font-extrabold text-emerald-800">
          {p.fullyPaid}
        </div>
      )}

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
