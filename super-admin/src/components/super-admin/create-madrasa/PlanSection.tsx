import { Link } from "react-router-dom";
import { AlertTriangle, CalendarDays, Check, ExternalLink, Info, Lock, Star, Users } from "lucide-react";
import { Plan } from "../../../features/super-admin/madrasa-management/SuperAdminMadrasasPage";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import PlanCard from "@madrasha/shared-ui/src/components/plans/PlanCard";
import { planToolsText } from "../../../features/super-admin/subscriptions/plan-tools.text";
import { servicePackageText } from "../servicePackage.text";
import type { ServicePackage } from "../../../services/superAdminApi";
import { controlCls, FormGroup, hintCls, labelCls } from "./formUi";
import { groupPlans, planGroupName } from "@madrasha/shared-ui/src/components/plans/planGroups";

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
  /** Kept for callers; the limit is read from the selected plan itself. */
  student_limit?: number;
  duration_days: number;
  onDurationDaysChange: (days: number) => void;
  start_date: string;
  onPlanChange: (id: string) => void;
  onStartDateChange: (value: string) => void;
  regBlockPreview?: RegBlockPreviewRow[];
};

export default function PlanSection({
  plans,
  servicePackage,
  plan_id,
  duration_days,
  onDurationDaysChange,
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
  const tagline = (p: Plan) => (lang === "bn" ? p.taglineBn || p.tagline : p.tagline) || "";
  const money = (value: number | string | null | undefined) => `৳${formatNumber(Number(value ?? 0), lang)}`;
  const onlyPlan = plans.length === 1;
  // 50-student step plans: pick a group first, then the student count, instead
  // of one tile per plan. Without real groups the plain tile list stays.
  const buckets = groupPlans(plans);
  const grouped = buckets.some((b) => b.group) && plans.length > 1;
  const selectedBucket = buckets.find((b) => b.plans.some((p) => String(p.id) === plan_id)) ?? null;
  const tilePlans = grouped ? (selected ? [selected] : []) : plans;

  if (plans.length === 0) {
    return (
      <div role="alert" className="flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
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
    );
  }

  return (
    // xl: two columns (plans | term + reg blocks) so the step fits one screen.
    <div className="space-y-5 xl:grid xl:grid-cols-2 xl:items-start xl:gap-5 xl:space-y-0">
      <div className="space-y-4">
      {/* Plan tiles: a radio group (the package's only plan is shown pre-selected and locked). */}
      {grouped && (
        <div className="space-y-3">
          <div role="radiogroup" aria-label={t.planGroup} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {buckets.map((bucket) => {
              const key = bucket.group ? bucket.group.id : "none";
              const active = bucket === selectedBucket;
              const limits = bucket.plans.map((p) => p.studentLimit);
              const minPrice = Math.min(...bucket.plans.map((p) => Number(p.price ?? 0)));
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  // A new group starts on its smallest step.
                  onClick={() => !active && onPlanChange(String(bucket.plans[0].id))}
                  className={`rounded-xl border bg-white px-3 py-2.5 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-slate-900 ${
                    active
                      ? "border-indigo-500 ring-2 ring-indigo-500/25 dark:border-indigo-400"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                  }`}
                >
                  <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                    {bucket.group ? planGroupName(bucket.group, lang) : t.ungroupedPlans}
                  </span>
                  <span className="mt-0.5 block text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {websiteOnly ? t.planCountShort(bn(bucket.plans.length)) : t.studentRange(bn(Math.min(...limits)), bn(Math.max(...limits)))}
                  </span>
                  <span className="mt-0.5 block text-xs tabular-nums text-slate-500 dark:text-slate-400">{t.priceFrom(money(minPrice))}</span>
                </button>
              );
            })}
          </div>
          {selectedBucket && selectedBucket.plans.length > 1 && (
            <div>
              <p className={labelCls}>{websiteOnly ? t.plan : t.studentLimit}</p>
              <div role="radiogroup" aria-label={websiteOnly ? t.plan : t.studentLimit} className="flex flex-wrap gap-2">
                {selectedBucket.plans.map((p) => {
                  const active = String(p.id) === plan_id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => !active && onPlanChange(String(p.id))}
                      className={`rounded-full border px-3.5 py-1.5 text-sm tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        active
                          ? "border-indigo-600 bg-indigo-600 font-semibold text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      }`}
                    >
                      {websiteOnly ? planName(p) : bn(p.studentLimit)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      <div>
        <div role={grouped ? undefined : "radiogroup"} aria-label={grouped ? undefined : t.plan} className={`grid grid-cols-1 gap-3 ${onlyPlan || grouped ? "" : "sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2"}`}>
          {tilePlans.map((p) => {
            const active = String(p.id) === plan_id;
            const featured = !!p.isFeatured;
            return (
              <button
                key={p.id}
                type="button"
                role={grouped ? undefined : "radio"}
                aria-checked={grouped ? undefined : active}
                onClick={() => !active && onPlanChange(String(p.id))}
                className={`relative flex flex-col rounded-2xl border bg-white p-4 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-slate-900 ${
                  active
                    ? "border-indigo-500 ring-2 ring-indigo-500/25 dark:border-indigo-400"
                    : "border-slate-200 hover:border-slate-300 hover:shadow-md dark:border-slate-700 dark:hover:border-slate-600"
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-base font-bold text-slate-900 dark:text-slate-100">{planName(p)}</span>
                      {featured && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />}
                    </span>
                    {tagline(p) && <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">{tagline(p)}</span>}
                  </span>
                  {onlyPlan || grouped ? (
                    grouped ? null :
                    <Lock className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                        active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {active && <Check size={12} strokeWidth={3.5} />}
                    </span>
                  )}
                </span>

                <span className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">{money(p.price)}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">/ {pt.firstCycle}</span>
                </span>

                <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {t.durationDays}: <b className="font-semibold tabular-nums">{bn(p.durationDays)}</b>
                  </span>
                  {!websiteOnly && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {t.studentLimit}: <b className="font-semibold tabular-nums">{bn(p.studentLimit)}</b>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {onlyPlan && <p className={hintCls}>{sp.onlyPlanLocked}</p>}
      </div>

      <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" aria-hidden="true" />
        {websiteOnly ? sp.websitePlanNoLimits : pt.unlimited}
      </p>

      {selected && (
        <details className="group rounded-2xl border border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-900">
          <summary className="cursor-pointer select-none rounded-2xl px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60">
            {pt.preview}
          </summary>
          <div className="mx-auto max-w-sm px-4 pb-4 pt-1"><PlanCard plan={selected} preview /></div>
        </details>
      )}
      </div>

      <div className="space-y-5 xl:space-y-4">
      <FormGroup>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="create-plan-start" className={labelCls}>{t.planStartDate}</label>
            <input id="create-plan-start" type="date" className={controlCls} value={start_date} onChange={(e) => onStartDateChange(e.target.value)} />
          </div>
          <div>
            <label htmlFor="create-plan-duration" className={labelCls}>{t.durationDays}</label>
            <input id="create-plan-duration" type="number" min={1} max={3650} value={duration_days} onChange={(e) => onDurationDaysChange(Number(e.target.value))} className={controlCls} />
            <p className={hintCls}>{lang === "bn" ? "১ মাসের জন্য ৩০ দিন, ২ মাসের জন্য ৬০ দিন দিন।" : "Enter 30 days for one month or 60 days for two months."}</p>
          </div>
        </div>
        <p className={hintCls}>{t.startDateHint}</p>
      </FormGroup>

      {!websiteOnly && regBlockPreview.length > 0 && (
        <FormGroup title={t.regBlockTitle} description={t.regBlockHint}>
          {/* Phones: one compact row per বিভাগ; sm and up: a table. */}
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700 sm:hidden">
            {regBlockPreview.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block break-words font-medium text-slate-800 dark:text-slate-100">{row.label}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.colClasses}: {t.classCount(bn(row.classCount))} · {t.colPerClass}: {row.size ? bn(row.size) : "—"}
                  </span>
                </span>
                <span className="shrink-0 text-end text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {row.start != null && row.end != null ? `${bn(row.start)}–${bn(row.end)}` : <span className="text-xs font-normal text-slate-400">{t.noAutoBlock}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 sm:block">
            <table className="min-w-full text-start text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.colDivision}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.colPerClass}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.colClasses}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.colNumbers}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {regBlockPreview.map((row) => (
                  <tr key={row.label} className="text-slate-700 dark:text-slate-300">
                    <td className="px-3 py-2 font-medium">{row.label}</td>
                    <td className="px-3 py-2 font-semibold tabular-nums">
                      {row.size ? bn(row.size) : <span className="font-normal text-slate-400">—</span>}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{t.classCount(bn(row.classCount))}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {row.start != null && row.end != null ? (
                        `${bn(row.start)}–${bn(row.end)}`
                      ) : (
                        <span className="text-xs text-slate-400">{t.noAutoBlock}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FormGroup>
      )}
      </div>
    </div>
  );
}
