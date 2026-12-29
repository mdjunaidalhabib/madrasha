import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Wallet } from "lucide-react";
import { billingApi, type SubscriptionSummaryDto } from "../../services/billingApi";
import { type NotificationChannel } from "../../services/phase4Api";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useLang, useText, formatNumber } from "@madrasha/shared-ui/src/i18n";
import { analyzeSms, fillTemplate, useSmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { billingText } from "./billing.text";
import { taka } from "./taka";

interface MessageCreditNoticeProps {
  channel: NotificationChannel;
  message: string;
  /** Bulk send: everyone who will get it, with their own placeholder values.
   * Omit for a single recipient. */
  recipients?: { vars?: Record<string, string | number> }[];
  /** Bump to re-read the balance (e.g. after a send). */
  refreshKey?: number;
  onDisabledChange?: (disabled: boolean) => void;
}

const SINGLE_RECIPIENT = [{}];

export const StatTile = ({ label, value, tone = "" }: { label: string; value: string; tone?: string }) => (
  <div className="flex flex-col px-3 py-2.5">
    <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
    <span className={`mt-0.5 text-base font-semibold tabular-nums ${tone || "text-slate-900 dark:text-slate-100"}`}>{value}</span>
  </div>
);

/** Balance, message length and the total cost of this send, live while typing.
 * Guidance only - the backend enforces the real balance check and charge. */
const MessageCreditNotice = ({
  channel,
  message,
  recipients = SINGLE_RECIPIENT,
  refreshKey = 0,
  onDisabledChange,
}: MessageCreditNoticeProps) => {
  const tx = useText(billingText);
  const lang = useLang();
  const isSms = channel === "SMS";
  const channelLabel = isSms ? "SMS" : tx.email;
  const [subscription, setSubscription] = useState<SubscriptionSummaryDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    billingApi
      .getSubscription(channel)
      .then((res) => {
        if (!cancelled) setSubscription(res.data.data);
      })
      .catch((err) => logger.error("LOAD BILLING SUBSCRIPTION ERROR:", err));
    return () => {
      cancelled = true;
    };
  }, [channel, refreshKey]);

  const current = subscription?.channel === channel ? subscription : null;
  const blocked = !!current && !current.canSend;

  useEffect(() => {
    onDisabledChange?.(blocked);
  }, [blocked, onDisabledChange]);

  const text = message.trim();
  const limits = useSmsLimits();
  const draft = useMemo(() => analyzeSms(text, limits), [text, limits]);
  // Names make each person's text a different length, so count one by one.
  const { units, longCount } = useMemo(() => {
    if (!text) return { units: 0, longCount: 0 };
    if (!isSms) return { units: recipients.length, longCount: 0 };
    let total = 0;
    let long = 0;
    for (const recipient of recipients) {
      const { segments } = analyzeSms(fillTemplate(text, recipient.vars), limits);
      total += segments;
      if (segments > 1) long += 1;
    }
    return { units: total, longCount: long };
  }, [text, isSms, recipients, limits]);

  if (!current) return null;

  const num = (value: number) => formatNumber(value, lang);
  const money = (value: number) =>
    value > 0 && value < 1 ? tx.poisha(num(Math.round(value * 10000) / 100)) : `৳${taka(value, lang)}`;
  const cost = units * current.pricePerUnit;
  const after = current.balance - cost;
  // Tolerance for float noise (0.45 * 3 = 1.3500000000000001).
  const short = !blocked && after < -0.0001;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <div
        className={`flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 text-sm font-medium ${
          blocked
            ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
            : current.isLowBalance
              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
              : "bg-slate-50 text-slate-700 dark:bg-slate-800/50 dark:text-slate-300"
        }`}
      >
        <span className="flex items-start gap-2">
          <Wallet size={17} className="mt-0.5 shrink-0" aria-hidden />
          <span>
          {current.isFrozen
            ? tx.balanceFrozen(channelLabel)
            : blocked
            ? tx.balanceEmpty(channelLabel)
            : tx.balanceLeft(taka(current.balance, lang)) +
              (current.approxUnits === null ? "" : tx.approxLeft(num(current.approxUnits), channelLabel))}
          </span>
        </span>
        <span className="ms-auto text-xs font-normal">{tx.unitPrice(money(current.pricePerUnit), channelLabel)}</span>
      </div>

      <div className="grid grid-cols-2 border-t border-slate-200 dark:border-slate-700 sm:grid-cols-4">
        <StatTile label={tx.recipients} value={tx.personCount(num(recipients.length))} />
        <StatTile label={isSms ? tx.totalSms : tx.totalMessages} value={tx.unitCount(num(units))} />
        <StatTile label={tx.totalCost} value={money(cost)} tone="text-indigo-700 dark:text-indigo-300" />
        <StatTile
          label={tx.balanceAfter}
          value={`৳${taka(Math.max(0, after), lang)}`}
          tone={short ? "text-red-600 dark:text-red-400" : ""}
        />
      </div>

      {short && (
        <p className="flex items-center gap-2 border-t border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertTriangle size={16} className="shrink-0" aria-hidden />
          {tx.balanceShort(num(current.approxUnits ?? 0), channelLabel)}
        </p>
      )}

      {isSms && (
        <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          {draft.segments > 0 && (
            <p
              className={`mb-1 text-sm font-medium ${
                draft.segments > 1 || longCount > 0 ? "text-amber-700 dark:text-amber-400" : "text-green-700 dark:text-green-400"
              }`}
            >
              {tx.charsUsed(num(draft.length), num(draft.capacity))} ·{" "}
              {tx.smsPerPerson(num(draft.segments))}
              {draft.segments > 1
                ? ` · ${tx.trimToOne(num(draft.length - draft.singleLimit))}`
                : longCount > 0 && ` · ${tx.longForSome(num(longCount))}`}
            </p>
          )}
          {tx.smsRules(num(limits.gsmSingle), num(limits.gsmMulti), num(limits.unicodeSingle), num(limits.unicodeMulti))}
        </div>
      )}
    </div>
  );
};

export default MessageCreditNotice;
