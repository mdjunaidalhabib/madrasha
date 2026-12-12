import { useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { formatNumber, getText, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { invoiceApi } from "../../services/phase2Api";
import type {
  PromotionBillingFee,
  PromotionBillingGroup,
  PromotionExecuteResult,
} from "../../services/phase1Api";
import { promotionBillingText } from "./PromotionBilling.text";

const useMoney = () => {
  const lang = useLang();
  return {
    money: (v: number) => `৳${formatNumber(v, lang)}`,
    num: (v: number) => formatNumber(v, lang),
  };
};

/* ---------------- আগে: কোন ফি বিল হবে ---------------- */

/** প্রমোশন নিশ্চিত করার আগে গন্তব্য শ্রেণি ধরে ফি-র হিসাব। শুধু দেখায় -
 * হিসাব backend-এর আসল বিলিং নিয়ম দিয়েই হয় (previewPromotionBilling)। */
export const PromotionBillingPreview = ({
  groups,
  fromClassName,
}: {
  groups: PromotionBillingGroup[] | null | undefined;
  fromClassName?: string | null;
}) => {
  const t = useText(promotionBillingText);
  const { money, num } = useMoney();

  if (groups === undefined) return null;
  if (groups === null) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        <Info size={15} className="mt-0.5 shrink-0" />
        {t.unavailable}
      </div>
    );
  }
  if (!groups.length) return null;

  const freqLabel = (fee: PromotionBillingFee) =>
    fee.exam_linked ? t.examFee : fee.frequency === "MONTHLY" ? t.freqMonthly : t.freqOnce;
  const grandTotal = groups.reduce((sum, g) => sum + g.total_now, 0);

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
      <div className="text-sm font-semibold text-blue-800 dark:text-blue-200">{t.title}</div>
      <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.hint}</p>

      <div className="mt-3 space-y-2.5">
        {groups.map((g) => {
          const hasMonthly = g.fees.some((f) => f.frequency === "MONTHLY" && !f.exam_linked);
          return (
            <div
              key={`${g.class_id}:${g.session_id}`}
              className="rounded-lg border border-white bg-white p-3 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-semibold text-gray-800 dark:text-slate-100">
                  {fromClassName && fromClassName !== g.class_name && (
                    <span className="text-gray-500 dark:text-slate-400">
                      {fromClassName} {t.arrow}{" "}
                    </span>
                  )}
                  {g.class_name ?? "—"} · {g.session_name}
                </div>
                <div className="text-xs font-medium text-gray-500 dark:text-slate-400">
                  {t.students(num(g.student_count))}
                </div>
              </div>

              {g.fees_copied_from && (
                <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  {t.copiedFrom(g.fees_copied_from)}
                </div>
              )}

              {g.fees.length === 0 ? (
                <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  {t.noFees}
                </div>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {g.fees.map((fee) => (
                    <li
                      key={`${fee.name}|${fee.fee_type}|${fee.frequency}`}
                      className={`rounded-md border px-2 py-1 text-xs ${
                        fee.session_charge
                          ? "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-200"
                          : "border-gray-200 bg-gray-50 text-gray-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      <span className="font-medium">{fee.name}</span> {money(fee.amount)}
                      <span className="text-gray-400 dark:text-slate-500"> · {freqLabel(fee)}</span>
                    </li>
                  ))}
                </ul>
              )}

              {(g.excluded_admission_fees.length > 0 || g.session_charge_off) && (
                <div className="mt-2 space-y-0.5 text-xs text-gray-500 dark:text-slate-400">
                  {g.excluded_admission_fees.length > 0 && (
                    <div>{t.excludedAdmission(g.excluded_admission_fees.join(", "))}</div>
                  )}
                  {g.session_charge_off && <div>{t.sessionChargeOff}</div>}
                </div>
              )}

              {g.fees.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-gray-100 pt-2 dark:border-slate-800">
                  <div className="text-xs text-gray-600 dark:text-slate-300">
                    <span className="font-medium">{t.perStudentNow(money(g.per_student_now))}</span>{" "}
                    {hasMonthly && (g.months_now > 0 ? t.monthsIncluded(num(g.months_now)) : "")}
                    {hasMonthly && g.months_now === 0 && (
                      <div className="text-gray-400 dark:text-slate-500">{t.monthlyLater}</div>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-gray-900 dark:text-slate-100">
                    {t.groupTotal(money(g.total_now))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {groups.length > 1 && (
        <div className="mt-2.5 text-end text-sm font-bold text-blue-900 dark:text-blue-100">
          {t.grandTotal(money(grandTotal))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-gray-500 dark:text-slate-400">{t.footnote}</p>
    </div>
  );
};

/* ---------------- পরে: আসলে কী বিল হলো ---------------- */

export type PromotionOutcome = {
  result: PromotionExecuteResult;
  /** বিল ব্যর্থ হলে "আবার চেষ্টা" এই শ্রেণি+সেশনগুলোতে চলবে */
  scopes: Array<{ class_id: number; session_id: number }>;
};

/** প্রমোশন শেষে স্থায়ী ফলাফল-বক্স (টোস্টের মতো হারিয়ে যায় না)। বিল তৈরিতে
 * সমস্যা হলে সেটা স্পষ্ট দেখায় আর বাকি বিল আবার তৈরির বোতাম দেয় - backfill
 * idempotent, তাই কোনো বিল দুবার হয় না। */
export const PromotionBillingOutcome = ({
  outcome,
  onDismiss,
}: {
  outcome: PromotionOutcome;
  onDismiss: () => void;
}) => {
  const t = useText(promotionBillingText);
  const { money, num } = useMoney();
  const [retrying, setRetrying] = useState(false);
  const [retried, setRetried] = useState(false);
  const { result, scopes } = outcome;
  const billing = result.billing;
  const failed = billing ? !billing.ok : false;
  const showFail = failed && !retried;

  const handleRetry = async () => {
    setRetrying(true);
    try {
      let created = 0;
      for (const scope of scopes) {
        const res = await invoiceApi.backfill({ class_id: scope.class_id, session_id: scope.session_id });
        created += Number((res.data as any)?.data?.invoicesCreated ?? 0);
      }
      useToastStore.getState().show(getText(promotionBillingText).retryDone(String(created)), "success");
      setRetried(true);
    } catch (err: any) {
      useToastStore
        .getState()
        .show(err?.response?.data?.message || getText(promotionBillingText).retryFailed, "error");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="status"
      className={`mb-4 flex items-start gap-3 rounded-xl border p-4 text-sm ${
        showFail
          ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
          : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
      }`}
    >
      {showFail ? (
        <AlertTriangle size={20} className="mt-0.5 shrink-0" />
      ) : (
        <CheckCircle2 size={20} className="mt-0.5 shrink-0" />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="font-semibold">{showFail ? t.resultFailTitle : t.resultOkTitle}</div>
        <div>
          {t.resultCounts(num(result.promoted), num(result.retained), num(result.transferred))}
        </div>
        {billing && (
          <>
            <div>
              {billing.invoices_created > 0
                ? t.resultBilled(num(billing.invoices_created), money(billing.amount))
                : t.resultNoBills}
            </div>
            {billing.fees_copied > 0 && <div>{t.resultCopied(num(billing.fees_copied))}</div>}
            {showFail && (
              <>
                {billing.failed_students > 0 && <div>{t.resultFailedStudents(num(billing.failed_students))}</div>}
                <div className="text-xs opacity-80">{t.resultFailHint}</div>
                {scopes.length > 0 && (
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={handleRetry}
                    className="mt-1.5 h-8 rounded-md bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {retrying ? t.retrying : t.retry}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        title={t.dismiss}
        aria-label={t.dismiss}
        className="rounded-md p-1 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
      >
        <X size={16} />
      </button>
    </div>
  );
};
