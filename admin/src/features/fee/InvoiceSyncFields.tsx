import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import type { Session } from "../../services/sessionApi";
import { sessionMonths } from "./feeMatrix";
import type { InvoiceSyncValue } from "./feeSync";
import { FIELD_INPUT, FIELD_LABEL } from "./feeStructure.types";
import { feeSummaryText } from "./FeeSummary.text";

/** মাঝ-সেশনে পরিবর্তন: "আগের অপরিশোধিত ইনভয়েসও আপডেট করুন" + মাসিক ফি-তে
 * "কোন মাস থেকে"। `removing` = নতুন অবস্থায় কোনো ফি নেই (প্রযোজ্য নয়), তখন
 * আপডেট নয়, মুছে ফেলার কথা বলা হয়। */
export default function InvoiceSyncFields({
  value,
  onChange,
  session,
  monthly,
  removing = false,
  count,
}: {
  value: InvoiceSyncValue;
  onChange: (v: InvoiceSyncValue) => void;
  session?: Pick<Session, "startDate" | "endDate"> | null;
  monthly: boolean;
  removing?: boolean;
  /** পুরো অপরিশোধিত ইনভয়েসের সংখ্যা (useSyncableCount): null = লোড হচ্ছে,
   * 0 = নেই, -1/undefined = জানা নেই (টিক-বক্স দেখায়, সংখ্যা নয়) */
  count?: number | null;
}) {
  const t = useText(feeSummaryText);
  const lang = useLang();
  const months = session ? sessionMonths(session) : [];
  const monthLabel = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  const loading = count === null;
  const none = count === 0;

  // একটাই নির্দিষ্ট কার্ড: লোড হওয়ার সময় স্কেলেটন, ইনভয়েস না থাকলে ছোট লেখা,
  // থাকলে টিক-বক্স - তাই মডালের উচ্চতা হঠাৎ লাফায় না।
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
      <div className="mb-2 flex h-5 items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
          {t.syncTitle}
        </p>
        {loading ? (
          <Skeleton className="h-[18px] w-24 rounded-full" />
        ) : count != null && count > 0 ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            {t.syncCount(formatNumber(count, lang))}
          </span>
        ) : none ? (
          <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-slate-700 dark:text-slate-300">
            {t.syncNoneBadge}
          </span>
        ) : null}
      </div>
      {/* নির্দিষ্ট উচ্চতা (টিক-বক্স + ব্যাখ্যার সমান) - স্কেলেটন থেকে লেখা বা
          টিক-বক্সে বদলালে কার্ড ধাক্কা খায় না। */}
      <div className="min-h-[2.75rem]">
      {loading ? (
        <div className="space-y-2.5 pt-0.5">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="ms-6 h-3 w-1/2" />
        </div>
      ) : none ? (
        <p className="pt-0.5 text-xs leading-5 text-gray-600 dark:text-slate-300">{t.syncNone}</p>
      ) : (
      <>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-800 dark:text-slate-200">
        <input
          type="checkbox"
          checked={value.apply}
          onChange={(e) => onChange({ ...value, apply: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
        />
        <span>{removing ? t.syncRemove : t.syncApply}</span>
      </label>
      <p className="mt-1.5 ps-6 text-xs text-gray-500 dark:text-slate-400">{t.syncHint}</p>
      {value.apply && monthly && months.length > 0 && (
        <div className="mt-3 ps-6 sm:max-w-xs">
          <label className={FIELD_LABEL}>{t.fromMonth}</label>
          <select
            value={value.fromMonth}
            onChange={(e) => onChange({ ...value, fromMonth: e.target.value })}
            className={FIELD_INPUT}
          >
            {months.map((ym) => (
              <option key={ym} value={ym}>
                {monthLabel(ym)}
              </option>
            ))}
          </select>
        </div>
      )}
      </>
      )}
      </div>
    </div>
  );
}
