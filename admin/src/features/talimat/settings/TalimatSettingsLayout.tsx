import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Settings2, Layers, ClipboardCheck, BarChart3, CalendarRange, Megaphone, Hash } from "lucide-react";
import { prefetchAdminRoute } from "../../../app/routePrefetch";
import ResponsiveSettingsMenu from "../../../components/settings/ResponsiveSettingsMenu";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { talimatSettingsText } from "./talimatSettings.text";

const SETTINGS_NAV_ITEMS = [
  { key: "class-book", labelKey: "navClassBook", icon: Layers },
  { key: "exam", labelKey: "navExam", icon: ClipboardCheck },
  { key: "grade", labelKey: "navGrade", icon: BarChart3 },
  { key: "notices", labelKey: "navNotices", icon: Megaphone },
  { key: "sessions", labelKey: "navSessions", icon: CalendarRange },
  { key: "registration", labelKey: "navRegistration", icon: Hash },
] as const;

function navPillClass(isActive: boolean) {
  return `group relative flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
    isActive
      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
  }`;
}

function iconChipClass(isActive: boolean) {
  return `flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
    isActive
      ? "bg-indigo-600 text-white dark:bg-indigo-500"
      : "bg-slate-100 text-slate-500 group-hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700"
  }`;
}

export default function TalimatSettingsLayout() {
  const t = useText(talimatSettingsText);
  const { pathname } = useLocation();

  // Same collapsible mobile menu as সাধারণ সেটিংস (ResponsiveSettingsMenu):
  // below lg a single "current tab" button that opens the list; from lg up
  // the full sidebar list, as before.
  const activeItem = SETTINGS_NAV_ITEMS.find((item) => {
    const path = `/talimat/settings/${item.key}`;
    return pathname === path || pathname.startsWith(`${path}/`);
  });

  return (
    <div className="max-w-6xl space-y-2">
      <div className="hidden items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 lg:flex">
        <Settings2 size={16} />
        {t.settings}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[256px_minmax(0,1fr)] lg:gap-6">
        <ResponsiveSettingsMenu
          title={t.settingsMenu}
          activeLabel={activeItem ? t[activeItem.labelKey] : t.settingsMenu}
          activeIcon={activeItem?.icon}
          showDesktopTitle={false}
        >
          {SETTINGS_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.key}
                to={`/talimat/settings/${item.key}`}
                onMouseEnter={() => prefetchAdminRoute(`talimat/settings/${item.key}`)}
                onFocus={() => prefetchAdminRoute(`talimat/settings/${item.key}`)}
                className={({ isActive }) => navPillClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    <span aria-hidden="true" className={iconChipClass(isActive)}>
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0">{t[item.labelKey]}</span>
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
