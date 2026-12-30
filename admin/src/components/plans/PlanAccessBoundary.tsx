import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
import SuspendedAccountScreen from "./SuspendedAccountScreen";
import { suspendedText } from "./suspended.text";
import { hasPermission } from "../../utils/permissions";
import AdminShellSkeleton from "../common/AdminShellSkeleton";
import { probeConnection } from "@madrasha/shared-ui/src/pwa/NetworkStatus";

/* Last good plan per tenant+user, so a reload opens the app at once (the plan
   is re-checked in the background) and still opens while offline. The server
   enforces the plan on every API call; this is display state only. */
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
const DAY_MS = 24 * 60 * 60 * 1000;
/** Whether a cached plan may open the shell before the server has answered.
 * days_remaining is as old as the cache, so the end date (last valid day) is
 * checked against today; anything suspended or lapsed waits for the server. */
function canOpenWithCachedPlan(plan: MyPlan) {
  if (plan.suspension || isPlanSuspended(plan)) return false;
  return !plan.end_date || Date.now() < new Date(plan.end_date).getTime() + DAY_MS;
}
/** "Offline" only when the device really has no connection. A timeout, a
 * slow server or an unreachable API is not the user's internet: calling it
 * "no internet" while the net worked was the confusing part. */
async function isNetworkError(error: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if ((error as { code?: string } | null)?.code !== "ERR_NETWORK") return false;
  return !(await probeConnection());
}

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
  const [planOpen, setPlanOpen] = useState(false);
  const st = useText(suspendedText);
  // The account owner (MUHTAMIM / settings manager) sees the reason, billing
  // and support contact; other staff get a neutral notice only.
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const isOwner = hasPermission(user, permissions, "settings.manage");
  const sequence = useRef(0);
  const blocked = block !== null;

  // Open with the last good plan right away; the refresh below replaces it,
  // and a 423 from any API call shows the suspended screen meanwhile.
  // Layout effect: the skeleton is never painted when a cached plan exists.
  useLayoutEffect(() => {
    const state = usePlanStore.getState();
    if (state.plan || state.block) return;
    const cached = readCachedPlan(cacheKey(slug, userId));
    if (cached && canOpenWithCachedPlan(cached)) state.setPlan(cached);
  }, [slug, userId]);

  // No usable cached plan (first login on this device, lapsed plan): download
  // the page's code during the plan round trip without mounting it.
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
          const offline = await isNetworkError(error);
          if (request !== sequence.current || signal?.aborted) return;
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
  // With nothing to show yet, a 30s wait on the error screen is too long for
  // a blip: retry quickly a few times first (3s, 8s, 15s).
  const quickRetries = useRef(0);
  useEffect(() => {
    if (plan) quickRetries.current = 0;
    if (plan || block || !failed || refreshing || quickRetries.current >= 3) return;
    const delay = [3_000, 8_000, 15_000][quickRetries.current];
    const timer = window.setTimeout(() => {
      quickRetries.current += 1;
      void refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [plan, block, failed, refreshing, refresh]);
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

  // Same layout as the panel itself, so plan check -> shell is seamless
  // (a full white spinner here was the "white screen" between skeletons).
  if (!plan && !block && !failed) return <AdminShellSkeleton />;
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
    // Manual suspension (super admin): from the plan, or - for the moment
    // before the refreshed plan arrives - from the 423 that set the block.
    const manual =
      plan?.suspension ??
      (block?.code === "TENANT_SUSPENDED" ? { reason: "OTHER", note: null, since: null } : null);
    // The plan & payment page is the owner's - and for a manual suspension
    // only when the reason is an unpaid bill and they chose to open it.
    const showPlanPage = isOwner && (!manual || (manual.reason === "PAYMENT_DUE" && planOpen));
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-end gap-3">
          {isOwner && <PlanBadge />}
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
        {/* DECISION: while suspended render only the authenticated plan view
          (owner) or the suspended notice. The normal shell, protected pages
          and their API effects stay unmounted. */}
        {showPlanPage ? (
          <>
            {manual && (
              <div className="mx-auto mb-4 max-w-5xl">
                <button
                  type="button"
                  onClick={() => setPlanOpen(false)}
                  className="text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
                >
                  ← {st.backToNotice}
                </button>
              </div>
            )}
            <Suspense fallback={<PageLoader />}>
              <PlanSettingsPage suspended onRefresh={() => void refresh()} />
            </Suspense>
          </>
        ) : (
          <SuspendedAccountScreen
            suspension={manual}
            isOwner={isOwner}
            contact={plan?.renewal_contact}
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            onViewPlan={() => setPlanOpen(true)}
          />
        )}
      </div>
    );
  }
  return children;
}
