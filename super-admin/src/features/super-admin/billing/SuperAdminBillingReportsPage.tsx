import { useEffect, useState } from "react";
import { SkeletonCard, SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { getBillingReport, type BillingChannel, type BillingReport } from "../../../services/superAdminBillingApi";
import { StatCard, fmtMoney, fmtInt } from "./billingHelpers";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { billingText } from "./billing.text";
import SaPageHeader, { SaTabs } from "../../../components/ui/SaPageHeader";

export default function SuperAdminBillingReportsPage() {
  const { show } = useToastStore();
  const t = useText(billingText);

  const [channel, setChannel] = useState<BillingChannel>("SMS");
  const [report, setReport] = useState<BillingReport | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await getBillingReport(channel);
      setReport((res?.data || null) as BillingReport | null);
    } catch (e: any) {
      show(e?.response?.data?.message || t.loadFailed, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel]);

  const unit = channel === "SMS" ? t.unitSms : t.unitEmails;

  return (
    <div>
      <SaPageHeader
        className="!mb-1"
        title={t.reportsTitle}
        subtitle={t.reportsSubtitle}
        actions={
          <SaTabs
            value={channel}
            onChange={setChannel}
            items={[
              { value: "SMS" as BillingChannel, label: "SMS" },
              { value: "EMAIL" as BillingChannel, label: "Email" },
            ]}
          />
        }
      />

      {loading && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <SkeletonCard key={i} lines={1} />
          ))}
        </div>
      )}

      {!loading && report && (
        <>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t.revenue} value={`৳ ${fmtMoney(report.revenue)}`} hint={t.revenueHint} />
            <StatCard
              label={t.providerCostTotal}
              value={`৳ ${fmtMoney(report.providerCostTotal)}`}
              hint={t.providerCostTotalHint}
            />
            <StatCard
              label={Number(report.profit) < 0 ? t.loss : t.profit}
              value={`৳ ${fmtMoney(report.profit)}`}
              hint={t.profitHint}
            />
            <StatCard label={t.totalSent(unit)} value={fmtInt(report.totalUnits)} />
            <StatCard label={t.received} value={`৳ ${fmtMoney(report.received)}`} hint={t.receivedHint} />
            <StatCard label={t.totalBalance} value={`৳ ${fmtMoney(report.totalBalance)}`} hint={t.totalBalanceHint} />
            <StatCard label={t.activeWallets} value={fmtInt(report.activeWallets)} />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-slate-100">{t.today}</h3>
              <div className="mt-3 grid grid-cols-3 gap-2 text-sm text-gray-700 dark:text-slate-300">
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{t.messages}</div>
                  {fmtInt(report.today.count)}
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{unit}</div>
                  {fmtInt(report.today.units)}
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{t.spent}</div>৳ {fmtMoney(report.today.cost)}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-slate-100">{t.thisMonth}</h3>
              <div className="mt-3 grid grid-cols-3 gap-2 text-sm text-gray-700 dark:text-slate-300">
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{t.messages}</div>
                  {fmtInt(report.month.count)}
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{unit}</div>
                  {fmtInt(report.month.units)}
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">{t.spent}</div>৳ {fmtMoney(report.month.cost)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-slate-100">{t.lowBalanceTitle}</h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {t.lowBalanceSubtitle}
            </p>

            <div className="mt-3 overflow-hidden rounded-2xl border bg-white dark:border-slate-700 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="min-w-full text-start text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-600 dark:bg-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">{t.colInstitution}</th>
                      <th className="px-4 py-3">{t.colSlug}</th>
                      <th className="px-4 py-3">{t.balance}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {report.lowBalanceMadrasas.map((m) => (
                      <tr key={m.madrasaId} className="hover:bg-gray-50/60 dark:hover:bg-slate-800/60">
                        <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{m.name}</td>
                        <td className="px-4 py-3 text-gray-500 dark:text-slate-400">{m.slug}</td>
                        <td className="px-4 py-3 text-gray-700 dark:text-slate-300">৳ {fmtMoney(m.balance)}</td>
                      </tr>
                    ))}

                    {report.lowBalanceMadrasas.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-sm text-gray-500 dark:text-slate-400">
                          {t.noLowBalance}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {!loading && !report && (
        <div className="mt-5">
          <SkeletonTable rows={4} columns={3} />
        </div>
      )}
    </div>
  );
}
