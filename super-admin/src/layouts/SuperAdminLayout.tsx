import { useEffect, useState } from "react";
import { Outlet, Navigate, useLocation } from "react-router-dom";
import { useAdminAuthStore } from "../store/adminAuthStore";
import SuperAdminSidebar from "../components/sidebar/SuperAdminSidebar";
import SuperAdminTopbar from "../components/topbar/SuperAdminTopbar";
import CommandPalette, { OPEN_SEARCH_EVENT } from "../components/topbar/CommandPalette";
import RouteErrorBoundary from "@madrasha/shared-ui/src/components/ui/RouteErrorBoundary";
import { useRefreshStore } from "@madrasha/shared-ui/src/navigation/refreshStore";
import "../styles/sa-theme.css";

const COLLAPSE_KEY = "sa-sidebar-collapsed";

export default function SuperAdminLayout() {
  const token = useAdminAuthStore((s) => s.token);

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();
  const refreshKey = useRefreshStore((s) => s.refreshKey);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, [collapsed]);

  // Ctrl/⌘ + K opens the service search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    const onOpen = () => setSearchOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, []);

  useEffect(() => setMobileSidebar(false), [location.pathname]);

  if (!token) return <Navigate to="/login" replace />;

  const openSearch = () => setSearchOpen(true);

  return (
    <div className="sa-app flex h-screen overflow-hidden bg-slate-50 supports-[height:100dvh]:h-dvh dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <div className="hidden md:flex">
        <SuperAdminSidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          onOpenSearch={openSearch}
        />
      </div>

      {/* Mobile Sidebar */}
      {mobileSidebar && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="sa-drawer w-[17rem] max-w-[calc(100vw-3rem)] shadow-2xl">
            <SuperAdminSidebar
              collapsed={false}
              onToggleCollapse={() => {}}
              onOpenSearch={openSearch}
              closeSidebar={() => setMobileSidebar(false)}
            />
          </div>
          <div className="sa-drawer-backdrop flex-1 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => setMobileSidebar(false)} />
        </div>
      )}

      {/* Main Layout */}
      <div className="flex min-w-0 flex-1 flex-col">
        <SuperAdminTopbar openSidebar={() => setMobileSidebar(true)} openSearch={openSearch} />

        {/* `relative` keeps absolutely-positioned children (e.g. sr-only labels) inside this
            scroller; without it they escape to the page and add a second, outer scrollbar. */}
        <main className="sa-main relative flex-1 overflow-y-auto text-slate-900 dark:text-slate-100">
          <div className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-5 md:px-8 md:py-7">
            <RouteErrorBoundary key={`${location.pathname}:${refreshKey}`}>
              <Outlet />
            </RouteErrorBoundary>
          </div>
        </main>
      </div>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
