import { Link } from "react-router-dom";
import { ChevronRight, Send, Video } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { formatClockRange, useNow } from "../guardian/onlineClass/onlineClassTime";
import { teacherOnlineMsgText } from "./teacherOnlineMsg.text";
import { safeUrl, type DashboardOnlineClass } from "./teacherOnlineMsg.types";

/** Dashboard: today's online classes (with join) + "বার্তা পাঠান" quick action. */
export default function TeacherDashboardExtras({
  base,
  classes,
  messages,
}: {
  base: string;
  classes: DashboardOnlineClass[];
  messages?: { sentToday?: number; lastSentAt?: string | null } | null;
}) {
  const t = useText(teacherOnlineMsgText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const now = useNow();
  const sentToday = Number(messages?.sentToday || 0);

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {classes.length > 0 && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700">
              <Video size={22} />
            </span>
            <p className="min-w-0 flex-1 font-bold text-slate-900">{t.oc.dashToday}</p>
            <Link to={`${base}/online-classes`} className="shrink-0 text-sm font-semibold text-sky-700">
              {t.oc.dashViewAll} →
            </Link>
          </div>
          <ul className="space-y-2">
            {classes.slice(0, 4).map((c) => {
              const cancelled = c.status === "CANCELLED";
              const end = new Date(c.endsAt).getTime();
              const open = !cancelled && now >= new Date(c.startsAt).getTime() - 15 * 60_000 && now <= end;
              const url = safeUrl(c.meetingUrl);
              return (
                <li key={c.id} className="flex items-center gap-3 rounded-xl bg-white p-3">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-semibold text-slate-900 ${cancelled ? "line-through" : ""}`}>
                      {c.bookName || c.title || c.className}
                    </p>
                    <p className="truncate text-xs text-slate-600">
                      {c.className} · {formatClockRange(c.startsAt, c.endsAt, lang, t.periods)}
                    </p>
                  </div>
                  {cancelled ? (
                    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                      {t.oc.cancelled}
                    </span>
                  ) : url && now <= end ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${
                        open ? "bg-emerald-600 text-white" : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      {t.oc.join}
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Link
        to={`${base}/messages?compose=1`}
        className="flex items-center gap-4 self-start rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm transition hover:shadow-md sm:p-5"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
          <Send size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-900">{t.msg.sendShort}</p>
          <p className="text-sm text-slate-600">{sentToday > 0 ? t.msg.sentToday(n(sentToday)) : t.msg.sendShortHint}</p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:rotate-180" />
      </Link>
    </div>
  );
}
