import ExpiredMadrasaList from "../subscriptions/ExpiredMadrasaList";
import { useEffect, useMemo, useState, useCallback } from "react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import {
  listMadrasas,
  listPlans,
  trashMadrasa,
  normalizeServicePackage,
  SERVICE_PACKAGES,
  type ServicePackage,
} from "../../../services/superAdminApi";
import { servicePackageText } from "../../../components/super-admin/servicePackage.text";
import SearchPaginationBar from "../../../components/super-admin/SearchPaginationBar";
import MadrasasTable from "../../../components/super-admin/MadrasasTable";
import { Link, useNavigate } from "react-router-dom";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import {
  INSTITUTION_TYPES,
  INSTITUTION_TYPE_LABELS,
  commonText,
  formatNumber,
  getLang,
  getText,
  useLang,
  useText,
  type InstitutionType,
} from "@madrasha/shared-ui/src/i18n";
import { madrasasText } from "./madrasas.text";
import { madrasasProgressText } from "./madrasas.progress.text";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { Building2, CheckCircle2, CirclePause, Layers, MousePointerClick, Trash2, Globe2, Plus, Package, LayoutGrid } from "lucide-react";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import type { Madrasa, Plan } from "./madrasa.types";
import "./institutions.css";

export type { Madrasa, Plan } from "./madrasa.types";

function useDebounce<T>(value: T, delay = 400) {
  const [v, setV] = useState(value);

  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);

  return v;
}

/**
 * Plain, fast directory of every institution. A row only shows who it is and
 * how many people it has; every action (edit, plan, suspend, trash, clean,
 * staff, domains) lives on the institution's own detail page.
 */
