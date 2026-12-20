import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import {
  Users,
  UserPlus,
  CalendarCheck,
  ClipboardList,
  Wallet,
  BarChart3,
  MessageSquareText,
  Settings,
  Clock,
  ShieldCheck,
  LayoutDashboard,
  Users2,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  PlayCircle,
  Wrench,
  Rocket,
  PhoneCall,
  BookOpen,
  School,
  Baby,
  Building2,
  Sparkles,
  TrendingUp,
  BellRing,
} from "lucide-react";
import DemoCtaBand from "./DemoCtaBand";
import PricingTeaser from "./PricingTeaser";
import PlatformSiteLayout, { PRICING_PATH } from "./PlatformSiteLayout";
import { DEMO_PATH } from "./demo-link";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { landingText } from "./landing.text";


const FEATURE_ICONS = [Users, Users2, UserPlus, CalendarCheck, ClipboardList, Wallet, BarChart3, MessageSquareText, Settings];
const WHY_ICONS = [Clock, ShieldCheck, BarChart3, ShieldCheck, LayoutDashboard, Users2];
const STEP_ICONS = [UserPlus, Settings, ClipboardList, Users2, LayoutDashboard];
const SERVICE_ICONS = [PhoneCall, PlayCircle, Wrench, FileCheck2, Rocket];
const INSTITUTION_ICONS = [BookOpen, School, Building2, Baby];
const MOCK_STAT_ICONS = [Users, CalendarCheck, Wallet];
// Sample weekly attendance (%) drawn in the hero's dashboard illustration.
const MOCK_BARS = [88, 94, 91, 97, 93, 96];

