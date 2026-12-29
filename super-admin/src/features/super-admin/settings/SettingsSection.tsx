import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";

export const INPUT_CLASS =
  "w-full rounded border px-3 py-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900 dark:disabled:text-slate-300";

export function SectionActions({ saving, onCancel, onSave }: { saving: boolean; onCancel?: () => void; onSave: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="h-9 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          বাতিল
        </button>
      )}
      <Button onClick={onSave} disabled={saving}>
        {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
      </Button>
    </div>
  );
}

/** One group of fields: read-only until its pencil is pressed. */
export function SettingsSection({
  title,
  locked,
  canEdit,
  showActions,
  saving,
  onEdit,
  onCancel,
  onSave,
  children,
}: {
  title: string;
  locked: boolean;
  canEdit: boolean;
  showActions: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-xl border p-4 ${showActions ? "border-indigo-400 dark:border-indigo-500" : "dark:border-slate-700"}`}>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        {canEdit && (
          <button
            type="button"
            onClick={onEdit}
            title={`${title} এডিট করুন`}
            aria-label={`${title} এডিট করুন`}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
          >
            <Pencil size={18} />
          </button>
        )}
      </div>
      <fieldset disabled={locked || saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {children}
      </fieldset>
      {showActions && (
        <div className="mt-4">
          <SectionActions saving={saving} onCancel={onCancel} onSave={onSave} />
        </div>
      )}
    </section>
  );
}
