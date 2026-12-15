import { useEffect, useState } from "react";
import { CirclePause, Eye } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { SUSPENSION_REASONS, type SuspensionReason } from "../../services/superAdminApi";
import { suspendText } from "./suspend.text";

const NOTE_MAX = 500;

/** Suspend with a reason (and an optional note for the account owner). */
export default function SuspendMadrasaModal({
  madrasaName,
  busy = false,
  onConfirm,
  onClose,
}: {
  madrasaName: string;
  busy?: boolean;
  onConfirm: (input: { reason: SuspensionReason; note?: string }) => void;
  onClose: () => void;
}) {
  const t = useText(suspendText);
  const [reason, setReason] = useState<SuspensionReason>("PAYMENT_DUE");
  const [note, setNote] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="suspend-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:p-6"
      >
        <h3 id="suspend-title" className="flex items-center gap-2 text-lg font-bold text-amber-700 dark:text-amber-400">
          <CirclePause size={20} aria-hidden="true" />
          {t.suspendTitle(madrasaName)}
        </h3>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.suspendIntro}</p>

        <fieldset className="mt-4" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{t.reasonLabel}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {SUSPENSION_REASONS.map((key) => (
              <label
                key={key}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                  reason === key
                    ? "border-amber-400 bg-amber-50 font-semibold text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <input
                  type="radio"
                  name="suspension-reason"
                  value={key}
                  checked={reason === key}
                  onChange={() => setReason(key)}
                  className="accent-amber-600"
                />
                {t.reasons[key]}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-4 block">
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t.noteLabel}</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
            disabled={busy}
            rows={3}
            placeholder={t.notePlaceholder}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          />
          <span className="mt-1 flex justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t.noteHint}</span>
            <span className="shrink-0 tabular-nums">{note.length}/{NOTE_MAX}</span>
          </span>
        </label>

        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <p className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Eye size={14} aria-hidden="true" />
            {t.whoSeesWhat}
          </p>
          <ul className="list-disc space-y-0.5 ps-5">
            <li>{t.seesOwner}</li>
            <li>{t.seesStaff}</li>
            <li>{t.seesGuardian}</li>
            <li>{t.seesPublic}</li>
          </ul>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t.cancel}
          </Button>
          <Button
            onClick={() => onConfirm({ reason, note: note.trim() || undefined })}
            disabled={busy}
            className="!bg-amber-600 hover:!bg-amber-700"
          >
            {busy ? "..." : t.confirmSuspend}
          </Button>
        </div>
      </div>
    </div>
  );
}
