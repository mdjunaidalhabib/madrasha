import type { KeyboardEvent, MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { SkeletonList, SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { superAdminText } from "./superAdmin.text";
import { suspendText } from "./suspend.text";
import InstitutionTypeBadge from "./InstitutionTypeBadge";
import ServicePackageBadge from "./ServicePackageBadge";
import { madrasasText } from "../../features/super-admin/madrasa-management/madrasas.text";
import type { Madrasa } from "../../features/super-admin/madrasa-management/madrasa.types";

/**
 * Read-only institution directory: who each institution is and how many
 * people it has. A click (or Enter) opens its detail page, where every
 * action lives. The checkbox only feeds the bulk-trash bar.
 */
export default function MadrasasTable({
  loading,
  items,
  totalItems,
  serialOffset,
  selectedIds,
  onToggleOne,
  onToggleAll,
}: {
  loading: boolean;
  items: Madrasa[];
  totalItems: number;
  serialOffset: number;
  selectedIds: Set<number>;
  onToggleOne: (id: number) => void;
  onToggleAll: () => void;
}) {
  const navigate = useNavigate();
  const t = useText(superAdminText);
  const tm = useText(madrasasText);
  const c = useText(commonText);
  const sx = useText(suspendText);
  const lang = useLang();
  const allSelected = items.length > 0 && items.every((m) => selectedIds.has(m.id));
  const n = (v: number | undefined) => formatNumber(v ?? 0, lang);

  const open = (m: Madrasa) => navigate(`/madrasas/${m.id}`);
  const onRowKey = (e: KeyboardEvent, m: Madrasa) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open(m);
    }
  };
  // The checkbox sits inside the clickable row: keep its click from opening the page.
  const stop = (e: MouseEvent) => e.stopPropagation();

  const checkbox = (m: Madrasa) => (
    <input
      type="checkbox"
      className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
      checked={selectedIds.has(m.id)}
      onChange={() => onToggleOne(m.id)}
      onClick={stop}
      aria-label={t.selectRow(m.name)}
    />
  );

  const serial = (index: number) => (
    <span title={t.serial} className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-teal-100 bg-teal-50 px-2 py-1 text-sm font-semibold tabular-nums text-teal-700 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-300">
      {formatNumber(totalItems - serialOffset - index, lang)}
    </span>
  );

  const status = (m: Madrasa) =>
    m.is_active ? (
      <span className="inline-block rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700 dark:bg-green-950/40 dark:text-green-400">{c.active}</span>
    ) : (
      <span
        title={m.suspension?.reason ? `${sx.reasons[m.suspension.reason] ?? m.suspension.reason}${m.suspension.note ? ` — ${m.suspension.note}` : ""}` : undefined}
        className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
      >
        {c.inactive}
        {m.suspension?.reason && <span className="font-normal"> · {sx.reasons[m.suspension.reason] ?? m.suspension.reason}</span>}
      </span>
    );

  const people = [
    { key: "students", label: tm.colStudents },
    { key: "expelled", label: tm.expelledLabel },
    { key: "teachers", label: tm.colTeachers },
    { key: "staff", label: tm.colStaff },
    { key: "users", label: tm.colUsers },
  ] as const;

  const rowCls = (m: Madrasa) =>
    `cursor-pointer transition hover:bg-teal-50/60 focus-visible:bg-teal-50 focus-visible:outline-none dark:hover:bg-slate-800/70 dark:focus-visible:bg-slate-800 ${
      selectedIds.has(m.id) ? "bg-indigo-50/50 dark:bg-indigo-950/20" : ""
    }`;

  return (
    <div className="institutions-table overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-busy={loading}>
      {/* Phones / tablets: tappable cards */}
      <div className="lg:hidden">
        {loading ? (
          <SkeletonList items={4} className="p-4" />
        ) : !items.length ? (
          <div className="p-4 text-gray-500 dark:text-slate-400">{t.noInstitutions}</div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((m, index) => (
              <li
                key={m.id}
                role="link"
                tabIndex={0}
                aria-label={`${m.name} — ${tm.openDetails}`}
                onClick={() => open(m)}
                onKeyDown={(e) => onRowKey(e, m)}
                className={`flex items-start gap-3 p-4 ${rowCls(m)}`}
              >
                <span className="pt-1.5">{checkbox(m)}</span>
                {serial(index)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="break-words font-semibold leading-6 text-slate-900 dark:text-slate-100">{m.name}</p>
                    {status(m)}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <ServicePackageBadge value={m.service_package} />
                    <InstitutionTypeBadge type={m.institution_type} />
                    <span dir="ltr" className="text-xs text-slate-500 dark:text-slate-400">/{m.slug}</span>
                  </div>
                  <dl className="mt-3 grid grid-cols-5 gap-1.5 text-center">
                    {people.map(({ key, label }) => (
                      <div key={key} className="rounded-lg bg-slate-50 px-1 py-1.5 dark:bg-slate-800/60">
                        <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
                        <dd className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">{n(m.counts?.[key])}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <ChevronRight size={18} className="mt-1.5 shrink-0 text-slate-400" aria-hidden="true" />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Laptop / desktop: table */}
      <div className="hidden overflow-x-auto lg:block">
        {loading ? (
          <SkeletonTable rows={6} columns={9} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="w-10 p-3 text-center">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                    checked={allSelected}
                    onChange={onToggleAll}
                    aria-label={t.selectAll}
                  />
                </th>
                <th className="p-3 text-start">{t.colName}</th>
                <th className="p-3 text-start">{t.colType}</th>
                <th className="p-3 text-start">{t.colPlan}</th>
                {people.map(({ key, label }) => (
                  <th key={key} className="p-3 text-center">{label}</th>
                ))}
                <th className="p-3 text-center">{t.colStatus}</th>
                <th className="w-8 p-3"><span className="sr-only">{tm.openDetails}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((m, index) => (
                <tr
                  key={m.id}
                  tabIndex={0}
                  aria-label={`${m.name} — ${tm.openDetails}`}
                  onClick={() => open(m)}
                  onKeyDown={(e) => onRowKey(e, m)}
                  className={rowCls(m)}
                >
                  <td className="p-3 text-center">{checkbox(m)}</td>
                  <td className="p-3">
                    <div className="flex min-w-[220px] items-center gap-3">
                      {serial(index)}
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-slate-900 dark:text-slate-100">{m.name}</p>
                        <p dir="ltr" className="truncate text-xs text-slate-500 dark:text-slate-400">/{m.slug} · #{m.id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      <ServicePackageBadge value={m.service_package} />
                      <InstitutionTypeBadge type={m.institution_type} />
                    </div>
                  </td>
                  <td className="p-3 text-slate-700 dark:text-slate-200">{m.plan_name || "—"}</td>
                  {people.map(({ key }) => (
                    <td key={key} className="p-3 text-center font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                      {n(m.counts?.[key])}
                    </td>
                  ))}
                  <td className="p-3 text-center">{status(m)}</td>
                  <td className="p-3 text-slate-400"><ChevronRight size={18} aria-hidden="true" /></td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td className="p-4 text-gray-500 dark:text-slate-400" colSpan={11}>
                    {t.noInstitutions}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
