import { useEffect, useState, type ReactNode } from "react";
import { Check, Languages, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import SectionCard from "../../../components/settings/SectionCard";
import SettingsPageSkeleton from "../../../components/settings/SettingsPageSkeleton";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useThemeStore } from "@madrasha/shared-ui/src/store/themeStore";
import { defineText, useLanguageStore, useText, LANGUAGE_LABELS, type Lang } from "@madrasha/shared-ui/src/i18n";
import { getDisplaySettings, saveDisplaySettings, type DisplaySettings } from "../../../services/displaySettingsApi";
import { useAuthStore } from "../../../store/authStore";
import { hasPermission } from "../../../utils/permissions";

const text = defineText({
  bn: {
    title: "প্রদর্শন ও ভাষা",
    subtitle: "অ্যাডমিন প্যানেলের ভাষা ও থিম ঠিক করুন — প্রতিষ্ঠানের জন্য ডিফল্ট এবং এই ডিভাইসে নিজের পছন্দ।",
    institutionTitle: "প্রতিষ্ঠানের ডিফল্ট",
    institutionHint: "অ্যাডমিন প্যানেল খুললে সবার জন্য প্রথমে এই ভাষা ও থিম দেখাবে। কেউ নিজের ডিভাইসে আলাদা বেছে নিলে তার ডিভাইসে সেটিই থাকবে।",
    readOnly: "শুধু সেটিংস পরিচালনার অনুমতি থাকা ব্যবহারকারী এটি পরিবর্তন করতে পারবেন।",
    language: "ভাষা",
    theme: "থিম",
    followPrint: (lang: string) => `প্রিন্টের ভাষা (${lang})`,
    followPrintHint: "সুপার অ্যাডমিনের নির্ধারিত ভাষা",
    system: "ডিভাইস অনুযায়ী",
    systemHint: "ফোন/কম্পিউটারের সেটিং",
    light: "লাইট",
    dark: "ডার্ক",
    printNote: "রিপোর্ট ও প্রিন্টের ভাষা এতে বদলাবে না।",
    deviceTitle: "এই ডিভাইসে আমার পছন্দ",
    deviceHint: "শুধু এই ব্রাউজার/ডিভাইসে প্রযোজ্য। টপবারের ভাষা ও থিম বাটন থেকেও বদলানো যায়।",
    followDefault: "প্রতিষ্ঠানের ডিফল্ট",
    followDefaultHint: (value: string) => `এখন: ${value}`,
    saved: "সংরক্ষণ হয়েছে",
    saveFailed: "সংরক্ষণ করা যায়নি",
    loadFailed: "সেটিংস লোড করা যায়নি",
  },
  en: {
    title: "Display & Language",
    subtitle: "Set the admin panel language and theme — the institution default and your own choice on this device.",
    institutionTitle: "Institution default",
    institutionHint: "Everyone sees this language and theme when they first open the admin panel. Anyone who picks something else on their own device keeps their pick there.",
    readOnly: "Only users allowed to manage settings can change this.",
    language: "Language",
    theme: "Theme",
    followPrint: (lang: string) => `Print language (${lang})`,
    followPrintHint: "Set by the super admin",
    system: "Device setting",
    systemHint: "Follows the phone/computer",
    light: "Light",
    dark: "Dark",
    printNote: "Report and print language is not affected.",
    deviceTitle: "My choice on this device",
    deviceHint: "Applies to this browser/device only. You can also change it from the topbar language and theme buttons.",
    followDefault: "Institution default",
    followDefaultHint: (value: string) => `Now: ${value}`,
    saved: "Saved",
    saveFailed: "Could not save",
    loadFailed: "Could not load settings",
  },
});

