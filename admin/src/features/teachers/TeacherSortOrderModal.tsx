import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, UserRound } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import api from "../../services/api";
import { teacherStaffText } from "./teacherStaff.text";

export type SortableTeacher = {
  id: number | string;
  name_bn?: string;
  name?: string;
  designation?: string | null;
  image?: string | null;
  registration_no?: number | string;
  sort_order?: number | string | null;
};

type Props = {
  open: boolean;
  /** All live teachers, already in the current ক্রম order. */
  teachers: SortableTeacher[];
  onClose: () => void;
  onSaved: () => void;
};

/**
 * ক্রম সাজান: reorder the whole teacher list (drag, ↑/↓ or type a position)
 * and save it in one call. Only the display order changes - the permanent
 * registration number is never touched.
 */
const TeacherSortOrderModal = ({ open, teachers, onClose, onSaved }: Props) => {
  const t = useText(teacherStaffText);
  const lang = useLang();
  const [rows, setRows] = useState<SortableTeacher[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // Typed position per row id while editing; applied on blur / Enter.
  const [positionDraft, setPositionDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setRows(teachers);
    setPositionDraft({});
    setDragIndex(null);
  }, [open, teachers]);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= rows.length) return;
    setRows((current) => {
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const applyPosition = (index: number, id: string) => {
    const raw = positionDraft[id];
    setPositionDraft(({ [id]: _drop, ...rest }) => rest);
    if (raw === undefined) return;
    // Accept Bangla digits too.
    const value = Number(raw.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    if (!Number.isInteger(value) || value < 1) return;
    move(index, Math.min(value, rows.length) - 1);
  };

  const resetByRegistration = () =>
    setRows((current) =>
      [...current].sort((a, b) => Number(a.registration_no || 0) - Number(b.registration_no || 0) || Number(a.id) - Number(b.id)),
    );

  const changed = rows.some((row, index) => String(row.id) !== String(teachers[index]?.id));

  const save = async () => {
    if (!changed) {
      useToastStore.getState().show(t.sortNoChange, "info");
      return;
    }
    try {
      setSaving(true);
      await api.put("/teachers/sort-order", { ids: rows.map((row) => Number(row.id)) });
      useToastStore.getState().show(t.sortSaved, "success");
      onSaved();
      onClose();
    } catch {
      useToastStore.getState().show(t.sortSaveFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  const iconButton =
    "flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 text-gray-600 transition hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <Modal open={open} title={t.sortOrderTitle} onClose={saving ? () => undefined : onClose} maxWidthClassName="max-w-2xl">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <p className="text-sm text-gray-600 dark:text-slate-400">{t.sortOrderHint}</p>
          <button
            type="button"
            onClick={resetByRegistration}
            className="h-9 shrink-0 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t.sortResetByRegistration}
          </button>
        </div>

        <ol className="max-h-[60vh] divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-slate-800 dark:border-slate-700">
          {rows.map((row, index) => {
            const id = String(row.id);
            const name = row.name_bn || row.name || t.none;
            return (
              <li
                key={id}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (dragIndex === null || dragIndex === index) return;
                  move(dragIndex, index);
                  setDragIndex(index);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`flex items-center gap-2 bg-white px-2 py-1.5 dark:bg-slate-900 ${dragIndex === index ? "opacity-50" : ""}`}
              >
                <GripVertical size={18} className="shrink-0 cursor-grab text-gray-400" aria-hidden="true" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={positionDraft[id] ?? localizeDigits(index + 1, lang)}
                  onChange={(event) => setPositionDraft((current) => ({ ...current, [id]: event.target.value }))}
                  onBlur={() => applyPosition(index, id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      (event.target as HTMLInputElement).blur();
                    }
                  }}
                  aria-label={t.sortPositionLabel(name)}
                  className="h-8 w-14 shrink-0 rounded-md border border-gray-300 text-center text-sm font-semibold outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {row.image ? (
                  <img src={row.image} alt="" className="h-8 w-8 shrink-0 rounded-full border border-gray-200 object-cover dark:border-slate-700" loading="lazy" />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                    <UserRound size={16} strokeWidth={1.6} aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-800 dark:text-slate-100">{name}</p>
                  <p className="truncate text-xs text-gray-500 dark:text-slate-400">
                    {row.designation || t.none} · {t.fields.registration_no}: {localizeDigits(row.registration_no ?? "", lang)}
                  </p>
                </div>
                <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label={t.sortMoveUp} title={t.sortMoveUp} className={iconButton}>
                  <ArrowUp size={16} />
                </button>
                <button type="button" onClick={() => move(index, index + 1)} disabled={index === rows.length - 1} aria-label={t.sortMoveDown} title={t.sortMoveDown} className={iconButton}>
                  <ArrowDown size={16} />
                </button>
              </li>
            );
          })}
        </ol>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-10 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? t.sortSaving : t.sortSave}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default TeacherSortOrderModal;
