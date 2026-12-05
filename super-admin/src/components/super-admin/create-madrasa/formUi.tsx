import type { ReactNode } from "react";

/* Shared look of the create-institution wizard's fields, so every step reads
   as one form. Indigo matches the shared Button/Input primitives. */

export const labelCls = "mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300";

/** Native select/date/number controls styled like the shared <Input>.
 * 16px text on phones: iOS Safari zooms into inputs smaller than that. */
export const controlCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base text-slate-900 outline-none transition-colors hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600 dark:disabled:bg-slate-800/60 sm:text-sm";

export const hintCls = "mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400";

export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
      {children}
    </p>
  );
}

/** A titled block inside a step (e.g. "Contact", "Type & language"). */
export function FormGroup({
  title,
  description,
  aside,
  children,
}: {
  title?: string;
  description?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/80 dark:bg-slate-900 sm:p-5">
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>}
            {description && <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{description}</p>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
