import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import SearchInput from "@madrasha/shared-ui/src/components/ui/SearchInput";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { normalizeBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { listMadrasaNav, type MadrasaNavItem } from "../../../services/superAdminApi";
import { madrasasText } from "./madrasas.text";

const MAX_SUGGESTIONS = 8;
const LIST_ID = "institution-quick-nav-list";

const plain = (value: unknown) => normalizeBanglaDigits(String(value ?? "")).normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");

/** Name, slug (login code), institution number or phone. A slug or number
 * matches only when typed in full: "0" or "50" is part of almost every slug. */
function searchInstitutions(items: MadrasaNavItem[], query: string) {
  // The page header shows the slug as "/501", so it may be typed that way.
  const q = plain(query).replace(/^\/+|\/+$/g, "");
  if (!q) return [];
  const full = items.filter((m) => plain(m.slug) === q || plain(m.madrasa_no) === q);
  if (full.length) return full.slice(0, MAX_SUGGESTIONS);

  const digits = q.replace(/[\s+\-()]/g, "").replace(/^880/, "0");
  const matches = /^\d+$/.test(digits)
    ? // A short number would match almost every phone.
      (m: MadrasaNavItem) => digits.length >= 5 && plain(m.phone).replace(/\D/g, "").includes(digits)
    : (m: MadrasaNavItem) => plain(m.name).includes(q);
  return items.filter(matches).slice(0, MAX_SUGGESTIONS);
}

/** Jump to another institution from a detail page, like the admin panel's
 * student profile: quick search plus previous/next in the list's order. */
export default function InstitutionQuickNav({ currentId }: { currentId: number }) {
  const t = useText(madrasasText);
  const c = useText(commonText);
  const lang = useLang();
  const navigate = useNavigate();
  const [items, setItems] = useState<MadrasaNavItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Read again per institution (briefly cached), so new and trashed ones show up.
  useEffect(() => {
    let alive = true;
    listMadrasaNav()
      .then((rows) => alive && setItems(rows))
      .catch((err) => logger.error("Load institution quick nav failed:", err));
    return () => {
      alive = false;
    };
  }, [currentId]);

  const index = items?.findIndex((m) => m.id === currentId) ?? -1;
  const previous = index > 0 ? items![index - 1] : undefined;
  const next = index >= 0 ? items![index + 1] : undefined;
  const suggestions = useMemo(() => searchInstitutions(items ?? [], query), [items, query]);
  const showList = open && !!items && query.trim() !== "";

  const go = (target?: MadrasaNavItem) => {
    if (!target) return;
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
    if (target.id !== currentId) navigate(`/madrasas/${target.id}`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") return setOpen(false);
    if (!showList || !suggestions.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      go(suggestions[highlight]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((h) => (h + step + suggestions.length) % suggestions.length);
    }
  };

  const arrow = (target: MadrasaNavItem | undefined, label: string, Icon: typeof ChevronLeft) => (
    <button
      type="button"
      disabled={!target}
      onClick={() => go(target)}
      aria-label={label}
      title={target ? `${label}: ${target.name}` : label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-teal-700 dark:hover:bg-teal-950/40 dark:hover:text-teal-300"
    >
      <Icon size={17} aria-hidden="true" className="rtl:rotate-180" />
    </button>
  );

  return (
    <div className="flex items-center gap-3">
      <div
        className="min-w-0 flex-1 sm:max-w-sm"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <SearchInput
          ref={inputRef}
          role="combobox"
          aria-expanded={showList}
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={showList && suggestions[highlight] ? `${LIST_ID}-${suggestions[highlight].id}` : undefined}
          placeholder={t.navSearch}
          value={query}
          onChange={(value) => {
            setQuery(value);
            setHighlight(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        >
          {showList && (
            <ul
              id={LIST_ID}
              role="listbox"
              aria-label={t.navSearch}
              className="absolute z-30 mt-1.5 max-h-96 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-800"
            >
              {suggestions.length === 0 && (
                <li className="px-3 py-2.5 text-sm text-slate-500 dark:text-slate-400">{t.navNothing}</li>
              )}
              {suggestions.map((m, i) => (
                <li
                  key={m.id}
                  id={`${LIST_ID}-${m.id}`}
                  role="option"
                  aria-selected={i === highlight}
                  // Keeps the focus in the box, so blur can't close the list before the click.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => go(m)}
                  className={`cursor-pointer px-3 py-2 ${i === highlight ? "bg-teal-50 dark:bg-teal-950/40" : ""}`}
                >
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <span className="truncate">{m.name}</span>
                    {m.id === currentId && (
                      <span className="shrink-0 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-normal text-teal-800 dark:bg-teal-900/50 dark:text-teal-300">{t.navCurrent}</span>
                    )}
                    {!m.is_active && (
                      <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-normal text-red-700 dark:bg-red-950/40 dark:text-red-400">{c.inactive}</span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{[m.slug, m.phone].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
          )}
        </SearchInput>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {arrow(previous, t.navPrevious, ChevronLeft)}
        {index >= 0 && (
          <span className="whitespace-nowrap rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {formatNumber(index + 1, lang)} / {formatNumber(items!.length, lang)}
          </span>
        )}
        {arrow(next, t.navNext, ChevronRight)}
      </div>
    </div>
  );
}
