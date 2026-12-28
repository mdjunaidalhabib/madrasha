import { ReactNode } from "react";

/** First letter of a name (or an icon) in a round badge. */
export const RecipientAvatar = ({ name, icon }: { name?: string | null; icon?: ReactNode }) => (
  <span
    aria-hidden
    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
  >
    {icon ?? (name?.trim() ? Array.from(name.trim())[0] : "#")}
  </span>
);

interface RecipientRowProps {
  name: string;
  detail: string;
  onPick: () => void;
  /** Buttons at the end of the row (edit/delete). */
  actions?: ReactNode;
}

/** One pickable person in the recipient lists. */
const RecipientRow = ({ name, detail, onPick, actions }: RecipientRowProps) => (
  <div className="flex items-center border-b border-slate-100 transition last:border-0 hover:bg-indigo-50/60 dark:border-slate-800 dark:hover:bg-slate-800">
    <button type="button" onClick={onPick} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-start">
      <RecipientAvatar name={name} />
      <span className="min-w-0">
        <span className="block break-words text-sm font-medium leading-snug text-slate-800 dark:text-slate-200">{name}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{detail}</span>
      </span>
    </button>
    {actions}
  </div>
);

export default RecipientRow;
