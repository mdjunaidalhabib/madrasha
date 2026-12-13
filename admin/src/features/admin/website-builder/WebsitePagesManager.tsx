import { useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ExternalLink, EyeOff, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import SectionCard from "../../../components/settings/SectionCard";
import { deleteWebsitePage, saveWebsitePage, type WebsitePagePayload } from "../../../services/websiteApi";
import WebsiteItemDialog from "./WebsiteItemDialog";
import { websitePagesText } from "./websitePages.text";

export const BUILTIN_PAGE_KEYS = ["about", "admission", "contact"] as const;
const isBuiltin = (key: string) => (BUILTIN_PAGE_KEYS as readonly string[]).includes(key);

/** URL-safe key for a new page: latin letters of the title if any, else a
 * short unique id (Bangla titles have none). The site uses it as the section id #page-<key>. */
function newPageKey(title: string, taken: Set<string>) {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || `page-${Date.now().toString(36)}`;
  let key = isBuiltin(base) ? `${base}-page` : base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
  return key;
}

const bySortOrder = (a: WebsitePagePayload, b: WebsitePagePayload) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

type Draft = WebsitePagePayload & { isNew?: boolean };

/**
 * পেজ কন্টেন্ট: মূল পেজ (পরিচিতি/ভর্তি/যোগাযোগ, শুধু সম্পাদনা/লুকানো) আর
 * অ্যাডমিনের নিজের যোগ করা পেজ (যোগ, সম্পাদনা, ক্রম, মুছে ফেলা)।
 */
export default function WebsitePagesManager({
  pages,
  onPagesChange,
  publicUrl,
  hideAdmission,
  onBusyChange,
}: {
  pages: WebsitePagePayload[];
  onPagesChange: (update: (previous: WebsitePagePayload[]) => WebsitePagePayload[]) => void;
  publicUrl?: string;
  hideAdmission?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useText(websitePagesText);
  const c = useText(commonText);
  const toast = useToastStore.getState().show;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState(false);

  const builtin = BUILTIN_PAGE_KEYS.filter((key) => !(hideAdmission && key === "admission"))
    .map((key) => pages.find((page) => page.page_key === key))
    .filter((page): page is WebsitePagePayload => !!page);
  const custom = pages.filter((page) => !isBuiltin(page.page_key)).sort(bySortOrder);
  const original = draft && !draft.isNew ? pages.find((page) => page.page_key === draft.page_key) : undefined;

  const siteLink = (key: string) => {
    if (!publicUrl) return undefined;
    if (key === "about") return `${publicUrl}#about`;
    if (key === "admission" || key === "contact") return `${publicUrl}/${key}`;
    return `${publicUrl}#page-${key}`;
  };

  const setBusy = (busy: boolean) => {
    setSaving(busy);
    onBusyChange?.(busy);
  };

  const startAdd = () =>
    setDraft({
      isNew: true,
      page_key: "",
      title: "",
      content: "",
      is_published: 1,
      sort_order: Math.max(BUILTIN_PAGE_KEYS.length, ...pages.map((page) => page.sort_order ?? 0)) + 1,
    });

  const submit = async () => {
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) {
      toast(t.enterTitle, "error");
      return;
    }
    setBusy(true);
    try {
      const { isNew, ...rest } = draft;
      const payload: WebsitePagePayload = {
        ...rest,
        title,
        page_key: isNew ? newPageKey(title, new Set(pages.map((page) => page.page_key))) : rest.page_key,
      };
      await saveWebsitePage(payload);
      onPagesChange((previous) =>
        isNew ? [...previous, payload] : previous.map((page) => (page.page_key === payload.page_key ? payload : page)),
      );
      toast(isNew ? t.added : t.saved, "success");
      setDraft(null);
    } catch (err) {
      logger.error("SAVE WEBSITE PAGE ERROR:", err);
      toast(t.saveFailed, "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = (page: WebsitePagePayload) => {
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.deleteMessage(page.title),
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await deleteWebsitePage(page.page_key);
          onPagesChange((previous) => previous.filter((row) => row.page_key !== page.page_key));
          toast(t.deleted, "success");
        } catch (err) {
          logger.error("DELETE WEBSITE PAGE ERROR:", err);
          toast(t.deleteFailed, "error");
        }
      },
    });
  };

  /** Swap with the neighbour and renumber the custom pages after the built-ins. */
  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= custom.length || moving) return;
    const reordered = [...custom];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const renumbered = reordered.map((page, position) => ({ ...page, sort_order: BUILTIN_PAGE_KEYS.length + position + 1 }));
    const changed = renumbered.filter(
      (page) => page.sort_order !== custom.find((row) => row.page_key === page.page_key)?.sort_order,
    );
    setMoving(true);
    try {
      await Promise.all(changed.map((page) => saveWebsitePage(page)));
      onPagesChange((previous) =>
        previous.map((page) => renumbered.find((row) => row.page_key === page.page_key) ?? page),
      );
      toast(t.orderSaved, "success");
    } catch (err) {
      logger.error("REORDER WEBSITE PAGES ERROR:", err);
      toast(t.saveFailed, "error");
    } finally {
      setMoving(false);
    }
  };

  const iconButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100";

  const renderRow = (page: WebsitePagePayload, options: { index?: number; custom?: boolean }) => {
    const link = siteLink(page.page_key);
    const hasContent = !!page.content?.trim();
    return (
      <div
        key={page.page_key}
        className={`rounded-2xl border p-4 dark:border-slate-700 ${
          page.is_published === 0
            ? "border-dashed border-gray-300 bg-gray-50/60 dark:bg-slate-800/40"
            : "border-gray-200 bg-white dark:bg-slate-900"
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="flex min-w-0 flex-1 gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
              <FileText size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="break-words text-base font-semibold text-gray-900 dark:text-slate-100">{page.title}</h3>
                {page.is_published === 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                    <EyeOff size={11} />
                    {t.hidden}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                {options.custom ? t.customWhere : t.where[page.page_key]}
              </p>
              <p className={`mt-2 line-clamp-2 whitespace-pre-line text-sm leading-6 ${hasContent ? "text-gray-600 dark:text-slate-400" : "text-gray-400 dark:text-slate-500"}`}>
                {hasContent ? page.content : t.empty}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1 self-end sm:self-start">
            {options.custom && (
              <>
                <button type="button" className={iconButton} title={t.moveUp} aria-label={t.moveUp} disabled={options.index === 0 || moving} onClick={() => void move(options.index!, -1)}>
                  <ArrowUp size={16} />
                </button>
                <button type="button" className={iconButton} title={t.moveDown} aria-label={t.moveDown} disabled={options.index === custom.length - 1 || moving} onClick={() => void move(options.index!, 1)}>
                  <ArrowDown size={16} />
                </button>
              </>
            )}
            {link && page.is_published !== 0 && (
              <a href={link} target="_blank" rel="noopener noreferrer" className={iconButton} title={t.view} aria-label={t.view}>
                <ExternalLink size={16} />
              </a>
            )}
            <Button type="button" variant="secondary" className="ms-1 gap-1.5" onClick={() => setDraft({ ...page })}>
              <Pencil size={14} />
              {hasContent ? t.edit : t.write}
            </Button>
            {options.custom && (
              <button
                type="button"
                className={`${iconButton} hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400`}
                title={c.delete}
                aria-label={c.delete}
                onClick={() => remove(page)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {draft &&
        createPortal(
          <WebsiteItemDialog<Draft>
            open
            title={draft.isNew ? t.addTitle : t.editTitle}
            editing={!draft.isNew}
            icon={FileText}
            draft={draft}
            original={original}
            fields={[
              { key: "title", label: t.title, required: true, placeholder: t.titlePlaceholder, hint: t.titleHint },
              { key: "content", label: t.content, type: "textarea", rows: 12, placeholder: t.contentPlaceholder, hint: t.contentHint },
            ]}
            saving={saving}
            onChange={(patch) => setDraft((previous) => (previous ? { ...previous, ...patch } : previous))}
            onClose={() => setDraft(null)}
            onSubmit={submit}
          />,
          document.body,
        )}

      <SectionCard title={t.builtinTitle} hint={t.builtinHint}>
        <div className="space-y-3">{builtin.map((page) => renderRow(page, {}))}</div>
      </SectionCard>

      <SectionCard title={t.customTitle} hint={t.customHint} badge={custom.length ? t.count(custom.length) : undefined}>
        <div className="space-y-3">
          {custom.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 px-6 py-8 text-center dark:border-slate-700">
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">{t.emptyCustomTitle}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{t.emptyCustomHint}</p>
            </div>
          ) : (
            custom.map((page, index) => renderRow(page, { index, custom: true }))
          )}
          <button
            type="button"
            onClick={startAdd}
            aria-haspopup="dialog"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:border-indigo-500 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-800 dark:bg-indigo-950/20 dark:text-indigo-300"
          >
            <Plus size={16} />
            {t.addPage}
          </button>
        </div>
      </SectionCard>
    </div>
  );
}
