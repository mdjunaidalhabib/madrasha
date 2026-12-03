import { prefetchSuperAdminRoute } from "../../app/routePrefetch";
import "./super-admin-sidebar.css";
import { useEffect, useMemo, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { shellText, type NavGroupKey } from "./shell.text";
import { groupNavItems, resolveRoute, type NavItem } from "./navConfig";
import { useAdminAuthStore } from "../../store/adminAuthStore";
import {
  PanelLeftClose, PanelLeftOpen, ChevronDown, ShieldCheck, X, Search, LogOut,
} from "lucide-react";

export { SUPER_ADMIN_NAV_ITEMS } from "./navConfig";

type SuperAdminSidebarProps = {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenSearch: () => void;
  closeSidebar?: () => void;
};

const CLOSED_KEY = "sa-sidebar-closed-groups";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]";

function readClosed(): NavGroupKey[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function initialsOf(name?: string | null) {
  const parts = (name || "SA").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "SA";
}

export default function SuperAdminSidebar({ collapsed, onToggleCollapse, onOpenSearch, closeSidebar }: SuperAdminSidebarProps) {
  const t = useText(shellText);
  const c = useText(commonText);
  const location = useLocation();
  const navigate = useNavigate();
  const admin = useAdminAuthStore((s) => s.admin);
  const logout = useAdminAuthStore((s) => s.logout);
  const groups = useMemo(() => groupNavItems(), []);
  const activeGroup = resolveRoute(location.pathname).item?.group ?? null;
  const [closed, setClosed] = useState<NavGroupKey[]>(readClosed);

  useEffect(() => {
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify(closed));
    } catch {
      /* storage unavailable */
    }
  }, [closed]);

  const toggleGroup = (group: NavGroupKey) =>
    setClosed((prev) => (prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]));

  const renderLink = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onMouseEnter={() => prefetchSuperAdminRoute(item.to)}
        onFocus={() => prefetchSuperAdminRoute(item.to)}
        onClick={() => closeSidebar?.()}
        title={collapsed ? t.nav[item.label] : undefined}
        aria-label={collapsed ? t.nav[item.label] : undefined}
        className={({ isActive }) =>
          `sa-link group relative flex items-center rounded-xl text-[0.9375rem] transition-colors ${focusRing} ${
            collapsed ? "h-11 justify-center" : "min-h-10 gap-3 px-3 py-2"
          } ${isActive ? "sa-link-active text-white" : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"}`
        }
      >
        <Icon size={18} aria-hidden="true" className="sa-link-icon shrink-0" />
        {!collapsed && <span className="min-w-0 flex-1 truncate leading-6">{t.nav[item.label]}</span>}
      </NavLink>
    );
  };

  return (
    <aside
      className={`sa-sidebar flex h-screen max-w-full flex-col text-slate-300 transition-[width] duration-300 supports-[height:100dvh]:h-dvh motion-reduce:transition-none ${
        collapsed ? "w-[76px]" : "w-[17rem]"
      }`}
    >
      {/* Brand */}
      <div className={`flex shrink-0 items-center ${collapsed ? "flex-col gap-3 px-2 pb-3 pt-5" : "gap-3 px-5 pb-4 pt-5"}`}>
        <div aria-hidden="true" className="sa-brand flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white">
          <ShieldCheck size={22} />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <span className="block text-[1.05rem] font-semibold leading-6 tracking-wide text-white">EMS</span>
            <span className="block truncate text-xs leading-5 text-slate-400">{t.superAdmin} · {t.controlPanel}</span>
          </div>
        )}
        {closeSidebar && (
          <button type="button" aria-label={t.closeMenu} onClick={closeSidebar} className={`rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white md:hidden ${focusRing}`}>
            <X size={18} />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? t.expandMenu : t.collapseMenu}
          aria-label={collapsed ? t.expandMenu : t.collapseMenu}
          className={`hidden shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-white/10 hover:text-white md:flex ${focusRing}`}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      {/* Search */}
      <div className={collapsed ? "px-3 pb-2" : "px-4 pb-3"}>
        <button
          type="button"
          onClick={() => {
            closeSidebar?.();
            onOpenSearch();
          }}
          title={collapsed ? t.searchShort : undefined}
          aria-label={t.searchPlaceholder}
          className={`flex w-full items-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-sm text-slate-400 transition hover:border-white/15 hover:bg-white/[0.08] hover:text-slate-200 ${focusRing} ${
            collapsed ? "h-11 justify-center" : "h-10 gap-2.5 px-3"
          }`}
        >
          <Search size={16} aria-hidden="true" className="shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-start">{t.searchShort}…</span>
              <kbd className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-400">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label={t.navigation} className="sa-nav min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {groups.map(([group, items], index) => {
          const isOpen = collapsed || group === activeGroup || !closed.includes(group);
          return (
            <div key={group} className={index > 0 ? (collapsed ? "mt-2 border-t border-white/[0.06] pt-2" : "mt-4") : ""}>
              {!collapsed && (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group)}
                  className={`group mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors ${focusRing} ${
                    group === activeGroup ? "text-teal-300/90" : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <span className="flex-1 truncate text-start">{t.groups[group]}</span>
                  <ChevronDown size={13} aria-hidden="true" className={`shrink-0 opacity-0 transition group-hover:opacity-100 motion-reduce:transition-none ${isOpen ? "" : "-rotate-90 opacity-100"}`} />
                </button>
              )}
              <div hidden={!isOpen} className="space-y-0.5">
                {items.map(renderLink)}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Profile */}
      <div className="shrink-0 border-t border-white/[0.06] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className={`flex items-center rounded-xl ${collapsed ? "flex-col gap-2" : "gap-3 bg-white/[0.04] p-2.5"}`}>
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-sm font-semibold text-white ring-2 ring-white/10" title={collapsed ? admin?.name : undefined}>
            {initialsOf(admin?.name)}
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-5 text-white">{admin?.name || t.superAdmin}</p>
              <p className="truncate text-xs leading-4 text-slate-400">{admin?.email || t.platformOwner}</p>
            </div>
          )}
          <button
            type="button"
            title={c.logout}
            aria-label={c.logout}
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
            className={`shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300 ${focusRing}`}
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </aside>
  );
}
