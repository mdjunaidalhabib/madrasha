import { useEffect, useState, type ReactNode } from "react";
import { Activity, CalendarDays, RefreshCw, RotateCcw, ShieldAlert, Sun } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Card from "@madrasha/shared-ui/src/components/ui/Card";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import SearchInput from "@madrasha/shared-ui/src/components/ui/SearchInput";
import StatTile from "@madrasha/shared-ui/src/components/ui/StatTile";
import TableSkeleton from "@madrasha/shared-ui/src/components/ui/TableSkeleton";
import DateRangePicker from "@madrasha/shared-ui/src/activity/DateRangePicker";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import adminApi from "../../../services/adminApi";
import PlatformActivityList from "./PlatformActivityList";
import { bnNumber, KIND_LABELS, MODULE_LABELS, type PlatformActivity } from "./platformActivity";

const RETENTION_DAYS = 90;
const SEARCH_DEBOUNCE_MS = 400;
const NO_FILTERS = { search: "", module: "", kind: "", actor: "", from: "", to: "" };
type Summary = { total: number; today: number; week: number; critical: number; actors: string[] };

const control = (active: boolean) =>
  `h-9 max-w-[200px] rounded-lg border px-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:text-slate-200 ${
    active
      ? "border-indigo-400 bg-indigo-50 dark:border-indigo-500 dark:bg-indigo-950"
      : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800"
  }`;

type Props = {
  /** Title row; receives the refresh button. */
  header: (refreshButton: ReactNode) => ReactNode;
  /** Only work done on this institution (its profile page). */
  madrasaId?: number;
};

/** What super admins did - on the whole platform, or on one institution. */
export default function PlatformActivityPanel({ header, madrasaId }: Props) {
  const limit = madrasaId ? 10 : 25;
  const [filters, setFilters] = useState(NO_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PlatformActivity[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const update = (change: Partial<typeof NO_FILTERS>) => {
    setFilters((current) => ({ ...current, ...change }));
    setPage(1);
  };

  useEffect(() => {
    const search = searchInput.trim();
    if (search === filters.search) return;
    const timer = setTimeout(() => update({ search }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const params = Object.fromEntries(Object.entries({ ...filters, page, limit, madrasa_id: madrasaId ?? "" }).filter(([, value]) => value !== ""));
    adminApi
      .get("/super/activity", { signal: controller.signal, params })
      .then(({ data }) => { setRows(data.rows); setTotal(data.total); })
      .catch(() => { if (!controller.signal.aborted) { setRows([]); setTotal(0); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, page, limit, madrasaId, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    adminApi
      .get("/super/activity/summary", { signal: controller.signal, params: madrasaId ? { madrasa_id: madrasaId } : undefined })
      .then(({ data }) => setSummary(data))
      .catch((err) => { if (!controller.signal.aborted) logger.error("Load activity summary failed:", err); });
    return () => controller.abort();
  }, [madrasaId, refreshKey]);

  const pages = Math.max(1, Math.ceil(total / limit));
  const filtered = Object.values(filters).some(Boolean);
  const reset = () => { setSearchInput(""); update(NO_FILTERS); };
  const refresh = () => setRefreshKey((value) => value + 1);
  const tile = (value?: number) => value ?? "—";

  return (
    <div className={madrasaId ? "space-y-3" : "space-y-5"}>
      {header(
        <Button variant="secondary" disabled={loading} onClick={refresh}>
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} aria-hidden="true" />
          রিফ্রেশ
        </Button>,
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile size="sm" tone="blue" label="আজকের কার্যক্রম" value={tile(summary?.today)} icon={<Sun size={17} />} />
        <StatTile size="sm" tone="emerald" label="গত ৭ দিনে" value={tile(summary?.week)} icon={<CalendarDays size={17} />} />
        <StatTile size="sm" tone="rose" label="মুছে ফেলা ও স্থগিত" value={tile(summary?.critical)} subLabel="গত ৯০ দিনে" icon={<ShieldAlert size={17} />} />
        <StatTile size="sm" tone="slate" label="মোট কার্যক্রম" value={tile(summary?.total)} subLabel="গত ৯০ দিনে" icon={<Activity size={17} />} />
      </div>

      {/* The date picker opens over the list, so this card must not clip it. */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            maxLength={200}
            placeholder={madrasaId ? "নাম বা বিবরণ দিয়ে খুঁজুন" : "প্রতিষ্ঠান, নাম বা বিবরণ দিয়ে খুঁজুন"}
            className="min-w-[220px] flex-[1_1_260px]"
          />
          <select aria-label="বিষয়" value={filters.module} onChange={(event) => update({ module: event.target.value })} className={control(!!filters.module)}>
            <option value="">সব বিষয়</option>
            {Object.entries(MODULE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="কাজের ধরন" value={filters.kind} onChange={(event) => update({ kind: event.target.value })} className={control(!!filters.kind)}>
            <option value="">সব ধরনের কাজ</option>
            {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {(summary?.actors.length ?? 0) > 1 && (
            <select aria-label="সুপার অ্যাডমিন" value={filters.actor} onChange={(event) => update({ actor: event.target.value })} className={control(!!filters.actor)}>
              <option value="">সব সুপার অ্যাডমিন</option>
              {summary?.actors.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
          <DateRangePicker
            from={filters.from}
            to={filters.to}
            active={!!filters.from}
            retentionDays={RETENTION_DAYS}
            onApply={(from, to) => update({ from, to })}
            onClear={() => update({ from: "", to: "" })}
          />
          {filtered && (
            <button type="button" onClick={reset} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100">
              <RotateCcw size={15} aria-hidden="true" />
              রিসেট
            </button>
          )}
        </div>
      </Card>

      {loading && !rows.length ? (
        <TableSkeleton rows={8} />
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 p-6 text-center text-rose-700 dark:border-rose-900 dark:text-rose-300">
          <p className="mb-3">কার্যক্রম লোড করা যায়নি।</p>
          <Button variant="secondary" onClick={refresh}>আবার চেষ্টা করুন</Button>
        </div>
      ) : !rows.length ? (
        <EmptyState title={filtered ? "এই ফিল্টারে কোনো কার্যক্রম পাওয়া যায়নি" : "এখনো কোনো কার্যক্রম নেই"} />
      ) : (
        <Card padding="none" className={`overflow-hidden transition-opacity ${loading ? "opacity-60" : ""}`}>
          <PlatformActivityList rows={rows} hideInstitution={!!madrasaId} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400 sm:px-5">
            <span>মোট {bnNumber(total)}টি কার্যক্রম <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span><span className="text-xs">৯০ দিনের পুরোনো লগ স্বয়ংক্রিয়ভাবে মুছে যায়</span></span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" className="!px-3 !py-1.5" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>আগের</Button>
              <span>পৃষ্ঠা {bnNumber(page)} / {bnNumber(pages)}</span>
              <Button variant="secondary" className="!px-3 !py-1.5" disabled={loading || page >= pages} onClick={() => setPage((value) => value + 1)}>পরের</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
