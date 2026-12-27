import { useEffect, useState } from "react";
import { billingApi, type BillingChannel, type MessagePackage, type SubscriptionSummaryDto } from "../../services/billingApi";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import PurchaseRequestModal, { type RechargeTarget } from "./PurchaseRequestModal";
import { useLang, useText, formatNumber } from "@madrasha/shared-ui/src/i18n";
import { billingText } from "./billing.text";
import { taka } from "./taka";

interface PackageListProps {
  channel: BillingChannel;
  wallet?: SubscriptionSummaryDto;
  onChannelChange: (channel: BillingChannel) => void;
  onPurchased: () => void;
}

const PackageList = ({ channel, wallet, onChannelChange, onPurchased }: PackageListProps) => {
  const tx = useText(billingText);
  const lang = useLang();
  const [packages, setPackages] = useState<MessagePackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [target, setTarget] = useState<RechargeTarget | null>(null);
  const label = channel === "SMS" ? "SMS" : tx.email;

  useEffect(() => {
    setLoading(true);
    billingApi
      .getPackages(channel)
      .then((res) => setPackages(res.data.data || []))
      .catch((err) => {
        logger.error("LOAD PACKAGES ERROR:", err);
        setPackages([]);
      })
      .finally(() => setLoading(false));
  }, [channel]);

  return (
    <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
      <div className="mb-3 flex gap-2">
        <button
          type="button"
          onClick={() => onChannelChange("SMS")}
          className={`h-9 rounded-md px-4 text-sm font-medium transition ${
            channel === "SMS" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          SMS
        </button>
        <button
          type="button"
          onClick={() => onChannelChange("EMAIL")}
          className={`h-9 rounded-md px-4 text-sm font-medium transition ${
            channel === "EMAIL" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          {tx.email}
        </button>
      </div>

      {wallet && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950/30">
          <div className="min-w-0">
            <p className="font-semibold text-gray-800 dark:text-slate-100">{tx.anyAmount}</p>
            <p className="mt-0.5 text-xs text-gray-600 dark:text-slate-400">
              {tx.anyAmountHint(taka(wallet.minRecharge, lang))} {tx.pricePerUnit(formatNumber(wallet.pricePerUnit, lang), label)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTarget({ channel, pkg: null, minRecharge: wallet.minRecharge })}
            className="h-9 rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            {tx.rechargeNow}
          </button>
        </div>
      )}

      {(loading || packages.length > 0) && (
        <h2 className="mb-2 text-sm font-semibold text-gray-700 dark:text-slate-300">{tx.offers}</h2>
      )}
      {loading ? (
        <SkeletonList items={3} />
      ) : packages.length === 0 && !wallet ? (
        <div className="py-8 text-center text-sm text-gray-500 dark:text-slate-400">{tx.noPackages}</div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className="flex flex-col justify-between rounded-lg border border-gray-200 p-3 dark:border-slate-700"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-800 dark:text-slate-100">{pkg.name}</span>
                  {Number(pkg.balanceAmount) > Number(pkg.price) && (
                    <span className="shrink-0 rounded bg-green-100 px-2 py-0.5 text-xs text-green-700 dark:bg-green-950/40 dark:text-green-400">
                      {tx.bonus(taka(Number(pkg.balanceAmount) - Number(pkg.price), lang))}
                    </span>
                  )}
                </div>
                {pkg.description && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{pkg.description}</p>
                )}
                <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
                  {tx.getsBalance(taka(pkg.balanceAmount, lang))}
                </p>
                <p className="mt-1 text-lg font-bold text-gray-800 dark:text-slate-100">
                  ৳{taka(pkg.price, lang)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setTarget({ channel: pkg.channel, pkg, minRecharge: 0 })}
                className="mt-3 h-9 w-full rounded-md bg-blue-600 text-sm font-medium text-white transition hover:bg-blue-700"
              >
                {tx.buy}
              </button>
            </div>
          ))}
        </div>
      )}

      <PurchaseRequestModal
        target={target}
        onClose={() => setTarget(null)}
        onSuccess={onPurchased}
      />
    </div>
  );
};

export default PackageList;
