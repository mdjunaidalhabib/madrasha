import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, CheckCircle2, Printer } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import { localIsoDate, timeRange } from "./teacherPortal.types";
import { escapeHtml, type DutyDetail } from "./teacherDutyQp.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { DutyInfo } from "./TeacherDutyQpUi";
import { roomLabel, useConfirmDuty, useDutyDateLabel } from "./teacherDutyQpHooks";

export default function TeacherDutyDetailPage() {
  const { id } = useParams();
  const tp = useText(teacherPortalText);
  const t = useText(teacherDutyQpText).duty;
  const lang = useLang();
  const n = (v: number | string | null | undefined) => localizeDigits(v ?? "", lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const dateLabel = useDutyDateLabel();
  const { data, loading, error, reload, setData } = useTeacherQuery<DutyDetail>(
    id ? `/teacher-portal/duties/${encodeURIComponent(id)}` : null,
    undefined,
    true,
  );
  const confirmDuty = useConfirmDuty((row) => setData((prev) => (prev ? { ...prev, ...row, seats: prev.seats } : prev)));
  const seats = data?.seats || [];
  const isToday = data?.date?.slice(0, 10) === localIsoDate();

  // Print through a clean window: the portal shell has no print layout.
  const printSeats = () => {
    if (!data) return;
    const win = window.open("", "_blank");
    if (!win) return;
    const room = roomLabel(data);
    const rows = seats
      .map(
        (s, i) =>
          `<tr><td>${escapeHtml(n(i + 1))}</td><td>${escapeHtml(n(s.seatNo))}</td><td>${escapeHtml(n(s.roll))}</td><td>${escapeHtml(
            n(s.registrationNo),
          )}</td><td>${escapeHtml(s.nameBn)}</td><td>${escapeHtml(s.className || "")}</td></tr>`,
      )
      .join("");
    win.document.write(`<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${escapeHtml(t.seatList)}</title>
<style>body{font-family:Kalpurush,"Noto Sans Bengali",sans-serif;margin:16mm;color:#111;font-size:15px}
h1{font-size:22px;margin:0 0 4px}p{margin:2px 0}table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border:1px solid #444;padding:6px 8px;text-align:left}th{background:#eee}@page{size:A4;margin:0}</style></head><body>
<h1>${escapeHtml(data.examName)} — ${escapeHtml(t.seatList)}</h1>
<p>${escapeHtml(dateLabel(data.date))} · ${escapeHtml(n(timeRange(data.startTime, data.endTime)))}</p>
<p>${escapeHtml(data.subject || "")}${data.className ? ` · ${escapeHtml(data.className)}` : ""}${
      room ? ` · ${escapeHtml(t.room)}: ${escapeHtml(n(room))}` : ""
    }</p>
<table><thead><tr><th>#</th><th>${escapeHtml(t.seatNo)}</th><th>${escapeHtml(tp.roll)}</th><th>${escapeHtml(tp.regShort)}</th><th>${escapeHtml(
      t.name,
    )}</th><th>${escapeHtml(tp.class)}</th></tr></thead><tbody>${rows}</tbody></table>
<script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.detailTitle}
        actions={
          <Link
            to={`${base}/duties`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft size={16} className="rtl:rotate-180" />
            {t.back}
          </Link>
        }
      />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading ? (
        <LoadingBlock />
      ) : !data ? null : (
        <>
          <article
            className={`rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${
              isToday ? "border-emerald-300 ring-2 ring-emerald-100" : "border-slate-200"
            }`}
          >
            <p className="mb-3 flex flex-wrap items-center gap-2 font-semibold text-slate-800">
              <CalendarDays size={17} className="text-emerald-600" />
              {dateLabel(data.date)}
              {isToday && (
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">{t.today}</span>
              )}
            </p>
            <DutyInfo duty={data} full />
            {data.status === "ASSIGNED" && data.date?.slice(0, 10) >= localIsoDate() && (
              <button
                type="button"
                onClick={() => confirmDuty(data)}
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 sm:w-auto"
              >
                <CheckCircle2 size={16} />
                {t.confirm}
              </button>
            )}
          </article>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="font-semibold text-slate-800">
                {t.seatList}
                {seats.length > 0 && <span className="ms-1 text-sm text-slate-500">({n(seats.length)})</span>}
              </h2>
              {seats.length > 0 && (
                <button
                  type="button"
                  onClick={printSeats}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer size={15} />
                  {t.printSeats}
                </button>
              )}
            </div>
            {seats.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t.noSeats} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-start font-semibold">{t.seatNo}</th>
                      <th className="px-3 py-2 text-start font-semibold">{tp.roll}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t.name}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {seats.map((s, i) => (
                      <tr key={`${s.seatNo}-${s.roll}-${i}`}>
                        <td className="px-3 py-2 font-semibold text-slate-800">{n(s.seatNo)}</td>
                        <td className="px-3 py-2 text-slate-700">{n(s.roll)}</td>
                        <td className="px-3 py-2 text-slate-900">
                          {s.nameBn}
                          {(s.className || s.registrationNo) && (
                            <span className="block text-xs text-slate-500">
                              {[s.className, s.registrationNo ? `${tp.regShort} ${n(s.registrationNo)}` : ""]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
