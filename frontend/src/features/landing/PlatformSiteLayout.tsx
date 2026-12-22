import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronRight, GraduationCap, Mail, MapPin, Menu, Phone, X } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { LanguageSwitcher, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import ContactFab from "./ContactFab";
import LandingMobileMenu from "./LandingMobileMenu";
import { BRAND_NAME, landingText } from "./landing.text";
import { DEMO_PATH } from "./demo-link";
import { usePlatformContact, whatsappLink } from "./landingContact";
import { useLightLandingTheme } from "./useLightLandingTheme";
import { getAdminAppLoginUrl } from "../../utils/adminAppUrl";
import { rememberCampaign } from "./campaignAttribution";
import { trackMetaPageView } from "./metaPixel";

export const HOME_PATH = "/";
export const PRICING_PATH = "/pricing";

/** EMS site pages opened inside the app (no full reload) from plain links. */
const APP_PATHS = new Set([HOME_PATH, PRICING_PATH, DEMO_PATH, `${DEMO_PATH}/thank-you`]);

/** Menu items: a home-page section (id), or a page of its own (path).
 * Labels come from landingText.nav[key]. */
export const SITE_NAV = [
  { key: "home", path: HOME_PATH },
  { key: "gettingStarted", id: "getting-started" },
  { key: "service", id: "service" },
  { key: "pricing", path: PRICING_PATH },
] as const;

type SiteNavItem = (typeof SITE_NAV)[number];
// "top" (the hero) is watched too, so "হোম" lights up again when scrolled back up.
const HOME_TOP_ID = "top";
const HOME_SECTION_IDS = [HOME_TOP_ID, ...SITE_NAV.flatMap((item) => ("id" in item ? [item.id] : []))];

/** On the home page a section link is "#id"; elsewhere it is "/#id". */
function navHref(item: SiteNavItem, onHome: boolean) {
  if ("path" in item) return item.path;
  return onHome ? `#${item.id}` : `${HOME_PATH}#${item.id}`;
}

/** Highlights the home-page section in view (scrollspy). */
function useActiveHomeSection(enabled: boolean) {
  const [active, setActive] = useState<string>(HOME_SECTION_IDS[0]);
  useEffect(() => {
    if (!enabled) return;
    const sections = HOME_SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) setActive(visible[0].target.id);
      },
      // A band just below the sticky header counts as "current".
      { rootMargin: "-88px 0px -70% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [enabled]);
  return active;
}

/** Shared header, mobile menu and footer of every EMS marketing page
 * (home, pricing, demo, thank-you), so all of them look like one site. */
export default function PlatformSiteLayout({
  children,
  showContactFab = true,
  mobileBottomBar = false,
}: {
  children: ReactNode;
  /** The demo page has its own mobile call bar, so it hides the floating button. */
  showContactFab?: boolean;
  /** The page has a fixed bar at the bottom on phones: keep the footer's last line above it. */
  mobileBottomBar?: boolean;
}) {
  useLightLandingTheme();
  const t = useText(landingText);
  const contact = usePlatformContact();
  const lang = useLang();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onHome = pathname === HOME_PATH;
  const adminAppLoginUrl = getAdminAppLoginUrl();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const activeSection = useActiveHomeSection(onHome);

  // Every EMS page: Meta Pixel PageView (only when switched on in Super
  // Admin) and remember the ad link's utm_* / fbclid for the demo form.
  useEffect(() => {
    rememberCampaign();
    trackMetaPageView(pathname);
  }, [pathname]);

  const isActive = (item: SiteNavItem) => {
    if (item.key === "home") return onHome && activeSection === HOME_TOP_ID;
    return "path" in item ? pathname === item.path : onHome && activeSection === item.id;
  };
  const links = SITE_NAV.map((item) => ({
    href: navHref(item, onHome),
    label: t.nav[item.key],
    active: isActive(item),
  }));

  // Links between EMS pages are plain <a href="/…">; open them inside the
  // app instead of reloading everything.
  function openInApp(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href");
    if (!link || link.target || !href || !href.startsWith("/") || href.startsWith("//")) return;
    const url = new URL(href, window.location.origin);
    if (!APP_PATHS.has(url.pathname)) return;
    event.preventDefault();
    if (url.pathname === pathname && !url.hash && url.search === window.location.search) {
      // Same page (e.g. the logo on home): just go to the top, and drop any
      // "#section" left in the address bar.
      if (window.location.hash) navigate(url.pathname + url.search, { replace: true });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    navigate(url.pathname + url.search + url.hash);
  }

  return (
    <div
      className="flex min-h-screen flex-col bg-white text-slate-900 antialiased"
      style={{ fontFamily: "var(--font-ui-bn)" }}
      onClick={openInApp}
    >
      {/* ---------------- Header ---------------- */}
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 xl:gap-5">
          <a href={HOME_PATH} className="flex min-w-0 items-center gap-2.5 xl:shrink-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white sm:h-11 sm:w-11">
              <GraduationCap size={20} />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-2xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {BRAND_NAME}
              </span>
              <span className="block truncate text-sm text-slate-500 sm:text-sm">{t.brandTagline}</span>
            </span>
          </a>

          <nav
            className={`hidden shrink-0 items-center gap-4 whitespace-nowrap font-medium text-slate-600 xl:flex 2xl:gap-5 ${lang === "bn" ? "text-lg" : "text-sm"}`}
          >
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={link.active ? "page" : undefined}
                className={`transition hover:text-emerald-700 ${link.active ? "font-semibold text-emerald-700" : ""}`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden xl:block">
              <LanguageSwitcher />
            </div>
            <a
              href={adminAppLoginUrl}
              className="hidden shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-base font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 xl:inline-flex"
            >
              {t.goToAdmin}
            </a>
            {/* Hidden on phones: the menu (☰) and page buttons carry the demo link there. */}
            <a
              href={DEMO_PATH}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-base font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 sm:inline-flex"
            >
              {t.bookDemo}
              <ArrowRight size={15} className="rtl:rotate-180" />
            </a>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label={mobileNavOpen ? t.closeMenu : t.openMenu}
              aria-expanded={mobileNavOpen}
              aria-haspopup="dialog"
              aria-controls="landing-mobile-menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50 xl:hidden"
            >
              {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <LandingMobileMenu
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        links={links}
        adminUrl={adminAppLoginUrl}
      />

      <main className="flex-1">{children}</main>

      {/* ---------------- Footer ---------------- */}
      <footer className="relative overflow-hidden bg-[#0b1220] text-slate-300">
        {/* Thin brand line + soft glow on top. */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-500/60 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute -top-40 start-1/2 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl rtl:translate-x-1/2" />

        <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 pb-12 pt-14 sm:px-6 lg:grid-cols-[1.5fr_0.9fr_1fr_1.3fr] lg:gap-12">
          <div className="col-span-2 lg:col-span-1">
            <a href={HOME_PATH} className="inline-flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/20">
                <GraduationCap size={22} />
              </span>
              <span className="text-2xl font-extrabold tracking-tight text-white">{BRAND_NAME}</span>
            </a>
            <p className="mt-5 max-w-sm text-base leading-7 text-slate-400">{t.footerAbout}</p>
            <div className="mt-6 flex items-center gap-2.5">
              {[
                { href: `tel:${contact.phoneDisplay}`, label: t.phone, icon: <Phone size={17} /> },
                { href: whatsappLink(contact.phoneIntl), label: "WhatsApp", icon: <FaWhatsapp size={18} />, external: true },
                { href: `mailto:${contact.email}`, label: t.email, icon: <Mail size={17} /> },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  aria-label={item.label}
                  title={item.label}
                  {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:-translate-y-0.5 hover:border-emerald-400/40 hover:bg-emerald-500 hover:text-white"
                >
                  {item.icon}
                </a>
              ))}
            </div>
          </div>

          <FooterColumn title={t.footerLinks}>
            {links.map((link) => (
              <FooterLink key={link.href} href={link.href}>
                {link.label}
              </FooterLink>
            ))}
          </FooterColumn>

          <FooterColumn title={t.footerStart}>
            <FooterLink href={DEMO_PATH} highlight>
              {t.bookDemo}
            </FooterLink>
            <FooterLink href={PRICING_PATH}>{t.seePricing}</FooterLink>
            <FooterLink href={adminAppLoginUrl}>{t.goToAdmin}</FooterLink>
          </FooterColumn>

          {/* Contact details (the home page no longer has a contact section). */}
          <div id="contact" className="col-span-2 lg:col-span-1">
            <FooterHeading>{t.nav.contact}</FooterHeading>
            <ul className="mt-5 space-y-3.5 text-base">
              <ContactItem href={`tel:${contact.phoneDisplay}`} icon={<Phone size={16} />}>
                <span dir="ltr">{contact.phoneDisplay}</span>
              </ContactItem>
              <ContactItem href={whatsappLink(contact.phoneIntl)} external icon={<FaWhatsapp size={17} />} iconClass="text-[#25D366]">
                <span dir="ltr">{contact.phoneDisplay}</span>
              </ContactItem>
              <ContactItem href={`mailto:${contact.email}`} icon={<Mail size={16} />}>
                <span dir="ltr" className="break-all">{contact.email}</span>
              </ContactItem>
              <ContactItem icon={<MapPin size={16} />}>{contact.address ?? t.addressValue}</ContactItem>
            </ul>
          </div>
        </div>

        <div className="relative border-t border-white/10">
          <div className={`mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-center text-sm text-slate-500 sm:flex-row sm:px-6 sm:text-start${mobileBottomBar ? " pb-28 lg:pb-6" : ""}`}>
            <p>
              &copy; {localizeDigits(new Date().getFullYear(), lang)} Hikmah IT. {t.allRightsReserved}
            </p>
            <p>
              {BRAND_NAME} {t.poweredBy}{" "}
              <a
                href="https://hikmahit.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-400 transition hover:text-emerald-300"
              >
                Hikmah IT
              </a>
            </p>
          </div>
        </div>
      </footer>

      {showContactFab && <ContactFab phoneDisplay={contact.phoneDisplay} phoneIntl={contact.phoneIntl} />}
    </div>
  );
}

/* ---------------- Footer pieces ---------------- */

function FooterHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-bold text-white">
      <span aria-hidden className="h-4 w-1 rounded-full bg-emerald-500" />
      {children}
    </h2>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <FooterHeading>{title}</FooterHeading>
      <ul className="mt-5 space-y-3 text-base">{children}</ul>
    </div>
  );
}

function FooterLink({ href, highlight, children }: { href: string; highlight?: boolean; children: ReactNode }) {
  return (
    <li>
      <a
        href={href}
        className={`group inline-flex items-center gap-2.5 transition ${
          highlight ? "font-semibold text-emerald-400 hover:text-emerald-300" : "text-slate-400 hover:text-white"
        }`}
      >
        {/* Leading marker: a small box with a chevron, filled green on hover. */}
        <span
          aria-hidden
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
            highlight
              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-400"
              : "border-white/10 bg-white/5 text-emerald-400"
          } group-hover:border-emerald-500 group-hover:bg-emerald-500 group-hover:text-white`}
        >
          <ChevronRight size={13} strokeWidth={2.5} className="rtl:rotate-180" />
        </span>
        <span className="transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">{children}</span>
      </a>
    </li>
  );
}

function ContactItem({
  href,
  external,
  icon,
  iconClass = "text-emerald-400",
  children,
}: {
  href?: string;
  external?: boolean;
  icon: ReactNode;
  iconClass?: string;
  children: ReactNode;
}) {
  const body = (
    <>
      <span
        aria-hidden
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 transition group-hover:border-emerald-400/40 ${iconClass}`}
      >
        {icon}
      </span>
      <span className="min-w-0 pt-1.5 font-medium">{children}</span>
    </>
  );
  return (
    <li>
      {href ? (
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="group flex items-start gap-3 text-slate-300 transition hover:text-white"
        >
          {body}
        </a>
      ) : (
        <div className="flex items-start gap-3 text-slate-300">{body}</div>
      )}
    </li>
  );
}
