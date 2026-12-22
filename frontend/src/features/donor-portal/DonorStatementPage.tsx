import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { HandCoins, ReceiptText } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { donorPortalApi } from "./donorPortalApi";
import { useDonorConfig } from "./donorPortalHooks";
import { donorPortalText } from "./donorPortal.text";
import { DonorEmpty, DonorError, DonorPageTitle, DonorSkeleton } from "./DonorUi";
import DonorReceiptModal from "./DonorReceiptModal";
import { day, donorBase, money, monthLabel } from "./donorPortalUtils";
import type { DonorPeriodStatus, DonorPortalStatement } from "./donorPortal.types";
import "./donorPortal.css";

const STATUSES: DonorPeriodStatus[] = ["PAID", "PARTIAL", "DUE", "WAIVED", "ADVANCE"];

export default function DonorStatementPage() {
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const config = useDonorConfig();
  const memberNo = Number(useParams().memberNo);
  const [data, setData] = useState<DonorPortalStatement | null>(null);
  const [error, setError] = useState(false);
  const [receiptId, setReceiptId] = useState<number | null>(null);

  const load = useCallback(() => {
    setError(false);
    setData(null);
    donorPortalApi
      .statement(memberNo)
      .then(setData)
      .catch(() => setError(true));
  }, [memberNo]);

  useEffect(() => {
    if (Number.isInteger(memberNo) && memberNo > 0) load();
    else setError(true);
  }, [load, memberNo]);

  const years = useMemo(() => {
    const map = new Map<string, DonorPortalStatement["periods"]>();
    for (const p of data?.periods ?? []) {
      const y = p.periodStart.slice(0, 4);
      map.set(y, [...(map.get(y) ?? []), p]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data]);

  const methodLabel = (m: string | null) => (m ? t.claimMethod[m.toLowerCase()] || m : "");
  const title = data?.member?.name ? `${t.statementTitle} — ${data.member.name}` : t.statementTitle;

  return (
    <div>
      <DonorPageTitle title={title} subtitle={t.statementSubtitle} backTo={base} backLabel={t.home} />
      {error && <DonorError message={t.loadError} onRetry={load} retryLabel={t.retry} />}
      {!error && !data && <DonorSkeleton rows={3} />}
      {data && (
        <div className="space-y-6">
          {/* Totals */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Total label={t.totalDue} value={money(data.totals.totalDue, lang)} tone="text-rose-700" />
            <Total label={t.advance} value={money(data.totals.advanceBalance, lang)} tone="text-blue-700" />
            <Total label={t.totalPaid} value={money(data.totals.paid, lang)} tone="text-emerald-700" />
            <Total label={t.totalPledged} value={money(data.totals.pledged, lang)} tone="text-slate-800" />
            {data.totals.waived > 0 && <Total label={t.totalWaived} value={money(data.totals.waived, lang)} tone="text-slate-600" />}
            {(data.totals.legacyPaid ?? 0) > 0 && (
              <Total label={t.legacyPaid} value={money(data.totals.legacyPaid, lang)} tone="text-amber-700" />
            )}
          </section>

          {config?.allowOnlineClaim !== false && (
            <Link
              to={`${base}/m/${memberNo}/pay`}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-bold text-white shadow-sm hover:bg-emerald-700 sm:w-fit sm:px-8"
            >
              <HandCoins size={20} />
              {t.payNow}
            </Link>
          )}

          {/* Period grid */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-lg font-bold text-slate-900">{t.periods}</h2>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600" aria-label={t.legend}>
              {STATUSES.map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <i className={`donor-dot-${s} inline-block h-3 w-3 rounded-full`} />
                  {t.periodStatus[s]}
                </span>
              ))}
            </div>
            {years.length === 0 && <p className="mt-4 text-sm text-slate-500">{t.noPeriods}</p>}
            {years.map(([year, periods]) => (
              <div key={year} className="mt-4">
                <p className="mb-2 text-sm font-bold text-slate-700">{localizeDigits(year, lang)}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {periods.map((p) => (
                    <div
                      key={p.periodStart}
                      className={`donor-period-${p.status} rounded-xl border px-2 py-2 text-center`}
                      title={`${t.periodStatus[p.status] || p.status} · ${money(p.paid, lang)} / ${money(p.amount, lang)}`}
                    >
                      <p className="text-sm font-bold leading-tight">{p.label || monthLabel(p.periodStart, lang)}</p>
                      <p className="mt-0.5 text-xs font-semibold">{t.periodStatus[p.status] || p.status}</p>
                      {p.status === "PARTIAL" && (
                        <p className="mt-0.5 text-[11px]">{t.paidOfAmount(money(p.paid, lang), money(p.amount, lang))}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          {/* Payments */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-lg font-bold text-slate-900">{t.payments}</h2>
            {data.payments.length === 0 ? (
              <div className="mt-3">
                <DonorEmpty title={t.noPayments} />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {data.payments.map((p) => {
                  const legacy = p.legacy || p.source === "IMPORT";
                  return (
                    <li key={p.id} className={`flex flex-wrap items-center gap-3 py-3 ${legacy ? "opacity-80" : ""}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-bold text-slate-900">
                          {money(p.amount, lang)}
                          {legacy && (
                            <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800" title={t.legacyHint}>
                              {t.legacyBadge}
                            </span>
                          )}
                          {p.source === "PORTAL" && (
                            <span className="ms-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{t.onlineBadge}</span>
                          )}
                        </p>
                        <p className="text-sm text-slate-500">
                          {day(p.paidOn, lang)}
                          {p.method ? ` · ${methodLabel(p.method)}` : ""}
                          {p.receiptNo ? ` · ${t.receiptNo} ${localizeDigits(p.receiptNo, lang)}` : ""}
                        </p>
                        {legacy && <p className="text-xs text-amber-700">{t.legacyHint}</p>}
                      </div>
                      {!legacy && (
                        <button
                          type="button"
                          onClick={() => setReceiptId(p.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <ReceiptText size={16} />
                          {t.viewReceipt}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Waivers */}
          {data.waivers.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 className="text-lg font-bold text-slate-900">{t.waivers}</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {data.waivers.map((w) => (
                  <li key={w.id} className="py-2.5">
                    <p className="text-base font-semibold text-slate-800">{monthLabel(w.periodStart, lang)}</p>
                    <p className="text-sm text-slate-500">
                      {t.reason}: {w.reason}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      <DonorReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}

function Total({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-extrabold ${tone}`}>{value}</p>
    </div>
  );
}
