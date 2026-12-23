import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  ClipboardPen,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  ShieldCheck,
  UsersRound,
  UserRound,
  Video,
  Wallet,
  X,
} from "lucide-react";
import teacherPortalApi, { unwrap } from "../services/teacherPortalApi";
import { useTeacherAuthStore } from "../store/teacherAuthStore";
import { getTenantTeacherBase } from "../utils/tenantSlug";
import { useTenantSlug } from "../utils/useTenantSlug";
import RouteErrorBoundary from "@madrasha/shared-ui/src/components/ui/RouteErrorBoundary";
import PageNavBar from "@madrasha/shared-ui/src/navigation/PageNavBar";
import { useRefreshStore } from "@madrasha/shared-ui/src/navigation/refreshStore";
import { LanguageSwitcher, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "../features/teacher-portal/teacherPortal.text";
import { teacherDutyQpText } from "../features/teacher-portal/teacherDutyQp.text";
import { classTeacherList, type TeacherProfile } from "../features/teacher-portal/teacherPortal.types";
import { useGuardianBrand } from "../features/guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../features/guardian/useGuardianLightTheme";
import GuardianAppInstall from "../features/guardian/GuardianAppInstall";
import "../features/guardian/guardian.css";
import "../features/teacher-portal/teacherPortal.css";

const NAV_ITEMS = [
  { to: "dashboard", icon: LayoutDashboard },
  { to: "class-attendance", icon: UsersRound },
  { to: "marks", icon: ClipboardPen },
  { to: "question-papers", icon: FileText },
  { to: "online-classes", icon: Video },
  { to: "messages", icon: MessageSquareText },
  { to: "duties", icon: ShieldCheck },
  { to: "routine", icon: CalendarDays },
  { to: "attendance", icon: CalendarCheck },
  { to: "leave", icon: ClipboardList },
  { to: "payslips", icon: Wallet },
  { to: "notices", icon: Megaphone },
  { to: "profile", icon: UserRound },
];
const MOBILE_ITEMS = ["dashboard", "marks", "routine", "attendance"];
// A class teacher takes the roll daily: that slot replaces their own attendance
// (still reachable under "আরও" / the sidebar).
const CLASS_TEACHER_MOBILE_ITEMS = ["dashboard", "class-attendance", "marks", "routine"];

export default function TeacherLayout() {
  useGuardianLightTheme();
  const t = useText(teacherPortalText);
  const dq = useText(teacherDutyQpText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = getTenantTeacherBase(slug);
  const brand = useGuardianBrand(slug);
  const nav = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const teacher = useTeacherAuthStore((s) => s.teacher);
  const updateTeacher = useTeacherAuthStore((s) => s.updateTeacher);
  const logout = useTeacherAuthStore((s) => s.logout);
  const refreshKey = useRefreshStore((s) => s.refreshKey);
  const isClassTeacher = (teacher?.classTeacherOf?.length ?? 0) > 0;
  const navItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.to !== "class-attendance" || isClassTeacher),
    [isClassTeacher],
  );
  const mobileItems = isClassTeacher ? CLASS_TEACHER_MOBILE_ITEMS : MOBILE_ITEMS;

  // Keep the header name/photo fresh (admin may have edited the profile).
  useEffect(() => {
    void teacherPortalApi
      .get("/teacher-portal/me", { silent: true })
      .then((res) => {
        const me = unwrap<TeacherProfile>(res);
        if (me)
          updateTeacher({
            name: me.name ?? me.nameBn ?? null,
            photo: me.photo ?? null,
            designation: me.designation ?? null,
            classTeacherOf: classTeacherList(me.classTeacherOf).filter((c) => c.classId > 0),
          });
      })
      .catch(() => {});
  }, [updateTeacher]);

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => desktop.matches && setMenuOpen(false);
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebar.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const breadcrumbs = useMemo(() => {
    const home = { label: t.home, to: `${base}/dashboard` };
    if (location.pathname.startsWith(`${base}/marks/`))
      return [home, { label: t.nav.marks, to: `${base}/marks` }, { label: t.marksSheet }];
    if (location.pathname.startsWith(`${base}/question-papers/`))
      return [home, { label: t.nav["question-papers"], to: `${base}/question-papers` }, { label: dq.qp.sheetTitle }];
    if (location.pathname.startsWith(`${base}/duties/`))
      return [home, { label: t.nav.duties, to: `${base}/duties` }, { label: dq.duty.detailTitle }];
    const current = NAV_ITEMS.find((item) => location.pathname === `${base}/${item.to}`);
    return [home, { label: t.nav[current?.to || "dashboard"] }];
  }, [base, location.pathname, t, dq]);

  const moreActive = !mobileItems.some((to) => location.pathname.startsWith(`${base}/${to}`));
  const displayName = teacher?.name || t.teacher;
  const doLogout = () => {
    logout();
    nav(`${base}/login`);
  };

  return (
    <div className="guardian-portal teacher-portal">
      <a className="guardian-skip" href="#teacher-content">
        {t.workspace}
      </a>
      {menuOpen && (
        <button className="guardian-backdrop" aria-label={t.closeMenu} onClick={() => setMenuOpen(false)} />
      )}
      <aside
        ref={sidebar}
        id="teacher-navigation"
        className={`guardian-sidebar ${menuOpen ? "is-open" : ""}`}
        aria-label={t.panelTitle}
      >
        <div className="guardian-brand">
          <span className="guardian-brand-icon">
            {brand?.logo_url ? (
              <img className="guardian-institution-logo" src={brand.logo_url} alt="" />
            ) : (
              <BookOpen size={25} strokeWidth={1.6} />
            )}
          </span>
          <div>
            <strong>{t.panelTitle}</strong>
          </div>
          <button className="guardian-menu-close" onClick={() => setMenuOpen(false)} aria-label={t.closeMenu}>
            <X size={21} />
          </button>
        </div>
        <p className="guardian-nav-label">{t.workspace}</p>
        <nav className="guardian-nav" aria-label={t.workspace}>
          {navItems.map(({ to, icon: Icon }) => (
            <NavLink
              key={to}
              to={`${base}/${to}`}
              className={({ isActive }) => `guardian-nav-item ${isActive ? "is-active" : ""}`}
            >
              <Icon size={20} strokeWidth={1.7} />
              <span>{t.nav[to]}</span>
            </NavLink>
          ))}
        </nav>
        <GuardianAppInstall slug={slug} variant="sidebar" portal="teacher" />
        <div className="guardian-sidebar-note">
          <GraduationCap size={30} strokeWidth={1.3} />
          <strong>{t.sidebarNoteTitle}</strong>
          <p>{t.sidebarNote}</p>
        </div>
        <div className="guardian-account">
          <span className="guardian-avatar">
            {teacher?.photo ? <img src={teacher.photo} alt="" /> : displayName.slice(0, 1)}
          </span>
          <div>
            <strong>{displayName}</strong>
            <span>{teacher?.designation || localizeDigits(teacher?.phone || "", lang)}</span>
          </div>
          <button title={t.logout} aria-label={t.logout} onClick={doLogout}>
            <LogOut size={19} />
          </button>
        </div>
      </aside>
      <div className="guardian-workspace">
        <header className="guardian-topbar">
          <div className="guardian-topbar-title">
            <button
              ref={menuButton}
              className="guardian-menu-button"
              aria-label={t.menu}
              aria-expanded={menuOpen}
              aria-controls="teacher-navigation"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Menu size={22} />
            </button>
            <div>
              <strong>
                {brand?.name || t.panelTitle}
                {brand?.address && <span> · {brand.address}</span>}
              </strong>
              <p>
                {t.welcome}, {displayName}
              </p>
            </div>
          </div>
          <div className="guardian-topbar-actions">
            <LanguageSwitcher />
            <Link to={`${base}/notices`} className="guardian-notice-button" title={t.notices} aria-label={t.notices}>
              <Megaphone size={20} />
            </Link>
            <Link
              to={`${base}/profile`}
              className="guardian-notice-button overflow-hidden"
              title={displayName}
              aria-label={t.profile}
            >
              {teacher?.photo ? (
                <img src={teacher.photo} alt="" className="h-full w-full object-cover" />
              ) : (
                <UserRound size={20} />
              )}
            </Link>
          </div>
        </header>
        <main id="teacher-content" className="guardian-content" tabIndex={-1}>
          <div className="guardian-breadcrumbs">
            <PageNavBar breadcrumbs={breadcrumbs} />
          </div>
          <RouteErrorBoundary key={`${location.pathname}:${refreshKey}`}>
            <Outlet />
          </RouteErrorBoundary>
        </main>
        <footer className="guardian-footer">
          <span>
            <ShieldCheck size={16} />
            {t.panelTitle}
          </span>
          <span>{brand?.name || displayName}</span>
        </footer>
      </div>
      <nav className="guardian-mobile-nav" aria-label={t.workspace}>
        {mobileItems.map((to) => navItems.find((item) => item.to === to)).filter((item): item is (typeof NAV_ITEMS)[number] => !!item).map(({ to, icon: Icon }) => (
          <NavLink key={to} to={`${base}/${to}`} className={({ isActive }) => (isActive ? "is-active" : "")}>
            <Icon size={21} />
            <span>{t.navShort[to] || t.nav[to]}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={moreActive ? "is-active" : ""}
          aria-expanded={menuOpen}
          aria-controls="teacher-navigation"
          onClick={() => setMenuOpen(true)}
        >
          <MoreHorizontal size={21} />
          <span>{t.more}</span>
        </button>
      </nav>
    </div>
  );
}
