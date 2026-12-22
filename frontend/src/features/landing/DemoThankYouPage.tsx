import { useEffect, useRef } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import PlatformSiteLayout from "./PlatformSiteLayout";
import { useDocumentTitle } from "./useDocumentTitle";
import { demoPageText } from "./demo-page.text";
import { usePlatformContact, whatsappLink } from "./landingContact";
import { trackDemoLead, trackWhatsAppContact } from "./leadTracking";

/** withEmail: the visitor gave an email (demo link is emailed); otherwise it
 * goes to their number. Older history entries have no flag = email. */
type ThanksState = { submitted?: boolean; tracked?: boolean; withEmail?: boolean } | null;

/** Reached only from a successful demo form submit, so ad platforms can count
 * a conversion on this URL. Opened directly it sends visitors to the form. */
export default function DemoThankYouPage() {
  const t = useText(demoPageText);
  const contact = usePlatformContact();
  const lang = useLang();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as ThanksState;
  const fired = useRef(false);

  useDocumentTitle(t.thanksPageTitle);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!state?.submitted || state.tracked || fired.current) return;
    fired.current = true;
    trackDemoLead();
    // A refresh keeps the page but must not count a second lead.
    navigate(".", { replace: true, state: { ...state, submitted: true, tracked: true } });
  }, [state, navigate]);

  if (!state?.submitted) return <Navigate to="/demo" replace />;
  const withEmail = state.withEmail !== false;
  const whatsappHref = whatsappLink(contact.phoneIntl, t.whatsappMessage);

  return (
    <PlatformSiteLayout>
      <section className="relative overflow-hidden bg-[#0b1220] px-4 pb-28 pt-14 text-center sm:px-6 sm:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute -end-40 -top-40 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative mx-auto max-w-2xl">
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/15 ring-8 ring-emerald-500/10">
            <CheckCircle2 size={44} aria-hidden="true" className="text-emerald-400" />
          </span>
          <h1 role="status" className="mt-6 text-3xl font-extrabold leading-tight text-white sm:text-4xl">
            {t.thanksTitle}
          </h1>
          <p className="mt-4 text-lg leading-8 text-slate-300">
            {withEmail ? t.thanksBody : t.thanksBodyNoEmail}
          </p>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={trackWhatsAppContact}
            className="mx-auto mt-7 flex min-h-14 w-full max-w-sm items-center justify-center gap-3 rounded-xl bg-[#25D366] px-5 text-lg font-bold text-white shadow-lg shadow-[#25D366]/25 transition hover:brightness-95"
          >
            <FaWhatsapp size={24} aria-hidden="true" />
            {t.thanksWhatsapp}
          </a>
        </div>
      </section>

      <section className="relative -mt-16 px-4 pb-20 sm:px-6">
        <div className="mx-auto max-w-2xl rounded-3xl bg-white p-6 shadow-xl shadow-slate-900/10 ring-1 ring-slate-200 sm:p-8">
          <h2 className="text-xl font-bold text-slate-900">{t.nextTitle}</h2>
          <ol className="mt-5 space-y-4">
            {(withEmail ? t.next : t.nextNoEmail).map((step, i) => (
              <li key={step} className="flex items-center gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-base font-bold text-white">
                  {localizeDigits(i + 1, lang)}
                </span>
                <span className="text-[17px] text-slate-700">{step}</span>
              </li>
            ))}
          </ol>

          <div className="mt-8 border-t border-slate-100 pt-6">
            <p className="text-base font-semibold text-slate-900">{t.urgent}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <a
                href={`tel:${contact.phoneDisplay}`}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-bold text-white transition hover:bg-emerald-700"
              >
                <Phone size={17} aria-hidden="true" />
                <span dir="ltr">{contact.phoneDisplay}</span>
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={trackWhatsAppContact}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-base font-bold text-white transition hover:brightness-95"
              >
                <FaWhatsapp size={19} aria-hidden="true" />
                WhatsApp
              </a>
            </div>
          </div>
        </div>
        <p className="mt-8 text-center">
          <Link to="/" className="inline-flex items-center gap-1.5 text-base font-semibold text-emerald-700 hover:text-emerald-600">
            {t.learnMore}
            <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        </p>
      </section>
    </PlatformSiteLayout>
  );
}
