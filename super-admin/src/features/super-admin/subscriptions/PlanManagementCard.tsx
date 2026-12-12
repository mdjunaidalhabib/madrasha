import {
  CalendarDays,
  ChevronDown,
  GraduationCap,
  Hash,
  Layers3,
  Pencil,
  Power,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
  Globe2,
  ShieldCheck,
} from "lucide-react";
import {
  formatDateTime,
  formatNumber,
  useLang,
  useText,
} from "@madrasha/shared-ui/src/i18n";
import { planAccent } from "@madrasha/shared-ui/src/components/plans/plan-colors";
import type {
  AdminPlan,
  PlanDisplayFields,
} from "../../../services/subscriptionApi";
import type { CatalogDivisionDto } from "../../../services/superAdminCatalogApi";
import { PlanVisibilityControls } from "./PlanEditorFields";
import { plansText } from "./plans.text";
import { planToolsText } from "./plan-tools.text";
import ServicePackageBadge from "../../../components/super-admin/ServicePackageBadge";
import { planPackage, servicePackageText } from "../../../components/super-admin/servicePackage.text";

export default function PlanManagementCard({
  plan,
  divisions,
  trash,
  busy,
  orderCount,
  onEdit,
  onToggle,
  onTrash,
  onRestore,
  onPermanent,
  onDisplay,
}: {
  plan: AdminPlan & { deletedAt?: string | null };
  divisions: CatalogDivisionDto[];
  trash: boolean;
  busy: boolean;
  orderCount: number;
  onEdit: () => void;
  onToggle: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onPermanent: () => void;
  onDisplay: (patch: Partial<PlanDisplayFields>) => void;
}) {
  const t = useText(plansText);
  const pt = useText(planToolsText);
  const sp = useText(servicePackageText);
  const lang = useLang();
  // Website plans have no students: no student limit, extra rates or reg. blocks.
  const websiteOnly = planPackage(plan) === "WEBSITE_ONLY";
  const n = (value: number) => formatNumber(value, lang);
  const money = (value: number | string | null | undefined) =>
    value == null ? pt.customPrice : `৳${formatNumber(Number(value), lang)}`;
  const accent = planAccent(plan.accentColor, plan.sortOrder);
  const name = lang === "bn" ? plan.nameBn || plan.name : plan.name;
  const tagline =
    lang === "bn"
      ? plan.taglineBn || plan.tagline
      : plan.tagline || plan.taglineBn;
  const sizes = new Map(
    (plan.regBlocks || []).map((b) => [b.divisionId, b.blockSize]),
  );
  const blockRows = [...sizes].map(([id, size]) => ({
    id,
    size,
    label:
      divisions.find((d) => d.id === id)?.label ||
      divisions.find((d) => d.id === id)?.name ||
      `#${n(id)}`,
  }));
  const button =
    "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:border-slate-700";
  const row = "flex items-center justify-between gap-3 py-1.5";
  const muted = "text-xs text-slate-500 dark:text-slate-400";
  const strong = "text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100";
  const summary =
    "flex cursor-pointer list-none items-center gap-2 py-2 text-xs font-semibold text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded dark:text-slate-300 [&::-webkit-details-marker]:hidden";
  return (
    <article
      data-plan-id={plan.id}
      aria-label={name}
      data-inactive={!plan.isActive || undefined}
      className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-shadow hover:shadow-md dark:bg-slate-900 ${plan.isActive ? "border-slate-200 dark:border-slate-700" : "border-dashed border-slate-300 opacity-75 dark:border-slate-600"}`}
      style={{ borderTop: `3px solid ${plan.isActive ? accent : "#94a3b8"}` }}
    >
      <div className="flex-1 p-4">
        {/* Name + status */}
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900 dark:text-white" title={name}>
              {name}
            </h2>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
              <Hash size={11} aria-hidden="true" />
              {n(plan.id)}
              {tagline && <span className="truncate"> · {tagline}</span>}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {!!plan.isFeatured && (
              <span
                title={t.featuredLabel}
                className="inline-flex items-center rounded-full bg-amber-50 p-1 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <Sparkles size={12} aria-hidden="true" />
                <span className="sr-only">{t.featuredLabel}</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${plan.isActive ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${plan.isActive ? "bg-emerald-500" : "bg-slate-400"}`}
              />
              {plan.isActive ? t.active : t.inactive}
            </span>
          </div>
        </header>

        {/* Headline: capacity + first-year price */}
        <div className="mt-3 flex items-end justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
          <div className="min-w-0">
            {websiteOnly ? (
              <ServicePackageBadge value={plan.servicePackage} className="!py-0.5 !text-[11px]" />
            ) : (
              <>
                <p className="text-2xl font-bold leading-none tabular-nums" style={{ color: accent }}>
                  {n(plan.studentLimit)}
                </p>
                <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <GraduationCap size={12} aria-hidden="true" />
                  {t.students}
                </p>
              </>
            )}
          </div>
          <div className="min-w-0 text-end">
            <p className="text-lg font-bold leading-none tabular-nums text-slate-900 dark:text-white">
              {money(plan.price)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{pt.firstCycle}</p>
          </div>
        </div>

        {/* Key facts */}
        <dl className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          <div className={row}>
            <dt className={muted}>{pt.renewalCycle}</dt>
            <dd className={strong}>{money(plan.renewalPrice ?? plan.price)}</dd>
          </div>
          {!websiteOnly && (
            <div className={row}>
              <dt className={muted} title={t.extraRateHint}>{t.extraRates}</dt>
              <dd className={strong}>
                {plan.extraStudentPriceFirst == null ? t.notSet : money(plan.extraStudentPriceFirst)}
                <span className="font-normal text-slate-400"> / </span>
                {plan.extraStudentPriceRenewal == null ? t.notSet : money(plan.extraStudentPriceRenewal)}
              </dd>
            </div>
          )}
          <div className={row}>
            <dt className={`${muted} flex items-center gap-1`}>
              <CalendarDays size={12} aria-hidden="true" />
              {t.days}
            </dt>
            <dd className={strong}>{n(plan.durationDays)}</dd>
          </div>
          <div className={row}>
            <dt className={`${muted} flex items-center gap-1`}>
              <Users size={12} aria-hidden="true" />
              {t.users}
            </dt>
            <dd className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck size={12} aria-hidden="true" />
              {t.unlimitedLabel}
            </dd>
          </div>
        </dl>

        {/* Secondary settings, folded away */}
        <div className="mt-1 border-t border-slate-100 dark:border-slate-800">
          {websiteOnly ? (
            <p className="py-2 text-[11px] text-cyan-700 dark:text-cyan-300">{sp.websitePlanNoLimits}</p>
          ) : (
            <details className="group">
              <summary className={summary}>
                <Layers3 size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                <span className="flex-1">{t.regBlockPerClass}</span>
                <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-500 dark:bg-slate-800">
                  {n(blockRows.length)}
                </span>
                <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <dl className="space-y-1 pb-2">
                {blockRows.length ? (
                  blockRows.map((block) => (
                    <div key={block.id} className="flex items-center justify-between gap-3 text-xs">
                      <dt className="min-w-0 truncate text-slate-500 dark:text-slate-400">{block.label}</dt>
                      <dd className="shrink-0 font-semibold tabular-nums text-slate-700 dark:text-slate-200">{n(block.size)}</dd>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">{t.notSet}</p>
                )}
              </dl>
            </details>
          )}
          {trash ? (
            <p className="py-2 text-xs text-slate-400">
              {t.deleted}: {plan.deletedAt ? formatDateTime(plan.deletedAt, lang) : t.notSet}
            </p>
          ) : (
            <details className="group border-t border-slate-100 dark:border-slate-800">
              <summary className={summary}>
                <Globe2 size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                <span className="flex-1">{t.displaySettings}</span>
                <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="pb-2">
                <PlanVisibilityControls orderCount={orderCount} plan={plan} busy={busy} onChange={onDisplay} />
              </div>
            </details>
          )}
        </div>
      </div>

      <footer className="flex gap-1.5 border-t border-slate-100 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/20">
        {trash ? (
          <>
            <button
              type="button"
              className={`${button} flex-1 bg-white text-emerald-700 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-400`}
              onClick={onRestore}
            >
              <RotateCcw size={13} aria-hidden="true" />
              {t.restore}
            </button>
            <button
              type="button"
              className={`${button} border-rose-200 text-rose-600 hover:bg-rose-50 dark:text-rose-400`}
              onClick={onPermanent}
            >
              <Trash2 size={13} aria-hidden="true" />
              {t.permanent}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              title={t.edit}
              onClick={onEdit}
              className={`${button} flex-1 border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700 dark:border-indigo-500 dark:bg-indigo-500`}
            >
              <Pencil size={13} aria-hidden="true" />
              {t.edit}
            </button>
            <button
              type="button"
              title={plan.isActive ? t.deactivate : t.activate}
              aria-label={plan.isActive ? t.deactivate : t.activate}
              onClick={onToggle}
              className={`${button} w-8 !px-0 bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300`}
            >
              <Power size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title={t.moveToTrash}
              aria-label={t.moveToTrash}
              onClick={onTrash}
              className={`${button} w-8 !px-0 bg-white text-rose-500 hover:border-rose-200 hover:bg-rose-50 dark:bg-slate-900`}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </footer>
    </article>
  );
}