/** Product illustration for the hero: a small dashboard with sample data. */
function HeroDashboardMock() {
  const t = useText(landingText);
  return (
    <div className="relative" aria-hidden="true">
      <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-4 shadow-2xl shadow-black/40 backdrop-blur-sm sm:p-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
          </div>
          <span className="rounded-md bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-400">{t.mockUrl}</span>
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{t.mockSample}</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
          {t.mockStats.map((stat, i) => {
            const Icon = MOCK_STAT_ICONS[i];
            return (
              <div key={stat.label} className="rounded-xl bg-white/[0.06] p-3 ring-1 ring-white/5">
                <Icon size={16} className="text-emerald-400" />
                <p className="mt-2 text-lg font-extrabold text-white sm:text-lg">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] text-slate-400 sm:text-[11px]">{stat.label}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-[1.3fr_1fr]">
          <div className="rounded-xl bg-white/[0.06] p-3.5 ring-1 ring-white/5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-200">{t.mockChartTitle}</p>
              <TrendingUp size={14} className="text-emerald-400" />
            </div>
            <div className="mt-3 flex h-24 items-end gap-2">
              {MOCK_BARS.map((value, i) => (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div
                    className={`w-full rounded-t-md ${i === MOCK_BARS.length - 1 ? "bg-emerald-400" : "bg-emerald-400/35"}`}
                    style={{ height: `${(value - 80) * 4.5}%` }}
                  />
                  <span className="text-[10px] text-slate-500">{t.mockDays[i]}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="hidden rounded-xl bg-white/[0.06] p-3.5 ring-1 ring-white/5 sm:block">
            <p className="text-sm font-semibold text-slate-200">{t.mockActivityTitle}</p>
            <ul className="mt-3 space-y-2.5">
              {t.mockActivity.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs leading-4 text-slate-300">
                  <CheckCircle2 size={13} className="mt-px shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -start-4 hidden rounded-2xl bg-emerald-600 px-4 py-3 text-white shadow-xl shadow-emerald-900/40 sm:block">
        <p className="text-xs font-medium text-emerald-100">{t.resultReady}</p>
        <p className="text-base font-bold">{t.oneClickReport}</p>
      </div>
      <div className="absolute -bottom-5 -end-3 hidden items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-slate-900 shadow-xl sm:flex">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <BellRing size={15} />
        </span>
        <span className="text-sm font-bold">{t.smsSent}</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   Design tokens for this page:
   - ink        slate-900 (headings on light surfaces)
   - emerald    #059669  (primary brand — trust / growth)
   - emerald-dk #047857
   - gold       #c98a2c  (muted calligraphic accent, used sparingly)
   - surface    slate-50 / white cards on light sections
--------------------------------------------------------- */

function SectionEyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-600/20 bg-emerald-50 px-4 py-1.5 text-sm font-semibold tracking-wide text-emerald-700">
      {children}
    </div>
  );
}

function FeatureCard({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="group rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white">
        {icon}
      </div>
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-base leading-6 text-slate-600">{desc}</p>
    </div>
  );
}

function InstitutionCard({
  icon,
  title,
  desc,
  points,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  points: string[];
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-100 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white">
        {icon}
      </div>
      <h3 className="text-xl font-bold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-base leading-6 text-slate-600">{desc}</p>
      <ul className="mt-4 space-y-2 text-base text-slate-700">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WhyCard({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="flex gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
        {icon}
      </div>
      <div>
        <h3 className="font-bold text-slate-900">{title}</h3>
        <p className="mt-1 text-base leading-6 text-slate-600">{desc}</p>
      </div>
    </div>
  );
}

function StepItem({
  index,
  icon,
  title,
  desc,
  isLast,
}: {
  index: string;
  icon: ReactNode;
  title: string;
  desc: string;
  isLast?: boolean;
}) {
  const t = useText(landingText);
  return (
    <div className="relative flex gap-5">
      <div className="flex flex-col items-center">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 font-bold text-white shadow-md shadow-emerald-600/20">
          {icon}
        </div>
        {!isLast && <div className="mt-2 w-px flex-1 bg-emerald-200" />}
      </div>
      <div className="pb-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-600">
          {t.step(index)}
        </p>
        <h3 className="mt-1 text-xl font-bold text-slate-900">{title}</h3>
        <p className="mt-1.5 max-w-xl text-base leading-6 text-slate-600">{desc}</p>
      </div>
    </div>
  );
}

export default function PlatformLandingPage() {
  const t = useText(landingText);
  const lang = useLang();
  const { hash } = useLocation();

  // Coming from another EMS page with "/#section": scroll there once the
  // sections exist; otherwise start at the top.
  useEffect(() => {
    const id = decodeURIComponent(hash.slice(1));
    if (!id) {
      window.scrollTo(0, 0);
      return;
    }
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 60);
    return () => window.clearTimeout(timer);
  }, [hash]);

  return (
    <PlatformSiteLayout>
      {/* ---------------- Hero ---------------- */}
      <section id="top" className="relative overflow-hidden bg-[#0b1220]">
        {/* subtle geometric backdrop */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -end-40 -top-40 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -start-32 bottom-0 h-72 w-72 rounded-full bg-emerald-500/10 blur-3xl"
        />

        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-8 sm:px-6 sm:py-16 lg:grid-cols-2 lg:items-center lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-1.5 text-sm font-semibold text-emerald-300">
              <Sparkles size={14} />
              {t.heroEyebrow}
            </span>
            <h1 className="mt-5 text-3xl font-extrabold leading-[1.25] tracking-tight text-white sm:text-4xl sm:leading-[1.15] lg:text-5xl">
              {t.heroLine1}
              <span className="block bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                {t.heroLine2}
              </span>
            </h1>

            <p className="mt-5 max-w-lg text-lg leading-7 text-slate-300">
              {t.heroBody}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href={DEMO_PATH}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
              >
                {t.bookDemo}
                <ArrowRight size={16} className="rtl:rotate-180" />
              </a>
              <a
                href={PRICING_PATH}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-6 py-3.5 text-base font-bold text-white transition hover:bg-white/5"
              >
                {t.seePricing}
              </a>
            </div>

            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-base text-slate-400">
              {t.badges.map((badge) => (
                <div key={badge} className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-400" />
                  {badge}
                </div>
              ))}
            </div>
          </div>

          {/* Product glimpse: sample dashboard */}
          <HeroDashboardMock />
        </div>
      </section>

      {/* ---------------- Institution types ---------------- */}
      <section id="institutions" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <SectionEyebrow>{t.institutionsEyebrow}</SectionEyebrow>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {t.institutionsTitle}
            </h2>
            <p className="mt-3 text-base leading-7 text-slate-600">{t.institutionsBody}</p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {t.institutions.map((card, i) => {
              const Icon = INSTITUTION_ICONS[i];
              return (
                <InstitutionCard
                  key={card.title}
                  icon={<Icon size={22} />}
                  title={card.title}
                  desc={card.desc}
                  points={card.points}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------------- About ---------------- */}
      <section id="about" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <SectionEyebrow>{t.aboutEyebrow}</SectionEyebrow>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {t.aboutTitle}
          </h2>
          <p className="mt-3 text-base leading-7 text-slate-600">
            {t.aboutBody}
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.features.map((card, i) => {
            const Icon = FEATURE_ICONS[i];
            return <FeatureCard key={card.title} icon={<Icon size={20} />} title={card.title} desc={card.desc} />;
          })}
        </div>
      </section>

      {/* ---------------- Why Choose ---------------- */}
      <section id="why" className="relative overflow-hidden bg-slate-50 py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute end-0 top-0 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl"
        />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-4 py-1.5 text-sm font-semibold tracking-wide text-emerald-700">
              {t.whyEyebrow}
            </div>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {t.whyTitle}
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {t.why.map((card, i) => {
              const Icon = WHY_ICONS[i];
              return <WhyCard key={card.title} icon={<Icon size={20} />} title={card.title} desc={card.desc} />;
            })}
          </div>
        </div>
      </section>

      {/* ---------------- Getting Started ---------------- */}
      <section id="getting-started" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <SectionEyebrow>{t.startEyebrow}</SectionEyebrow>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {t.startTitle}
          </h2>
          <p className="mt-3 text-base leading-7 text-slate-600">
            {t.startBody}
          </p>
        </div>

        <div className="mx-auto mt-12 max-w-2xl">
          {t.steps.map((step, i) => {
            const Icon = STEP_ICONS[i];
            return (
              <StepItem
                key={step.title}
                index={localizeDigits(i + 1, lang)}
                icon={<Icon size={18} />}
                title={step.title}
                desc={step.desc}
                isLast={i === t.steps.length - 1}
              />
            );
          })}
        </div>
      </section>

      {/* ---------------- How to Get This Service ---------------- */}
      <section id="service" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <SectionEyebrow>{t.serviceEyebrow}</SectionEyebrow>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {t.serviceTitle}
            </h2>
            <p className="mt-3 text-base leading-7 text-slate-600">
              {t.serviceBody}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {t.service.map((card, i) => {
              const Icon = SERVICE_ICONS[i];
              return { ...card, icon: <Icon size={20} /> };
            }).map((s, i) => (
              <div
                key={s.title}
                className="relative rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
              >
                <span className="absolute end-4 top-4 text-3xl font-extrabold text-slate-100">
                  {localizeDigits(i + 1, lang)}
                </span>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  {s.icon}
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 text-center">
            <a
              href={DEMO_PATH}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700"
            >
              {t.bookDemo}
              <ArrowRight size={16} className="rtl:rotate-180" />
            </a>
          </div>
        </div>
      </section>

      {/* ---------------- Plans & pricing (summary; full page: /pricing) ---------------- */}
      <PricingTeaser />

      <DemoCtaBand />
    </PlatformSiteLayout>
  );
}
