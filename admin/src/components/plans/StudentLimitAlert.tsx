import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle, Ban, ShieldCheck, Users, X } from "lucide-react";
import { formatDate, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { usePlanStore } from "../../store/planStore";
import { useAuthStore } from "../../store/authStore";
import { getMyPlan, isPlanSuspended, type StudentCapacity } from "../../services/planApi";
import { hasPermission } from "../../utils/permissions";
import { studentLimitText } from "./studentLimit.text";

/* Where the student-limit alert shows: the dashboard and every page that
   adds students (admission entry, pending/rejected review, student list). */
const WATCHED = [/^\/dashboard$/, /^\/students$/, /^\/students\/new$/, /^\/students\/admissions\//, /^\/settings\/plan$/];
/* Pages where the count changes - re-read it on arrival so the alert is current. */
const REFRESH_ON = [/^\/students\/new$/, /^\/students\/admissions\//];

/* Warnings can be hidden for the tab session, per level: reaching the next
   level (10% -> 5% -> full) shows it again. FULL/OVER cannot be hidden. */
const DISMISS_KEY = "ems.studentLimitAlert.dismissed";
const readDismissed = () => {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
};

type Tone = "amber" | "orange" | "rose" | "sky";
const TONES: Record<Tone, { box: string; bar: string; icon: string; button: string }> = {
  amber: {
    box: "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100",
    bar: "bg-amber-500",
    icon: "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300",
    button: "bg-amber-600 hover:bg-amber-700",
  },
  orange: {
    box: "border-orange-300 bg-orange-50 text-orange-950 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-100",
    bar: "bg-orange-500",
    icon: "bg-orange-100 text-orange-700 dark:bg-orange-900/60 dark:text-orange-300",
    button: "bg-orange-600 hover:bg-orange-700",
  },
  rose: {
    box: "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100",
    bar: "bg-rose-500",
    icon: "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300",
    button: "bg-rose-600 hover:bg-rose-700",
  },
  sky: {
    box: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100",
    bar: "bg-sky-500",
    icon: "bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300",
    button: "bg-sky-600 hover:bg-sky-700",
  },
};

/** Re-reads the plan (student count) and updates the shared store. */
export async function refreshPlanUsage() {
  try {
    usePlanStore.getState().setPlan(await getMyPlan({ force: true }));
  } catch {
    /* keep the last known plan */
  }
}

export default function StudentLimitAlert() {
  const { pathname } = useLocation();
  const plan = usePlanStore((s) => s.plan);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const t = useText(studentLimitText);
  const lang = useLang();
  const [dismissed, setDismissed] = useState(readDismissed);

  const watched = WATCHED.some((re) => re.test(pathname));
  useEffect(() => {
    if (REFRESH_ON.some((re) => re.test(pathname))) void refreshPlanUsage();
  }, [pathname]);

  const cap: StudentCapacity | undefined = plan?.student_capacity;
  if (!watched || !plan || isPlanSuspended(plan) || !cap || cap.limit === null) return null;

  const blocked = cap.level === "FULL" || cap.level === "OVER";
  const exempt = !cap.enforced && !!cap.exempt_until;
  if (cap.level === "OK") return null;
  if (!blocked && !exempt && dismissed === cap.level) return null;

  const isOwner = hasPermission(user, permissions, "settings.manage");
  const n = (v: number) => formatNumber(v, lang);
  const percent = n(Math.min(cap.percent ?? 0, 999));
  const left = n(cap.remaining ?? 0);

  let tone: Tone;
  let Icon = AlertTriangle;
  let title: string;
  let body: string;
  if (exempt) {
    tone = "sky";
    Icon = ShieldCheck;
    title = t.exemptTitle;
    body = t.exemptBody(formatDate(cap.exempt_until!, lang, { day: "numeric", month: "long", year: "numeric" }));
  } else if (blocked) {
    tone = "rose";
    Icon = Ban;
    title = t.fullTitle;
    body = cap.level === "OVER" ? t.overBody(n(cap.used - cap.limit)) : t.fullBody;
  } else if (cap.level === "WARN_5") {
    tone = "orange";
    title = t.warn5Title;
    body = t.warn5Body(percent, left);
  } else {
    tone = "amber";
    title = t.warn10Title;
    body = t.warn10Body(percent, left);
  }
  const c = TONES[tone];
  const fill = Math.min(100, cap.percent ?? 0);

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, cap.level);
    } catch {
      /* storage blocked: hide for this render only */
    }
    setDismissed(cap.level);
  };

  return (
    <aside role={blocked ? "alert" : "status"} className={`mb-5 rounded-xl border p-4 text-sm ${c.box}`}>
      <div className="flex items-start gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${c.icon}`}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <h3 className="text-base font-semibold">{title}</h3>
            <span className="flex items-center gap-1.5 font-medium tabular-nums opacity-90">
              <Users size={15} aria-hidden="true" />
              {t.usage(n(cap.used), n(cap.limit))}
            </span>
          </div>

          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={cap.limit}
            aria-valuenow={cap.used}
          >
            <div className={`h-full rounded-full ${c.bar}`} style={{ width: `${fill}%` }} />
          </div>

          <p className="mt-2 leading-7">{body}</p>
          {blocked && <p className="leading-7 opacity-80">{t.websiteNote}</p>}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            {isOwner ? (
              pathname !== "/settings/plan" && (
                <Link
                  to="/settings/plan"
                  className={`inline-flex h-9 items-center rounded-lg px-4 font-semibold text-white transition ${c.button}`}
                >
                  {t.upgrade}
                </Link>
              )
            ) : (
              <span className="font-medium">{t.staffAction}</span>
            )}
            {!blocked && !exempt && <span className="opacity-80">{t.seatsLeft(left)}</span>}
          </div>
        </div>
        {!blocked && !exempt && (
          <button
            type="button"
            onClick={dismiss}
            title={t.dismiss}
            aria-label={t.dismiss}
            className="rounded-md p-1 opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  );
}
