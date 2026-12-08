import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Play, PlayCircle, Plus, Search, Trash2, X } from "lucide-react";
import ConfirmModal from "@madrasha/shared-ui/src/components/ui/ConfirmModal";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { INSTITUTION_TYPE_LABELS, commonText, getText, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import {
  TUTORIAL_MODULE_KEYS,
  formatTutorialDuration,
  tutorialCatalogText,
  youtubeEmbedUrl,
  youtubeThumbnail,
  youtubeWatchUrl,
} from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import { tutorialVideoApi, type TutorialVideoDto } from "../../../services/superAdminCatalogApi";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import { tutorialVideosText } from "./tutorialVideos.text";
import TutorialVideoFormModal from "./TutorialVideoFormModal";

type StatusFilter = "all" | "active" | "inactive";

const MODULE_ORDER = new Map<string, number>(TUTORIAL_MODULE_KEYS.map((key, index) => [key, index]));
const moduleRank = (key: string) => MODULE_ORDER.get(key) ?? TUTORIAL_MODULE_KEYS.length;

const selectCls =
  "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export default function SuperAdminTutorialVideosPage() {
  const { show } = useToastStore();
  const t = useText(tutorialVideosText);
  const c = useText(commonText);
  const catalog = useText(tutorialCatalogText);
  const lang = useLang();

  const [items, setItems] = useState<TutorialVideoDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TutorialVideoDto | null>(null);
  const [previewTarget, setPreviewTarget] = useState<TutorialVideoDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TutorialVideoDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await tutorialVideoApi.list();
      setItems(res.data?.data || []);
    } catch {
      show(getText(tutorialVideosText).loadFailed, "error");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [show]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const counts = useMemo(() => {
    const active = items.filter((v) => v.is_active).length;
    return { total: items.length, active, inactive: items.length - active };
  }, [items]);

  /** Full list grouped by module (catalog order), keeping the global sort order inside each group. */
  const groups = useMemo(() => {
    const map = new Map<string, TutorialVideoDto[]>();
    for (const video of items) {
      const list = map.get(video.module);
      if (list) list.push(video);
      else map.set(video.module, [video]);
    }
    return [...map.entries()].sort((a, b) => moduleRank(a[0]) - moduleRank(b[0]));
  }, [items]);

  const query = search.trim().toLowerCase();
  const visibleGroups = useMemo(
    () =>
      groups
        .filter(([module]) => !moduleFilter || module === moduleFilter)
        .map(([module, videos]) => [
          module,
          videos.filter(
            (v) =>
              (statusFilter === "all" || (statusFilter === "active") === v.is_active) &&
              (!query || v.title.toLowerCase().includes(query) || (v.title_en ?? "").toLowerCase().includes(query)),
          ),
        ] as const)
        .filter(([, videos]) => videos.length > 0),
    [groups, moduleFilter, statusFilter, query],
  );
  const filtering = Boolean(query || statusFilter !== "all");

  const openAdd = () => {
    setEditTarget(null);
    setFormOpen(true);
  };

  const openEdit = (video: TutorialVideoDto) => {
    setEditTarget(video);
    setFormOpen(true);
  };

  const handleToggleActive = async (video: TutorialVideoDto) => {
    setItems((prev) => prev.map((v) => (v.id === video.id ? { ...v, is_active: !v.is_active } : v)));
    try {
      await tutorialVideoApi.update(video.id, { is_active: !video.is_active });
    } catch (err: any) {
      show(err?.response?.data?.message || t.statusFailed, "error");
      await loadItems();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await tutorialVideoApi.remove(deleteTarget.id);
      show(t.deleted, "success");
      setItems((prev) => prev.filter((v) => v.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err: any) {
      show(err?.response?.data?.message || c.deleteFailed, "error");
    } finally {
      setDeleting(false);
    }
  };

  /** Swap with the neighbour in the same module group, then save the whole (grouped) order. */
  const move = async (module: string, index: number, direction: -1 | 1) => {
    if (reordering) return;
    const group = groups.find(([key]) => key === module)?.[1];
    if (!group) return;
    const target = index + direction;
    if (target < 0 || target >= group.length) return;

    const reorderedGroup = [...group];
    [reorderedGroup[index], reorderedGroup[target]] = [reorderedGroup[target], reorderedGroup[index]];
    const next = groups.flatMap(([key, videos]) => (key === module ? reorderedGroup : videos));
    setItems(next);

    setReordering(true);
    try {
      await tutorialVideoApi.reorder(next.map((v) => v.id));
    } catch {
      show(t.orderFailed, "error");
      await loadItems();
    } finally {
      setReordering(false);
    }
  };

  const moduleLabel = (key: string) => (catalog.modules as Record<string, string>)[key] ?? key;

  return (
    <div className="mx-auto max-w-5xl">
      <SaPageHeader
        className="!mb-4"
        icon={PlayCircle}
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
          >
            <Plus size={16} />
            {t.addVideo}
          </button>
        }
      >
        <div className="grid grid-cols-3 gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-6">
          {[
            { label: t.statTotal, value: counts.total, cls: "text-slate-900 dark:text-white" },
            { label: t.statActive, value: counts.active, cls: "text-emerald-600 dark:text-emerald-400" },
            { label: t.statInactive, value: counts.inactive, cls: "text-slate-500 dark:text-slate-400" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
              <p className={`text-xl font-bold tabular-nums ${stat.cls}`}>{stat.value}</p>
            </div>
          ))}
        </div>
      </SaPageHeader>

      {/* Toolbar */}
      <div className="mb-4 flex flex-col gap-2 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            placeholder={t.searchPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setSearch("")}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white ps-9 pe-8 text-sm text-slate-800 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label={c.close}
              className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className={selectCls}>
          <option value="">{t.allModules}</option>
          {TUTORIAL_MODULE_KEYS.map((key) => (
            <option key={key} value={key}>{catalog.modules[key]}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} className={selectCls}>
          <option value="all">{t.allStatus}</option>
          <option value="active">{t.onlyActive}</option>
          <option value="inactive">{t.onlyInactive}</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="rounded-xl bg-white p-4 shadow-sm dark:bg-slate-900">
          <SkeletonList items={5} />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
            <PlayCircle size={28} />
          </span>
          <p className="text-base font-semibold text-slate-800 dark:text-slate-100">{t.emptyTitle}</p>
          <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{t.emptyText}</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Plus size={16} />
            {t.addVideo}
          </button>
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="rounded-xl bg-white py-12 text-center text-sm text-slate-500 shadow-sm dark:bg-slate-900 dark:text-slate-400">
          {t.noMatch}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {visibleGroups.map(([module, videos]) => {
            const fullGroup = groups.find(([key]) => key === module)?.[1] ?? videos;
            return (
              <section key={module} className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800">
                <header className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">{moduleLabel(module)}</h2>
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                    {t.videoCount(fullGroup.length)}
                  </span>
                </header>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {videos.map((video) => {
                    const index = fullGroup.findIndex((v) => v.id === video.id);
                    const duration = formatTutorialDuration(video.duration_sec);
                    return (
                      <li
                        key={video.id}
                        className={`flex flex-col gap-3 px-3 py-3 transition hover:bg-slate-50/60 dark:hover:bg-slate-800/30 sm:flex-row sm:items-center sm:px-4 ${
                          video.is_active ? "" : "opacity-60"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {!filtering && (
                            <div className="flex shrink-0 flex-col">
                              <button
                                type="button"
                                title={t.moveUp}
                                disabled={index <= 0 || reordering}
                                onClick={() => move(module, index, -1)}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                title={t.moveDown}
                                disabled={index === fullGroup.length - 1 || reordering}
                                onClick={() => move(module, index, 1)}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                              >
                                <ArrowDown size={14} />
                              </button>
                            </div>
                          )}
                          <button
                            type="button"
                            title={t.preview}
                            onClick={() => setPreviewTarget(video)}
                            className="group relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-slate-200 ring-1 ring-black/5 dark:bg-slate-800"
                          >
                            <img
                              src={youtubeThumbnail(video.youtube_id, "mq")}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/30">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-red-600 shadow-md transition group-hover:scale-110">
                                <Play size={16} className="ms-0.5" fill="currentColor" />
                              </span>
                            </span>
                            {duration && (
                              <span className="absolute bottom-1 end-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                                {duration}
                              </span>
                            )}
                          </button>
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{video.title}</p>
                          {video.title_en && (
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{video.title_en}</p>
                          )}
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {video.page_keys.length === 0 ? (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                {t.allPages}
                              </span>
                            ) : (
                              video.page_keys.map((key) => (
                                <span
                                  key={key}
                                  className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300"
                                >
                                  {catalog.pages[key] ?? key}
                                </span>
                              ))
                            )}
                            {video.institution_types.map((type) => (
                              <span
                                key={type}
                                className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                              >
                                {INSTITUTION_TYPE_LABELS[type]?.[lang] ?? type}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(video)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                              video.is_active
                                ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400"
                                : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {video.is_active ? c.active : c.inactive}
                          </button>
                          <a
                            href={youtubeWatchUrl(video.youtube_id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t.openYoutube}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <ExternalLink size={15} />
                          </a>
                          <button
                            type="button"
                            title={c.edit}
                            onClick={() => openEdit(video)}
                            className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            title={c.delete}
                            onClick={() => setDeleteTarget(video)}
                            className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <TutorialVideoFormModal
        open={formOpen}
        video={editTarget}
        defaultModule={moduleFilter}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          void loadItems();
        }}
      />

      <Modal
        open={!!previewTarget}
        title={previewTarget?.title || t.previewTitle}
        onClose={() => setPreviewTarget(null)}
        maxWidthClassName="max-w-4xl"
      >
        {previewTarget && (
          <div>
            <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
              <iframe
                key={previewTarget.youtube_id}
                src={youtubeEmbedUrl(previewTarget.youtube_id)}
                title={previewTarget.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                // YouTube embeds fail with error 153 when no referrer is sent.
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full"
              />
            </div>
            {previewTarget.description && (
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {previewTarget.description}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!deleteTarget}
        title={t.deleteTitle}
        message={t.deleteMessage(deleteTarget?.title ?? "")}
        confirmText={c.delete}
        cancelText={c.cancel}
        danger
        loading={deleting}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleDelete}
      />
    </div>
  );
}