function OptionButton({
  active,
  disabled,
  onClick,
  icon: Icon,
  label,
  hint,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      className={`relative flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start transition disabled:cursor-not-allowed ${
        active
          ? "border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-600 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-200 dark:ring-blue-500"
          : "border-slate-200 text-slate-700 hover:bg-slate-50 disabled:hover:bg-transparent dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      } ${disabled && !active ? "opacity-60" : ""}`}
    >
      <Icon size={17} className={`mt-0.5 shrink-0 ${active ? "text-blue-700 dark:text-blue-400" : "text-slate-400"}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{label}</span>
        {hint && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
      {active && <Check size={15} className="mt-0.5 shrink-0 text-blue-700 dark:text-blue-400" />}
    </button>
  );
}

function OptionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {children}
      </div>
    </div>
  );
}

export default function DisplaySettingsPage() {
  const t = useText(text);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const modules = useAuthStore((s) => s.modules);
  const canManage = modules.includes("settings") && hasPermission(user, permissions, "settings.manage");

  const lang = useLanguageStore((s) => s.lang);
  const institution = useLanguageStore((s) => s.institution);
  const hasOwnLang = useLanguageStore((s) => s.hasOwnChoice);
  const theme = useThemeStore((s) => s.theme);
  const hasOwnTheme = useThemeStore((s) => s.hasOwnChoice);

  const [settings, setSettings] = useState<DisplaySettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getDisplaySettings()
      .then((data) => alive && setSettings(data))
      .catch(() => {
        if (!alive) return;
        // Fall back to what /auth/me already told us, so the page still works.
        setSettings({
          ui_language: institution.ui_language ?? null,
          ui_theme: institution.ui_theme ?? null,
          default_language: institution.default_language,
          languages: institution.languages,
        });
        useToastStore.getState().show(t.loadFailed, "error");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (patch: Partial<Pick<DisplaySettings, "ui_language" | "ui_theme">>) => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      const next = await saveDisplaySettings(patch);
      setSettings(next);
      // Apply right away on this device (other devices pick it up on their next /auth/me).
      useLanguageStore.getState().setInstitution({
        ...useLanguageStore.getState().institution,
        ui_language: next.ui_language,
        ui_theme: next.ui_theme,
      });
      useToastStore.getState().show(t.saved, "success");
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  if (!settings)
    return <SettingsPageSkeleton variant="display" title={t.title} subtitle={t.subtitle} />;

  const languages = settings.languages.length ? settings.languages : institution.languages;
  const defaultLang: Lang = settings.ui_language ?? settings.default_language;
  const themeLabel = (v: "light" | "dark" | null) => (v === "dark" ? t.dark : v === "light" ? t.light : t.system);
  const LANG_ICON = Languages;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <SectionCard title={t.institutionTitle} hint={canManage ? t.institutionHint : `${t.institutionHint} ${t.readOnly}`}>
        <div className="space-y-5">
          <OptionGroup label={t.language}>
            <OptionButton
              active={settings.ui_language === null}
              disabled={!canManage || saving}
              onClick={() => save({ ui_language: null })}
              icon={LANG_ICON}
              label={t.followPrint(LANGUAGE_LABELS[settings.default_language])}
              hint={t.followPrintHint}
            />
            {languages.map((l) => (
              <OptionButton
                key={l}
                active={settings.ui_language === l}
                disabled={!canManage || saving}
                onClick={() => save({ ui_language: l })}
                icon={LANG_ICON}
                label={LANGUAGE_LABELS[l]}
              />
            ))}
          </OptionGroup>

          <OptionGroup label={t.theme}>
            <OptionButton
              active={settings.ui_theme === null}
              disabled={!canManage || saving}
              onClick={() => save({ ui_theme: null })}
              icon={Monitor}
              label={t.system}
              hint={t.systemHint}
            />
            <OptionButton
              active={settings.ui_theme === "light"}
              disabled={!canManage || saving}
              onClick={() => save({ ui_theme: "light" })}
              icon={Sun}
              label={t.light}
            />
            <OptionButton
              active={settings.ui_theme === "dark"}
              disabled={!canManage || saving}
              onClick={() => save({ ui_theme: "dark" })}
              icon={Moon}
              label={t.dark}
            />
          </OptionGroup>

          <p className="text-xs text-slate-500 dark:text-slate-400">{t.printNote}</p>
        </div>
      </SectionCard>

      <SectionCard title={t.deviceTitle} hint={t.deviceHint}>
        <div className="space-y-5">
          <OptionGroup label={t.language}>
            <OptionButton
              active={!hasOwnLang}
              onClick={() => useLanguageStore.getState().clearLangChoice()}
              icon={LANG_ICON}
              label={t.followDefault}
              hint={t.followDefaultHint(LANGUAGE_LABELS[defaultLang])}
            />
            {languages.map((l) => (
              <OptionButton
                key={l}
                active={hasOwnLang && lang === l}
                onClick={() => useLanguageStore.getState().setLang(l)}
                icon={LANG_ICON}
                label={LANGUAGE_LABELS[l]}
              />
            ))}
          </OptionGroup>

          <OptionGroup label={t.theme}>
            <OptionButton
              active={!hasOwnTheme}
              onClick={() => useThemeStore.getState().clearThemeChoice()}
              icon={Monitor}
              label={t.followDefault}
              hint={t.followDefaultHint(themeLabel(settings.ui_theme))}
            />
            <OptionButton
              active={hasOwnTheme && theme === "light"}
              onClick={() => useThemeStore.getState().setTheme("light")}
              icon={Sun}
              label={t.light}
            />
            <OptionButton
              active={hasOwnTheme && theme === "dark"}
              onClick={() => useThemeStore.getState().setTheme("dark")}
              icon={Moon}
              label={t.dark}
            />
          </OptionGroup>
        </div>
      </SectionCard>
    </div>
  );
}
