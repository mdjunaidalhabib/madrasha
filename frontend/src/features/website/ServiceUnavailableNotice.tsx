import { Link } from "react-router-dom";
import { ArrowLeft, GraduationCap, Mail, Phone, ShieldOff, UserRound } from "lucide-react";
import { SiWhatsapp as WhatsAppIcon } from "react-icons/si";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { withAlpha } from "./colorUtils";
import { resolveTheme, type ThemeTokens } from "./themes";
import { websiteText } from "./website.text";

const ICONS = { admission: GraduationCap, guardian: UserRound, results: ShieldOff };

/**
 * Polite "this service is not part of the institution's package" notice -
 * shown instead of the admission form / guardian portal. Used inside the
 * public website shell (header + footer around it) and, with `brand`, as a
 * standalone page for guardian routes.
 */
export default function ServiceUnavailableNotice({
  title,
  body,
  icon,
  homePath,
  contactPath,
  phones = [],
  emails = [],
  whatsappUrl,
  theme = resolveTheme(null),
  accentSolid = "#2563eb",
  accentLabel = "#1d4ed8",
  onAccent = "#ffffff",
  brand,
}: {
  title: string;
  body: string;
  icon: keyof typeof ICONS;
  homePath: string;
  contactPath?: string;
  phones?: string[];
  emails?: string[];
  whatsappUrl?: string | null;
  theme?: ThemeTokens;
  accentSolid?: string;
  accentLabel?: string;
  onAccent?: string;
  /** Standalone mode (no website shell): show the institution identity on top. */
  brand?: { name?: string | null; logo_url?: string | null; address?: string | null } | null;
}) {
  const t = useText(websiteText);
  const Icon = ICONS[icon];
  const contacts = [
    ...phones.filter(Boolean).map((value) => ({ key: `p-${value}`, Icon: Phone, value, href: `tel:${value}` })),
    ...emails.filter(Boolean).map((value) => ({ key: `e-${value}`, Icon: Mail, value, href: `mailto:${value}` })),
  ];

  const card = (
    <div className={`mx-auto w-full max-w-xl ${theme.card} ${theme.panelSurface} p-7 text-center md:p-10`}>
      {brand && (
        <div className="mb-6 flex flex-col items-center gap-2 border-b border-slate-100 pb-6">
          {brand.logo_url ? (
            <img src={brand.logo_url} alt={t.logo} className={`h-14 w-14 ${theme.round} object-cover`} />
          ) : null}
          {brand.name && <p className="text-base font-extrabold text-slate-900">{brand.name}</p>}
          {brand.address && <p className="text-xs text-slate-500">{brand.address}</p>}
        </div>
      )}
      <div
        className={`mx-auto flex h-16 w-16 items-center justify-center ${theme.tile}`}
        style={{ backgroundColor: withAlpha(accentSolid, 0.1), color: accentLabel }}
        aria-hidden="true"
      >
        <Icon size={30} strokeWidth={1.7} />
      </div>
      <h1 className="mt-5 text-xl font-extrabold leading-snug text-slate-900 md:text-2xl">{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-600">{body}</p>

      {(contacts.length > 0 || whatsappUrl) && (
        <ul className="mx-auto mt-6 flex max-w-sm flex-col gap-2 text-start">
          {contacts.map(({ key, Icon: RowIcon, value, href }) => (
            <li key={key}>
              <a
                href={href}
                className={`flex items-center gap-3 ${theme.tile} border border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-200 hover:bg-white`}
              >
                <RowIcon size={16} style={{ color: accentLabel }} aria-hidden="true" />
                <span dir="ltr" className="min-w-0 break-all">{value}</span>
              </a>
            </li>
          ))}
          {whatsappUrl && (
            <li>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center gap-3 ${theme.tile} border border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-200 hover:bg-white`}
              >
                <WhatsAppIcon size={16} color="#25D366" aria-hidden="true" />
                <span>{t.messageOnWhatsApp}</span>
              </a>
            </li>
          )}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to={homePath}
          className={`inline-flex items-center gap-2 ${theme.button} px-5 py-2.5 text-sm font-bold ${theme.shadowSm} transition hover:opacity-90`}
          style={{ backgroundColor: accentSolid, color: onAccent }}
        >
          <ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true" />
          {t.backHome}
        </Link>
        {contactPath && (
          <Link
            to={contactPath}
            className={`inline-flex items-center gap-2 ${theme.button} border px-5 py-2.5 text-sm font-bold transition hover:bg-slate-50`}
            style={{ borderColor: withAlpha(accentSolid, 0.35), color: accentLabel }}
          >
            {t.contactPage}
          </Link>
        )}
      </div>
    </div>
  );

  if (brand !== undefined) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">{card}</main>;
  }
  return <section className="bg-slate-50 px-4 py-16 text-slate-900 md:py-24">{card}</section>;
}
