import { useCallback, useEffect } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ClipboardList, Heart, House, KeyRound, LogOut } from "lucide-react";
import RouteErrorBoundary from "@madrasha/shared-ui/src/components/ui/RouteErrorBoundary";
import { LanguageSwitcher, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { donorPortalApi } from "./donorPortalApi";
import { useDonorSession, useDonorSessionStore } from "./donorPortalSession";
import { donorPortalText } from "./donorPortal.text";
import { useDonorConfig } from "./donorPortalHooks";
import { donorBase } from "./donorPortalUtils";
import "./donorPortal.css";

/** Auth guard + shell of the signed-in donor portal (mobile-first). */
export default function DonorLayout() {
  useGuardianLightTheme();
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const brand = useGuardianBrand(slug);
  const config = useDonorConfig();
  const session = useDonorSession(slug);
  const setMembers = useDonorSessionStore((s) => s.setMembers);
  const logoutStore = useDonorSessionStore((s) => s.logout);
  const nav = useNavigate();
  const { pathname } = useLocation();

  const name = brand?.name || config?.madrasa?.name || t.panelTitle;
  const logo = brand?.logo_url || config?.madrasa?.logoUrl || null;
  const canLoad = !!session.token && !session.mustChangePassword;

  const loadMe = useCallback(async () => {
    const me = await donorPortalApi.me();
    setMembers(slug, Array.isArray(me?.members) ? me.members : []);
  }, [setMembers, slug]);

  useEffect(() => {
    if (canLoad) void loadMe().catch(() => {});
  }, [canLoad, loadMe]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!session.token) return <Navigate to={`${base}/login`} replace />;
  if (session.mustChangePassword) return <Navigate to={`${base}/change-password`} replace />;

  const logout = () => {
    void donorPortalApi.logout().catch(() => {});
    logoutStore(slug);
    nav(`${base}/login`, { replace: true });
  };

  const navItems = [
    { to: base, end: true, label: t.home, Icon: House },
    { to: `${base}/claims`, end: false, label: t.myClaims, Icon: ClipboardList },
  ];

  return (
    <div className="donor-portal min-h-screen bg-slate-50 text-slate-900">
      <header className="donor-portal-topbar sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          <Link to={base} className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-50 text-emerald-700">
              {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : <Heart size={22} />}
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-base font-bold text-slate-900">{name}</strong>
              <span className="block truncate text-sm text-slate-500">
                {t.panelTitle}
                {session.phone ? ` · ${localizeDigits(session.phone, lang)}` : ""}
              </span>
            </span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label={t.panelTitle}>
            {navItems.map(({ to, end, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-100"}`
                }
              >
                <Icon size={18} />
                {label}
              </NavLink>
            ))}
          </nav>
          <LanguageSwitcher />
          <Link
            to={`${base}/change-password`}
            title={t.changePassword}
            aria-label={t.changePassword}
            className="hidden h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:flex"
          >
            <KeyRound size={19} />
          </Link>
          <button
            type="button"
            onClick={logout}
            title={t.logout}
            aria-label={t.logout}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-28 pt-5 md:pb-10">
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </main>

      <nav
        className="donor-portal-mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white md:hidden"
        aria-label={t.panelTitle}
      >
        {navItems.map(({ to, end, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${isActive ? "text-emerald-700" : "text-slate-500"}`
            }
          >
            <Icon size={21} />
            {label}
          </NavLink>
        ))}
        <NavLink
          to={`${base}/change-password`}
          className="flex flex-col items-center gap-1 py-2.5 text-xs font-semibold text-slate-500"
        >
          <KeyRound size={21} />
          {t.changePassword}
        </NavLink>
        <button type="button" onClick={logout} className="flex flex-col items-center gap-1 py-2.5 text-xs font-semibold text-slate-500">
          <LogOut size={21} />
          {t.logout}
        </button>
      </nav>
    </div>
  );
}

