import { Check, Globe2, LayoutGrid, type LucideIcon } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { SERVICE_PACKAGES, type ServicePackage } from "../../../services/superAdminApi";
import { servicePackageText } from "../servicePackage.text";

type Props = {
  value: ServicePackage;
  onChange: (pkg: ServicePackage) => void;
  /** Edit form: the package saved on the server, marked "Current". */
  current?: ServicePackage;
  disabled?: boolean;
  /** Hide the section heading (when the surrounding form has its own). */
  hideHeading?: boolean;
};

type CardDef = {
  icon: LucideIcon;
  title: string;
  desc: string;
  features: string[];
  /** Accent classes: selected ring/border, icon tile, check, glow, selected pill. */
  accent: { ring: string; tile: string; check: string; glow: string; pill: string };
};

/** Two large selectable cards: full software vs website only. */
export default function ServicePackageSection({ value, onChange, current, disabled, hideHeading }: Props) {
  const t = useText(servicePackageText);

  const cards: Record<ServicePackage, CardDef> = {
    FULL: {
      icon: LayoutGrid,
      title: t.fullTitle,
      desc: t.fullDesc,
      features: t.fullFeatures,
      accent: {
        ring: "border-indigo-500 ring-2 ring-indigo-500/30 dark:border-indigo-400",
        tile: "bg-indigo-600 text-white shadow-indigo-600/30",
        check: "text-indigo-600 dark:text-indigo-300",
        glow: "from-indigo-500/10",
        pill: "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/30",
      },
    },
    WEBSITE_ONLY: {
      icon: Globe2,
      title: t.websiteTitle,
      desc: t.websiteDesc,
      features: t.websiteFeatures,
      accent: {
        ring: "border-cyan-500 ring-2 ring-cyan-500/30 dark:border-cyan-400",
        tile: "bg-cyan-600 text-white shadow-cyan-600/30",
        check: "text-cyan-600 dark:text-cyan-300",
        glow: "from-cyan-500/10",
        pill: "bg-cyan-50 text-cyan-700 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-200 dark:ring-cyan-400/30",
      },
    },
  };

  return (
    <div className="min-w-0 space-y-3">
      {!hideHeading && (
        <div className="min-w-0">
          <h4 className="break-words font-semibold text-gray-700 dark:text-slate-200">{t.sectionTitle}</h4>
          <p className="mt-0.5 break-words text-xs text-gray-500 dark:text-slate-400">{t.sectionHint}</p>
        </div>
      )}

      <div role="radiogroup" aria-label={t.sectionTitle} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        {SERVICE_PACKAGES.map((pkg) => {
          const card = cards[pkg];
          const Icon = card.icon;
          const active = value === pkg;
          const canHover = !active && !disabled;
          return (
            <button
              key={pkg}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => !active && onChange(pkg)}
              className={`group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-white p-3.5 text-start transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transform-none motion-reduce:transition-none dark:bg-slate-900 dark:focus-visible:ring-offset-slate-900 sm:p-5 ${
                active ? `${card.accent.ring} shadow-sm` : "border-slate-200 dark:border-slate-700"
              } ${
                canHover ? "hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:hover:border-slate-600" : ""
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${card.accent.glow} to-transparent`}
                />
              )}

              <span className="relative flex min-w-0 items-start justify-between gap-3">
                <span
                  aria-hidden="true"
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-lg transition sm:h-11 sm:w-11 ${
                    active ? card.accent.tile : "bg-slate-100 text-slate-500 shadow-transparent dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  <Icon className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
                </span>
                <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  {current === pkg && (
                    <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t.current}
                    </span>
                  )}
                  {/* Visible to sighted users; also the single textual "selected" cue for screen readers. */}
                  {active && (
                    <span
                      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${card.accent.pill}`}
                    >
                      {t.selected}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ${
                      active
                        ? `border-transparent ${card.accent.tile}`
                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"
                    }`}
                  >
                    {active && <Check size={14} strokeWidth={3} />}
                  </span>
                </span>
              </span>

              <span className="relative mt-3 block min-w-0 break-words text-[15px] font-bold leading-6 text-slate-900 dark:text-slate-100 sm:text-base">
                {card.title}
              </span>
              <span className="relative mt-1 block min-w-0 break-words text-[13px] leading-6 text-slate-500 dark:text-slate-400 sm:text-sm">
                {card.desc}
              </span>

              <ul className="relative mt-3 min-w-0 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                {card.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex min-w-0 items-start gap-2 text-[13px] leading-[1.6] text-slate-600 dark:text-slate-300"
                  >
                    <Check
                      size={14}
                      strokeWidth={3}
                      aria-hidden="true"
                      className={`mt-[3px] shrink-0 ${active ? card.accent.check : "text-slate-400 dark:text-slate-500"}`}
                    />
                    <span className="min-w-0 break-words">{feature}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Compact read-only "what this package includes" strip for WEBSITE_ONLY. */
export function WebsiteOnlySetupSummary() {
  const t = useText(servicePackageText);
  return (
    <div className="flex min-w-0 gap-3 rounded-2xl border border-cyan-200 bg-cyan-50/70 p-3.5 dark:border-cyan-900 dark:bg-cyan-950/30 sm:p-4">
      <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-xs font-medium uppercase tracking-wide text-cyan-700/80 dark:text-cyan-300/80">
          {t.includedModules}
        </p>
        <p className="mt-0.5 break-words font-semibold leading-6 text-cyan-900 dark:text-cyan-100">{t.websiteModules}</p>
        <p className="mt-1 break-words text-[13px] leading-6 text-cyan-800 dark:text-cyan-300 sm:text-sm">
          {t.websiteSetupNote}
        </p>
      </div>
    </div>
  );
}
