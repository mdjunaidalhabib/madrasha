import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ReceiptText } from "lucide-react";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { donorPortalApi } from "./donorPortalApi";
import { donorPortalText } from "./donorPortal.text";
import { DonorEmpty, DonorError, DonorPageTitle, DonorSkeleton } from "./DonorUi";
import DonorReceiptModal from "./DonorReceiptModal";
import { day, donorBase, money } from "./donorPortalUtils";
import type { DonorClaim } from "./donorPortal.types";

const TONE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-rose-100 text-rose-700",
};

export default function DonorClaimsPage() {
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const [claims, setClaims] = useState<DonorClaim[] | null>(null);
  const [error, setError] = useState(false);
  const [receiptId, setReceiptId] = useState<number | null>(null);

  const load = useCallback(() => {
    setError(false);
    setClaims(null);
    donorPortalApi
      .claims()
      .then(setClaims)
      .catch(() => setError(true));
  }, []);

  useEffect(load, [load]);

  return (
    <div>
      <DonorPageTitle title={t.claimsTitle} subtitle={t.claimsSubtitle} />
      {error && <DonorError message={t.loadError} onRetry={load} retryLabel={t.retry} />}
      {!error && !claims && <DonorSkeleton rows={3} />}
      {claims && claims.length === 0 && (
        <DonorEmpty
          title={t.noClaims}
          hint={t.noClaimsHint}
          action={
            <Link to={base} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
              {t.backHome}
            </Link>
          }
        />
      )}
      {claims && claims.length > 0 && (
        <ul className="space-y-3">
          {claims.map((c) => (
            <li key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xl font-extrabold text-slate-900">{money(c.amount, lang)}</p>
                  <p className="text-sm text-slate-500">
                    {c.memberName} · {t.memberNo} {localizeDigits(c.memberNo, lang)}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[c.status] || "bg-slate-100 text-slate-700"}`}>
                  {t.claimStatus[c.status] || c.status}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                <Row label={t.method} value={t.claimMethod[c.method] || c.method} />
                {c.trxId && <Row label="TrxID" value={c.trxId} mono />}
                {c.senderNumber && <Row label={t.sender} value={localizeDigits(c.senderNumber, lang)} />}
                <Row label={t.paidOn} value={day(c.paidOn, lang)} />
                <Row label={t.submittedOn} value={formatDateTime(c.createdAt, lang, { dateStyle: "medium", timeStyle: "short" })} />
                {c.receiptNo && <Row label={t.receiptNo} value={localizeDigits(c.receiptNo, lang)} />}
              </dl>
              {c.note && <p className="mt-2 text-sm text-slate-600">{c.note}</p>}
              {c.status === "REJECTED" && c.rejectReason && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  <strong>{t.rejectReason}:</strong> {c.rejectReason}
                </p>
              )}
              {c.status === "APPROVED" && c.paymentId && (
                <button
                  type="button"
                  onClick={() => setReceiptId(c.paymentId)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ReceiptText size={16} />
                  {t.viewReceipt}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <DonorReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-slate-500">{label}:</dt>
      <dd className={`font-semibold text-slate-800 ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}
