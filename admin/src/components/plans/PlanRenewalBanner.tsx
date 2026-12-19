import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, X } from "lucide-react";
import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { usePlanStore } from "../../store/planStore";
import { useAuthStore } from "../../store/authStore";
import { isPlanSuspended } from "../../services/planApi";
import { hasPermission } from "../../utils/permissions";
import { planText } from "../../features/admin/settings/settingsPages.text";
import { OverLimitNotice, PlanExpiryNotice } from "./PlanNotices";
import { suspendedText } from "./suspended.text";

/* "Hide for now" lasts for this tab session and only for the current
   days-left value: tomorrow (one day closer) the warning comes back. */
const DISMISS_KEY = "ems.planExpiryBanner.dismissed";
const readDismissed = () => {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
};

export default function PlanRenewalBanner({
  showOverLimit = true,
  ownerOnly = false,
  dismissible = false,
}: {
  showOverLimit?: boolean;
  /** Billing is the account owner's business - staff never see prices. */
  ownerOnly?: boolean;
  dismissible?: boolean;
}) {
  const plan = usePlanStore((s) => s.plan);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const t = useText(planText);
  const st = useText(suspendedText);
  const lang = useLang();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!plan || isPlanSuspended(plan)) return null;
  if (ownerOnly && !hasPermission(user, permissions, "settings.manage")) return null;
  const daysKey = String(plan.days_remaining);
  const nearExpiry =
    plan.days_remaining !== null &&
    plan.days_remaining >= 0 &&
    plan.days_remaining <= 30 &&
    !(dismissible && dismissed === daysKey);
  if (!nearExpiry && (!showOverLimit || !plan.over_limit)) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, daysKey);
    } catch {
      /* storage blocked: hide for this render only */
    }
    setDismissed(daysKey);
  };

  return (
    <div className="mb-5 space-y-3">
      {nearExpiry && (
        <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <p className="flex items-center gap-2">
            <CalendarClock size={18} className="shrink-0" aria-hidden="true" />
            {t.renewalBanner(
              formatNumber(plan.days_remaining!, lang),
              plan.next_renewal_price == null
                ? t.negotiated
                : `৳${formatNumber(plan.next_renewal_price, lang)}`,
            )}
          </p>
          <span className="flex items-center gap-3">
            <Link to="/settings/plan" className="font-semibold underline">
              {t.renewalContact}
            </Link>
            {dismissible && (
              <button
                type="button"
                onClick={dismiss}
                title={st.dismiss}
                aria-label={st.dismiss}
                className="rounded-md p-1 text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </span>
        </aside>
      )}
      {nearExpiry && <PlanExpiryNotice plan={plan} />}
      {showOverLimit && <OverLimitNotice plan={plan} compact />}
    </div>
  );
}
