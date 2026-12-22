import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Globe,
  MailCheck,
  MessageSquareText,
  MonitorPlay,
  Phone,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import DemoBookingForm from "./DemoBookingForm";
import PlatformSiteLayout, { PRICING_PATH } from "./PlatformSiteLayout";
import { useDocumentTitle } from "./useDocumentTitle";
import { demoPageText } from "./demo-page.text";
import { useDemoPlanStore } from "./demo-plan.store";
import { usePlatformContact, whatsappLink } from "./landingContact";
import { trackDemoView } from "./leadTracking";

const MODULE_ICONS: LucideIcon[] = [UserPlus, CalendarCheck, ClipboardList, Wallet, MessageSquareText, Globe];
const STEP_ICONS: LucideIcon[] = [ClipboardList, MailCheck, MonitorPlay];

/** Pricing links carry the chosen plan as ?plan=<id|custom>&students=<n>, so
 * the form is pre-filled even when the link is opened in a new tab. */
function usePlanFromQuery() {
  const [params] = useSearchParams();
  const choose = useDemoPlanStore((s) => s.choose);
  useEffect(() => {
    const plan = params.get("plan");
    const students = Number(params.get("students"));
    const studentCount = Number.isSafeInteger(students) && students > 0 ? students : null;
    const planId = plan && plan !== "custom" && /^\d+$/.test(plan) ? Number(plan) : null;
    if (planId == null && plan !== "custom" && studentCount == null) return;
    choose({ planId, studentCount, custom: plan === "custom" });
    // Only the URL the visitor arrived with matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function scrollToForm() {
  const card = document.getElementById("demo-form-card");
  if (!card) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  card.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  window.setTimeout(
    () => (card.querySelector("input[name='name']") as HTMLInputElement | null)?.focus({ preventScroll: true }),
    reduced ? 0 : 450,
  );
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center rounded-full border border-emerald-600/20 bg-emerald-50 px-4 py-1.5 text-sm font-semibold tracking-wide text-emerald-700">
        {eyebrow}
      </span>
      <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      {body && <p className="mt-3 text-lg leading-7 text-slate-600">{body}</p>}
    </div>
  );
}

export default function DemoBookingPage() {
  const t = useText(demoPageText);
  const contact = usePlatformContact();
  const lang = useLang();
  const navigate = useNavigate();
  const formCard = useRef<HTMLDivElement>(null);
  const [showStickyCta, setShowStickyCta] = useState(false);

  useDocumentTitle(t.pageTitle);
  usePlanFromQuery();

  useEffect(() => {
    // Arriving from the landing page's pricing keeps its scroll position otherwise.
    window.scrollTo(0, 0);
    trackDemoView();
  }, []);

  // Mobile: a bottom "book a demo" bar appears once the form is off-screen.
  useEffect(() => {
    const card = formCard.current;
    if (!card) return;
    const observer = new IntersectionObserver(([entry]) => setShowStickyCta(!entry.isIntersecting), {
      threshold: 0,
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  return (
    <PlatformSiteLayout showContactFab={false} mobileBottomBar>
      {/* ---------------- Hero + form ---------------- */}
      <section className="relative overflow-hidden bg-[#0b1220]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -end-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-emerald-500/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -start-32 bottom-0 h-80 w-80 rounded-full bg-teal-400/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl gap-8 px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-[1fr_1.05fr] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:pb-24 lg:pt-16">
          {/* Intro: first on every screen size */}
          <div className="lg:col-start-1 lg:row-start-1">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-1.5 text-sm font-semibold text-emerald-300">
              <Sparkles size={14} aria-hidden="true" />
              {t.heroEyebrow}
            </span>
            <h1 className="mt-5 text-3xl font-extrabold leading-[1.25] tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.2]">
              {t.heroTitle1}
              <span className="block bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                {t.heroTitle2}
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-slate-300">{t.heroBody}</p>
          </div>

          {/* Form: second on mobile, right column on desktop */}
          <div
            ref={formCard}
            id="demo-form-card"
            className="scroll-mt-24 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          >
            <div className="rounded-3xl bg-white p-5 shadow-2xl shadow-black/30 ring-1 ring-white/10 sm:p-8">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold uppercase tracking-[0.16em] text-emerald-600">{t.formEyebrow}</p>
                  <h2 className="mt-2 text-3xl font-extrabold text-slate-900">{t.formTitle}</h2>
                  <p className="mt-2 text-base leading-6 text-slate-500">{t.formBody}</p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700 ring-1 ring-emerald-100">
                  {t.free}
                </span>
              </div>
              <DemoBookingForm
                onSuccess={() => navigate("/demo/thank-you", { state: { submitted: true } })}
              />
            </div>
          </div>

          {/* Benefits + trust: below the form on mobile */}
          <div className="lg:col-start-1 lg:row-start-2">
            <ul className="space-y-3.5">
              {t.benefits.map((text) => (
                <li key={text} className="flex items-start gap-3 text-[17px] leading-7 text-slate-200">
                  <CheckCircle2 size={20} aria-hidden="true" className="mt-1 shrink-0 text-emerald-400" />
                  {text}
                </li>
              ))}
            </ul>

            <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-sm font-semibold uppercase tracking-wide text-slate-400">{t.typesLabel}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {t.types.map((type) => (
                  <span key={type} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-base font-medium text-white ring-1 ring-white/10">
                    <BookOpen size={14} aria-hidden="true" className="text-emerald-400" />
                    {type}
                  </span>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-base text-slate-300">
                {t.trust.map((item) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={15} aria-hidden="true" className="text-emerald-400" />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- What you'll see ---------------- */}
      <section className="bg-slate-50 px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
        <SectionHeading eyebrow={t.seeEyebrow} title={t.seeTitle} body={t.seeBody} />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.modules.map((module, i) => {
            const Icon = MODULE_ICONS[i];
            return (
              <div key={module.title} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white">
                  <Icon size={20} aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-slate-900">{module.title}</h3>
                <p className="mt-1.5 text-base leading-6 text-slate-600">{module.desc}</p>
              </div>
            );
          })}
        </div>
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section className="border-y border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading eyebrow={t.stepsEyebrow} title={t.stepsTitle} />
          <div className="relative mt-12">
          <div aria-hidden="true" className="absolute start-[16.6%] end-[16.6%] top-7 hidden h-px bg-gradient-to-r from-emerald-200 via-emerald-400 to-emerald-200 md:block" />
          <ol className="relative grid gap-8 md:grid-cols-3 md:gap-6">
            {t.steps.map((step, i) => {
              const Icon = STEP_ICONS[i];
              return (
                <li key={step.title} className="relative flex flex-col items-center text-center">
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/25">
                    <Icon size={22} aria-hidden="true" />
                    <span className="absolute -end-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0b1220] text-sm font-bold text-white ring-2 ring-white">
                      {localizeDigits(i + 1, lang)}
                    </span>
                  </span>
                  <h3 className="mt-5 text-xl font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-1.5 max-w-xs text-base leading-6 text-slate-600">{step.desc}</p>
                </li>
              );
            })}
          </ol>
          </div>
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
            >
              {t.bookNow}
              <ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />
            </button>
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section className="bg-slate-50 px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-3xl">
        <SectionHeading eyebrow={t.faqEyebrow} title={t.faqTitle} />
        <div className="mt-10 space-y-3">
          {t.faq.map((item) => (
            <details
              key={item.q}
              className="group rounded-2xl border border-slate-200 bg-white px-5 shadow-sm open:border-emerald-200 open:shadow-md"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-400 transition group-open:rotate-180 group-open:text-emerald-600" />
              </summary>
              <p className="pb-5 text-base leading-7 text-slate-600">{item.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-center">
          <Link to={PRICING_PATH} className="inline-flex items-center gap-1.5 text-base font-semibold text-emerald-700 hover:text-emerald-600">
            {t.seePricing}
            <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        </p>
        </div>
      </section>

      {/* ---------------- Final CTA ---------------- */}
      <section className="bg-slate-50 px-4 pb-24 sm:px-6 lg:pb-20">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 px-6 py-12 text-center shadow-xl shadow-emerald-900/20 sm:px-12">
          <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
          <h2 className="relative text-3xl font-extrabold text-white sm:text-3xl">{t.finalTitle}</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-lg leading-7 text-emerald-50">{t.finalBody}</p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-base font-bold text-emerald-700 shadow-lg transition hover:bg-emerald-50"
            >
              {t.bookNow}
              <ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />
            </button>
            <a
              href={`tel:${contact.phoneDisplay}`}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-base font-bold text-white transition hover:bg-white/10"
            >
              <Phone size={16} aria-hidden="true" />
              <span dir="ltr">{contact.phoneDisplay}</span>
            </a>
            <a
              href={whatsappLink(contact.phoneIntl, t.whatsappMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-6 py-3 text-base font-bold text-white transition hover:brightness-95"
            >
              <FaWhatsapp size={18} aria-hidden="true" />
              WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* ---------------- Mobile sticky CTA ---------------- */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur transition-transform duration-300 lg:hidden ${
          showStickyCta ? "translate-y-0" : "pointer-events-none translate-y-full"
        }`}
        aria-hidden={!showStickyCta}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            tabIndex={showStickyCta ? 0 : -1}
            onClick={scrollToForm}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-bold text-white shadow-lg shadow-emerald-600/20"
          >
            {t.bookNow}
            <ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />
          </button>
          <a
            href={`tel:${contact.phoneDisplay}`}
            tabIndex={showStickyCta ? 0 : -1}
            aria-label={t.call}
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 text-emerald-700"
          >
            <Phone size={20} aria-hidden="true" />
          </a>
          <a
            href={whatsappLink(contact.phoneIntl, t.whatsappMessage)}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={showStickyCta ? 0 : -1}
            aria-label="WhatsApp"
            className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#25D366] text-white"
          >
            <FaWhatsapp size={22} aria-hidden="true" />
          </a>
        </div>
      </div>
    </PlatformSiteLayout>
  );
}
