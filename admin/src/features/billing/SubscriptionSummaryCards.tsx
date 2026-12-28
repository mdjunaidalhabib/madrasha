import { type BillingChannel, type SubscriptionSummaryDto } from "../../services/billingApi";
import { SkeletonCard } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useLang, useText, formatNumber } from "@madrasha/shared-ui/src/i18n";
import { billingText } from "./billing.text";
import { taka } from "./taka";

interface BalanceCardProps {
  channel: BillingChannel;
  wallet?: SubscriptionSummaryDto;
}

const BalanceCard = ({ channel, wallet }: BalanceCardProps) => {
  const tx = useText(billingText);
  const lang = useLang();
  const label = channel === "SMS" ? "SMS" : tx.email;
  const empty = !wallet?.canSend;
  const warn = empty || wallet.isLowBalance;

  return (
    <div className="flex flex-col rounded-xl bg-white p-4 shadow-sm dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-500 dark:text-slate-400">{tx.balanceOf(label)}</h3>
        {warn && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              empty
                ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400"
                : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
            }`}
          >
            {wallet?.isFrozen ? tx.frozen : empty ? tx.noBalance : tx.lowBalance}
          </span>
        )}
      </div>

      <p className="mt-1 text-3xl font-extrabold text-gray-800 dark:text-slate-100">৳{taka(wallet?.balance ?? 0, lang)}</p>
      {wallet && (
        <>
          {wallet.isFrozen && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400">
              {tx.balanceFrozen(label)}
              {wallet.freezeNote && ` ${tx.freezeReason(wallet.freezeNote)}`}
            </p>
          )}
          {!wallet.isFrozen && wallet.approxUnits !== null && (
            <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
              {tx.approxUnits(formatNumber(wallet.approxUnits, lang), label)}
            </p>
          )}
          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
            {tx.pricePerUnit(formatNumber(wallet.pricePerUnit, lang), label)} · {tx.spentTotal(taka(wallet.totalSpent, lang))}
          </p>
        </>
      )}
    </div>
  );
};

interface SubscriptionSummaryCardsProps {
  subscriptions: SubscriptionSummaryDto[];
  loading: boolean;
}

const SubscriptionSummaryCards = ({ subscriptions, loading }: SubscriptionSummaryCardsProps) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SkeletonCard lines={2} />
        <SkeletonCard lines={2} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {(["SMS", "EMAIL"] as const).map((channel) => (
        <BalanceCard
          key={channel}
          channel={channel}
          wallet={subscriptions.find((s) => s.channel === channel)}
        />
      ))}
    </div>
  );
};

export default SubscriptionSummaryCards;
