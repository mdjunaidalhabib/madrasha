import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type Column<T> = {
  key: string;
  label: string;
  /** Value used for sorting; omit to make the column unsortable. */
  sortValue?: (row: T) => number | string;
  render: (row: T) => ReactNode;
  align?: "start" | "end";
  className?: string;
};

type Props<T> = {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T, index: number) => string;
  defaultSort: { key: string; dir: "asc" | "desc" };
  onRowClick?: (row: T) => void;
  /** Accessible label of a clickable row. */
  rowLabel?: (row: T) => string;
  isRowClickable?: (row: T) => boolean;
  empty: ReactNode;
  caption: string;
};

/** Compact sortable table used by the analytics breakdowns. */
export default function SortableTable<T>({ rows, columns, rowKey, defaultSort, onRowClick, rowLabel, isRowClickable, empty, caption }: Props<T>) {
  const [sort, setSort] = useState(defaultSort);
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [rows, columns, sort]);

  if (!rows.length) return <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{empty}</div>;

  const toggle = (key: string) =>
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {columns.map((c) => {
              const active = sort.key === c.key;
              const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`px-4 py-2.5 font-medium ${c.align === "end" ? "text-end" : "text-start"} ${c.className ?? ""}`}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggle(c.key)}
                      className={`inline-flex items-center gap-1 rounded hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:text-slate-200 ${active ? "text-slate-800 dark:text-slate-100" : ""}`}
                    >
                      {c.label}
                      <Icon size={12} aria-hidden="true" className={active ? "" : "opacity-50"} />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => {
            const clickable = !!onRowClick && (isRowClickable ? isRowClickable(row) : true);
            return (
              <tr
                key={rowKey(row, i)}
                onClick={clickable ? () => onRowClick!(row) : undefined}
                onKeyDown={clickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick!(row); } } : undefined}
                tabIndex={clickable ? 0 : undefined}
                title={clickable && rowLabel ? rowLabel(row) : undefined}
                className={`border-b border-slate-100 last:border-0 dark:border-slate-800 ${clickable ? "cursor-pointer hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-slate-800/60 dark:focus-visible:bg-slate-800/60" : ""}`}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2.5 text-slate-800 dark:text-slate-100 ${c.align === "end" ? "text-end tabular-nums" : ""} ${c.className ?? ""}`}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
