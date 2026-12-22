import { useEffect, useState } from "react";
import { formatNumber, localizeDigits, usePrintLang, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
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
import { donorMemberApi } from "../../../services/donorMemberApi";
import { donorOpsText } from "../donorOps.text";
import type { DonorHandoverDetail } from "../donorMember.types";
import { displayDate, todayDhaka } from "../donorMemberFormat";
import { Spinner } from "./DonorBits";

/** আদায়কারীর নগদ জমা রসিদ (A5) - loads GET /handovers/:id and prints with ReceiptLayout. */
export default function HandoverReceiptModal({ handoverId, onClose }: { handoverId: number | null; onClose: () => void }) {
  const ui = useText(donorOpsText).handoverReceipt;
  const p = usePrintText(donorOpsText).handoverReceipt;
  const { lang } = usePrintLang();
  const authorityCaption = useSignatureCaption("authority", p.authoritySignature);
  const [data, setData] = useState<DonorHandoverDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(null);
    setFailed(false);
    if (!handoverId) return;
    let cancelled = false;
    donorMemberApi
      .handover(handoverId)
      .then((res) => !cancelled && setData(res))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [handoverId]);

  if (!handoverId) return null;

  if (!data) {
    return (
      <Modal open title={ui.modalTitle} onClose={onClose} maxWidthClassName="max-w-md">
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          {failed ? ui.loadFailed : <Spinner />}
        </div>
      </Modal>
    );
  }

  const { handover, collector, payments } = data;
  const digits = (value: string | number) => localizeDigits(String(value), lang);
  const total = handover.amount || payments.reduce((sum, row) => sum + row.amount, 0);

  return (
    <ReceiptModalShell open modalTitle={ui.modalTitle} onClose={onClose} printLabel={ui.printNow}>
      <ReceiptTitle tone="neutral">{p.title}</ReceiptTitle>

      <ReceiptMetaBoxes
        tone="neutral"
        items={[
          ...(handover.handoverNo ? [{ label: p.handoverNo, value: digits(handover.handoverNo), strong: true }] : []),
          { label: p.date, value: displayDate(handover.handedOn, lang), strong: !handover.handoverNo },
          { label: p.count, value: digits(payments.length || handover.paymentCount) },
        ]}
      />

      <div className="mt-4">
        <div className="grid grid-cols-2 gap-x-4">
          <InfoLine label={p.collector} value={collector.name || "-"} />
          <InfoLine label={p.mobile} value={collector.phone ? digits(collector.phone) : "-"} />
        </div>
        {handover.receivedByName && <InfoLine label={p.receivedBy} value={handover.receivedByName} />}
        {handover.note && <InfoLine label={p.note} value={handover.note} />}
      </div>

      {payments.length > 0 && (
        <table className="mt-4 w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-1.5 py-1 text-center">{p.col.serial}</th>
              <th className="border border-slate-400 px-1.5 py-1 text-center">{p.col.receiptNo}</th>
              <th className="border border-slate-400 px-1.5 py-1 text-center">{p.col.leaf}</th>
              <th className="border border-slate-400 px-1.5 py-1 text-start">{p.col.member}</th>
              <th className="border border-slate-400 px-1.5 py-1 text-center">{p.col.date}</th>
              <th className="border border-slate-400 px-1.5 py-1 text-end">{p.col.amount}</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((row, index) => (
              <tr key={row.id}>
                <td className="border border-slate-400 px-1.5 py-0.5 text-center">{digits(index + 1)}</td>
                <td className="border border-slate-400 px-1.5 py-0.5 text-center">{digits(row.receiptNo)}</td>
                <td className="border border-slate-400 px-1.5 py-0.5 text-center">{row.bookReceiptNo ? digits(row.bookReceiptNo) : "-"}</td>
                <td className="border border-slate-400 px-1.5 py-0.5">
                  {row.member.name} ({digits(row.member.memberNo)})
                </td>
                <td className="border border-slate-400 px-1.5 py-0.5 text-center">{displayDate(row.paidOn, lang)}</td>
                <td className="border border-slate-400 px-1.5 py-0.5 text-end">{formatNumber(row.amount, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <AmountBox tone="neutral" label={p.total} amount={total} inWordsLabel={p.inWords} />

      <ReceiptSignatures
        signers={[{ caption: p.collectorSignature }, { caption: p.receiverSignature }, { caption: authorityCaption, source: "authority" }]}
      />

      <ReceiptFootNote>
        {p.computerGenerated} {p.printedOn}: {displayDate(todayDhaka(), lang)}
      </ReceiptFootNote>
    </ReceiptModalShell>
  );
}
