import { NavLink, Outlet, useLocation } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { prefetchAdminRoute } from "../../app/routePrefetch";
import ResponsiveSettingsMenu from "../../components/settings/ResponsiveSettingsMenu";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";

export type AttendanceHubItem = {
  /** Route path without the leading slash, e.g. "attendance/mark". */
  path: string;
  label: string;
  icon: LucideIcon;
  /** Any one of these is enough (same gate as the route in router.tsx). */
  permission?: readonly string[];
};

/**
 * Shared shell for the উপস্থিতি hubs (ম্যানুয়াল / QR / ডিভাইস উপস্থিতি): the
 * sidebar shows one entry per hub and its pages sit behind this inner menu,
 * same pattern as তালিমাত সেটিংস. Each hub is a pathless layout route, so
 * page URLs never change. Every page gets the same width (capped at 7xl,
 * starting at the left like any other page).
 */
export default function AttendanceHubLayout({
  title,
  menuTitle,
  icon: HubIcon,
  items,
}: {
  title: string;
  menuTitle: string;
  icon: LucideIcon;
  items: AttendanceHubItem[];
}) {
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);

  const visibleItems = items.filter(
    (item) => !item.permission || item.permission.some((p) => hasPermission(user, permissions, p)),
  );
  // Prefix match too, so a page's sub-pages (e.g. /donor-members/collectors/5) keep its menu item active.
  const activeItem = visibleItems.find((item) => pathname === `/${item.path}` || pathname.startsWith(`/${item.path}/`));

  return (
    <div className="w-full max-w-7xl space-y-2">
      <div className="no-print hidden items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 lg:flex">
        <HubIcon size={16} />
        {title}
      </div>

      <div className="grid grid-cols-1 gap-4 print:block lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
        <ResponsiveSettingsMenu
          title={menuTitle}
          activeLabel={activeItem ? activeItem.label : title}
          activeIcon={activeItem?.icon ?? HubIcon}
          showDesktopTitle={false}
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={`/${item.path}`}
                onMouseEnter={() => prefetchAdminRoute(item.path)}
                onFocus={() => prefetchAdminRoute(item.path)}
                className={({ isActive }) =>
                  `group relative flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                        isActive
                          ? "bg-teal-600 text-white dark:bg-teal-500"
                          : "bg-slate-100 text-slate-500 group-hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700"
                      }`}
                    >
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </ResponsiveSettingsMenu>

        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
