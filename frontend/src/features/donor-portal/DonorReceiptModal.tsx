import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { donorPortalApi } from "./donorPortalApi";
import { useDonorConfig } from "./donorPortalHooks";
import { donorPortalText } from "./donorPortal.text";
import { day, money, monthLabel } from "./donorPortalUtils";
import type { DonorReceipt } from "./donorPortal.types";

/** Simple printable (A5) receipt of one payment of the signed-in donor. */
export default function DonorReceiptModal({ paymentId, onClose }: { paymentId: number | null; onClose: () => void }) {
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const brand = useGuardianBrand(slug);
  const config = useDonorConfig();
  const [receipt, setReceipt] = useState<DonorReceipt | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!paymentId) return;
    let cancelled = false;
    setReceipt(null);
    setError(false);
    donorPortalApi
      .receipt(paymentId)
      .then((data) => !cancelled && setReceipt(data))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [paymentId]);

  const name = brand?.name || config?.madrasa?.name || "";
  const logo = brand?.logo_url || config?.madrasa?.logoUrl || null;
  const methodLabel = (m: string | null) => (m ? t.claimMethod[m.toLowerCase()] || m : "");

  const rows: [string, string][] = receipt
    ? ([
        [t.receivedFrom, `${receipt.member.name} (${t.memberNo} ${localizeDigits(receipt.member.memberNo, lang)})`],
        [t.date, day(receipt.paidOn, lang)],
        [t.periodsCovered, (receipt.periodsCovered || []).map((p) => (/^\d{4}-\d{2}/.test(p) ? monthLabel(p, lang) : p)).join(", ")],
        [t.method, methodLabel(receipt.method)],
        [t.fund, receipt.fundName || ""],
        [t.category, receipt.categoryName || ""],
        [t.bookReceipt, receipt.bookReceiptNo ? `${receipt.bookNo ? `${receipt.bookNo} / ` : ""}${localizeDigits(receipt.bookReceiptNo, lang)}` : ""],
        [t.collector, receipt.collectorName || ""],
        [t.dueAfter, money(receipt.totalDueAfter, lang)],
        [t.advanceAfter, Number(receipt.advanceAfter) > 0 ? money(receipt.advanceAfter, lang) : ""],
      ] as [string, string][]).filter(([, v]) => v)
    : [];

  return (
    <Modal open={paymentId !== null} title={t.receiptTitle} onClose={onClose} maxWidthClassName="max-w-lg">
      {error && <p className="py-6 text-center text-sm font-semibold text-rose-600">{t.receiptLoadError}</p>}
      {!error && !receipt && <div className="h-64 animate-pulse rounded-xl bg-slate-100" />}
      {receipt && (
        <>
          <div className="donor-receipt-sheet rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              {logo && <img src={logo} alt="" className="h-12 w-12 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold leading-tight">{name}</p>
                <p className="text-sm text-slate-500">{t.receiptTitle}</p>
              </div>
              <div className="text-end text-sm">
                <p className="text-slate-500">{t.receiptNo}</p>
                <p className="font-bold">{localizeDigits(receipt.receiptNo, lang)}</p>
              </div>
            </div>
            <div className="my-4 rounded-lg bg-emerald-50 px-4 py-3 text-center">
              <p className="text-sm text-emerald-700">{t.amount}</p>
              <p className="text-3xl font-extrabold text-emerald-800">{money(receipt.amount, lang)}</p>
              {receipt.amountInWords && (
                <p className="mt-1 text-sm text-emerald-800">
                  {t.inWords}: {receipt.amountInWords}
                </p>
              )}
            </div>
            <dl className="divide-y divide-slate-100 text-[15px]">
              {rows.map(([label, value]) => (
                <div key={label} className="flex gap-3 py-2">
                  <dt className="w-36 shrink-0 text-slate-500">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-center text-xs text-slate-400">{t.computerReceipt}</p>
          </div>
          <div className="donor-no-print mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t.close}
            </Button>
            <Button onClick={() => window.print()} className="inline-flex items-center gap-2">
              <Printer size={17} />
              {t.print}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
