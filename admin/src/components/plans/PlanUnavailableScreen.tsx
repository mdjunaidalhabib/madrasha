import { useEffect, useState } from "react";
import { CloudOff, LogOut, RefreshCw, WifiOff } from "lucide-react";
import { LanguageSwitcher, useText } from "@madrasha/shared-ui/src/i18n";
import { useSuppressNetworkBanner } from "@madrasha/shared-ui/src/pwa/NetworkStatus";
import { planText } from "../../features/admin/settings/settingsPages.text";
import { PlanContact } from "./PlanNotices";

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** Shown only when the plan could not be fetched AND no cached plan exists
 * (first-ever open while offline, or the server is down). */
export default function PlanUnavailableScreen({
  networkError,
  refreshing,
  onRetry,
  onLogout,
}: {
  networkError: boolean;
  refreshing: boolean;
  onRetry: () => void;
  onLogout: () => void;
}) {
  const t = useText(planText);
  const online = useOnline();
  useSuppressNetworkBanner();
  const offline = !online || networkError;
  const Icon = offline ? WifiOff : CloudOff;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-center justify-end gap-2 px-4 py-4">
        <LanguageSwitcher />
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut size={16} aria-hidden="true" />
          {t.logout}
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-24">
        <section
          role="alert"
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
              offline
                ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                : "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400"
            }`}
          >
            <Icon size={30} aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-xl font-bold">{offline ? t.offlineTitle : t.unavailableTitle}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-400">
            {offline ? t.offlineBody : t.unavailableBody}
          </p>

          <button
            type="button"
            disabled={refreshing}
            onClick={onRetry}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            {refreshing ? t.loading : t.retry}
          </button>

          {offline ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">{t.offlineAuto}</p>
          ) : (
            <div className="mt-4 flex justify-center">
              <PlanContact plan={null} />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
