import { Link } from "react-router-dom";
import { AlertTriangle, ExternalLink, Lock } from "lucide-react";
import { Plan } from "../../../features/super-admin/madrasa-management/SuperAdminMadrasasPage";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import PlanCard from "@madrasha/shared-ui/src/components/plans/PlanCard";
import { planToolsText } from "../../../features/super-admin/subscriptions/plan-tools.text";
import { servicePackageText } from "../servicePackage.text";
import type { ServicePackage } from "../../../services/superAdminApi";
import ServicePackageBadge from "../ServicePackageBadge";

/** One বিভাগ's share of the registration-number blocks a new madrasa gets. */
export type RegBlockPreviewRow = {
  label: string;
  classCount: number;
  /** Plan's block size per class for this বিভাগ (0 = no automatic block). */
  size: number;
  start: number | null;
  end: number | null;
};

type Props = {
  /** Only the plans of `servicePackage` - the caller filters them. */
  plans: Plan[];
  servicePackage: ServicePackage;
  plan_id: string;
  student_limit: number;
  duration_days: number;
  start_date: string;
  onPlanChange: (id: string) => void;
  onStartDateChange: (value: string) => void;
  regBlockPreview?: RegBlockPreviewRow[];
};

export default function PlanSection({
  plans,
  servicePackage,
  plan_id,
  student_limit,
  duration_days,
  start_date,
  onPlanChange,
  onStartDateChange,
  regBlockPreview = [],
}: Props) {
  const t = useText(createMadrasaText);
  const sp = useText(servicePackageText);
  const lang = useLang();
  const pt = useText(planToolsText);
  const websiteOnly = servicePackage === "WEBSITE_ONLY";
  const selected = plans.find((plan) => String(plan.id) === plan_id);
  const bn = (n: number) => localizeDigits(n, lang);
  const planName = (p: Plan) => (lang === "bn" ? p.nameBn || p.name : p.name);
  const money = (value: number | string | null | undefined) => `৳${formatNumber(Number(value ?? 0), lang)}`;
  const field = "w-full border rounded px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
  const label = "text-sm font-medium text-gray-600 block mb-1 dark:text-slate-400";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold text-gray-700 dark:text-slate-200">{t.planAndLimits}</h4>
        <ServicePackageBadge value={servicePackage} />
      </div>

      {plans.length === 0 ? (
        <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{sp.noPlanForPackage}</p>
            {/* New tab: following the link must not throw away this half-filled form. */}
            <Link to="/plans" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
              {sp.goToPlans}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : plans.length === 1 && selected ? (
        // The package's only plan: nothing to choose, show it as a locked summary.
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words text-base font-bold text-slate-900 dark:text-slate-100">{planName(selected)}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sp.onlyPlanLocked}</p>
            </div>
            <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </div>
          <dl className={`mt-3 grid gap-3 text-sm ${websiteOnly ? "grid-cols-2" : "grid-cols-3"}`}>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{pt.firstCycle}</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-100">{money(selected.price)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t.durationDays}</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-100">{bn(selected.durationDays)}</dd>
            </div>
            {!websiteOnly && (
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.studentLimit}</dt>
                <dd className="font-semibold text-slate-800 dark:text-slate-100">{bn(selected.studentLimit)}</dd>
              </div>
            )}
          </dl>
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-3 ${websiteOnly ? "" : "sm:grid-cols-3"}`}>
          <div>
            <label htmlFor="create-plan" className={label}>{t.plan}</label>
            <select id="create-plan" className={field} value={plan_id} onChange={(e) => onPlanChange(e.target.value)}>
              {!selected && <option value="">{sp.selectPlan}</option>}
              {plans.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {planName(p)}
                </option>
              ))}
            </select>
          </div>

          {!websiteOnly && (
            <>
              <div>
                <label className={label}>{t.studentLimit}</label>
                <input type="number" value={student_limit} disabled readOnly className={`${field} bg-gray-50`} />
              </div>
              <p className="self-end rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{pt.unlimited}</p>
            </>
          )}
        </div>
      )}

      {websiteOnly && plans.length > 0 && (
        <p className="rounded-lg bg-cyan-50 px-3 py-2 text-xs text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200">{sp.websitePlanNoLimits}</p>
      )}

      {selected && (
        <details className="rounded-xl border p-3 dark:border-slate-700">
          <summary className="cursor-pointer text-sm font-medium dark:text-slate-100">{pt.preview}</summary>
          <div className="mx-auto mt-4 max-w-sm"><PlanCard plan={selected} preview /></div>
        </details>
      )}

      {plans.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="create-plan-start" className={label}>{t.planStartDate}</label>
              <input id="create-plan-start" type="date" className={field} value={start_date} onChange={(e) => onStartDateChange(e.target.value)} />
            </div>
            <div>
              <label className={label}>{t.durationDays}</label>
              <input type="number" value={duration_days} disabled readOnly className={`${field} bg-gray-50`} />
            </div>
          </div>
          <p className="-mt-2 text-xs text-gray-400 dark:text-slate-500">{t.startDateHint}</p>
        </>
      )}

      {!websiteOnly && regBlockPreview.length > 0 && (
        <div className="rounded-lg border dark:border-slate-700">
          <div className="border-b px-3 py-2 dark:border-slate-700">
            <div className="text-sm font-medium text-gray-700 dark:text-slate-200">{t.regBlockTitle}</div>
            <p className="text-[11px] text-gray-500 dark:text-slate-400">{t.regBlockHint}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-start text-sm">
              <thead className="bg-gray-50 text-xs text-gray-600 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">{t.colDivision}</th>
                  <th className="px-3 py-2 font-medium">{t.colPerClass}</th>
                  <th className="px-3 py-2 font-medium">{t.colClasses}</th>
                  <th className="px-3 py-2 font-medium">{t.colNumbers}</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-700">
                {regBlockPreview.map((row) => (
                  <tr key={row.label} className="text-gray-700 dark:text-slate-300">
                    <td className="px-3 py-2">{row.label}</td>
                    <td className="px-3 py-2 font-semibold tabular-nums">
                      {row.size ? bn(row.size) : <span className="font-normal text-gray-400">—</span>}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{t.classCount(bn(row.classCount))}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {row.start != null && row.end != null ? (
                        `${bn(row.start)}–${bn(row.end)}`
                      ) : (
                        <span className="text-xs text-gray-400">{t.noAutoBlock}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
