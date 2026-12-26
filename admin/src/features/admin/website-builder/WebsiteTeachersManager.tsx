import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import SectionCard from "../../../components/settings/SectionCard";
import WebsiteItemDialog from "./WebsiteItemDialog";
import { websiteTeachersText } from "./websiteTeachers.text";
import { CLOUD_NOT_CONFIGURED_MSG, isPendingCloudUpload } from "../../../utils/cloudUpload";
import {
  deleteWebsiteTeacher,
  reorderWebsiteTeachers,
  saveWebsiteTeacher,
  type WebsiteTeacher,
  type WebsiteTeacherPayload,
} from "../../../services/websiteApi";

const emptyTeacher: WebsiteTeacherPayload = {
  name: "",
  designation: "",
  subject: "",
  qualification: "",
  phone: "",
  email: "",
  bio: "",
  photo_url: "",
  is_published: 1,
};

/** Website-only institutions have no teacher module - this list is what the
 * public site's teachers section shows (GET /website/admin/settings ->
 * manual_teachers). */
export default function WebsiteTeachersManager({
  initialTeachers,
  autoOpenAdd = false,
  onTeachersChange,
}: {
  initialTeachers: WebsiteTeacher[];
  autoOpenAdd?: boolean;
  /** Keeps the parent copy in sync so switching tabs and back shows fresh data. */
  onTeachersChange?: (teachers: WebsiteTeacher[]) => void;
}) {
  const t = useText(websiteTeachersText);
  const lang = useLang();
  const toast = useToastStore((s) => s.show);

  const [teachers, setTeachers] = useState<WebsiteTeacher[]>(initialTeachers);
  const [dialogOpen, setDialogOpen] = useState(autoOpenAdd);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<WebsiteTeacherPayload>(emptyTeacher);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const orderBeforeDrag = useRef<WebsiteTeacher[] | null>(null);

  useEffect(() => {
    onTeachersChange?.(teachers);
  }, [teachers, onTeachersChange]);

  const num = (n: number) => localizeDigits(n, lang);
  const publishedCount = teachers.filter((item) => item.is_published !== 0).length;
  const original = editingId === null ? undefined : teachers.find((item) => item.id === editingId);

  const openAdd = () => {
    setEditingId(null);
    setDraft(emptyTeacher);
    setDialogOpen(true);
  };

  const openEdit = (item: WebsiteTeacher) => {
    setEditingId(item.id);
    setDraft({ ...item });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingId(null);
    setDraft(emptyTeacher);
  };

  const submit = async () => {
    if (!draft.name?.trim()) {
      toast(t.nameRequired, "error");
      return;
    }
    if (isPendingCloudUpload(draft.photo_url ?? undefined)) {
      toast(CLOUD_NOT_CONFIGURED_MSG, "error");
      return;
    }
    setSaving(true);
    try {
      const payload: WebsiteTeacherPayload = {
        ...draft,
        name: draft.name.trim(),
        sort_order: editingId === null ? teachers.length : draft.sort_order,
      };
      const saved = await saveWebsiteTeacher(payload);
      if (editingId === null) {
        setTeachers((prev) => [...prev, saved]);
        toast(t.added, "success");
      } else {
        setTeachers((prev) => prev.map((item) => (item.id === editingId ? { ...item, ...saved } : item)));
        toast(t.updated, "success");
      }
      closeDialog();
    } catch (err) {
      logger.error("SAVE WEBSITE TEACHER ERROR:", err);
      toast(t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (item: WebsiteTeacher) => {
    const next: 0 | 1 = item.is_published === 0 ? 1 : 0;
    setBusyId(item.id);
    setTeachers((prev) => prev.map((row) => (row.id === item.id ? { ...row, is_published: next } : row)));
    try {
      await saveWebsiteTeacher({ ...item, is_published: next });
    } catch (err) {
      logger.error("TOGGLE WEBSITE TEACHER ERROR:", err);
      setTeachers((prev) => prev.map((row) => (row.id === item.id ? { ...row, is_published: item.is_published } : row)));
      toast(t.saveFailed, "error");
    } finally {
      setBusyId(null);
    }
  };

  const remove = (item: WebsiteTeacher) => {
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.deleteMessage(item.name),
      confirmText: t.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await deleteWebsiteTeacher(item.id);
          setTeachers((prev) => prev.filter((row) => row.id !== item.id));
          toast(t.deleted, "success");
        } catch (err) {
          logger.error("DELETE WEBSITE TEACHER ERROR:", err);
          toast(t.deleteFailed, "error");
        }
      },
    });
  };

  const persistOrder = async (next: WebsiteTeacher[], previous: WebsiteTeacher[]) => {
    try {
      await reorderWebsiteTeachers(next.map((item) => item.id));
      toast(t.orderSaved, "success");
    } catch (err) {
      logger.error("REORDER WEBSITE TEACHERS ERROR:", err);
      setTeachers(previous);
      toast(t.orderFailed, "error");
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= teachers.length) return;
    const previous = teachers;
    const next = [...teachers];
    [next[index], next[target]] = [next[target], next[index]];
    const withOrder = next.map((item, i) => ({ ...item, sort_order: i }));
    setTeachers(withOrder);
    void persistOrder(withOrder, previous);
  };

  /* ---- HTML5 drag & drop (desktop); arrow buttons cover touch + keyboard ---- */
  const onDragStart = (id: number) => {
    orderBeforeDrag.current = teachers;
    setDragId(id);
  };
  const onDragEnter = (id: number) => {
    if (dragId === null || id === dragId) return;
    setOverId(id);
    setTeachers((prev) => {
      const from = prev.findIndex((item) => item.id === dragId);
      const to = prev.findIndex((item) => item.id === id);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };
  const onDragEnd = () => {
    const previous = orderBeforeDrag.current;
    orderBeforeDrag.current = null;
    setDragId(null);
    setOverId(null);
    if (!previous) return;
    const changed = previous.some((item, i) => teachers[i]?.id !== item.id);
    if (!changed) return;
    const withOrder = teachers.map((item, i) => ({ ...item, sort_order: i }));
    setTeachers(withOrder);
    void persistOrder(withOrder, previous);
  };

  const iconBtn =
    "flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100";

  return (
    <div className="space-y-6">
      {createPortal(
        <WebsiteItemDialog<WebsiteTeacherPayload>
          open={dialogOpen}
          title={editingId !== null ? t.editTitle : t.add}
          editing={editingId !== null}
          icon={GraduationCap}
          draft={draft}
          original={original}
          fields={[
            { key: "name", label: t.name, required: true },
            { key: "designation", label: t.designation, placeholder: t.designationPlaceholder },
            { key: "subject", label: t.subject, placeholder: t.subjectPlaceholder },
            { key: "qualification", label: t.qualification, placeholder: t.qualificationPlaceholder },
            { key: "phone", label: t.phone },
            { key: "email", label: t.email },
            { key: "bio", label: t.bio, type: "textarea" },
          ]}
          saving={saving}
          image={{ key: "photo_url", label: t.photo, hint: t.photoHint }}
          onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
          onClose={closeDialog}
          onSubmit={submit}
        />,
        document.body,
      )}

      <SectionCard
        title={t.title}
        hint={t.hint}
        actions={
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm shadow-teal-600/20 transition hover:-translate-y-0.5 hover:shadow-md active:translate-y-0"
          >
            <Plus size={15} />
            {t.add}
          </button>
        }
      >
        {teachers.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {t.total(num(teachers.length))}
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              {t.publishedCount(num(publishedCount))}
            </span>
          </div>
        )}

        {teachers.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-teal-200 bg-gradient-to-b from-teal-50/60 to-transparent px-6 py-12 text-center dark:border-teal-900/60 dark:from-teal-950/20">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-sm ring-1 ring-teal-100 dark:bg-slate-900 dark:text-teal-400 dark:ring-teal-900">
              <GraduationCap size={30} strokeWidth={1.6} />
            </span>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.emptyTitle}</h3>
            <p className="max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">{t.emptyHint}</p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700"
            >
              <Plus size={15} />
              {t.add}
            </button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {teachers.map((item, index) => {
              const hidden = item.is_published === 0;
              const dragging = dragId === item.id;
              return (
                <li
                  key={item.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    onDragStart(item.id);
                  }}
                  onDragEnter={() => onDragEnter(item.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDragEnd={onDragEnd}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition dark:bg-slate-900 ${
                    dragging
                      ? "scale-[0.98] border-teal-400 opacity-60 ring-2 ring-teal-400/40"
                      : overId === item.id
                        ? "border-teal-300 dark:border-teal-700"
                        : "border-slate-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700"
                  }`}
                >
                  <div className="relative h-16 bg-gradient-to-r from-teal-500/90 via-emerald-500/80 to-cyan-500/80 dark:from-teal-800 dark:via-emerald-800 dark:to-cyan-800">
                    <span
                      className="absolute start-2 top-2 flex h-7 w-7 cursor-grab items-center justify-center rounded-lg bg-white/20 text-white backdrop-blur active:cursor-grabbing"
                      title={t.dragToReorder}
                      aria-hidden="true"
                    >
                      <GripVertical size={15} />
                    </span>
                    <span className="absolute end-2 top-2 rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white backdrop-blur">
                      {num(index + 1)}
                    </span>
                  </div>

                  <div className="-mt-10 flex flex-1 flex-col items-center px-4 pb-4 text-center">
                    <div className={`relative ${hidden ? "opacity-60 grayscale" : ""}`}>
                      {item.photo_url ? (
                        <img
                          src={item.photo_url}
                          alt={item.name}
                          className="h-20 w-20 rounded-full border-4 border-white object-cover shadow-md dark:border-slate-900"
                        />
                      ) : (
                        <span className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-slate-100 text-slate-400 shadow-md dark:border-slate-900 dark:bg-slate-800 dark:text-slate-500">
                          <UserRound size={34} strokeWidth={1.5} />
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 line-clamp-2 text-base font-bold text-slate-900 dark:text-slate-100">{item.name}</h3>
                    {item.designation && (
                      <p className="mt-0.5 line-clamp-1 text-sm text-teal-700 dark:text-teal-400">{item.designation}</p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                      {item.subject && (
                        <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                          <BookOpen size={11} className="shrink-0" />
                          <span className="truncate">{item.subject}</span>
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          hidden
                            ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                            : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                        }`}
                      >
                        {hidden ? t.hidden : t.published}
                      </span>
                    </div>
                    {item.qualification && (
                      <p className="mt-2 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{item.qualification}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1 border-t border-slate-100 px-2 py-1.5 dark:border-slate-800">
                    <div className="flex items-center">
                      <button type="button" className={iconBtn} disabled={index === 0} onClick={() => move(index, -1)} title={t.moveUp} aria-label={t.moveUp}>
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={index === teachers.length - 1}
                        onClick={() => move(index, 1)}
                        title={t.moveDown}
                        aria-label={t.moveDown}
                      >
                        <ArrowDown size={15} />
                      </button>
                    </div>
                    <div className="flex items-center">
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={busyId === item.id}
                        onClick={() => void togglePublish(item)}
                        title={hidden ? t.showOnSite : t.hideFromSite}
                        aria-label={hidden ? t.showOnSite : t.hideFromSite}
                      >
                        {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} hover:!bg-blue-50 hover:!text-blue-600 dark:hover:!bg-blue-950/40 dark:hover:!text-blue-400`}
                        onClick={() => openEdit(item)}
                        title={t.edit}
                        aria-label={t.edit}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/40 dark:hover:!text-red-400`}
                        onClick={() => remove(item)}
                        title={t.delete}
                        aria-label={t.delete}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
