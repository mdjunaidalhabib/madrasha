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

function InstitutionShell({ institution, title, subtitle, children }: AuthShellProps & { institution: AdminDomain }) {
  const t = useText(authText);
  const initial = institution.name.trim().charAt(0);
  const websiteHost = institution.website?.replace(/^https?:\/\//, "");

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-100">
      {/* Top brand band */}
      <div className="absolute inset-x-0 top-0 h-[44vh] min-h-[300px] overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-900">
        <PatternBackdrop id="institution-pattern" />
        {institution.logo && (
          <img
            src={institution.logo}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute -end-16 top-1/2 h-[130%] -translate-y-1/2 select-none object-contain opacity-[0.06] grayscale invert"
          />
        )}
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-100/10 to-transparent" />
      </div>

      <div className="absolute end-4 top-4 z-10">
        <LanguageSwitcher />
      </div>

      <div className="relative z-[1] flex min-h-screen flex-col items-center px-4 pb-6 pt-[12vh] sm:pt-[14vh]">
        <div className="w-full max-w-md">
          <div className="rounded-3xl bg-white px-6 pb-8 shadow-2xl shadow-slate-900/25 ring-1 ring-black/5 sm:px-8">
            {/* Logo medallion overlapping the band */}
            <div className="-mt-12 flex justify-center">
              <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-white p-2 shadow-lg ring-4 ring-white">
                <LogoImage
                  src={institution.logo}
                  className="h-full w-full object-contain"
                  fallback={
                    <span className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-emerald-600 text-3xl font-bold text-white">
                      {initial}
                    </span>
                  }
                />
              </div>
            </div>

            <div className="mt-4 text-center">
              <h1 className="text-xl font-bold leading-snug text-slate-900 sm:text-2xl">{institution.name}</h1>
              {institution.address && (
                <p className="mt-1.5 flex items-start justify-center gap-1 text-xs text-slate-500">
                  <MapPin size={13} className="mt-0.5 shrink-0" />
                  <span>{institution.address}</span>
                </p>
              )}
            </div>

            <div className="my-6 flex items-center gap-3">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700">{title}</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            {subtitle && <p className="-mt-3 mb-5 text-center text-xs text-slate-500">{subtitle}</p>}

            <div className="space-y-4">{children}</div>
          </div>

          <div className="mt-6 space-y-3">
            {institution.website && (
              <a
                href={institution.website}
                target="_blank"
                rel="noopener noreferrer"
                className="mx-auto flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:text-indigo-700 hover:ring-indigo-200"
              >
                <ExternalLink size={13} />
                {t.visitWebsite}
                {websiteHost && <span className="text-slate-400">· {websiteHost}</span>}
              </a>
            )}
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck size={13} className="text-emerald-600" />
              {t.secureConnection}
            </p>
            <PoweredBy tone="dark" />
          </div>
        </div>
      </div>
    </div>
  );
}
