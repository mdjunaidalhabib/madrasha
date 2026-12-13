import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Link2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { commonText, defineText, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import SectionCard from "../../../components/settings/SectionCard";
import { ToggleSwitch } from "../../../components/settings/ToggleSwitch";
import type { WebsiteFooterLinks } from "../../../services/websiteApi";

const MAX_LINKS = 20;

const text = defineText({
  bn: {
    title: "প্রয়োজনীয় লিংক (ফুটার)",
    hint: "ওয়েবসাইটের নিচে ফুটারে যে লিংকের তালিকা দেখায়, তার শিরোনাম ও লিংক এখান থেকে ঠিক করুন।",
    heading: "তালিকার শিরোনাম",
    headingPlaceholder: "প্রয়োজনীয় লিংক",
    headingHint: "খালি রাখলে \"প্রয়োজনীয় লিংক\" দেখাবে।",
    sections: "সাইটের সেকশনের লিংক দেখাবে",
    sectionsHint: "হোম, পরিচিতি, নোটিশ, যোগাযোগ ইত্যাদি। পরিচিতি, ভর্তি ও যোগাযোগের নাম পেজ কন্টেন্টের শিরোনাম অনুযায়ী দেখাবে।",
    extra: "অতিরিক্ত লিংক",
    extraHint: "যেমন: শিক্ষা বোর্ড, বেফাক, ফলাফল দেখার সাইট। বাইরের লিংক নতুন ট্যাবে খুলবে।",
    label: "লিংকের নাম",
    labelPlaceholder: "যেমন: শিক্ষা বোর্ড",
    url: "ঠিকানা (URL)",
    urlPlaceholder: "https://…",
    addLink: "লিংক যোগ করুন",
    noLinks: "কোনো অতিরিক্ত লিংক নেই।",
    max: `সর্বোচ্চ ${MAX_LINKS}টি লিংক দেওয়া যায়।`,
    incomplete: "প্রতিটি লিংকের নাম ও ঠিকানা দুটোই দিন, নইলে খালি সারি মুছে দিন।",
    reset: "ডিফল্টে ফিরুন",
    moveUp: "উপরে সরান",
    moveDown: "নিচে সরান",
    remove: "মুছুন",
  },
  en: {
    title: "Useful links (footer)",
    hint: "Set the heading and links of the list shown in the website footer.",
    heading: "List heading",
    headingPlaceholder: "Useful links",
    headingHint: "Leave empty to show \"Useful links\".",
    sections: "Show the site's section links",
    sectionsHint: "Home, About, Notices, Contact, etc. About, Admission and Contact use their page content titles.",
    extra: "Extra links",
    extraHint: "e.g. education board, results site. External links open in a new tab.",
    label: "Link name",
    labelPlaceholder: "e.g. Education board",
    url: "Address (URL)",
    urlPlaceholder: "https://…",
    addLink: "Add link",
    noLinks: "No extra links.",
    max: `At most ${MAX_LINKS} links.`,
    incomplete: "Give every link both a name and an address, or remove the empty row.",
    reset: "Reset to default",
    moveUp: "Move up",
    moveDown: "Move down",
    remove: "Remove",
  },
});

type Row = { label: string; url: string };
type Draft = { title: string; show_sections: boolean; links: Row[] };

const toDraft = (value?: WebsiteFooterLinks | null): Draft => ({
  title: value?.title ?? "",
  show_sections: value?.show_sections !== false,
  links: (value?.links ?? []).map((link) => ({ label: link.label, url: link.url })),
});

/** ফুটারের "প্রয়োজনীয় লিংক" — শিরোনাম, সেকশন লিংক চালু/বন্ধ ও নিজের লিংক; একবারে সেভ। */
export default function FooterLinksCard({
  value,
  onSave,
}: {
  value?: WebsiteFooterLinks | null;
  onSave: (next: WebsiteFooterLinks | null) => Promise<void>;
}) {
  const t = useText(text);
  const c = useText(commonText);
  const [draft, setDraft] = useState<Draft>(() => toDraft(value));
  const [saving, setSaving] = useState(false);
  const savedKey = JSON.stringify(toDraft(value));
  useEffect(() => setDraft(JSON.parse(savedKey)), [savedKey]);

  const dirty = JSON.stringify(draft) !== savedKey;
  const incomplete = draft.links.some((link) => !link.label.trim() !== !link.url.trim());
  const isDefault = !value;

  const patchLink = (index: number, patch: Partial<Row>) =>
    setDraft((previous) => ({ ...previous, links: previous.links.map((link, i) => (i === index ? { ...link, ...patch } : link)) }));
  const moveLink = (index: number, direction: -1 | 1) =>
    setDraft((previous) => {
      const links = [...previous.links];
      [links[index], links[index + direction]] = [links[index + direction], links[index]];
      return { ...previous, links };
    });

  const save = async (next: WebsiteFooterLinks | null) => {
    setSaving(true);
    try {
      await onSave(next);
    } catch {
      // the page already showed the error toast; keep the draft for a retry
    } finally {
      setSaving(false);
    }
  };

  const submit = () =>
    save({
      title: draft.title.trim() || null,
      show_sections: draft.show_sections,
      links: draft.links
        .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
        .filter((link) => link.label && link.url),
    });

  const iconButton =
    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800";

  return (
    <SectionCard
      title={t.title}
      hint={t.hint}
      actions={
        !isDefault && (
          <Button type="button" variant="secondary" className="gap-1.5" disabled={saving} onClick={() => void save(null)}>
            <RotateCcw size={14} />
            {t.reset}
          </Button>
        )
      }
    >
      <div className="space-y-5">
        <label className="block max-w-md">
          <span className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-slate-300">{t.heading}</span>
          <Input
            value={draft.title}
            maxLength={80}
            placeholder={t.headingPlaceholder}
            onChange={(event) => setDraft((previous) => ({ ...previous, title: event.target.value }))}
          />
          <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">{t.headingHint}</span>
        </label>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-200 p-4 dark:border-slate-700">
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-slate-100">{t.sections}</p>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.sectionsHint}</p>
          </div>
          <ToggleSwitch
            checked={draft.show_sections}
            onChange={(checked) => setDraft((previous) => ({ ...previous, show_sections: checked }))}
          />
        </div>

        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-slate-100">{t.extra}</p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.extraHint}</p>
          <div className="mt-3 space-y-2">
            {draft.links.length === 0 && <p className="text-xs text-gray-400 dark:text-slate-500">{t.noLinks}</p>}
            {draft.links.map((link, index) => (
              <div key={index} className="flex flex-col gap-2 rounded-xl border border-gray-200 p-3 sm:flex-row sm:items-center dark:border-slate-700">
                <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 sm:flex dark:bg-indigo-950/50 dark:text-indigo-300">
                  <Link2 size={16} />
                </span>
                <Input
                  aria-label={t.label}
                  value={link.label}
                  maxLength={80}
                  placeholder={t.labelPlaceholder}
                  onChange={(event) => patchLink(index, { label: event.target.value })}
                  className="sm:w-56"
                />
                <Input
                  aria-label={t.url}
                  value={link.url}
                  maxLength={255}
                  dir="ltr"
                  placeholder={t.urlPlaceholder}
                  onChange={(event) => patchLink(index, { url: event.target.value })}
                  className="min-w-0 flex-1"
                />
                <div className="flex items-center justify-end gap-0.5">
                  <button type="button" className={iconButton} title={t.moveUp} aria-label={t.moveUp} disabled={index === 0} onClick={() => moveLink(index, -1)}>
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" className={iconButton} title={t.moveDown} aria-label={t.moveDown} disabled={index === draft.links.length - 1} onClick={() => moveLink(index, 1)}>
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    className={`${iconButton} hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400`}
                    title={t.remove}
                    aria-label={t.remove}
                    onClick={() => setDraft((previous) => ({ ...previous, links: previous.links.filter((_, i) => i !== index) }))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {draft.links.length < MAX_LINKS ? (
              <button
                type="button"
                onClick={() => setDraft((previous) => ({ ...previous, links: [...previous.links, { label: "", url: "" }] }))}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:border-indigo-500 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/20 dark:text-indigo-300"
              >
                <Plus size={16} />
                {t.addLink}
              </button>
            ) : (
              <p className="text-xs text-amber-700 dark:text-amber-400">{t.max}</p>
            )}
          </div>
        </div>

        {incomplete && <p className="text-xs text-amber-700 dark:text-amber-400">{t.incomplete}</p>}
        <div className="flex justify-end border-t border-gray-100 pt-4 dark:border-slate-800">
          <Button type="button" className="gap-2" disabled={!dirty || incomplete || saving} onClick={() => void submit()}>
            <Save size={16} />
            {saving ? c.saving : c.save}
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
