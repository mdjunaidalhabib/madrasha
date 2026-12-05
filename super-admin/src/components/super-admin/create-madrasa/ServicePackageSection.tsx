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
  /** Accent classes: selected ring/border, icon tile, check. */
  accent: { ring: string; tile: string; check: string; glow: string };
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
      },
    },
  };

  return (
    <div className="space-y-3">
      {!hideHeading && (
        <div>
          <h4 className="font-semibold text-gray-700 dark:text-slate-200">{t.sectionTitle}</h4>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.sectionHint}</p>
        </div>
      )}

      <div role="radiogroup" aria-label={t.sectionTitle} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SERVICE_PACKAGES.map((pkg) => {
          const card = cards[pkg];
          const Icon = card.icon;
          const active = value === pkg;
          return (
            <button
              key={pkg}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => !active && onChange(pkg)}
              className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white p-4 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-slate-900 ${
                active
                  ? card.accent.ring
                  : "border-slate-200 hover:border-slate-300 hover:shadow-md dark:border-slate-700 dark:hover:border-slate-600"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${card.accent.glow} to-transparent`}
                />
              )}

              <span className="relative flex items-start justify-between gap-3">
                <span
                  aria-hidden="true"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-lg transition ${
                    active ? card.accent.tile : "bg-slate-100 text-slate-500 shadow-transparent dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  <Icon size={22} />
                </span>
                <span className="flex flex-wrap justify-end gap-1">
                  {current === pkg && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t.current}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${
                      active
                        ? `border-transparent ${card.accent.tile}`
                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"
                    }`}
                  >
                    {active && <Check size={14} strokeWidth={3} />}
                  </span>
                </span>
              </span>

              <span className="relative mt-3 block text-base font-bold text-slate-900 dark:text-slate-100">{card.title}</span>
              <span className="relative mt-1 block text-sm leading-6 text-slate-500 dark:text-slate-400">{card.desc}</span>

              <ul className="relative mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                {card.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-[13px] leading-5 text-slate-600 dark:text-slate-300">
                    <Check
                      size={14}
                      strokeWidth={3}
                      aria-hidden="true"
                      className={`mt-0.5 shrink-0 ${active ? card.accent.check : "text-slate-400 dark:text-slate-500"}`}
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              {active && <span className="sr-only">{t.selected}</span>}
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
    <div className="flex gap-3 rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 dark:border-cyan-900 dark:bg-cyan-950/30">
      <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-cyan-700/80 dark:text-cyan-300/80">{t.includedModules}</p>
        <p className="mt-0.5 font-semibold text-cyan-900 dark:text-cyan-100">{t.websiteModules}</p>
        <p className="mt-1 text-sm text-cyan-800 dark:text-cyan-300">{t.websiteSetupNote}</p>
      </div>
    </div>
  );
}
