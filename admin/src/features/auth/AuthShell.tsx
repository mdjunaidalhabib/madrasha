import { useState, type ReactNode } from "react";
import {
  BookOpenCheck,
  CalendarCheck,
  ExternalLink,
  GraduationCap,
  MapPin,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { LanguageSwitcher, useText } from "@madrasha/shared-ui/src/i18n";
import { useAdminDomainStore, type AdminDomain } from "../../store/adminDomainStore";
import { usePlatformLogo } from "./usePlatformLogo";
import { authText } from "./auth.text";

/**
 * Frame shared by the login / forgot-password / reset-password pages.
 *
 * Two completely separate designs:
 * - Platform admin host  -> PlatformShell: always EMS name + the Super Admin's
 *   logo, never a madrasa's (even right after someone logged in on this device).
 * - Institution's own admin domain -> InstitutionShell: that institution's
 *   name, logo and address; no institution code is asked anywhere.
 */
type AuthShellProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
};

const PLATFORM_NAME = "EMS";
const VENDOR_NAME = "Hikmah IT";

export default function AuthShell(props: AuthShellProps) {
  const institution = useAdminDomainStore((s) => s.institution);
  return institution ? <InstitutionShell institution={institution} {...props} /> : <PlatformShell {...props} />;
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

/** Faint geometric (Islamic-star-like) tile pattern for the dark panels. */
function PatternBackdrop({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]">
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <path
            d="M28 4 L34 22 L52 28 L34 34 L28 52 L22 34 L4 28 L22 22 Z"
            fill="none"
            stroke="white"
            strokeWidth="1"
          />
          <circle cx="28" cy="28" r="3" fill="white" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

function LogoImage({
  src,
  fallback,
  className,
}: {
  src: string | null | undefined;
  fallback: ReactNode;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <>{fallback}</>;
  return <img src={src} alt="" className={className} onError={() => setFailed(true)} draggable={false} />;
}

function PoweredBy({ tone }: { tone: "light" | "dark" }) {
  const t = useText(authText);
  return (
    <p className={`text-center text-[11px] ${tone === "dark" ? "text-slate-400" : "text-white/60"}`}>
      {t.poweredBy}{" "}
      <span className={`font-semibold ${tone === "dark" ? "text-slate-600" : "text-white/80"}`}>{VENDOR_NAME}</span>
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Platform (our own domain)                                           */
/* ------------------------------------------------------------------ */

function PlatformLogoMark({ size }: { size: "sm" | "lg" }) {
  const logo = usePlatformLogo();
  const box = size === "lg" ? "h-14 w-14 rounded-2xl" : "h-10 w-10 rounded-xl";
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-lg shadow-emerald-950/20 ${box}`}>
      <LogoImage
        src={logo}
        className="h-full w-full object-contain p-1.5"
        fallback={<GraduationCap className="text-emerald-700" size={size === "lg" ? 30 : 22} strokeWidth={1.8} />}
      />
    </div>
  );
}

function PlatformShell({ title, subtitle, children }: AuthShellProps) {
  const t = useText(authText);
  const features = [
    { icon: Users, label: t.featStudents },
    { icon: CalendarCheck, label: t.featAttendance },
    { icon: BookOpenCheck, label: t.featExams },
    { icon: Wallet, label: t.featAccounts },
  ];

  return (
    <div className="flex min-h-screen bg-white">
      {/* Brand panel - desktop only */}
      <aside className="relative hidden w-[46%] shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-950 p-10 text-white lg:flex xl:w-1/2 xl:p-14">
        <PatternBackdrop id="platform-pattern" />
        <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -start-20 h-96 w-96 rounded-full bg-teal-300/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <PlatformLogoMark size="lg" />
          <div>
            <p className="text-2xl font-bold tracking-wide">{PLATFORM_NAME}</p>
            <p className="text-sm text-emerald-100/80">{t.platformTagline}</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-snug xl:text-4xl">{t.platformHeadline}</h2>
          <p className="mt-4 text-base leading-relaxed text-emerald-50/80">{t.platformIntro}</p>
          <ul className="mt-8 grid gap-3">
            {features.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 rounded-xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icon size={18} strokeWidth={1.8} />
                </span>
                <span className="text-sm font-medium">{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-emerald-100/60">
          © {new Date().getFullYear()} {VENDOR_NAME} · {t.allRights}
        </p>
      </aside>

      {/* Form side */}
      <main className="relative flex min-h-screen flex-1 flex-col bg-slate-50">
        <header className="flex items-center justify-between gap-3 p-4 sm:p-6">
          <div className="flex items-center gap-2.5 lg:invisible">
            <PlatformLogoMark size="sm" />
            <div className="leading-tight">
              <p className="text-base font-bold text-slate-900">{PLATFORM_NAME}</p>
              <p className="text-[11px] text-slate-500">{t.platformTagline}</p>
            </div>
          </div>
          <LanguageSwitcher />
        </header>

        <div className="flex flex-1 items-center justify-center px-4 pb-6 sm:px-6">
          <div className="w-full max-w-md">
            <div className="rounded-2xl bg-white p-6 shadow-xl shadow-slate-200/70 ring-1 ring-slate-900/5 sm:p-8">
              <div className="mb-6 space-y-1.5">
                <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
                {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
              </div>
              <div className="space-y-4">{children}</div>
            </div>
            <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck size={14} className="text-emerald-600" />
              {t.secureConnection}
            </p>
          </div>
        </div>

        <footer className="p-4 lg:hidden">
          <PoweredBy tone="dark" />
        </footer>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Institution (its own admin domain)                                  */
/* ------------------------------------------------------------------ */

/**
 * The institution's logo inside a white tile. Renders NOTHING when there is
 * no logo (or it fails to load) — no first-letter placeholder; the name alone
 * carries the brand then.
 */
function InstitutionLogo({ src, className }: { src: string | null | undefined; className: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden bg-white ${className}`}>
      <img
        src={src}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full select-none object-contain"
      />
    </div>
  );
}

function InstitutionShell({ institution, title, subtitle, children }: AuthShellProps & { institution: AdminDomain }) {
  const t = useText(authText);
  const websiteHost = institution.website?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const features = [
    { icon: Users, label: t.featStudents },
    { icon: CalendarCheck, label: t.featAttendance },
    { icon: BookOpenCheck, label: t.featExams },
    { icon: Wallet, label: t.featAccounts },
  ];

  const websiteLink = (tone: "light" | "dark") =>
    institution.website ? (
      <a
        href={institution.website}
        target="_blank"
        rel="noopener noreferrer"
        className={
          tone === "light"
            ? "inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white ring-1 ring-white/20 backdrop-blur-sm transition hover:bg-white/20"
            : "mx-auto flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:text-indigo-700 hover:ring-indigo-200"
        }
      >
        <ExternalLink size={tone === "light" ? 15 : 13} />
        {t.visitWebsite}
        {websiteHost && <span className={tone === "light" ? "text-white/60" : "text-slate-400"}>· {websiteHost}</span>}
      </a>
    ) : null;

  return (
    <div className="flex min-h-screen bg-white">
      {/* Brand panel - desktop only */}
      <aside className="relative hidden w-[46%] shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-emerald-900 p-10 text-white lg:flex xl:w-1/2 xl:p-14">
        <PatternBackdrop id="institution-pattern" />
        <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -start-24 h-[28rem] w-[28rem] rounded-full bg-emerald-400/15 blur-3xl" />
        {institution.logo && (
          <img
            src={institution.logo}
            alt=""
            aria-hidden="true"
            draggable={false}
            onError={(e) => (e.currentTarget.style.display = "none")}
            className="pointer-events-none absolute -end-24 bottom-0 h-[70%] select-none object-contain opacity-[0.05] grayscale invert"
          />
        )}

        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-emerald-100 ring-1 ring-white/15 backdrop-blur-sm">
            <ShieldCheck size={14} />
            {t.adminPanel}
          </span>
        </div>

        <div className="relative max-w-lg">
          <InstitutionLogo
            src={institution.logo}
            className="mb-7 h-24 w-24 rounded-3xl p-2.5 shadow-2xl shadow-black/30 ring-4 ring-white/10"
          />
          <h2 className="text-3xl font-bold leading-snug xl:text-4xl">{institution.name}</h2>
          {institution.address && (
            <p className="mt-3 flex items-start gap-2 text-sm text-indigo-100/80">
              <MapPin size={16} className="mt-0.5 shrink-0" />
              <span>{institution.address}</span>
            </p>
          )}
          <div className="mt-6 h-1 w-16 rounded-full bg-gradient-to-r from-emerald-400 to-indigo-400" />
          <p className="mt-6 text-base leading-relaxed text-slate-200/80">{t.instIntro}</p>

          <ul className="mt-8 grid grid-cols-2 gap-3">
            {features.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="flex items-center gap-3 rounded-xl bg-white/[0.06] px-3.5 py-3 ring-1 ring-white/10 backdrop-blur-sm"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400/30 to-indigo-400/30">
                  <Icon size={18} strokeWidth={1.8} />
                </span>
                <span className="text-[13px] font-medium leading-snug">{label}</span>
              </li>
            ))}
          </ul>

          {institution.website && <div className="mt-8">{websiteLink("light")}</div>}
        </div>

        <div className="relative flex items-center justify-between gap-4 text-xs text-slate-300/60">
          <span>
            © {new Date().getFullYear()} {institution.name}
          </span>
          <span>
            {t.poweredBy} <span className="font-semibold text-slate-200/80">{VENDOR_NAME}</span>
          </span>
        </div>
      </aside>

      {/* Form side */}
      <main className="relative flex min-h-screen flex-1 flex-col overflow-hidden bg-slate-50">
        <div aria-hidden="true" className="pointer-events-none absolute -end-40 -top-40 hidden h-96 w-96 rounded-full bg-indigo-200/40 blur-3xl lg:block" />

        {/* Mobile/tablet brand hero (the desktop side panel is hidden there):
            the full institution name, large and wrapping - never truncated. */}
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-emerald-900 px-5 pb-24 pt-4 text-white lg:hidden">
          <PatternBackdrop id="institution-pattern-mobile" />
          <div aria-hidden="true" className="pointer-events-none absolute -end-20 -top-20 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -start-16 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl" />

          <div className="relative flex justify-end">
            <LanguageSwitcher />
          </div>

          <div className="relative mx-auto mt-4 flex max-w-md flex-col items-center text-center">
            <InstitutionLogo
              src={institution.logo}
              className="mb-4 h-20 w-20 rounded-2xl p-2 shadow-2xl shadow-black/30 ring-4 ring-white/10"
            />
            <h2 className="text-[26px] font-bold leading-snug [text-wrap:balance] sm:text-3xl">{institution.name}</h2>
            {institution.address && (
              <p className="mt-2 flex items-start justify-center gap-1.5 text-sm text-indigo-100/80">
                <MapPin size={15} className="mt-0.5 shrink-0" />
                <span>{institution.address}</span>
              </p>
            )}
            <div className="mt-4 h-1 w-14 rounded-full bg-gradient-to-r from-emerald-400 to-indigo-400" />
          </div>
        </div>

        <header className="relative hidden items-center justify-end gap-3 p-6 lg:flex">
          <LanguageSwitcher />
        </header>

        <div className="relative -mt-16 flex flex-1 items-start justify-center px-4 pb-6 sm:px-6 lg:mt-0 lg:items-center">
          <div className="w-full max-w-md">
            <div className="rounded-3xl bg-white p-6 shadow-2xl shadow-slate-900/10 ring-1 ring-slate-900/5 sm:p-9">
              <div className="mb-7">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
                  <ShieldCheck size={13} />
                  {t.adminPanel}
                </span>
                <h1 className="mt-4 text-2xl font-bold text-slate-900 sm:text-[26px]">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
              </div>
              <div className="space-y-4">{children}</div>
            </div>

            <div className="mt-6 space-y-3">
              <div className="lg:hidden">{websiteLink("dark")}</div>
              <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck size={14} className="text-emerald-600" />
                {t.secureConnection}
              </p>
            </div>
          </div>
        </div>

        <footer className="relative p-4 lg:hidden">
          <PoweredBy tone="dark" />
        </footer>
      </main>
    </div>
  );
}
