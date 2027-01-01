import PlanAccessBoundary from "../components/plans/PlanAccessBoundary";
import PlanRenewalBanner from "../components/plans/PlanRenewalBanner";
import StudentLimitAlert from "../components/plans/StudentLimitAlert";
import { Outlet, useLocation } from "react-router-dom";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import Sidebar from "../components/sidebar/Sidebar";
import Topbar from "../components/topbar/Topbar";
import LockScreen from "../components/lock/LockScreen";
import RouteErrorBoundary from "@madrasha/shared-ui/src/components/ui/RouteErrorBoundary";
import PageNavBar from "@madrasha/shared-ui/src/navigation/PageNavBar";
import {
  useRefreshStore,
  useRegisterRefresher,
} from "@madrasha/shared-ui/src/navigation/refreshStore";
import { Calendar, Clock } from "lucide-react";

import { clearGetCache } from "../services/api";
import { useBrandingStore } from "../store/brandingStore";
import { refreshSidebarCounts } from "../services/sidebarApi";
import { useLiveSidebarCounts } from "../hooks/useLiveSidebarCounts";
import { getMyProfile } from "../services/profileApi";
import { useSidebarStore } from "../store/sidebarStore";
import { useAuthStore } from "../store/authStore";
import { useAdminBreadcrumbs } from "../components/sidebar/useAdminBreadcrumbs";
import { PageNavSlot } from "../components/common/PageNavSlot";
import PageTutorialButton from "../features/tutorials/PageTutorialButton";
import { useNowLabels } from "../hooks/useNowLabels";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useLanguageStore } from "@madrasha/shared-ui/src/i18n";

// Student profile tabs are URLs of one page (/students/1045/fees): they share a
// key, otherwise every tab click would remount and reload the whole profile.
const STUDENT_PROFILE_TAB = /^(\/students\/[^/]+)\/(?:academic|attendance|fees|library)\/?$/;
const pageKey = (pathname: string) => pathname.replace(STUDENT_PROFILE_TAB, "$1");

export default function DashboardLayout() {
  return (
    <PlanAccessBoundary>
      <DashboardShell />
    </PlanAccessBoundary>
  );
}

