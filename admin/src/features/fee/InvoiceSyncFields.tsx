import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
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
}: {
  value: InvoiceSyncValue;
  onChange: (v: InvoiceSyncValue) => void;
  session?: Pick<Session, "startDate" | "endDate"> | null;
  monthly: boolean;
  removing?: boolean;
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

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
        {t.syncTitle}
      </p>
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
    </div>
  );
}
