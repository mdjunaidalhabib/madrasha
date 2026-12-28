import { useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { notificationsText } from "./notifications.text";

interface Field {
  label: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
}

interface SavedItemModalProps {
  title: string;
  /** Initial values; mount a fresh modal per item. */
  fields: [Field, Field];
  onSave: (first: string, second: string) => Promise<unknown>;
  onClose: () => void;
}

const inputClass =
  "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

/** Add/edit dialog shared by saved texts (title + message) and saved numbers (name + phone). */
const SavedItemModal = ({ title, fields, onSave, onClose }: SavedItemModalProps) => {
  const t = useText(notificationsText);
  const c = useText(commonText);
  const [values, setValues] = useState(fields.map((f) => f.value));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const [first, second] = values.map((v) => v.trim());
    if (!first || !second) {
      useToastStore.getState().show(t.fillAllFields, "error");
      return;
    }
    try {
      setSaving(true);
      await onSave(first, second);
      useToastStore.getState().show(c.saved, "success");
      onClose();
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || c.saveFailed, "error");
      setSaving(false);
    }
  };

  return (
    <Modal open title={title} onClose={onClose} maxWidthClassName="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex flex-col gap-4"
      >
        {fields.map((field, i) => {
          const shared = {
            value: values[i],
            onChange: (e: { target: { value: string } }) =>
              setValues((prev) => prev.map((v, j) => (j === i ? e.target.value : v))),
            placeholder: field.placeholder,
            maxLength: field.maxLength,
            className: inputClass,
          };
          return (
            <label key={field.label} className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{field.label}</span>
              {field.multiline ? <textarea rows={5} {...shared} /> : <input type="text" {...shared} />}
            </label>
          );
        })}
        <div className="flex justify-end gap-2 max-sm:*:h-11 max-sm:*:flex-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            {c.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-xl bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? c.saving : c.save}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default SavedItemModal;
