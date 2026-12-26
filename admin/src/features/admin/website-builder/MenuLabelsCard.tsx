import { useEffect, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { commonText, defineText, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import SectionCard from "../../../components/settings/SectionCard";

/** Same keys and default names as the public site's menu (frontend website.text nav). */
export const menuLabelsText = defineText({
  bn: {
    tab: "মেনুর নাম",
    title: "ওয়েবসাইটের মেনুর নাম",
    hint: "পাবলিক ওয়েবসাইটের মেনু, মোবাইল মেনু ও ফুটারের লিংকে কোন নাম দেখাবে তা এখান থেকে ঠিক করুন। খালি রাখলে ডিফল্ট নামই দেখাবে।",
    menu: "মেনু",
    defaultName: "ডিফল্ট নাম",
    customName: "আপনার দেওয়া নাম",
    resetRow: "ডিফল্ট নামে ফিরুন",
    resetAll: "সব ডিফল্টে ফিরুন",
    saved: "মেনুর নাম সংরক্ষণ হয়েছে।",
    saveFailed: "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
    changed: (n: number) => `${n}টি নাম বদলানো`,
    labels: {
      home: "হোম",
      about: "পরিচিতি",
      muhtamim: "প্রতিষ্ঠাতা ও পরিচালকের বাণী",
      sovapoti: "সভাপতির বাণী",
      admission: "ভর্তি তথ্য",
      teachers: "{{teacher}}বৃন্দ",
      committee: "কমিটি",
      gallery: "গ্যালারি",
      video: "ভিডিও গ্যালারি",
      notices: "নোটিশ",
      results: "ফলাফল",
      donation: "অনুদান",
      contact: "যোগাযোগ",
      more: "আরও",
    } as Record<string, string>,
    notes: {
      more: "নিজের যোগ করা কন্টেন্টগুলোর ড্রপডাউন মেনু",
    } as Record<string, string>,
  },
  en: {
    tab: "Menu names",
    title: "Website menu names",
    hint: "Choose the names shown in the public website's menu, mobile menu and footer links. Leave empty to keep the default.",
    menu: "Menu",
    defaultName: "Default name",
    customName: "Your name",
    resetRow: "Back to default",
    resetAll: "Reset all",
    saved: "Menu names saved.",
    saveFailed: "Could not save. Please try again.",
    changed: (n: number) => `${n} renamed`,
    labels: {
      home: "Home",
      about: "About",
      muhtamim: "Founder & Director's Message",
      sovapoti: "President's Message",
      admission: "Admission",
      teachers: "{{teacher}}s",
      committee: "Committee",
      gallery: "Gallery",
      video: "Video Gallery",
      notices: "Notices",
      results: "Results",
      donation: "Donate",
      contact: "Contact",
      more: "More",
    } as Record<string, string>,
    notes: {
      more: "Dropdown holding your own added content",
    } as Record<string, string>,
  },
});

const MENU_KEYS = [
  "home", "about", "muhtamim", "sovapoti", "admission", "teachers", "committee",
  "gallery", "video", "notices", "results", "donation", "contact", "more",
] as const;

type Labels = Partial<Record<string, string>>;

const clean = (labels: Labels) =>
  Object.fromEntries(
    Object.entries(labels)
      .map(([key, value]) => [key, (value ?? "").trim()])
      .filter(([, value]) => value),
  ) as Record<string, string>;

/** পাবলিক ওয়েবসাইটের সব মেনুর নাম এক জায়গা থেকে — ডিফল্ট পাশে দেখায়, একবারে সেভ। */
export default function MenuLabelsCard({
  value,
  hiddenKeys = [],
  onSave,
}: {
  value?: Labels | null;
  /** Menu items this institution never shows (e.g. admission on website-only). */
  hiddenKeys?: string[];
  onSave: (next: Record<string, string> | null) => Promise<void>;
}) {
  const t = useText(menuLabelsText);
  const c = useText(commonText);
  const savedKey = JSON.stringify(clean(value ?? {}));
  const [draft, setDraft] = useState<Labels>(() => clean(value ?? {}));
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(JSON.parse(savedKey)), [savedKey]);

  const current = clean(draft);
  const dirty = JSON.stringify(current) !== savedKey;
  const changedCount = Object.keys(JSON.parse(savedKey)).length;
  const keys = MENU_KEYS.filter((key) => !hiddenKeys.includes(key));

  const save = async (next: Record<string, string> | null) => {
    setSaving(true);
    try {
      await onSave(next);
    } catch {
      // the page already showed the error toast; keep the draft for a retry
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title={t.title}
      hint={t.hint}
      badge={changedCount ? t.changed(changedCount) : undefined}
      actions={
        changedCount > 0 && (
          <Button type="button" variant="secondary" className="gap-1.5" disabled={saving} onClick={() => void save(null)}>
            <RotateCcw size={14} />
            {t.resetAll}
          </Button>
        )
      }
    >
      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700">
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-3 bg-gray-50 px-4 py-2.5 text-xs font-semibold text-gray-500 sm:grid dark:bg-slate-800/60 dark:text-slate-400">
          <span>{t.defaultName}</span>
          <span>{t.customName}</span>
          <span className="w-9" />
        </div>
        <ul className="divide-y divide-gray-100 dark:divide-slate-800">
          {keys.map((key) => {
            const custom = draft[key] ?? "";
            return (
              <li key={key} className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-center sm:gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-slate-100">{t.labels[key]}</p>
                  {t.notes[key] && <p className="text-xs text-gray-500 dark:text-slate-400">{t.notes[key]}</p>}
                </div>
                <Input
                  aria-label={`${t.customName}: ${t.labels[key]}`}
                  value={custom}
                  maxLength={40}
                  placeholder={t.labels[key]}
                  onChange={(event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }))}
                  className={custom.trim() ? "border-indigo-300 dark:border-indigo-700" : ""}
                />
                <button
                  type="button"
                  title={t.resetRow}
                  aria-label={t.resetRow}
                  disabled={!custom}
                  onClick={() => setDraft((previous) => ({ ...previous, [key]: "" }))}
                  className="inline-flex h-9 w-9 items-center justify-center justify-self-end rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:invisible dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <RotateCcw size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          type="button"
          className="gap-2"
          disabled={!dirty || saving}
          onClick={() => void save(Object.keys(current).length ? current : null)}
        >
          <Save size={16} />
          {saving ? c.saving : c.save}
        </Button>
      </div>
    </SectionCard>
  );
}
