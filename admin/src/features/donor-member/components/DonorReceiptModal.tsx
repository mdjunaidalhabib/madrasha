import { formatNumber, localizeDigits, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { useSignatureCaption } from "../../../components/Report/SignatureImage";
import {
  AmountBox,
  InfoLine,
  ReceiptFootNote,
  ReceiptMetaBoxes,
  ReceiptModalShell,
  ReceiptSignatures,
  ReceiptTitle,
} from "../../../components/Report/receipt/ReceiptLayout";
import { accountsPrintText } from "../../accounts/accounts.text";
import { donorMemberText } from "../donorMember.text";
import { donorOpsText } from "../donorOps.text";
import { displayDate, periodsText, todayDhaka } from "../donorMemberFormat";
import type { DonorReceipt } from "../donorMember.types";

/** দাতা সদস্যের চাঁদার মানি রশিদ (A5) - same ReceiptLayout as the accounts receipt. */
export default function DonorReceiptModal({ receipt, onClose }: { receipt: DonorReceipt | null; onClose: () => void }) {
  const ui = useText(donorMemberText);
  const p = usePrintText(donorMemberText);
  const ap = usePrintText(accountsPrintText);
  const po = usePrintText(donorOpsText).common;
  const { lang } = usePrintLang();
  const authorityCaption = useSignatureCaption("authority", p.receipt.authoritySignature);
  if (!receipt) return null;

  const r = p.receipt;
  const digits = (value: string | number) => localizeDigits(String(value), lang);
  const method = (receipt.method && ap.methodNames[receipt.method.toUpperCase()]) || receipt.method || "-";
  const periods = periodsText(receipt.periodsCovered, p, lang) || r.advanceOnly;

  return (
    <ReceiptModalShell open modalTitle={ui.receipt.modalTitle} onClose={onClose} printLabel={ui.receipt.printNow}>
      <ReceiptTitle tone="income">{r.title}</ReceiptTitle>

      <ReceiptMetaBoxes
        tone="income"
        items={[
          { label: r.receiptNo, value: digits(receipt.receiptNo || "-"), strong: true },
          { label: r.memberNo, value: digits(receipt.member.memberNo) },
          ...(receipt.bookReceiptNo ? [{ label: po.leafNo, value: digits(receipt.bookReceiptNo) }] : []),
          { label: r.date, value: displayDate(receipt.paidOn, lang) },
        ]}
      />

      <div className="mt-4">
        <InfoLine label={r.receivedFrom} value={receipt.member.name || "-"} />
        {receipt.member.phone && <InfoLine label={r.mobile} value={digits(receipt.member.phone)} />}
        {receipt.member.address && <InfoLine label={r.address} value={receipt.member.address} />}
        <InfoLine label={r.periods} value={periods} />
        <div className="grid grid-cols-2 gap-x-4">
          <InfoLine label={r.fund} value={receipt.fundName || "-"} />
          <InfoLine label={r.category} value={receipt.categoryName || "-"} />
        </div>
        <InfoLine label={r.method} value={method} />
        {receipt.collectorName && <InfoLine label={po.collector} value={receipt.collectorName} />}
      </div>

      <AmountBox tone="income" label={r.amount} amount={receipt.amount} inWordsLabel={r.inWords}>
        <div className="grid grid-cols-2 border-t border-emerald-700 text-[13px]">
          <div className="px-4 py-1.5">
            <span className="font-semibold">{r.dueAfter}:</span> ৳ {formatNumber(receipt.totalDueAfter, lang)}
          </div>
          <div className="border-s border-emerald-700 px-4 py-1.5">
            <span className="font-semibold">{r.advanceAfter}:</span> ৳ {formatNumber(receipt.advanceAfter, lang)}
          </div>
        </div>
      </AmountBox>

      <p className="mt-3 text-center text-[13px] font-medium text-slate-700">{r.thanks}</p>

      <ReceiptSignatures
        signers={[
          { caption: r.donorSignature },
          { caption: r.collectorSignature },
          { caption: authorityCaption, source: "authority" },
        ]}
      />

      <ReceiptFootNote>
        {r.computerGenerated} {r.printedOn}: {displayDate(todayDhaka(), lang)}
      </ReceiptFootNote>
    </ReceiptModalShell>
  );
}
