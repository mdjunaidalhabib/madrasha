import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { shellText } from "../sidebar/shell.text";
import { GROUP_TONES, TONE_CLASSES, resolveRoute, type NavTone } from "../sidebar/navConfig";

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Defaults to the current route's menu icon. */
  icon?: LucideIcon;
  /** Defaults to the current route's menu section. */
  eyebrow?: ReactNode;
  tone?: NavTone;
  /** Rendered under the title row (tabs, stats…). */
  children?: ReactNode;
  className?: string;
};

/**
 * Shared page header of every super-admin page: icon tile, section eyebrow,
 * title, subtitle and actions. Icon/section/colour follow the sidebar menu.
 */
export default function SaPageHeader({ title, subtitle, actions, icon, eyebrow, tone, children, className = "" }: Props) {
  const t = useText(shellText);
  const { pathname } = useLocation();
  const { item, extra } = resolveRoute(pathname);
  const group = extra?.group ?? item?.group;
  const Icon = icon ?? extra?.icon ?? item?.icon;
  const finalTone: NavTone = tone ?? (group ? GROUP_TONES[group] : "teal");
  const toneCls = TONE_CLASSES[finalTone];
  const label = eyebrow ?? (group ? t.groups[group] : null);

  return (
    <header
      data-tone={finalTone}
      className={`sa-page-header mb-6 overflow-hidden rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-16px_rgba(15,23,42,0.18)] dark:border-slate-800 ${className}`}
    >
      <div className="flex flex-col gap-4 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          {Icon && (
            <span aria-hidden="true" className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-lg sm:flex ${toneCls.tile}`}>
              <Icon size={24} strokeWidth={2} />
            </span>
          )}
          <div className="min-w-0">
            {label && (
              <p className={`mb-1 text-xs font-semibold uppercase tracking-[0.14em] ${toneCls.text}`}>{label}</p>
            )}
            <h1 className="break-words text-xl font-bold leading-snug tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
        </div>
        {actions && <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0 lg:justify-end">{actions}</div>}
      </div>
      {children && <div className="border-t border-slate-200/70 px-4 py-3 dark:border-slate-800 sm:px-6">{children}</div>}
    </header>
  );
}

/** Segmented tab control used inside page headers. */
export function SaTabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode; icon?: ReactNode }[];
}) {
  return (
    <div role="tablist" className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80 sm:w-auto">
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition sm:flex-none ${
              active
                ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-white dark:ring-slate-700"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {it.icon}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
