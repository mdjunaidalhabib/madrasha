import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, CheckCircle2, Globe, GraduationCap, ShieldCheck } from "lucide-react";
import { formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getPublicPricing, type PublicPricing } from "../../services/publicPlansApi";
import { landingText } from "./landing.text";
import { pricingQuickChoices } from "./pricing-selection";
import { DEMO_PATH } from "./demo-link";
import { PRICING_PATH } from "./PlatformSiteLayout";

const lowestPrice = (plans: PublicPricing["plans"]) => {
  const prices = plans.map((plan) => plan.price).filter((price): price is number => price != null && price > 0);
  return prices.length ? Math.min(...prices) : null;
};

/** Home-page summary of plans & pricing; the full catalogue lives on /pricing.
 * Every price shown comes from the public plans API, nothing is hard-coded. */
export default function PricingTeaser() {
  const page = useText(landingText);
  const t = page.pricingPreview;
  const lang = useLang();
  const [data, setData] = useState<PublicPricing | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getPublicPricing(controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const fullPlans = useMemo(() => (data?.plans ?? []).filter((p) => p.servicePackage !== "WEBSITE_ONLY"), [data]);
  const websitePlans = useMemo(() => (data?.plans ?? []).filter((p) => p.servicePackage === "WEBSITE_ONLY"), [data]);
  const fullFrom = lowestPrice(fullPlans);
  const websiteFrom = lowestPrice(websitePlans);
  const counts = pricingQuickChoices(fullPlans).slice(0, 4);
  const money = (value: number) => `৳${formatNumber(value, lang)}`;
  const loading = !data && !failed;

  return (
    <section id="pricing-preview" aria-labelledby="pricing-preview-heading" className="bg-white py-20">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-600/20 bg-emerald-50 px-4 py-1.5 text-sm font-semibold tracking-wide text-emerald-700">
            {t.eyebrow}
          </span>
          <h2 id="pricing-preview-heading" className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {t.title}
          </h2>
          <p className="mt-3 max-w-xl text-lg leading-7 text-slate-600">{t.body}</p>
          <ul className="mt-6 space-y-3">
            {t.points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[17px] text-slate-700">
                <CheckCircle2 size={19} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />
                {point}
              </li>
            ))}
            {data && (
              <li className="flex items-start gap-3 text-[17px] font-semibold text-emerald-800">
                <ShieldCheck size={19} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />
                {t.refund(formatNumber(data.refundDays, lang))}
              </li>
            )}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={PRICING_PATH}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700"
            >
              {t.viewAll}
              <ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />
            </a>
            <a
              href={DEMO_PATH}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-6 py-3.5 text-base font-bold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
            >
              {page.bookDemo}
            </a>
          </div>
        </div>

        {/* Price card */}
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-emerald-100 via-white to-teal-50 blur-xl" />
          <div className="relative overflow-hidden rounded-3xl bg-[#0b1220] p-7 text-white shadow-2xl shadow-slate-900/20 sm:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute -end-20 -top-20 h-64 w-64 rounded-full bg-emerald-500/20 blur-3xl" />

            <div className="relative" aria-live="polite">
              <p className="flex items-center gap-2 text-base font-semibold text-emerald-300">
                <GraduationCap size={17} aria-hidden="true" />
                {t.fullSoftware}
              </p>
              {loading ? (
                <div className="mt-3 h-12 w-56 animate-pulse rounded-xl bg-white/10 motion-reduce:animate-none" />
              ) : fullFrom != null ? (
                <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-base text-slate-400">{t.startsFrom}</span>
                  <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">{money(fullFrom)}</span>
                  <span className="text-base text-slate-400">{t.perYear}</span>
                </p>
              ) : (
                <p className="mt-3 text-base leading-6 text-slate-300">{t.priceUnavailable}</p>
              )}
              {data && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-400">
                  <BadgeCheck size={14} aria-hidden="true" className="text-emerald-400" />
                  {t.upTo(formatNumber(data.maxPlanStudents, lang))}
                </p>
              )}
            </div>

            {counts.length > 0 && (
              <div className="relative mt-7 border-t border-white/10 pt-6">
                <p className="text-sm font-semibold uppercase tracking-wide text-slate-400">{t.pickCount}</p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {counts.map((count) => (
                    <a
                      key={count}
                      href={`${PRICING_PATH}?students=${count}`}
                      className="group flex items-center justify-between rounded-xl bg-white/[0.06] px-4 py-3 text-base font-semibold text-white ring-1 ring-white/10 transition hover:bg-emerald-500/15 hover:ring-emerald-400/40"
                    >
                      {t.students(formatNumber(count, lang))}
                      <ArrowRight size={15} aria-hidden="true" className="text-slate-500 transition group-hover:text-emerald-300 rtl:rotate-180" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {websiteFrom != null && (
              <a
                href={PRICING_PATH}
                className="relative mt-6 flex items-center justify-between gap-3 rounded-xl border border-white/10 px-4 py-3 text-base transition hover:border-emerald-400/40"
              >
                <span className="flex items-center gap-2 text-slate-300">
                  <Globe size={16} aria-hidden="true" className="text-emerald-400" />
                  {t.websiteOnly}
                </span>
                <span className="font-bold text-white">
                  {t.startsFrom} {money(websiteFrom)}
                </span>
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
