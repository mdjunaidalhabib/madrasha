import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { analyzeSms, useSmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { billingText } from "./billing.text";

/** "52/70 [1 SMS]": green for one SMS, amber for more. `text` is the message
 * as it will be sent, placeholders already filled in. */
const SmsLengthInfo = ({ text }: { text: string }) => {
  const t = useText(billingText);
  const lang = useLang();
  const { length, capacity, segments } = analyzeSms(text, useSmsLimits());
  if (!segments) return null;
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium tabular-nums">
      <span className="text-slate-500 dark:text-slate-400">
        {formatNumber(length, lang)}/{formatNumber(capacity, lang)}
      </span>
      <span
        className={`rounded-full px-2 py-0.5 ${
          segments === 1
            ? "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400"
            : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
        }`}
      >
        {t.smsCount(formatNumber(segments, lang))}
      </span>
    </span>
  );
};

export default SmsLengthInfo;
