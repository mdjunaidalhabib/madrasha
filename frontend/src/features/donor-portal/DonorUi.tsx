import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Inbox } from "lucide-react";

export function DonorPageTitle({ title, subtitle, backTo, backLabel }: { title: string; subtitle?: string; backTo?: string; backLabel?: string }) {
  return (
    <div className="mb-5">
      {backTo && (
        <Link to={backTo} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-emerald-700">
          <ArrowLeft size={16} />
          {backLabel}
        </Link>
      )}
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm leading-6 text-slate-500">{subtitle}</p>}
    </div>
  );
}

export function DonorEmpty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <Inbox className="mx-auto text-slate-400" size={36} strokeWidth={1.5} />
      <p className="mt-3 text-base font-semibold text-slate-800">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">{hint}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function DonorError({ message, onRetry, retryLabel }: { message: string; onRetry: () => void; retryLabel: string }) {
  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-6 text-center">
      <p className="text-sm font-semibold text-rose-700">{message}</p>
      <button type="button" onClick={onRetry} className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-rose-700 shadow-sm">
        {retryLabel}
      </button>
    </div>
  );
}

export function DonorSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  );
}
