import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useDialog } from "./useDialog";

export const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
export const labelCls = "block text-sm font-medium text-slate-700 dark:text-slate-300";
export const primaryBtn = "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";
export const ghostBtn = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";

/** Centered modal card used by the add-lead, lost-reason and convert dialogs. */
export default function LeadModal({ title, subtitle, onClose, busy, children, footer, size = "md", closeLabel }: {
  title: string; subtitle?: string; onClose: () => void; busy?: boolean; children: ReactNode; footer?: ReactNode; size?: "md" | "lg"; closeLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(ref, onClose, busy);
  return <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()} className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-2xl ${size === "lg" ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 sm:py-5 dark:border-slate-800">
        <div><h2 id={titleId} className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>{subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}</div>
        <button type="button" disabled={busy} aria-label={closeLabel} onClick={onClose} className="rounded-full bg-slate-100 p-2 text-slate-500 hover:text-slate-700 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-400"><X size={18} /></button>
      </div>
      <div className="overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 dark:border-slate-800">{footer}</div>}
    </div>
  </div>;
}
