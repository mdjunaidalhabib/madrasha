import { Check } from "lucide-react";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";

type Item<T extends string> = {
  key: T;
  label: string;
};

type Group<T extends string> = {
  title: string;
  items: Item<T>[];
};

type Props<T extends string> = {
  title: string;
  items?: Item<T>[];
  groups?: Group<T>[];
  selected: T[];
  setSelected: React.Dispatch<React.SetStateAction<T[]>>;
};

/** Titled card of selectable tiles with an "all" switch and a live count. */
export default function ToggleSection<T extends string>({
  title,
  items = [],
  groups = [],
  selected,
  setSelected,
}: Props<T>) {
  const c = useText(commonText);
  const t = useText(createMadrasaText);
  const lang = useLang();
  const allItems = groups.length ? groups.flatMap((g) => g.items) : items;
  const selectedCount = allItems.filter((i) => selected.includes(i.key)).length;
  const isOn = allItems.length > 0 && selectedCount === allItems.length;

  const toggleAll = () => {
    if (!allItems.length) return;
    setSelected(isOn ? [] : allItems.map((i) => i.key));
  };

  const toggleOne = (key: T) => {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const grid = (list: Item<T>[]) => (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {list.map((i) => {
        const checked = selected.includes(i.key);
        return (
          <label
            key={i.key}
            className={`group flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors focus-within:ring-2 focus-within:ring-indigo-500/40 ${
              checked
                ? "border-indigo-300 bg-indigo-50/70 text-slate-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-slate-100"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleOne(i.key)} />
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                checked
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-300 bg-white group-hover:border-slate-400 dark:border-slate-600 dark:bg-slate-900"
              }`}
            >
              {checked && <Check size={13} strokeWidth={3} />}
            </span>
            <span className="min-w-0 break-words font-medium leading-5">{i.label}</span>
          </label>
        );
      })}
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/80 dark:bg-slate-900 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
          {allItems.length > 0 && (
            <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {t.selectedCount(formatNumber(selectedCount, lang), formatNumber(allItems.length, lang))}
            </p>
          )}
        </div>
        {allItems.length > 0 && <ToggleSwitch checked={isOn} onChange={toggleAll} label={title} />}
      </div>

      {!allItems.length ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          {c.noData}
        </p>
      ) : groups.length > 0 ? (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.title}>
              <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{group.title}</h5>
              {grid(group.items)}
            </div>
          ))}
        </div>
      ) : (
        grid(items)
      )}
    </section>
  );
}

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
        checked ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px] rtl:-translate-x-[22px]" : "translate-x-0.5 rtl:-translate-x-0.5"
        }`}
      />
    </button>
  );
}
