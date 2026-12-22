import { ArrowRight, Phone, Sparkles } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { landingText } from "./landing.text";
import { DEMO_PATH } from "./demo-link";
import { usePlatformContact } from "./landingContact";

/** Dark "book a free demo" band, shown on the home and pricing pages
 * (the form itself lives on /demo). */
export default function DemoCtaBand() {
  const t = useText(landingText);
  const contact = usePlatformContact();
  return (
    <section id="demo" className="scroll-mt-24 px-4 py-16 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#0b1220] px-6 py-12 shadow-xl shadow-slate-900/15 sm:px-12 sm:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)",
            backgroundSize: "24px 24px",
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -end-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/25 blur-3xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-1.5 text-sm font-semibold text-emerald-300">
              <Sparkles size={14} />
              {t.ctaEyebrow}
            </span>
            <h2 className="mt-4 text-3xl font-extrabold leading-snug text-white sm:text-3xl">{t.ctaTitle}</h2>
            <p className="mt-3 max-w-xl text-lg leading-7 text-slate-300">{t.ctaBody}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-end">
            <a
              href={DEMO_PATH}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-7 py-4 text-lg font-bold text-white shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
            >
              {t.bookDemo}
              <ArrowRight size={18} className="rtl:rotate-180" />
            </a>
            <a
              href={`tel:${contact.phoneDisplay}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-7 py-4 text-base font-bold text-white transition hover:bg-white/5"
            >
              <Phone size={16} />
              <span dir="ltr">{contact.phoneDisplay}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
