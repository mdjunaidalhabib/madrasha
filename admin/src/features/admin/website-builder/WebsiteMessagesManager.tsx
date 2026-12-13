import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ArrowDown, ArrowUp, EyeOff, Pencil, Plus, Quote, Trash2 } from "lucide-react";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import SectionCard from "../../../components/settings/SectionCard";
import { CLOUD_NOT_CONFIGURED_MSG, isPendingCloudUpload } from "../../../utils/cloudUpload";
import {
  deleteWebsiteMessage,
  saveWebsiteMessage,
  type WebsiteMessagePayload,
  type WebsiteMessageSection,
} from "../../../services/websiteApi";
import WebsiteItemDialog from "./WebsiteItemDialog";
import { websiteMessagesText } from "./websiteMessages.text";

const bySortOrder = (a: WebsiteMessagePayload, b: WebsiteMessagePayload) =>
  (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.id ?? 0) - (b.id ?? 0);

/**
 * বাণী সেকশন (মুহতামিম/পরিচালক বা সভাপতি) — এক সেকশনে একাধিক ব্যক্তি।
 * প্রতিটি ব্যক্তি একটি কার্ড; নাম, পদবি, ছবি ও বাণী একটি ফর্মে একবারে সেভ হয়।
 * ক্রম ↑/↓ বোতামে বদলায়। সেকশন চালু/বন্ধ সাধারণ সেটিংসে।
 */
