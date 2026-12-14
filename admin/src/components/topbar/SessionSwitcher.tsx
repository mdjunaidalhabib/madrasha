import { useEffect } from "react";
import { CalendarRange, ChevronDown } from "lucide-react";
import { useText, useLang, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import { useAuthStore, useIsWebsiteOnly } from "../../store/authStore";
import { useSessionScopeStore, sessionDisplayName } from "../../store/sessionScopeStore";
import { dashboardText } from "../../features/dashboard/dashboard.text";

/**
 * Topbar session switcher - always visible, so the admin always knows (and
 * can change) which academic session they're looking at. The dashboard
 * reads the same selection (see sessionScopeStore) and just displays it.
 *
 * Order: running session first, then the others, "সকল সেশন" always last.
 */
export default function SessionSwitcher({ compact = false }: { compact?: boolean }) {
  const t = useText(dashboardText);
  const lang = useLang();
  const token = useAuthStore((s) => s.token);
  const madrasaSlug = useAuthStore((s) => s.madrasaSlug);
  const websiteOnly = useIsWebsiteOnly();
  const { selection, sessions, loaded, setSelection, loadSessions } = useSessionScopeStore();

  // Website-only institutions have no academic sessions (the API is 403 for them).
  useEffect(() => {
    if (token && !websiteOnly) void loadSessions();
  }, [token, madrasaSlug, websiteOnly, loadSessions]);

  if (websiteOnly || !loaded || sessions.length === 0) return null;

  const activeSessions = sessions.filter((s) => s.isActive);
  const singleActive = activeSessions.length === 1 ? activeSessions[0] : null;
  const label = (name: string) => localizeDigits(name, lang);
  // একাধিক সক্রিয় সেশন (যেমন বিভাগভেদে ২০২৬ ও ২০২৬-২৭) থাকলে জেনেরিক
  // "সক্রিয় সেশন" না লিখে আসল নামগুলোই দেখাই।
  const activeOptionLabel = activeSessions.length
    ? `${activeSessions.map((s) => label(sessionDisplayName(s))).join(" · ")} (${t.activeBadge})`
    : t.activeSessions;
  const others = sessions.filter((s) => s.id !== singleActive?.id);
  const value = singleActive && selection === String(singleActive.id) ? "active" : selection;
  const showsRunning =
    selection === "active" || activeSessions.some((s) => String(s.id) === selection);

  return (
    <label
      className={`relative flex min-w-0 items-center ${compact ? "" : "shrink-0"}`}
      title={t.sessionLabel}
    >
      <span className="sr-only">{t.sessionLabel}</span>
      <span className="pointer-events-none absolute start-2.5 top-1/2 flex -translate-y-1/2 items-center">
        {showsRunning ? (
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
        ) : (
          <CalendarRange size={14} aria-hidden="true" className="text-amber-600 dark:text-amber-400" />
        )}
      </span>
      <select
        value={value}
        // Re-check the list when opened - sessions may have been added/changed
        // on the সেশন page since this loaded.
        onFocus={() => void loadSessions(true)}
        onChange={(event) => setSelection(event.target.value)}
        className={`max-w-full appearance-none truncate border bg-white font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-teal-500/40 dark:bg-slate-900 ${
          showsRunning
            ? "border-teal-200 text-teal-800 hover:border-teal-400 dark:border-teal-800 dark:text-teal-200"
            : "border-amber-300 bg-amber-50 text-amber-800 hover:border-amber-400 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        } ${compact ? "h-8 rounded-full ps-6 pe-6 text-xs" : "h-10 rounded-xl ps-7 pe-8 text-sm"}`}
      >
        <option value="active">{activeOptionLabel}</option>
        {others.map((session) => (
          <option key={session.id} value={String(session.id)}>
            {label(sessionDisplayName(session))}
            {session.isActive ? ` (${t.activeBadge})` : ""}
          </option>
        ))}
        <option value="all">{t.allSessions}</option>
      </select>
      <ChevronDown
        size={compact ? 12 : 14}
        aria-hidden="true"
        className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-slate-400"
      />
    </label>
  );
}
