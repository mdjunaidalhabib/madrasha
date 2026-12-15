import { Mail, MapPin, Phone, Wrench } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { websiteText } from "./website.text";

export interface WebsiteUnavailableInstitution {
  name?: string | null;
  address?: string | null;
  logo_url?: string | null;
  phones?: string[];
  emails?: string[];
}

/**
 * Public site switched off (suspended, plan lapsed, or turned off by the
 * institution). Visitors only see a calm "back soon" page with the
 * institution's own public name, logo and contact - never the reason.
 */
export default function WebsiteMaintenancePage({ institution }: { institution: WebsiteUnavailableInstitution | null }) {
  const t = useText(websiteText);
  const phones = (institution?.phones ?? []).filter(Boolean);
  const emails = (institution?.emails ?? []).filter(Boolean);
  const hasContact = phones.length > 0 || emails.length > 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 px-4 py-10">
      <main className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
        {institution?.logo_url ? (
          <img src={institution.logo_url} alt="" className="mx-auto h-20 w-20 rounded-2xl object-contain" />
        ) : (
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Wrench size={28} aria-hidden="true" />
          </span>
        )}
        {institution?.name && <p className="mt-4 text-lg font-bold text-slate-900">{institution.name}</p>}
        {institution?.address && (
          <p className="mt-1 flex items-center justify-center gap-1 text-sm text-slate-500">
            <MapPin size={14} className="shrink-0" aria-hidden="true" />
            {institution.address}
          </p>
        )}

        <div className="mx-auto my-6 h-px w-16 bg-slate-200" />

        <h1 className="text-xl font-bold text-slate-800">{t.maintenanceHeading}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {hasContact ? t.maintenanceText : t.maintenanceTextNoContact}
        </p>

        {hasContact && (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {phones.map((phone) => (
              <a
                key={phone}
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                dir="ltr"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <Phone size={15} aria-hidden="true" />
                {phone}
              </a>
            ))}
            {emails.map((email) => (
              <a
                key={email}
                href={`mailto:${email}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <Mail size={15} aria-hidden="true" />
                {email}
              </a>
            ))}
          </div>
        )}

        <p className="mt-6 text-xs text-slate-400">{t.maintenanceThanks}</p>
      </main>
    </div>
  );
}
