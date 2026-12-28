import { useCallback, useEffect, useState } from "react";
import { BookmarkPlus, Pencil, Trash2 } from "lucide-react";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { notificationApi, type SmsTemplateItem } from "../../services/phase4Api";
import SavedItemModal from "./SavedItemModal";
import { notificationsText } from "./notifications.text";

interface MessageTemplatesProps {
  message: string;
  onPick: (message: string) => void;
}

const chipClass =
  "rounded-full border border-slate-200 bg-white px-3 py-1.5 max-sm:min-h-10 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40";
const groupLabel = "mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400";

/** Ready-made and saved texts; one click fills the message box. */
const MessageTemplates = ({ message, onPick }: MessageTemplatesProps) => {
  const t = useText(notificationsText);
  const c = useText(commonText);
  const [saved, setSaved] = useState<SmsTemplateItem[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<{ id: number | null; title: string; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await notificationApi.listTemplates();
      setSaved(res.data.data || []);
      setLoadFailed(false);
    } catch (err) {
      logger.error("LOAD SMS TEMPLATES ERROR:", err);
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = (item: SmsTemplateItem) =>
    useConfirmStore.getState().show({
      title: t.deleteTextTitle,
      message: item.title,
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await notificationApi.deleteTemplate(item.id);
          useToastStore.getState().show(c.deleted, "success");
          await load();
        } catch (err: any) {
          useToastStore.getState().show(err?.response?.data?.message || c.deleteFailed, "error");
        }
      },
    });

  return (
    <div className="mb-3 flex flex-col gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40">
      <div>
        <p className={groupLabel}>{t.demoTexts}</p>
        <div className="flex flex-wrap gap-1.5">
          {t.demoTextList.map((item) => (
            <button key={item.title} type="button" title={item.message} onClick={() => onPick(item.message)} className={chipClass}>
              {item.title}
            </button>
          ))}
        </div>
      </div>

      {(saved.length > 0 || loadFailed) && (
        <div>
          <p className={groupLabel}>{t.savedTexts}</p>
          {loadFailed && (
            <button type="button" onClick={() => void load()} className="text-xs text-rose-600 underline dark:text-rose-400">
              {t.savedTextsLoadFailed}
            </button>
          )}
          <div className="flex flex-wrap gap-1.5">
            {saved.map((item) => (
              <span
                key={item.id}
                className="inline-flex max-w-full items-center rounded-full border border-indigo-200 bg-indigo-50 pe-1 text-xs dark:border-indigo-900 dark:bg-indigo-950/40"
              >
                <button
                  type="button"
                  title={item.message}
                  onClick={() => onPick(item.message)}
                  className="min-w-0 truncate py-1.5 pe-1 ps-3 max-sm:min-h-10 font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  {item.title}
                </button>
                <button
                  type="button"
                  aria-label={`${c.edit}: ${item.title}`}
                  title={c.edit}
                  onClick={() => setEditing(item)}
                  className="rounded-full p-1.5 max-sm:p-3 text-slate-500 transition hover:bg-white hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <Pencil size={13} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`${c.delete}: ${item.title}`}
                  title={c.delete}
                  onClick={() => remove(item)}
                  className="rounded-full p-1.5 max-sm:p-3 text-slate-500 transition hover:bg-white hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <Trash2 size={13} aria-hidden />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {message.trim() && (
        <button
          type="button"
          onClick={() => setEditing({ id: null, title: "", message })}
          className="inline-flex items-center gap-1.5 self-start text-start text-xs max-sm:min-h-10 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
        >
          <BookmarkPlus size={15} aria-hidden /> {t.saveThisText}
        </button>
      )}

      {editing && (
        <SavedItemModal
          title={editing.id === null ? t.saveThisText : t.editText}
          fields={[
            { label: t.textTitle, value: editing.title, placeholder: t.textTitlePlaceholder, maxLength: 100 },
            { label: t.message, value: editing.message, multiline: true },
          ]}
          onSave={async (title, text) => {
            const payload = { title, message: text };
            if (editing.id === null) await notificationApi.createTemplate(payload);
            else await notificationApi.updateTemplate(editing.id, payload);
            void load();
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

export default MessageTemplates;
