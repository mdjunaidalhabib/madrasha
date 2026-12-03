import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Save, Search } from "lucide-react";
import SectionCard from "../../../components/settings/SectionCard";
import SettingsPageSkeleton from "../../../components/settings/SettingsPageSkeleton";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { defineText, resolveText, useInstitutionType, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { useSidebarStore, type CustomMenuLabel } from "../../../store/sidebarStore";
import { sidebarText, sidebarModuleLabel, sidebarChildLabel } from "../../../components/sidebar/sidebar.text";
import { getMenuLabels, saveMenuLabels, type MenuLabels } from "../../../services/menuLabelsApi";
import { refreshSidebarCounts } from "../../../services/sidebarApi";

const MAX_LENGTH = 60;
const LANGS: Lang[] = ["bn", "en"];

const text = defineText({
  bn: {
    title: "মেনুর নাম",
    hint: "সাইডবারের যেকোনো মডিউল ও মেনুর নাম নিজের মতো করে দিন। ঘর ফাঁকা রাখলে ডিফল্ট নামই দেখাবে।",
    listTitle: "মডিউল ও মেনু",
    search: "মেনু খুঁজুন…",
    defaultName: "ডিফল্ট নাম",
    bn: "বাংলা নাম",
    en: "English নাম",
    module: "মডিউল",
    resetRow: "ডিফল্টে ফেরান",
    resetAll: "সব ডিফল্টে ফেরান",
    resetAllConfirm: "সব মডিউল ও মেনুর কাস্টম নাম মুছে ডিফল্ট নামে ফিরে যাবে। নিশ্চিত?",
    save: "সংরক্ষণ করুন",
    saving: "সংরক্ষণ হচ্ছে…",
    saved: "মেনুর নাম সংরক্ষণ হয়েছে",
    resetDone: "সব মেনু ডিফল্ট নামে ফিরে গেছে",
    failed: "সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন",
    loadFailed: "মেনুর নাম লোড করা যায়নি",
    customized: "কাস্টম",
    customCount: "{{n}}টি কাস্টম",
    empty: "কোনো মেনু পাওয়া যায়নি",
    unsaved: "অসংরক্ষিত পরিবর্তন আছে",
  },
  en: {
    title: "Menu Names",
    hint: "Rename any sidebar module or menu. Leave a field empty to show the default name.",
    listTitle: "Modules & menus",
    search: "Search menus…",
    defaultName: "Default name",
    bn: "Bangla name",
    en: "English name",
    module: "Module",
    resetRow: "Reset to default",
    resetAll: "Reset all to default",
    resetAllConfirm: "All custom module and menu names will be removed and the defaults restored. Continue?",
    save: "Save",
    saving: "Saving…",
    saved: "Menu names saved",
    resetDone: "All menus restored to default names",
    failed: "Could not save, please try again",
    loadFailed: "Could not load menu names",
    customized: "Custom",
    customCount: "{{n}} custom",
    empty: "No menus found",
    unsaved: "You have unsaved changes",
  },
});

type Row = { key: string; isModule: boolean; defaults: Record<Lang, string> };

const clean = (value: string | undefined) => (value || "").replace(/\s+/g, " ").trim();

/** Drops empty names/entries so the draft compares equal to what the server stores. */
function normalize(labels: MenuLabels): MenuLabels {
  const out: MenuLabels = {};
  for (const [key, entry] of Object.entries(labels)) {
    const next: CustomMenuLabel = {};
    for (const lang of LANGS) {
      const value = clean(entry?.[lang]);
      if (value) next[lang] = value;
    }
    if (next.bn || next.en) out[key] = next;
  }
  return out;
}

const sameLabels = (a: MenuLabels, b: MenuLabels) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const sortKeys = (labels: MenuLabels) =>
  Object.keys(labels)
    .sort()
    .map((key) => [key, labels[key].bn || "", labels[key].en || ""]);

export default function MenuLabelsPage() {
  const t = useText(text);
  const uiLang = useLang();
  const institutionType = useInstitutionType();
  const sidebarItems = useSidebarStore((s) => s.items);
  const sidebarLoaded = useSidebarStore((s) => s.loaded);

  const [saved, setSaved] = useState<MenuLabels>({});
  const [draft, setDraft] = useState<MenuLabels>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    getMenuLabels()
      .then((labels) => {
        if (!alive) return;
        const n = normalize(labels);
        setSaved(n);
        setDraft(n);
      })
      .catch(() => useToastStore.getState().show(t.loadFailed, "error"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Built-in default name of every module/menu in both languages - shown as
  // the reference column and as each input's placeholder.
  const groups = useMemo(() => {
    const dict = { bn: resolveText(sidebarText, "bn", institutionType), en: resolveText(sidebarText, "en", institutionType) };
    return sidebarItems
      .filter((m) => !m.disabled)
      .map((m) => {
        const moduleRow: Row = {
          key: m.key,
          isModule: true,
          defaults: { bn: sidebarModuleLabel(dict.bn, m.key, m.label), en: sidebarModuleLabel(dict.en, m.key, m.label) },
        };
        const children: Row[] = (m.children || [])
          .filter((c) => !c.disabled)
          .map((c) => ({
            key: `${m.key}/${c.key}`,
            isModule: false,
            defaults: {
              bn: sidebarChildLabel(dict.bn, m.key, c.key, c.label),
              en: sidebarChildLabel(dict.en, m.key, c.key, c.label),
            },
          }));
        return { moduleRow, children };
      });
  }, [sidebarItems, institutionType]);

  const q = query.trim().toLowerCase();
  const matches = (row: Row) =>
    !q ||
    [row.defaults.bn, row.defaults.en, draft[row.key]?.bn, draft[row.key]?.en].some((v) => v?.toLowerCase().includes(q));
  const visibleGroups = groups
    .map((g) => (!q || matches(g.moduleRow) ? g : { ...g, children: g.children.filter(matches) }))
    .filter((g) => !q || matches(g.moduleRow) || g.children.length);

  const normalizedDraft = useMemo(() => normalize(draft), [draft]);
  const dirty = !sameLabels(normalizedDraft, saved);
  const customCount = Object.keys(normalizedDraft).length;

  const setValue = (key: string, lang: Lang, value: string) =>
    setDraft((prev) => ({ ...prev, [key]: { ...prev[key], [lang]: value.slice(0, MAX_LENGTH) } }));
  const resetRow = (key: string) =>
    setDraft((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const persist = async (labels: MenuLabels, successMessage: string) => {
    setSaving(true);
    try {
      const stored = normalize(await saveMenuLabels(labels));
      setSaved(stored);
      setDraft(stored);
      await refreshSidebarCounts();
      useToastStore.getState().show(successMessage, "success");
    } catch {
      useToastStore.getState().show(t.failed, "error");
    } finally {
      setSaving(false);
    }
  };

  const resetAll = () =>
    useConfirmStore.getState().show({
      title: t.resetAll,
      message: t.resetAllConfirm,
      confirmText: t.resetAll,
      danger: true,
      onConfirm: () => persist({}, t.resetDone),
    });

  if (loading || !sidebarLoaded)
    return <SettingsPageSkeleton variant="menu-names" title={t.title} subtitle={t.hint} />;

  const inputClass =
    "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500";

  const renderRow = (row: Row) => {
    const value = draft[row.key] || {};
    const isCustom = Boolean(clean(value.bn) || clean(value.en));
    return (
      <div
        key={row.key}
        className={`grid grid-cols-1 items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2rem] ${
          row.isModule ? "" : "sm:ps-5"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {!row.isModule && <span className="hidden h-px w-3 shrink-0 bg-slate-300 dark:bg-slate-600 sm:block" aria-hidden="true" />}
          <span className={`truncate ${row.isModule ? "font-semibold text-slate-900 dark:text-slate-100" : "text-sm text-slate-600 dark:text-slate-300"}`}>
            {row.defaults[uiLang] || row.defaults.bn}
          </span>
          {isCustom && (
            <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
              {t.customized}
            </span>
          )}
        </div>
        {LANGS.map((lang) => (
          <input
            key={lang}
            type="text"
            lang={lang}
            value={value[lang] || ""}
            maxLength={MAX_LENGTH}
            placeholder={row.defaults[lang]}
            aria-label={`${t[lang]} — ${row.defaults.bn}`}
            onChange={(e) => setValue(row.key, lang, e.target.value)}
            className={inputClass}
          />
        ))}
        <button
          type="button"
          onClick={() => resetRow(row.key)}
          disabled={!draft[row.key]}
          title={t.resetRow}
          aria-label={`${t.resetRow} — ${row.defaults.bn}`}
          className="flex h-8 w-8 items-center justify-center justify-self-end rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:invisible dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RotateCcw size={15} />
        </button>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title={t.title} subtitle={t.hint} />
      <SectionCard
        title={t.listTitle}
        badge={customCount ? t.customCount.replace("{{n}}", String(customCount)) : undefined}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.search}
              className={`${inputClass} ps-9`}
            />
          </label>
          <button
            type="button"
            onClick={resetAll}
            disabled={saving || (!Object.keys(saved).length && !customCount)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-sm text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            <RotateCcw size={14} />
            {t.resetAll}
          </button>
        </div>

        <div className="mt-4 hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2rem] gap-2 border-b border-slate-200 pb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400 sm:grid">
          <span>{t.defaultName}</span>
          <span>{t.bn}</span>
          <span>{t.en}</span>
          <span />
        </div>

        {visibleGroups.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t.empty}</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {visibleGroups.map((g) => (
              <div key={g.moduleRow.key} className="divide-y divide-slate-100 py-1 dark:divide-slate-800">
                {renderRow(g.moduleRow)}
                {g.children.map(renderRow)}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="sticky bottom-3 z-10 flex items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
        {dirty && <span className="me-auto text-sm text-amber-600 dark:text-amber-400">{t.unsaved}</span>}
        <button
          type="button"
          onClick={() => persist(normalizedDraft, t.saved)}
          disabled={!dirty || saving}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save size={15} />
          {saving ? t.saving : t.save}
        </button>
      </div>
    </div>
  );
}
