import type { ReactNode } from "react";
import { useOutletContext } from "react-router-dom";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { LOCALE_MAP, getLang, useText } from "@madrasha/shared-ui/src/i18n";
import type { SmsOverview } from "../../../services/madrasaSmsApi";
import { madrasaSmsText } from "./madrasaSms.text";

export type SmsPageContext = {
  madrasaId: number;
  overview: SmsOverview;
  /** Re-reads balance, price and counts after something changed them. */
  reload: () => Promise<void>;
};
export const useSmsPage = () => useOutletContext<SmsPageContext>();

/** An SMS costs a fraction of a Taka, so prices keep up to 4 decimals. */
export const taka = (value: number | string, decimals = 2) =>
  `৳${Number(value).toLocaleString(LOCALE_MAP[getLang()], { maximumFractionDigits: decimals })}`;

export const panel = "rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5";

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition before:absolute before:-inset-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${
        checked ? "bg-teal-600" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span className={`absolute start-1 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5 rtl:-translate-x-5" : ""}`} />
    </button>
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useText(madrasaSmsText);
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
      <span>{t.loadFailed}</span>
      <Button variant="secondary" onClick={onRetry}>{t.retry}</Button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{children}</p>;
}