export default function WebsiteMessagesManager({
  section,
  items,
  onItemsChange,
  onBusyChange,
}: {
  section: WebsiteMessageSection;
  /** All messages of every section; this manager shows only its own. */
  items: WebsiteMessagePayload[];
  onItemsChange: (update: (previous: WebsiteMessagePayload[]) => WebsiteMessagePayload[]) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useText(websiteMessagesText);
  const c = useText(commonText);
  const toast = useToastStore.getState().show;
  const empty: WebsiteMessagePayload = { section, name: "", designation: "", photo_url: "", message: "", is_published: 1 };
  const [draft, setDraft] = useState<WebsiteMessagePayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [movingId, setMovingId] = useState<number | null>(null);

  const list = items.filter((item) => item.section === section).sort(bySortOrder);
  const original = draft?.id ? list.find((item) => item.id === draft.id) : undefined;
  const title = section === "muhtamim" ? t.headTitle : t.presidentTitle;

  const setBusy = (busy: boolean) => {
    setSaving(busy);
    onBusyChange?.(busy);
  };

  const submit = async () => {
    if (!draft) return;
    if (!draft.name?.trim()) {
      toast(t.enterName, "error");
      return;
    }
    if (isPendingCloudUpload(draft.photo_url)) {
      toast(CLOUD_NOT_CONFIGURED_MSG, "error");
      return;
    }
    setBusy(true);
    try {
      const editing = !!draft.id;
      const payload = editing
        ? draft
        : { ...draft, sort_order: Math.max(0, ...list.map((item) => item.sort_order ?? 0)) + 1 };
      const { data } = await saveWebsiteMessage(payload);
      onItemsChange((previous) =>
        editing ? previous.map((item) => (item.id === data.id ? data : item)) : [...previous, data],
      );
      toast(editing ? t.updated : t.added, "success");
      setDraft(null);
    } catch (err) {
      logger.error("SAVE WEBSITE MESSAGE ERROR:", err);
      toast(t.saveFailed, "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = (item: WebsiteMessagePayload) => {
    if (!item.id) return;
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.deleteMessage(item.name),
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await deleteWebsiteMessage(item.id!);
          onItemsChange((previous) => previous.filter((row) => row.id !== item.id));
          toast(t.deleted, "success");
        } catch (err) {
          logger.error("DELETE WEBSITE MESSAGE ERROR:", err);
          toast(t.deleteFailed, "error");
        }
      },
    });
  };

  /** Swap with the neighbour, then renumber the section 1..n so old equal
   * sort_order values (e.g. both 0) can never make a move a no-op. */
  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= list.length || movingId) return;
    const reordered = [...list];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const renumbered = reordered.map((item, position) => ({ ...item, sort_order: position + 1 }));
    const changed = renumbered.filter(
      (item) => item.sort_order !== list.find((row) => row.id === item.id)?.sort_order,
    );
    setMovingId(list[index].id ?? null);
    try {
      await Promise.all(changed.map((item) => saveWebsiteMessage(item)));
      onItemsChange((previous) =>
        previous.map((item) => renumbered.find((row) => row.id === item.id) ?? item),
      );
      toast(t.orderSaved, "success");
    } catch (err) {
      logger.error("REORDER WEBSITE MESSAGES ERROR:", err);
      toast(t.saveFailed, "error");
    } finally {
      setMovingId(null);
    }
  };

  const iconButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100";

  return (
    <SectionCard
      title={title}
      hint={section === "muhtamim" ? t.headHint : t.presidentHint}
      badge={list.length ? t.count(list.length) : undefined}
    >
      {draft &&
        createPortal(
          <WebsiteItemDialog<WebsiteMessagePayload>
            open
            title={draft.id ? t.editTitle : t.addTitle}
            editing={!!draft.id}
            icon={Quote}
            draft={draft}
            original={original}
            fields={[
              { key: "name", label: t.name, required: true, placeholder: t.namePlaceholder },
              { key: "designation", label: t.designation, placeholder: t.designationPlaceholder },
              { key: "message", label: t.message, type: "textarea", placeholder: t.messagePlaceholder, hint: t.messageHint },
            ]}
            image={{ key: "photo_url", label: t.photo, hint: t.photoHint }}
            saving={saving}
            onChange={(patch) => setDraft((previous) => (previous ? { ...previous, ...patch } : previous))}
            onClose={() => setDraft(null)}
            onSubmit={submit}
          />,
          document.body,
        )}

      {list.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-6 py-10 text-center dark:border-indigo-900 dark:bg-indigo-950/20">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900 dark:text-indigo-300">
            <Quote size={22} />
          </span>
          <p className="mt-3 text-sm font-semibold text-gray-900 dark:text-slate-100">{t.emptyTitle}</p>
          <p className="mt-1 max-w-md text-xs leading-6 text-gray-500 dark:text-slate-400">{t.emptyHint}</p>
          <Button type="button" className="mt-4 gap-2" onClick={() => setDraft(empty)}>
            <Plus size={16} />
            {t.addFirst}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((item, index) => (
            <div
              key={item.id}
              className={`rounded-2xl border p-4 transition dark:border-slate-700 ${
                item.is_published === 0
                  ? "border-dashed border-gray-300 bg-gray-50/60 dark:bg-slate-800/40"
                  : "border-gray-200 bg-white dark:bg-slate-900"
              }`}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="flex min-w-0 flex-1 gap-4">
                  <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-600 dark:bg-slate-800 dark:text-slate-300">
                    {index + 1}
                  </span>
                  {item.photo_url ? (
                    <img src={item.photo_url} alt={item.name} className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-white shadow" />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {item.name?.trim()?.[0] || "?"}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-base font-semibold text-gray-900 dark:text-slate-100">{item.name}</p>
                      {item.is_published === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                          <EyeOff size={11} />
                          {t.hidden}
                        </span>
                      )}
                    </div>
                    {item.designation && (
                      <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">{item.designation}</p>
                    )}
                    {item.message?.trim() ? (
                      <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-6 text-gray-600 dark:text-slate-400">
                        {item.message}
                      </p>
                    ) : (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400" title={t.noMessageWarning}>
                        <AlertCircle size={13} />
                        {t.noMessage}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                  <button type="button" className={iconButton} title={t.moveUp} aria-label={t.moveUp} disabled={index === 0 || !!movingId} onClick={() => void move(index, -1)}>
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" className={iconButton} title={t.moveDown} aria-label={t.moveDown} disabled={index === list.length - 1 || !!movingId} onClick={() => void move(index, 1)}>
                    <ArrowDown size={16} />
                  </button>
                  <Button type="button" variant="secondary" className="ms-1 gap-1.5" onClick={() => setDraft({ ...item })}>
                    <Pencil size={14} />
                    {t.edit}
                  </Button>
                  <button
                    type="button"
                    className={`${iconButton} hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400`}
                    title={c.delete}
                    aria-label={c.delete}
                    onClick={() => remove(item)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setDraft(empty)}
            aria-haspopup="dialog"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:border-indigo-500 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-800 dark:bg-indigo-950/20 dark:text-indigo-300"
          >
            <Plus size={16} />
            {t.addPerson}
          </button>
        </div>
      )}
    </SectionCard>
  );
}
