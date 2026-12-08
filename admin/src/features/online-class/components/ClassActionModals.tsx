import { useEffect, useState } from "react";
import { Ban, Trash2 } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { onlineClassApi } from "../../../services/onlineClassApi";
import { onlineClassText } from "../onlineClass.text";
import { classHeadline, classWithSection, formatDayDate, formatTime } from "../onlineClassFormat";
import type { OnlineClassDTO } from "../onlineClass.types";
import { btn } from "./ui";

export type ClassAction = { kind: "cancel" | "delete"; cls: OnlineClassDTO } | null;

function CheckRow({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 px-3.5 py-3 transition hover:border-teal-300 hover:bg-teal-50/40 dark:border-slate-700 dark:hover:border-teal-800 dark:hover:bg-teal-950/20">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded border-slate-300 accent-teal-600 dark:border-slate-600"
      />
      <span className="min-w-0">
        <span className="block text-sm text-slate-800 dark:text-slate-100">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

/** Cancel (apply_to_series + notify) and delete (apply_to_series) dialogs. */
export default function ClassActionModals({ action, onClose, onDone }: { action: ClassAction; onClose: () => void; onDone: () => void }) {
  const t = useText(onlineClassText);
  const lang = useLang();
  const [applySeries, setApplySeries] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setApplySeries(false);
    setNotify(true);
    setBusy(false);
  }, [action]);

  if (!action) return null;
  const { kind, cls } = action;
  const name = `${classHeadline(cls)} · ${classWithSection(cls)}`;
  const when = `${formatDayDate(cls.starts_at, lang, t)}, ${formatTime(cls.starts_at, lang, t)}`;
  const isCancel = kind === "cancel";
  const m = isCancel ? t.list.cancelModal : t.list.deleteModal;

  const submit = async () => {
    setBusy(true);
    try {
      if (isCancel) {
        const res = await onlineClassApi.cancel(cls.id, { apply_to_series: cls.series_id ? applySeries : undefined, notify });
        useToastStore.getState().show(t.list.cancelModal.done(localizeDigits(res?.cancelled ?? 1, lang)), "success");
      } else {
        await onlineClassApi.remove(cls.id, { apply_to_series: !!cls.series_id && applySeries });
        useToastStore.getState().show(t.list.deleteModal.done, "success");
      }
      onDone();
      onClose();
    } catch {
      // the api interceptor already toasts the server's message
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={m.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isCancel ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"
            }`}
          >
            {isCancel ? <Ban size={20} /> : <Trash2 size={20} />}
          </span>
          <p className="pt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{m.message(name, when)}</p>
        </div>

        {(cls.series_id || isCancel) && (
          <div className="space-y-2">
            {cls.series_id && <CheckRow checked={applySeries} onChange={setApplySeries} label={m.applySeries} />}
            {isCancel && <CheckRow checked={notify} onChange={setNotify} label={t.list.cancelModal.notify} hint={t.list.cancelModal.notifyHint} />}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {isCancel ? t.list.cancelModal.keep : t.form.cancel}
          </button>
          <button type="button" className={btn.danger} onClick={submit} disabled={busy}>
            {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
            {m.confirm}
          </button>
        </div>
      </div>
    </Modal>
  );
}