export default function SuperAdminMadrasasPage() {
  const t = useText(madrasasText);
  const c = useText(commonText);
  const lang = useLang();
  const navigate = useNavigate();
  const [items, setItems] = useState<Madrasa[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const progressTask = useProgressTask();

  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const dq = useDebounce(q, 350);
  const [typeFilter, setTypeFilter] = useState<InstitutionType | "">("");
  const [packageFilter, setPackageFilter] = useState<ServicePackage | "">("");
  const sp = useText(servicePackageText);

  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [total, setTotal] = useState<number>(0);
  const [plans, setPlans] = useState<Plan[]>([]);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const totalPages = useMemo(() => {
    const t = total || items.length;
    return Math.max(1, Math.ceil(t / limit));
  }, [total, items.length, limit]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setLoadError(false);

    try {
      const data = await listMadrasas({
        q: dq || undefined,
        page,
        limit,
        institution_type: typeFilter || undefined,
        service_package: packageFilter || undefined,
      });

      const rows: Madrasa[] = Array.isArray(data) ? data : (data.data ?? []);
      // The type/package filters are also applied here so the list stays
      // correct even where the API ignores those query params.
      setItems(
        rows.filter(
          (m) =>
            (!typeFilter || (m.institution_type ?? "MADRASA") === typeFilter) &&
            (!packageFilter || normalizeServicePackage(m.service_package) === packageFilter),
        ),
      );

      if (!Array.isArray(data) && data.meta?.total != null) {
        setTotal(Number(data.meta.total));
        // A deletion can empty the last page. Return to the last valid page.
        const lastPage = Math.max(1, Math.ceil(Number(data.meta.total) / limit));
        if (page > lastPage) setPage(lastPage);
      } else {
        setTotal(0);
      }
    } catch (err) {
      setLoadError(true);
      logger.error("Failed to fetch madrasas:", err);
    } finally {
      setLoading(false);
    }
  }, [dq, page, limit, typeFilter, packageFilter]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Selection is page/search scoped — clear it whenever the visible set changes.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [dq, page, typeFilter, packageFilter]);

  useEffect(() => {
    listPlans()
      .then((data) => {
        const rows = Array.isArray(data) ? data : (data.data ?? []);
        setPlans([...rows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      })
      .catch((err) => logger.error("Failed to fetch plans:", err));
  }, []);

  const toggleOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((prev) => {
      const allSelected = items.length > 0 && items.every((m) => prev.has(m.id));
      return allSelected ? new Set() : new Set(items.map((m) => m.id));
    });
  };

  const onBulkDelete = () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;

    const tx = getText(madrasasText);
    useConfirmStore.getState().show({
      title: tx.moveToTrash,
      message: tx.moveManyToTrash(formatNumber(ids.length, getLang())),
      confirmText: tx.moveToTrash,
      danger: true,
      onConfirm: async () => {
        setBulkBusy(true);

        try {
          const p = getText(madrasasProgressText);
          const lang = getLang();
          // Sequential so the counter is real: "3 / 8" means 3 are in the trash.
          await progressTask.run(
            {
              title: p.trashTitle,
              steps: ids.map((_, i) => p.trashItem(formatNumber(i + 1, lang), formatNumber(ids.length, lang))),
            },
            async ({ advance }) => {
              for (const id of ids) {
                try {
                  await trashMadrasa(id);
                } catch (err) {
                  logger.error("Bulk delete item failed:", err);
                }
                advance();
              }
            },
          );
          setSelectedIds(new Set());
          await fetchAll();
        } catch (err) {
          logger.error("Bulk delete failed:", err);
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  const disablePrev = page <= 1 || loading;
  const disableNext = page >= totalPages || loading;

  return (
    <div className="institutions-page space-y-5">
      <SaPageHeader
        className="!mb-0"
        eyebrow={t.directory}
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <>
            <Link to="/madrasas/trash" className="flex-1 sm:flex-none">
              <Button variant="secondary" className="flex w-full items-center justify-center gap-2 sm:w-auto">
                <Trash2 size={16} aria-hidden="true" />
                {t.trash}
              </Button>
            </Link>
            <Button className="flex-1 sm:flex-none" onClick={() => navigate("/madrasas/new")}>
              <Plus size={16} aria-hidden="true" />
              {t.createInstitution}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: t.resultsTotal, value: total || items.length, icon: Building2, tone: "teal" },
          { label: t.pageActive, value: items.filter((m) => m.is_active).length, icon: CheckCircle2, tone: "green" },
          { label: t.pageInactive, value: items.filter((m) => !m.is_active).length, icon: CirclePause, tone: "amber" },
          { label: t.availablePlans, value: plans.length, icon: Layers, tone: "violet" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="institutions-stat flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" data-tone={tone}>
            <span className="institutions-stat-icon hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:flex"><Icon size={21} aria-hidden="true" /></span>
            <div className="min-w-0"><p className="text-sm text-slate-500 dark:text-slate-400">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{loading ? "—" : formatNumber(value, lang)}</p></div>
          </div>
        ))}
      </div>
      <ExpiredMadrasaList />

      <section aria-label={t.filterByType} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      {/* Institution type filter */}
      <div
        className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        role="group"
        aria-label={t.filterByType}
      >
        {([""] as (InstitutionType | "")[]).concat(INSTITUTION_TYPES).map((type) => {
          const active = typeFilter === type;
          return (
            <button
              key={type || "all"}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setTypeFilter(type);
                setPage(1);
              }}
              className={`min-h-10 shrink-0 whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                active
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {type ? INSTITUTION_TYPE_LABELS[type][lang] : t.allTypes}
            </button>
          );
        })}
      </div>

      {/* Service package filter */}
      <div
        className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        role="group"
        aria-label={sp.filterByPackage}
      >
        <span className="me-1 hidden shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 sm:inline-flex dark:text-slate-500">
          <Package size={14} aria-hidden="true" />
          {sp.colPackage}
        </span>
        {([""] as (ServicePackage | "")[]).concat(SERVICE_PACKAGES).map((pkg) => {
          const active = packageFilter === pkg;
          const Icon = pkg === "WEBSITE_ONLY" ? Globe2 : pkg === "FULL" ? LayoutGrid : null;
          return (
            <button
              key={pkg || "all"}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setPackageFilter(pkg);
                setPage(1);
              }}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                active
                  ? pkg === "WEBSITE_ONLY"
                    ? "border-cyan-600 bg-cyan-600 text-white"
                    : pkg === "FULL"
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-700 bg-slate-700 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {Icon && <Icon size={14} aria-hidden="true" />}
              {pkg === "WEBSITE_ONLY" ? sp.websiteTitle : pkg === "FULL" ? sp.fullTitle : sp.allPackages}
            </button>
          );
        })}
      </div>

      {/* Search + Pagination */}
      <SearchPaginationBar
        q={q}
        setQ={(val) => {
          setQ(val);
          setPage(1);
        }}
        clear={() => {
          setQ("");
          setPage(1);
        }}
        page={page}
        totalPages={totalPages}
        total={total}
        disablePrev={disablePrev}
        disableNext={disableNext}
        prev={() => setPage((p) => Math.max(1, p - 1))}
        next={() => setPage((p) => p + 1)}
      />
      </section>

      <p className="flex items-start gap-2 px-1 text-sm leading-6 text-slate-500 dark:text-slate-400"><MousePointerClick size={17} className="mt-1 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />{t.rowHint}</p>

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-900 dark:bg-indigo-950/40">
          <span className="text-sm font-medium text-indigo-800 dark:text-indigo-300">
            {t.selectedCount(formatNumber(selectedIds.size, lang))}
          </span>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button
              variant="secondary"
              className="flex-1 sm:flex-none"
              onClick={() => setSelectedIds(new Set())}
              disabled={bulkBusy}
            >
              {c.clear}
            </Button>
            <Button variant="danger" className="flex-1 sm:flex-none" onClick={onBulkDelete} disabled={bulkBusy}>
              {bulkBusy ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  {t.deleting}
                </span>
              ) : (
                t.moveNToTrash(formatNumber(selectedIds.size, lang))
              )}
            </Button>
          </div>
        </div>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <span>{t.loadFailed}</span><Button variant="secondary" onClick={fetchAll}>{t.retry}</Button>
        </div>
      ) : <MadrasasTable
        loading={loading}
        items={items}
        totalItems={total || items.length}
        serialOffset={(page - 1) * limit}
        selectedIds={selectedIds}
        onToggleOne={toggleOne}
        onToggleAll={toggleAll}
      />}

      <ProgressOverlay {...progressTask.overlayProps} />
    </div>
  );
}
