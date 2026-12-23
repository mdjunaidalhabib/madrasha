import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CheckCircle2, ChevronRight, ShieldCheck } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import { localIsoDate } from "./teacherPortal.types";
import type { Duty } from "./teacherDutyQp.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { DutyInfo } from "./TeacherDutyQpUi";
import { useConfirmDuty, useDutyDateLabel } from "./teacherDutyQpHooks";

type Scope = "upcoming" | "past";

export default function TeacherDutiesPage() {
  const t = useText(teacherDutyQpText).duty;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const [scope, setScope] = useState<Scope>("upcoming");
  const { data, loading, error, reload, setData } = useTeacherQuery<Duty[]>("/teacher-portal/duties", { scope }, true);
  const dateLabel = useDutyDateLabel();
  const today = localIsoDate();
  const confirmDuty = useConfirmDuty((row) => setData((list) => (list || []).map((d) => (d.id === row.id ? row : d))));

  const groups = useMemo(() => {
    const byDate = new Map<string, Duty[]>();
    for (const duty of data || []) {
      const key = String(duty.date || "").slice(0, 10);
      byDate.set(key, [...(byDate.get(key) || []), duty]);
    }
    return [...byDate.entries()];
  }, [data]);

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {(["upcoming", "past"] as const).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={scope === key}
            onClick={() => setScope(key)}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition ${
              scope === key
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {key === "upcoming" ? t.tabUpcoming : t.tabPast}
          </button>
        ))}
      </div>
      {error && <LoadError onRetry={() => void reload()} />}
      {loading ? (
        <LoadingBlock />
      ) : !error && groups.length === 0 ? (
        <EmptyState title={t.empty} hint={scope === "upcoming" ? t.emptyUpcoming : t.emptyPast} />
      ) : (
        groups.map(([date, duties]) => {
          const isToday = date === today;
          return (
            <section key={date} className="space-y-3">
              <h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
                <CalendarDays size={18} className="text-emerald-600" />
                {dateLabel(date)}
                {isToday && (
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {t.today}
                  </span>
                )}
              </h2>
              {duties.map((duty) => (
                <article
                  key={duty.id}
                  className={`rounded-2xl border bg-white p-4 shadow-sm ${
                    isToday ? "border-emerald-300 ring-2 ring-emerald-100" : "border-slate-200"
                  }`}
                >
                  {isToday && (
                    <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <ShieldCheck size={14} />
                      {t.todayDuty}
                    </p>
                  )}
                  <DutyInfo duty={duty} />
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                    {duty.status === "ASSIGNED" && scope === "upcoming" && (
                      <button
                        type="button"
                        onClick={() => confirmDuty(duty)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 size={16} />
                        {t.confirm}
                      </button>
                    )}
                    <Link
                      to={`${base}/duties/${duty.id}`}
                      className="ms-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {t.details}
                      {duty.candidateCount ? ` · ${t.seatList} (${n(duty.candidateCount)})` : ""}
                      <ChevronRight size={16} className="rtl:rotate-180" />
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          );
        })
      )}
    </div>
  );
}
