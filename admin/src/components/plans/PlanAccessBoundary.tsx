import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";
import { LanguageSwitcher, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useRegisterRefresher } from "@madrasha/shared-ui/src/navigation/refreshStore";
import { getMyPlan, isPlanSuspended } from "../../services/planApi";
import { useAuthStore } from "../../store/authStore";
import { usePlanStore } from "../../store/planStore";
import { planText } from "../../features/admin/settings/settingsPages.text";
import { logoutSession } from "../../services/profileApi";
import PlanBadge from "../topbar/PlanBadge";
import { prefetchAdminRoute } from "../../app/routePrefetch";
import type { MyPlan } from "../../services/planApi";
import PlanUnavailableScreen from "./PlanUnavailableScreen";

/* Last good plan per tenant+user, so a reload while offline opens the app
   (PWA offline shell) instead of a dead "could not load" screen. The server
   still enforces the plan on every API call; this is display state only. */
const cacheKey = (slug: string | null | undefined, userId: unknown) =>
  slug && userId != null ? `ems.plan.${slug}.${userId}` : null;
function readCachedPlan(key: string | null): MyPlan | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as MyPlan) : null;
  } catch {
    return null;
  }
}
function writeCachedPlan(key: string | null, plan: MyPlan) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(plan));
  } catch {
    /* storage full / blocked: the cache is optional */
  }
}
const isNetworkError = (error: unknown) =>
  (typeof navigator !== "undefined" && navigator.onLine === false) ||
  !(error as { response?: unknown } | null)?.response;

const PlanSettingsPage = lazy(() => import("../../features/admin/settings/PlanSettingsPage"));

/** AuthGuard remains outside this boundary. The existing plan route has no extra
 * module/role permission, so this does not grant access to any other route. */
export default function PlanAccessBoundary({ children }: { children: ReactNode }) {
  const plan = usePlanStore((s) => s.plan);
  const block = usePlanStore((s) => s.block);
  const slug = useAuthStore((s) => s.madrasaSlug);
  const userId = useAuthStore((s) => s.user?.id);
  const lang = useLang();
  const t = useText(planText);
  const location = useLocation();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const [networkError, setNetworkError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const sequence = useRef(0);
  const blocked = block !== null;

  // Download code during the plan round trip without mounting a protected
  // page or starting its data effects before access has been checked.
  useEffect(() => {
    if (!blocked && !plan) prefetchAdminRoute(location.pathname);
  }, [blocked, plan, location.pathname]);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const request = ++sequence.current;
      setRefreshing(true);
      try {
        const result = await getMyPlan({ force: true, signal });
        const current = useAuthStore.getState();
        // A response from a previous login must never populate another tenant's shell.
        if (
          request === sequence.current &&
          !signal?.aborted &&
          current.madrasaSlug === slug &&
          current.user?.id === userId &&
          current.token
        ) {
          usePlanStore.getState().setPlan(result);
          writeCachedPlan(cacheKey(slug, userId), result);
          setFailed(false);
          setNetworkError(false);
        }
      } catch (error) {
        if (request === sequence.current && !signal?.aborted) {
          const offline = isNetworkError(error);
          const cached = offline ? readCachedPlan(cacheKey(slug, userId)) : null;
          if (cached && !usePlanStore.getState().plan) usePlanStore.getState().setPlan(cached);
          setNetworkError(offline);
          setFailed(true);
        }
      } finally {
        if (request === sequence.current && !signal?.aborted) setRefreshing(false);
      }
    },
    [slug, userId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(controller.signal);
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh(controller.signal);
    };
    const onOnline = () => void refresh(controller.signal);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [refresh, lang]);
  useEffect(() => {
    if (blocked) void refresh();
  }, [blocked, refresh]);
  useRegisterRefresher(() => refresh());

  const suspended = !!block || (plan !== null && isPlanSuspended(plan));
  useEffect(() => {
    if (suspended && location.pathname !== "/settings/plan")
      navigate("/settings/plan", { replace: true });
  }, [suspended, location.pathname, navigate]);

  const logout = async () => {
    await logoutSession().catch(() => undefined);
    useAuthStore.getState().logout();
  };

  if (!plan && !block && !failed) return <PageLoader />;
  if (!plan && !block && failed) {
    return (
      <PlanUnavailableScreen
        networkError={networkError}
        refreshing={refreshing}
        onRetry={() => void refresh()}
        onLogout={() => void logout()}
      />
    );
  }
  if (suspended) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-end gap-3">
          <PlanBadge />
          <LanguageSwitcher />
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void refresh()}
            className="rounded-lg border px-3 py-2 text-sm dark:border-slate-600 disabled:opacity-50"
          >
            {refreshing ? t.loading : t.refresh}
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg border px-3 py-2 text-sm dark:border-slate-600"
          >
            {t.logout}
          </button>
        </div>
        {/* DECISION: while suspended render only the authenticated plan view.
          The normal shell, protected pages and their API effects stay unmounted. */}
        <Suspense fallback={<PageLoader />}>
          <PlanSettingsPage suspended onRefresh={() => void refresh()} />
        </Suspense>
      </div>
    );
  }
  return children;
}
