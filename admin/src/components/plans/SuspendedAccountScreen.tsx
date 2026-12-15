import { Clock3, CreditCard, Mail, MessageCircle, Phone, RefreshCw, ShieldCheck } from "lucide-react";
import { formatDate, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import type { MyPlan } from "../../services/planApi";
import { suspendedText } from "./suspended.text";

type Suspension = NonNullable<MyPlan["suspension"]>;

/**
 * Shown inside the plan-access boundary while the institution is blocked.
 *
 * - Account owner + manual suspension: why (reason + the super admin's note),
 *   how it comes back, that the data is safe, and one-tap support contact.
 *   "Payment due" also offers the plan & payment page.
 * - Everyone else (teachers/staff), for any block: a calm neutral notice that
 *   refers them to the institution's own authority - no reason, no billing.
 */
export default function SuspendedAccountScreen({
  suspension,
  isOwner,
  contact,
  refreshing,
  onRefresh,
  onViewPlan,
}: {
  suspension: Suspension | null;
  isOwner: boolean;
  contact?: MyPlan["renewal_contact"];
  refreshing: boolean;
  onRefresh: () => void;
  onViewPlan?: () => void;
}) {
  const t = useText(suspendedText);
  const lang = useLang();
  const showDetails = isOwner && !!suspension;
  const reason = suspension?.reason && t.reasons[suspension.reason] ? suspension.reason : "OTHER";
  const waDigits = contact?.phone_intl?.replace(/\D/g, "") ?? "";

  return (
    <main className="mx-auto w-full max-w-xl">
      <section
        role="alert"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8"
      >
        <div className="flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
            <Clock3 size={28} aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
            {showDetails ? t.ownerHeading : t.staffHeading}
          </h1>
          {showDetails && suspension?.since && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.since(formatDate(suspension.since, lang, { day: "numeric", month: "long", year: "numeric" }))}
            </p>
          )}
          {!showDetails && (
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.staffText}</p>
          )}
        </div>

        {showDetails && (
          <div className="mt-6 space-y-3 text-sm">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t.reasonLabel}</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{t.reasons[reason]}</p>
              {suspension?.note && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t.supportNote}</p>
                  <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">{suspension.note}</p>
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t.howToResume}</p>
              <p className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-200">{t.nextSteps[reason]}</p>
            </div>
          </div>
        )}

        <p className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm leading-relaxed text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
          <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t.dataSafe}</span>
        </p>

        {showDetails && contact && (
          <div className="mt-6">
            <p className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400">{t.contactSupport}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {contact.phone_intl && (
                <a href={`tel:${contact.phone_intl}`} className={contactBtn}>
                  <Phone size={16} aria-hidden="true" />
                  <span>{t.call}</span>
                </a>
              )}
              {waDigits && (
                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className={contactBtn}>
                  <MessageCircle size={16} aria-hidden="true" />
                  <span>{t.whatsapp}</span>
                </a>
              )}
              {contact.email && (
                <a href={`mailto:${contact.email}`} className={contactBtn}>
                  <Mail size={16} aria-hidden="true" />
                  <span>{t.email}</span>
                </a>
              )}
            </div>
            {contact.phone_display && (
              <p dir="ltr" className="mt-2 text-center text-sm font-medium text-slate-600 dark:text-slate-300">
                {contact.phone_display}
              </p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-slate-100 pt-5 dark:border-slate-800">
          {showDetails && reason === "PAYMENT_DUE" && onViewPlan && (
            <button
              type="button"
              onClick={onViewPlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <CreditCard size={16} aria-hidden="true" />
              {t.viewPlan}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            {refreshing ? t.checking : t.checkAgain}
          </button>
        </div>
      </section>
    </main>
  );
}

const contactBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";
