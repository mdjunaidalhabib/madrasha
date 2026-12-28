import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { commonText, localizeDigits, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { notificationApi, type SmsContactItem } from "../../services/phase4Api";
import RecipientRow from "./RecipientRow";
import SavedItemModal from "./SavedItemModal";
import { notificationsText } from "./notifications.text";

/** Same limit as MAX_SMS_CONTACTS in the backend, which enforces it. */
const MAX_SAVED_NUMBERS = 5;

type ContactDraft = { id: number | null; name: string; phone: string };

export const ContactModal = ({
  contact,
  onSaved,
  onClose,
}: {
  contact: ContactDraft;
  onSaved?: () => void;
  onClose: () => void;
}) => {
  const t = useText(notificationsText);
  const c = useText(commonText);
  return (
    <SavedItemModal
      title={contact.id === null ? t.saveNumber : t.editNumber}
      fields={[
        { label: c.name, value: contact.name, maxLength: 100 },
        { label: t.phoneNumber, value: contact.phone, placeholder: t.phonePlaceholder, maxLength: 30 },
      ]}
      onSave={async (name, phone) => {
        const payload = { name, phone: toAsciiDigits(phone) };
        if (contact.id === null) await notificationApi.createContact(payload);
        else await notificationApi.updateContact(contact.id, payload);
        onSaved?.();
      }}
      onClose={onClose}
    />
  );
};

/** Saved phone numbers (at most 5): pick, add, edit, delete. */
const SavedNumbers = ({ onPick }: { onPick: (name: string, phone: string) => void }) => {
  const t = useText(notificationsText);
  const c = useText(commonText);
  const lang = useLang();
  const [contacts, setContacts] = useState<SmsContactItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [editing, setEditing] = useState<ContactDraft | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await notificationApi.listContacts();
      setContacts(res.data.data || []);
      setStatus("ready");
    } catch (err) {
      logger.error("LOAD SMS CONTACTS ERROR:", err);
      setStatus("failed");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const left = Math.max(0, MAX_SAVED_NUMBERS - contacts.length);
  const full = status === "ready" && left === 0;

  const remove = (item: SmsContactItem) =>
    useConfirmStore.getState().show({
      title: t.deleteNumberTitle,
      message: `${item.name} — ${item.phone}`,
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await notificationApi.deleteContact(item.id);
          useToastStore.getState().show(c.deleted, "success");
          await load();
        } catch (err: any) {
          useToastStore.getState().show(err?.response?.data?.message || c.deleteFailed, "error");
        }
      },
    });

  const note = "p-5 text-center text-sm text-slate-500 dark:text-slate-400";

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {status === "ready" && (
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {t.savedCount(localizeDigits(contacts.length, lang), localizeDigits(MAX_SAVED_NUMBERS, lang))}
            </p>
            <p className={`text-xs ${full ? "text-amber-700 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"}`}>
              {full ? t.savedFull : t.savedLeft(localizeDigits(left, lang))}
            </p>
          </div>
        )}
        <button
          type="button"
          disabled={status !== "ready" || full}
          onClick={() => setEditing({ id: null, name: "", phone: "" })}
          className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap max-sm:flex-auto sm:h-9 gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800"
        >
          <Plus size={16} aria-hidden /> {t.addNumber}
        </button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        {status === "loading" ? (
          <div className={note}>{t.loading}</div>
        ) : status === "failed" ? (
          <button type="button" onClick={() => void load()} className={`${note} w-full underline`}>
            {t.savedNumbersLoadFailed}
          </button>
        ) : contacts.length === 0 ? (
          <div className={note}>{t.noSavedNumbers}</div>
        ) : (
          contacts.map((item) => (
            <RecipientRow
              key={item.id}
              name={item.name}
              detail={item.phone}
              onPick={() => onPick(item.name, item.phone)}
              actions={
                <div className="flex shrink-0 sm:pe-2">
                  <button
                    type="button"
                    aria-label={`${c.edit}: ${item.name}`}
                    title={c.edit}
                    onClick={() => setEditing(item)}
                    className="rounded-lg p-2 max-sm:p-3 text-slate-500 transition hover:bg-white hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-700"
                  >
                    <Pencil size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`${c.delete}: ${item.name}`}
                    title={c.delete}
                    onClick={() => remove(item)}
                    className="rounded-lg p-2 max-sm:p-3 text-slate-500 transition hover:bg-white hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-700"
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                </div>
              }
            />
          ))
        )}
      </div>
      {editing && <ContactModal contact={editing} onSaved={() => void load()} onClose={() => setEditing(null)} />}
    </>
  );
};

export default SavedNumbers;