function DashboardShell() {
  useLiveSidebarCounts();
  const setAccess = useAuthStore((s) => s.setAccess);
  const updateUser = useAuthStore((s) => s.updateUser);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const location = useLocation();
  const breadcrumbs = useAdminBreadcrumbs();

  useEffect(() => {
    document.body.style.overflow = mobileSidebar ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileSidebar]);

  // Last known menu before the first paint (layout effect), so a reload never
  // flashes skeleton -> blank -> menu while /sidebar is still in flight.
  const slug = useAuthStore((s) => s.madrasaSlug);
  const userId = useAuthStore((s) => s.user?.id);
  useLayoutEffect(() => {
    useSidebarStore.getState().hydrateFromCache(slug, userId);
  }, [slug, userId]);

  const loadSidebarData = useCallback(async () => {
    await refreshSidebarCounts();
    // Request failed: keep the cached menu (if any) instead of an empty one.
    const sidebarState = useSidebarStore.getState();
    if (!sidebarState.loaded) sidebarState.setItems(sidebarState.items);
  }, []);

  // Re-syncs permissions/modules against the backend on every app load, not
  // just at login - so a sidebar module split (see the ফি ব্যবস্থাপনা split)
  // or a role's permissions being edited reaches an already-logged-in user
  // immediately instead of only after they explicitly log out and back in.
  const loadAccessData = useCallback(async () => {
    try {
      const profile = await getMyProfile();
      setAccess(profile.permissions, profile.modules);
      if (profile.service_package != null || profile.madrasa?.service_package != null) {
        useAuthStore
          .getState()
          .setServicePackage(profile.service_package ?? profile.madrasa?.service_package);
      }
      useLanguageStore.getState().setInstitution(profile.institution);
      updateUser({
        name: profile.name,
        mobile: profile.mobile,
        photo_url: profile.photo_url,
        role_key: profile.role_key,
        role_label: profile.role_label,
      });
    } catch (err) {
      logger.error("Access refresh failed:", err);
    }
  }, [setAccess, updateUser]);

  useEffect(() => {
    void loadSidebarData();
  }, [loadSidebarData]);

  useEffect(() => {
    void loadAccessData();
  }, [loadAccessData]);

  // Global Refresh button: drop the short-lived GET cache FIRST (synchronously,
  // so the remounted page can't read stale data), then re-sync the shell data.
  // Auth token / session are untouched - nothing here logs the user out.
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useRegisterRefresher(() => {
    clearGetCache();
    return Promise.all([loadSidebarData(), loadAccessData(), fetchBranding(true)]);
  });
  const refreshKey = useRefreshStore((s) => s.refreshKey);

  return (
    <div className="admin-panel flex h-screen supports-[height:100dvh]:h-dvh bg-slate-50 overflow-hidden dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <div className="hidden md:flex">
        <Sidebar />
      </div>

      {/* Mobile Sidebar */}
      <div
        className={`fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 md:hidden ${
          mobileSidebar ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setMobileSidebar(false)}
        aria-hidden="true"
      />
      <div
        className={`fixed inset-y-0 start-0 z-50 w-64 max-w-[80%] shadow-xl transition-transform duration-300 ease-out md:hidden ${
          mobileSidebar ? "translate-x-0" : "-translate-x-full rtl:translate-x-full"
        }`}
      >
        <Sidebar closeSidebar={() => setMobileSidebar(false)} />
      </div>

      {/* Main Layout */}
      <div className="flex flex-col flex-1 min-w-0">
        <Topbar openSidebar={() => setMobileSidebar(true)} />

        {/* relative: ভেতরের absolute এলিমেন্ট (যেমন sr-only লেখা) যেন main-এর স্ক্রলেই থাকে,
            নাহলে body লম্বা হয়ে বাইরে দ্বিতীয় স্ক্রলবার আসে। প্রিন্টে static, কারণ
            .print-area পুরো পেজ ধরে absolute বসে। */}
        <main className="relative flex flex-1 flex-col overflow-y-auto bg-gradient-to-br from-slate-50 via-slate-50 to-indigo-50/30 px-4 pb-4 pt-2 text-slate-900 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 dark:text-slate-100 md:px-6 md:pb-6 md:pt-4 print:static">
          <PageNavBar
            breadcrumbs={breadcrumbs}
            afterBreadcrumbs={<PageNavSlot />}
            trailing={
              <div className="flex shrink-0 items-center">
                <PageTutorialButton />
                <DashboardClock />
              </div>
            }
          />
          {/* min-h-0 এখানে জরুরি — নাহলে flex আইটেম হিসেবে এই div ডিফল্টে
              নিজের কন্টেন্টের সমান height claim করবে, ফলে ভেতরের পেজ (যেমন
              ছাত্র তালিকা) main-এর প্রকৃত খালি জায়গা জানতে পারবে না। */}
          <div className="flex min-h-0 flex-1 flex-col">
            <RouteErrorBoundary key={`${pageKey(location.pathname)}:${refreshKey}`}>
              <>
                {/* Owner-only. Expiry warning on every page (dismissible for
                    the session); the over-limit notice stays on the dashboard. */}
                {location.pathname !== "/settings/plan" && (
                  <PlanRenewalBanner showOverLimit={false} ownerOnly dismissible />
                )}
                {/* Student limit: 10% / 5% seats-left warnings, then the
                    "admissions stopped" alert (pricing detail on /settings/plan). */}
                <StudentLimitAlert />
                <Outlet />
              </>
            </RouteErrorBoundary>
          </div>
        </main>
      </div>

      <LockScreen />
    </div>
  );
}

// Keep the second-by-second clock update out of the entire dashboard shell.
function DashboardClock() {
  const { date: today, time: nowTime } = useNowLabels();
  return (
    <div className="mb-4 me-2 hidden shrink-0 items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400 md:me-4 md:flex">
      <Calendar size={14} className="shrink-0" />
      <span className="truncate">{today}</span>
      <span className="h-3.5 w-px bg-emerald-300 dark:bg-emerald-800" />
      <Clock size={14} className="shrink-0" />
      <span className="tabular-nums">{nowTime}</span>
    </div>
  );
}
