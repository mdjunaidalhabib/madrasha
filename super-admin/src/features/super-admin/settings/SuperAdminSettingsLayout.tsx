import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Activity, BellRing, ChevronRight, Cloud, ImageIcon, Mail, MailCheck, MessageSquare, ShieldCheck } from "lucide-react";
import PageHeader from "../../../components/ui/SaPageHeader";
import ResponsiveSettingsMenu from "@madrasha/shared-ui/src/components/settings/ResponsiveSettingsMenu";
import { defineBilingualText, useText } from "@madrasha/shared-ui/src/i18n";

const settingsText = defineBilingualText({
  bn: {
    title: "প্ল্যাটফর্ম সেটিংস",
    subtitle: "প্ল্যাটফর্ম-ওয়াইড কনফিগারেশন — নির্দিষ্ট কোনো মাদ্রাসার জন্য নয়",
    menu: "সেটিংস মেনু",
    logo: "লোগো ও আইকন",
    storage: "স্টোরেজ (R2)",
    sms: "SMS গেটওয়ে",
    email: "ইমেইল (SMTP)",
    leadAlerts: "লিড সতর্কতা",
    leadEmail: "কনফার্মেশন ইমেইল",
    metaPixel: "Meta Pixel",
    accounts: "সুপার অ্যাডমিন অ্যাকাউন্ট",
  },
  en: {
    title: "Platform settings",
    subtitle: "Platform-wide configuration — not tied to any one institution",
    menu: "Settings menu",
    logo: "Logo & icons",
    storage: "Storage (R2)",
    sms: "SMS gateway",
    email: "Email (SMTP)",
    leadAlerts: "Lead alerts",
    leadEmail: "Confirmation email",
    metaPixel: "Meta Pixel",
    accounts: "Super admin accounts",
  },
});

/** Each `path` has a matching child route under /settings in router.tsx. */
const ITEMS = [
  { path: "logo", label: "logo", icon: ImageIcon },
  { path: "storage", label: "storage", icon: Cloud },
  { path: "sms", label: "sms", icon: MessageSquare },
  { path: "email", label: "email", icon: Mail },
  { path: "lead-alerts", label: "leadAlerts", icon: BellRing },
  { path: "lead-email", label: "leadEmail", icon: MailCheck },
  { path: "meta-pixel", label: "metaPixel", icon: Activity },
  { path: "accounts", label: "accounts", icon: ShieldCheck },
] as const;

/** Platform-wide settings: inner menu on the side, one setting per page. */
export default function SuperAdminSettingsLayout() {
  const t = useText(settingsText);
  const { pathname } = useLocation();
  const active = ITEMS.find((item) => pathname.startsWith(`/settings/${item.path}`));

  return (
    <div>
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
        <ResponsiveSettingsMenu title={t.menu} activeLabel={active ? t[active.label] : t.menu} activeIcon={active?.icon}>
          {ITEMS.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={`/settings/${path}`}
              className={({ isActive }) =>
                `flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-start text-sm font-medium transition ${
                  isActive
                    ? "border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300"
                    : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                }`
              }
            >
              <Icon size={15} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{t[label]}</span>
              <ChevronRight size={14} aria-hidden="true" className="shrink-0 opacity-50 rtl:-scale-x-100" />
            </NavLink>
          ))}
        </ResponsiveSettingsMenu>
        <div className="min-w-0 max-w-4xl">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
