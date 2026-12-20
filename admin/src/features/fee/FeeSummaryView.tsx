import { Fragment, useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import type { FeeCategoryItem } from "../../services/phase2Api";
import type { Session } from "../../services/sessionApi";
import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import {
  buildBuckets,
  buildColumns,
  defaultSessionName,
  indexRows,
  resolveCell,
  rowTotals,
  sessionNames,
  type MatrixCell,
  type MatrixColumn,
  type MatrixDivision,
} from "./feeMatrix";
import type { FeeStructureRow } from "./feeStructure.types";
import { feeSummaryText } from "./FeeSummary.text";

/** শ্রেণিভিত্তিক সারাংশ - শুধু দেখার জন্য। প্রতিটি শ্রেণির একজন ছাত্র কোন ফি
 * কত দেবে, এক লাইনে, লেখায় (রঙের সংকেত ছাড়া)। পরিবর্তন তালিকা ভিউ থেকে। */
export default function FeeSummaryView({
  rows,
  loading,
  sessions,
  divisionClasses,
  classesLoading,
  categories,
}: {
  rows: FeeStructureRow[];
  loading: boolean;
  sessions: Session[];
  divisionClasses: MatrixDivision[];
  classesLoading: boolean;
  categories: FeeCategoryItem[];
}) {
  const t = useText(feeSummaryText);
  const lang = useLang();
  const money = (v: number | string) => `৳${formatNumber(v, lang)}`;
  const [sessionName, setSessionName] = useState("");

  useEffect(() => {
    if (!sessionName && sessions.length) setSessionName(defaultSessionName(sessions));
  }, [sessions, sessionName]);

  const buckets = useMemo(() => buildBuckets(sessionName, sessions, divisionClasses), [sessionName, sessions, divisionClasses]);
  const sessionIds = useMemo(() => new Set(buckets.map((b) => b.session.id)), [buckets]);
  const columns = useMemo(
    () => buildColumns(rows, sessionIds, [], categories.map((cat) => cat.name)),
    [rows, sessionIds, categories],
  );
  const index = useMemo(() => indexRows(rows), [rows]);

  const feeItem = (column: MatrixColumn, cell: MatrixCell, showSeparate: boolean) => {
    const separate = showSeparate && (cell.state === "own" || cell.state === "exempt");
    return (
      <span
        key={column.key}
        className="inline-flex items-baseline gap-1 rounded-md bg-gray-100 px-2 py-1 text-sm dark:bg-slate-800"
      >
        <span className="text-gray-600 dark:text-slate-400">{column.name}</span>
        {cell.state === "exempt" ? (
          <span className="font-semibold text-gray-500 dark:text-slate-400">{t.notApplicable}</span>
        ) : (
          <>
            <span className="font-semibold tabular-nums text-gray-900 dark:text-slate-100">{money(cell.effective!.amount)}</span>
            <span className="text-[11px] text-gray-400">{t.freqShort[cell.effective!.frequency]}</span>
          </>
        )}
        {separate && (
          <span className="ms-0.5 rounded bg-blue-100 px-1 text-[10px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            {t.separate}
          </span>
        )}
      </span>
    );
  };

  const line = (session: Session, classId: number | null, divisionId?: number | null) => {
    const cells = columns.map((col) => ({ col, cell: resolveCell(index, session.id, classId, col.key, divisionId) }));
    const shown = cells.filter(({ cell }) => cell.effective || cell.state === "exempt");
    const { monthly, once } = rowTotals(cells.map(({ cell }) => cell));
    return { shown, monthly, once };
  };

  const totals = (monthly: number, once: number) => (
    <div className="shrink-0 text-end text-xs leading-5 text-gray-500 dark:text-slate-400 sm:min-w-[150px]" title={t.totalsHint}>
      <div>
        {t.perMonth}: <b className="text-sm tabular-nums text-gray-900 dark:text-slate-100">{monthly ? money(monthly) : "—"}</b>
      </div>
      <div>
        {t.oncePerYear}: <b className="text-sm tabular-nums text-gray-900 dark:text-slate-100">{once ? money(once) : "—"}</b>
      </div>
    </div>
  );

  if (!sessions.length && !loading) {
    return <p className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">{t.noSessions}</p>;
  }

  return (
    <div>
      <div className="mb-4 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs leading-5 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
        <Info size={15} className="mt-0.5 shrink-0" />
        <p>{t.summaryIntro}</p>
      </div>

      <label className="mb-4 flex items-center gap-2 text-sm text-gray-600 dark:text-slate-400">
        <span className="font-medium">{t.session}</span>
        <select
          value={sessionName}
          onChange={(e) => setSessionName(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2.5 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:flex-none"
        >
          {sessionNames(sessions).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      {loading || classesLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {buckets.map((bucket) => {
            const general = line(bucket.session, null);
            return (
              <Fragment key={bucket.session.id}>
                {buckets.length > 1 && !bucket.shared && (
                  <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">{t.ownSessionNote(bucket.session.name)}</p>
                )}

                <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/10">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <h3 className="shrink-0 text-sm font-bold text-gray-800 dark:text-slate-100 sm:w-44">{t.generalLine}</h3>
                    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                      {general.shown.length ? (
                        general.shown.map(({ col, cell }) => feeItem(col, cell, false))
                      ) : (
                        <span className="text-sm text-gray-400">{t.noFees}</span>
                      )}
                    </div>
                  </div>
                </section>

                {bucket.divisions.map((division) => (
                  <section key={division.id} className="overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700">
                    <h3 className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-sm font-bold text-gray-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100">
                      {division.name}
                    </h3>
                    {division.classes.length === 0 ? (
                      <p className="px-3 py-3 text-xs text-gray-400">{t.noClasses}</p>
                    ) : (
                      <ul className="divide-y divide-gray-100 dark:divide-slate-800">
                        {division.classes.map((cl) => {
                          const info = line(bucket.session, cl.classId, division.id);
                          return (
                            <li key={cl.classId} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                              <span className="shrink-0 text-sm font-semibold text-gray-800 dark:text-slate-200 sm:w-44">{cl.name}</span>
                              <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                                {info.shown.length ? (
                                  info.shown.map(({ col, cell }) => feeItem(col, cell, true))
                                ) : (
                                  <span className="text-sm text-gray-400">{t.noFees}</span>
                                )}
                              </div>
                              {totals(info.monthly, info.once)}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                ))}
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
