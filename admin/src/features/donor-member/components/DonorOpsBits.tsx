import { useMemo } from "react";
import { Wand2 } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorOpsText } from "../donorOps.text";
import type { DonorReceiptBook } from "../donorMember.types";
import { field } from "./DonorBits";
import { leafInActiveBook, suggestLeaf } from "../donorOpsHelpers";

const CHIP = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] leading-6";

export function ActivePill({ active }: { active: boolean }) {
  const t = useText(donorOpsText).common;
  return (
    <span
      className={`${CHIP} ${
        active
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
          : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
      }`}
    >
      {active ? t.active : t.inactive}
    </span>
  );
}

const BOOK_STATUS_TONE: Record<string, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  RETURNED: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300",
  CLOSED: "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
};

export function BookStatusPill({ status }: { status: string }) {
  const t = useText(donorOpsText).books;
  return <span className={`${CHIP} ${BOOK_STATUS_TONE[status] ?? BOOK_STATUS_TONE.CLOSED}`}>{t.statusName[status] ?? status}</span>;
}

/** Used (green) + void (rose) share of a receipt book's leaves. */
export function UsageBar({ used, voided, total }: { used: number; voided: number; total: number }) {
  const safe = Math.max(1, total);
  const usedPct = Math.min(100, (used / safe) * 100);
  const voidPct = Math.min(100 - usedPct, (voided / safe) * 100);
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
      <div className="h-full bg-emerald-500" style={{ width: `${usedPct}%` }} />
      <div className="h-full bg-rose-400" style={{ width: `${voidPct}%` }} />
    </div>
  );
}

/** রসিদ বইয়ের পাতা নং - optional, with the next-blank-leaf hint and an inline error. */
export function ReceiptLeafField({
  value,
  onChange,
  error,
  books,
  collectorId,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  books: DonorReceiptBook[] | null;
  collectorId?: number | null;
  label?: string;
}) {
  const t = useText(donorOpsText).leaf;
  const lang = useLang();
  const suggestion = useMemo(() => (books ? suggestLeaf(books, collectorId) : null), [books, collectorId]);
  const num = Number(value);
  const outOfRange = !!value && !!books?.length && Number.isInteger(num) && num > 0 && !leafInActiveBook(books, num);
  const shownError = error || (outOfRange ? t.outOfRange : "");

  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
      <span>
        {label || t.label} <span className="text-xs font-normal text-slate-400">({t.optional})</span>
      </span>
      <div className="flex gap-2">
        <input
          className={`${field.input} tabular-nums ${shownError ? field.invalid : ""}`}
          inputMode="numeric"
          value={localizeDigits(value, lang)}
          placeholder={t.placeholder}
          aria-invalid={shownError ? true : undefined}
          onChange={(e) => onChange(localizeDigits(e.target.value, "en").replace(/\D/g, "").slice(0, 9))}
        />
        {suggestion && String(suggestion.leaf) !== value && (
          <button type="button" className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 text-sm font-medium text-teal-800 transition hover:bg-teal-100 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-200" onClick={() => onChange(String(suggestion.leaf))}>
            <Wand2 size={15} aria-hidden="true" />
            {localizeDigits(suggestion.leaf, lang)}
          </button>
        )}
      </div>
      {shownError ? (
        <span className="text-xs font-normal text-rose-600 dark:text-rose-400" role="alert">
          {shownError}
        </span>
      ) : suggestion ? (
        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
          {t.nextHint(localizeDigits(suggestion.leaf, lang), localizeDigits(suggestion.bookNo, lang))}
        </span>
      ) : books && books.length === 0 ? (
        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{t.noBook}</span>
      ) : null}
    </div>
  );
}
