import { Link } from "react-router-dom";
import { isPlanSuspended } from "../../services/planApi";
import { usePlanStore } from "../../store/planStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { shellText } from "./shell.text";

const TONE_CLASSES: Record<"green" | "yellow" | "red", string> = {
  // Normal state shares the session/language border; only warnings get a tint.
  green:
    "bg-white text-teal-800 border-teal-200 hover:border-teal-400 hover:bg-teal-50 dark:bg-slate-900 dark:text-teal-300 dark:border-teal-800 dark:hover:border-teal-600 dark:hover:bg-slate-800",
  yellow:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900",
  red: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900",
};

// The existing authenticated Settings, Plan route remains the access boundary.
export default function PlanBadge({ size = "sm" }: { size?: "sm" | "md" }) {
  const plan = usePlanStore((s) => s.plan);
  const t = useText(shellText);
  const lang = useLang();
  if (!plan) return null;

  const expired = isPlanSuspended(plan);
  const nearExpiry = !expired && plan.days_remaining !== null && plan.days_remaining <= 30;
  const cap = plan.student_capacity;
  // Full student limit (no exemption) stops admissions -> red, like expiry.
  const studentsBlocked = !!cap?.enforced && (cap.level === "FULL" || cap.level === "OVER");
  const studentsWarn = !!cap && cap.level !== "OK";
  const tone: "green" | "yellow" | "red" = expired || studentsBlocked
    ? "red"
    : nearExpiry || plan.over_limit || studentsWarn
      ? "yellow"
      : "green";
  const name = plan.plan_name_bn || plan.plan_name || t.noSubscription;

  const daysLabel =
    plan.days_remaining === null
      ? ""
      : plan.days_remaining < 0
        ? t.expired
        : plan.days_remaining === 0
          ? t.endsToday
          : t.daysLeft(localizeDigits(plan.days_remaining, lang));

  const statusLabel =
    plan.plan_status === "suspended"
      ? t.suspended
      : !plan.has_active_subscription
        ? t.noSubscription
        : "";

  return (
    <Link
      to={`/settings/plan`}
      title={`${t.planTitle(name)} ${statusLabel || daysLabel}${plan.over_limit ? ` · ${t.overLimit}` : ""}`.trim()}
      aria-label={`${t.planStatus}: ${name}, ${expired ? t.expired : plan.over_limit ? t.overLimit : daysLabel || t.active}`}
      className={`flex max-w-[9rem] shrink-0 items-center justify-center gap-2 border font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 sm:max-w-[12rem] ${size === "md" ? "h-10 rounded-xl px-3 text-sm" : "h-8 rounded-full px-3 text-xs"} ${TONE_CLASSES[tone]}`}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${tone === "red" ? "bg-rose-500" : tone === "yellow" ? "bg-amber-500" : "bg-emerald-500"}`}
      />
      <span className="truncate">{name}</span>
    </Link>
  );
}
