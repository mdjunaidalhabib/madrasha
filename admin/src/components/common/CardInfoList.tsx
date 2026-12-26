import type { ReactNode } from "react";

/** Label-left / value-right rows for the mobile list cards, so every field lines up on its own row. */
export function CardInfoList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-gray-100 text-sm dark:divide-slate-800">{children}</dl>;
}

export function CardInfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 py-1">
      <dt className="shrink-0 text-gray-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-gray-800 dark:text-slate-200">{children}</dd>
    </div>
  );
}
