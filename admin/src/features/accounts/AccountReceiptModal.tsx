import { AccountRow, formatDateInput, partyName, toTimeInput } from "./accountHelpers";
import { localizeDigits, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { accountsPrintText, accountsText } from "./accounts.text";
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
import { displayDate } from "./accountPrint";

type Props = {
  row: AccountRow | null;
  onClose: () => void;
};

/** হিসাব বিভাগের আয়ের মানি রশিদ / ব্যয়ের ভাউচার (A5)। */
export default function AccountReceiptModal({ row, onClose }: Props) {
  const t = useText(accountsText);
  const p = usePrintText(accountsPrintText);
  const authorityCaption = useSignatureCaption("authority", p.authoritySignature);
  const { lang: printLang } = usePrintLang();
  if (!row) return null;

  const isIncome = row.type === "income";
  const tone = isIncome ? "income" : "expense";
  const docTitle = isIncome ? p.moneyReceipt : p.expenseVoucher;
  const docNo = (isIncome ? row.receiptNo : row.voucherNo) || "-";
  const digits = (value: string) => localizeDigits(value, printLang);
  const time = toTimeInput(row.entryTime);

  return (
    <ReceiptModalShell open={!!row} modalTitle={t.printPreview(docTitle)} onClose={onClose} printLabel={t.printNow}>
      <ReceiptTitle tone={tone}>{docTitle}</ReceiptTitle>

      <ReceiptMetaBoxes
        tone={tone}
        items={[
          { label: isIncome ? p.receiptNo : p.voucherNo, value: digits(docNo), strong: true },
          { label: p.date, value: digits(`${displayDate(row.entryDate)}${time ? ` ${time}` : ""}`) },
        ]}
      />

      <div className="mt-4">
        <InfoLine label={isIncome ? p.receivedFrom : p.paidTo} value={partyName(row)} />
        {row.mobile && <InfoLine label={p.mobile} value={digits(row.mobile)} />}
        {row.address && <InfoLine label={p.address} value={row.address} />}
        <div className="grid grid-cols-2 gap-x-4">
          <InfoLine label={p.fund} value={row.fund || "-"} />
          <InfoLine label={p.category} value={row.category || "-"} />
        </div>
        <InfoLine
          label={p.paymentMethod}
          value={(row.paymentMethod && p.methodNames[row.paymentMethod.toUpperCase()]) || row.paymentMethod || "-"}
        />
        {row.note && <InfoLine label={p.note} value={row.note} />}
      </div>

      <AmountBox tone={tone} label={p.amount} amount={Number(row.amount || 0)} inWordsLabel={p.inWords} />

      {isIncome && <p className="mt-3 text-center text-[13px] font-medium text-slate-700">{p.receiptThanks}</p>}

      <ReceiptSignatures
        signers={[
          { caption: isIncome ? p.donorSignature : p.receiverSignature },
          { caption: p.accountantSignature },
          { caption: authorityCaption, source: "authority" },
        ]}
      />

      <ReceiptFootNote>
        {p.computerGenerated} {p.printedOn}: {digits(displayDate(formatDateInput(new Date())))}
      </ReceiptFootNote>
    </ReceiptModalShell>
  );
}
