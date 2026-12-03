import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, Search } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { shellText } from "../sidebar/shell.text";
import { GROUP_TONES, SUPER_ADMIN_NAV_ITEMS, TONE_CLASSES } from "../sidebar/navConfig";
import { prefetchSuperAdminRoute } from "../../app/routePrefetch";

type Props = { open: boolean; onClose: () => void };

/** Window event that asks the layout to open the palette. */
export const OPEN_SEARCH_EVENT = "sa:open-search";
export const openServiceSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

/** Ctrl/⌘+K jump-to-any-service palette. */
export default function CommandPalette({ open, onClose }: Props) {
  const t = useText(shellText);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = SUPER_ADMIN_NAV_ITEMS.map((item) => ({
      item,
      label: t.nav[item.label],
      desc: t.navDesc[item.label],
      group: t.groups[item.group],
    }));
    if (!q) return rows;
    return rows.filter((r) => `${r.label} ${r.desc} ${r.group} ${r.item.to}`.toLowerCase().includes(q));
  }, [query, t]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = results[active];
      if (row) go(row.item.to);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]" role="dialog" aria-modal="true" aria-label={t.searchPlaceholder} onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/30 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-700">
          <Search size={19} aria-hidden="true" className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            role="combobox"
            aria-expanded="true"
            aria-controls="sa-command-list"
            aria-activedescendant={results[active] ? `sa-cmd-${active}` : undefined}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <kbd className="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 sm:block">Esc</kbd>
        </div>
        <ul id="sa-command-list" ref={listRef} role="listbox" className="min-h-0 flex-1 overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t.searchEmpty}</li>
          )}
          {results.map((row, index) => {
            const Icon = row.item.icon;
            const tone = TONE_CLASSES[GROUP_TONES[row.item.group]];
            const selected = index === active;
            return (
              <li
                key={row.item.to}
                id={`sa-cmd-${index}`}
                data-index={index}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setActive(index)}
                onMouseEnter={() => prefetchSuperAdminRoute(row.item.to)}
                onClick={() => go(row.item.to)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 ${selected ? "bg-slate-100 dark:bg-slate-800" : ""}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone.soft}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{row.label}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{row.group} · {row.desc}</span>
                </span>
                {selected && <CornerDownLeft size={15} aria-hidden="true" className="shrink-0 text-slate-400" />}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">{t.searchHint}</div>
      </div>
    </div>,
    document.body,
  );
}
