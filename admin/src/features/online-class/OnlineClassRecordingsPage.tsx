import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, FileText, Film, Image as ImageIcon, Link2, Loader2, PlayCircle, RefreshCw, SearchX } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { useSessionScopeStore } from "../../store/sessionScopeStore";
import { onlineClassApi } from "../../services/onlineClassApi";
import { onlineClassText } from "./onlineClass.text";
import { classHeadline, classWithSection, formatDayDate, formatTimeRange } from "./onlineClassFormat";
import type { FormOptions, OnlineClassDetail } from "./onlineClass.types";
import { EmptyPanel, PageHeading, PlatformBadge, SelectField } from "./components/OnlineClassBits";
import { btn, panel } from "./components/ui";

const SEARCH_DEBOUNCE_MS = 350;

export default function OnlineClassRecordingsPage() {
  const t = useText(onlineClassText);
  const lang = useLang();
  const num = (n: number) => localizeDigits(n, lang);

  const session = useSessionScopeStore((s) => s.selection);
  const [options, setOptions] = useState<FormOptions>({ classes: [], teachers: [] });
  const [classId, setClassId] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<OnlineClassDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    onlineClassApi
      .formOptions()
      .then(setOptions)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++requestId.current;
      if (nextPage === 1) setLoading(true);
      else setLoadingMore(true);
      try {
        const res = await onlineClassApi.recordings({ class_id: classId ? Number(classId) : undefined, q: q || undefined, page: nextPage, session });
        if (id !== requestId.current) return;
        setItems((prev) => (nextPage === 1 ? res.items : [...prev, ...res.items]));
        setTotal(res.total);
        setPage(nextPage);
        setError(false);
      } catch {
        if (id === requestId.current && nextPage === 1) setError(true);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [classId, q, session],
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  const filtered = Boolean(classId || q);

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading backTo="/online-classes" backLabel={t.detail.back} title={t.recordings.title} subtitle={t.recordings.subtitle} />

      <div className={`${panel} flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4`}>
        <div className="sm:w-56">
          <SelectField small value={classId} onChange={setClassId} ariaLabel={t.list.allClasses}>
            <option value="">{t.list.allClasses}</option>
            {options.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </SelectField>
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder={t.recordings.searchPlaceholder} className="sm:w-72" />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className={`${panel} space-y-3 p-4`}>
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className={panel}>
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load(1)}>
                {t.common.retry}
              </button>
            }
          />
        </div>
      ) : items.length === 0 ? (
        <div className={panel}>
          <EmptyPanel icon={filtered ? SearchX : Film} title={filtered ? t.list.emptyFiltered : t.recordings.empty} hint={filtered ? undefined : t.recordings.emptyHint} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((cls) => (
              <article key={cls.id} className={`${panel} group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md`}>
                {cls.recording_url ? (
                  <a
                    href={cls.recording_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative flex h-28 items-center justify-center border-b border-slate-100 bg-slate-800 text-white dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span className="relative flex items-center gap-2 rounded-full bg-teal-600 px-4 py-2 text-sm shadow-lg shadow-black/20 transition group-hover:bg-teal-500">
                      <PlayCircle size={20} aria-hidden="true" />
                      {t.recordings.watch}
                    </span>
                  </a>
                ) : (
                  <div className="flex h-28 items-center justify-center gap-2 border-b border-slate-100 bg-slate-50 text-sm text-slate-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-500">
                    <Film size={18} aria-hidden="true" />
                    {t.recordings.noRecording}
                  </div>
                )}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold text-slate-900 dark:text-slate-100">{classHeadline(cls)}</h3>
                      <p className="truncate text-[13px] text-slate-500 dark:text-slate-400">
                        {classWithSection(cls)}
                        {cls.teacher_name ? ` · ${cls.teacher_name}` : ""}
                      </p>
                    </div>
                    <PlatformBadge platform={cls.platform} compact />
                  </div>
                  <p className="mt-2 text-[13px] tabular-nums text-slate-600 dark:text-slate-300">
                    {formatDayDate(cls.starts_at, lang, t)} · {formatTimeRange(cls.starts_at, cls.ends_at, lang, t)}
                  </p>
                  {cls.title && cls.book_name && <p className="mt-0.5 truncate text-[13px] text-slate-500 dark:text-slate-400">{cls.title}</p>}

                  {cls.materials.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {cls.materials.slice(0, 3).map((m) => {
                        const Icon = m.kind === "FILE" ? ImageIcon : m.kind === "LINK" ? Link2 : FileText;
                        const inner = (
                          <>
                            <Icon size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
                            <span className="truncate">{m.title}</span>
                          </>
                        );
                        return (
                          <li key={m.id} className="text-[13px] text-slate-700 dark:text-slate-300">
                            {m.url ? (
                              <a href={m.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-teal-700 dark:hover:text-teal-300">
                                {inner}
                              </a>
                            ) : (
                              <span className="flex items-center gap-2">{inner}</span>
                            )}
                          </li>
                        );
                      })}
                      {cls.materials.length > 3 && (
                        <li className="text-xs text-slate-400 dark:text-slate-500">{t.form.moreDates(num(cls.materials.length - 3))}</li>
                      )}
                    </ul>
                  )}

                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <span className="text-xs text-slate-500 dark:text-slate-400">{t.common.materials(num(cls.materials.length))}</span>
                    <Link
                      to={`/online-classes/${cls.id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200"
                    >
                      {t.common.details}
                      <ArrowUpRight size={15} className="rtl:-scale-x-100" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="flex flex-col items-center gap-2 pt-1">
            <span className="text-sm text-slate-500 dark:text-slate-400">{t.recordings.showing(num(items.length), num(total))}</span>
            {items.length < total && (
              <button type="button" className={btn.secondary} disabled={loadingMore} onClick={() => void load(page + 1)}>
                {loadingMore && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                {t.recordings.loadMore}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
