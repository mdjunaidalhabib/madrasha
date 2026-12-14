import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock, Loader2, Sparkles, Youtube } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import {
  INSTITUTION_TYPES,
  INSTITUTION_TYPE_LABELS,
  commonText,
  useLang,
  useText,
  type InstitutionType,
} from "@madrasha/shared-ui/src/i18n";
import {
  TUTORIAL_MODULE_KEYS,
  formatTutorialDuration,
  pagesOfModule,
  parseTutorialDuration,
  tutorialCatalogText,
  youtubeThumbnail,
} from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import { tutorialVideoApi, type TutorialVideoDto, type TutorialVideoPayload } from "../../../services/superAdminCatalogApi";
import { tutorialVideosText } from "./tutorialVideos.text";
import { parseYoutubeId } from "./youtubeId";
import { durationFromBrowser } from "./youtubeBrowserDuration";

type FormState = {
  youtube_url: string;
  title: string;
  title_en: string;
  description: string;
  description_en: string;
  module: string;
  page_keys: string[];
  institution_types: InstitutionType[];
  duration: string;
  is_active: boolean;
};

const emptyForm = (module = ""): FormState => ({
  youtube_url: "",
  title: "",
  title_en: "",
  description: "",
  description_en: "",
  module,
  page_keys: [],
  institution_types: [],
  duration: "",
  is_active: true,
});

const fromVideo = (video: TutorialVideoDto): FormState => ({
  youtube_url: `https://www.youtube.com/watch?v=${video.youtube_id}`,
  title: video.title,
  title_en: video.title_en ?? "",
  description: video.description ?? "",
  description_en: video.description_en ?? "",
  module: video.module,
  page_keys: video.page_keys ?? [],
  institution_types: video.institution_types ?? [],
  duration: formatTutorialDuration(video.duration_sec),
  is_active: video.is_active,
});

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500";
const textareaCls = inputCls.replace("h-10", "min-h-[84px] py-2 leading-relaxed");
const labelCls = "mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300";

type Props = {
  open: boolean;
  /** null = add a new video. */
  video: TutorialVideoDto | null;
  /** Pre-selected module for a new video (the list's current filter). */
  defaultModule?: string;
  onClose: () => void;
  onSaved: () => void;
};

export default function TutorialVideoFormModal({ open, video, defaultModule = "", onClose, onSaved }: Props) {
  const t = useText(tutorialVideosText);
  const c = useText(commonText);
  const catalog = useText(tutorialCatalogText);
  const lang = useLang();
  const { show } = useToastStore();

  const [form, setForm] = useState<FormState>(emptyForm());
  const [errors, setErrors] = useState<Partial<Record<"youtube_url" | "title" | "module" | "duration", string>>>({});
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [channel, setChannel] = useState<string | null>(null);
  const lastLookedUp = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(video ? fromVideo(video) : emptyForm(defaultModule));
    setErrors({});
    setChannel(null);
    lastLookedUp.current = video?.youtube_id ?? null;
  }, [open, video, defaultModule]);

  const youtubeId = useMemo(() => parseYoutubeId(form.youtube_url), [form.youtube_url]);
  const modulePages = useMemo(() => (form.module ? pagesOfModule(form.module) : []), [form.module]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key in errors) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const runLookup = async (rawUrl: string, force = false) => {
    const id = parseYoutubeId(rawUrl);
    if (!id) {
      if (rawUrl.trim()) setErrors((prev) => ({ ...prev, youtube_url: t.invalidLink }));
      return;
    }
    if (!force && lastLookedUp.current === id) return;
    lastLookedUp.current = id;
    setLookingUp(true);
    try {
      const res = await tutorialVideoApi.lookup(rawUrl);
      const info = res.data?.data;
      if (!info) return;
      // Server on a datacenter IP is often bot-walled by YouTube (no length);
      // the browser can still read it through the IFrame player.
      if (!info.duration_sec) info.duration_sec = await durationFromBrowser(id);
      if (lastLookedUp.current !== id) return;
      setChannel(info.channel);
      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : info.title ?? prev.title,
        duration: info.duration_sec && (force || !prev.duration.trim()) ? formatTutorialDuration(info.duration_sec) : prev.duration,
      }));
      if (!info.title && !info.duration_sec) show(t.lookupFailed, "info");
    } catch {
      const seconds = await durationFromBrowser(id);
      if (seconds && lastLookedUp.current === id) {
        setForm((prev) => ({
          ...prev,
          duration: force || !prev.duration.trim() ? formatTutorialDuration(seconds) : prev.duration,
        }));
      } else {
        show(t.lookupFailed, "error");
      }
    } finally {
      setLookingUp(false);
    }
  };

  const changeModule = (module: string) => {
    const allowed = new Set(pagesOfModule(module).map((page) => page.key));
    setForm((prev) => ({ ...prev, module, page_keys: prev.page_keys.filter((key) => allowed.has(key)) }));
    setErrors((prev) => ({ ...prev, module: undefined }));
  };

  const togglePage = (key: string) =>
    set("page_keys", form.page_keys.includes(key) ? form.page_keys.filter((k) => k !== key) : [...form.page_keys, key]);

  const toggleType = (type: InstitutionType) =>
    set(
      "institution_types",
      form.institution_types.includes(type)
        ? form.institution_types.filter((x) => x !== type)
        : [...form.institution_types, type],
    );

  const validate = () => {
    const next: typeof errors = {};
    if (!youtubeId) next.youtube_url = t.invalidLink;
    if (!form.title.trim()) next.title = t.titleRequired;
    if (!form.module) next.module = t.moduleRequired;
    if (form.duration.trim() && parseTutorialDuration(form.duration) === null) next.duration = t.invalidDuration;
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (saving || !validate()) return;
    const payload: TutorialVideoPayload = {
      youtube_url: form.youtube_url.trim(),
      title: form.title.trim(),
      title_en: form.title_en.trim() || null,
      description: form.description.trim() || null,
      description_en: form.description_en.trim() || null,
      module: form.module,
      page_keys: form.page_keys,
      institution_types: form.institution_types,
      duration_sec: parseTutorialDuration(form.duration),
      is_active: form.is_active,
    };
    setSaving(true);
    try {
      if (video) await tutorialVideoApi.update(video.id, payload);
      else await tutorialVideoApi.create(payload);
      show(video ? t.updated : t.created, "success");
      onSaved();
    } catch (err: any) {
      show(err?.response?.data?.message || t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  const errorText = (message?: string) =>
    message ? <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{message}</p> : null;

  return (
    <Modal
      open={open}
      title={video ? t.editTitle : t.addTitle}
      onClose={() => !saving && onClose()}
      maxWidthClassName="max-w-3xl"
    >
      <div className="flex flex-col gap-5">
        {/* YouTube link + live preview */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40 sm:p-4">
          <label className={labelCls} htmlFor="tv-url">
            {t.youtubeLink} <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Youtube size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-red-500" />
              <input
                id="tv-url"
                type="url"
                autoFocus
                placeholder="https://youtu.be/..."
                value={form.youtube_url}
                onChange={(e) => set("youtube_url", e.target.value)}
                onBlur={(e) => void runLookup(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text");
                  window.setTimeout(() => void runLookup(pasted), 0);
                }}
                className={`${inputCls} ps-9 ${errors.youtube_url ? "!border-rose-400" : ""}`}
              />
            </div>
            <button
              type="button"
              disabled={!youtubeId || lookingUp}
              onClick={() => void runLookup(form.youtube_url, true)}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-sm font-medium text-violet-700 transition hover:bg-violet-50 disabled:opacity-50 dark:border-violet-900 dark:bg-slate-900 dark:text-violet-300 dark:hover:bg-violet-950/40"
            >
              {lookingUp ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {lookingUp ? t.fetching : t.fetchInfo}
            </button>
          </div>
          {errorText(errors.youtube_url) ?? <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.youtubeHint}</p>}

          {youtubeId && (
            <div className="mt-3 flex items-center gap-3">
              <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-slate-200 ring-1 ring-black/5 dark:bg-slate-800">
                <img src={youtubeThumbnail(youtubeId, "mq")} alt="" className="h-full w-full object-cover" />
                {lookingUp && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <Loader2 size={18} className="animate-spin text-white" />
                  </div>
                )}
              </div>
              <div className="min-w-0 text-sm">
                <p className="line-clamp-2 font-semibold text-slate-800 dark:text-slate-100">{form.title || "—"}</p>
                {channel && (
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {t.channel}: {channel}
                  </p>
                )}
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">{youtubeId}</p>
              </div>
            </div>
          )}
        </section>

        {/* Titles */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="tv-title">
              {t.titleBn} <span className="text-rose-500">*</span>
            </label>
            <input
              id="tv-title"
              value={form.title}
              maxLength={200}
              placeholder={t.titleBnPlaceholder}
              onChange={(e) => set("title", e.target.value)}
              className={`${inputCls} ${errors.title ? "!border-rose-400" : ""}`}
            />
            {errorText(errors.title)}
          </div>
          <div>
            <label className={labelCls} htmlFor="tv-title-en">{t.titleEn}</label>
            <input
              id="tv-title-en"
              value={form.title_en}
              maxLength={200}
              placeholder={t.titleEnPlaceholder}
              onChange={(e) => set("title_en", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="tv-desc">{t.descBn}</label>
            <textarea
              id="tv-desc"
              value={form.description}
              maxLength={3000}
              placeholder={t.descPlaceholder}
              onChange={(e) => set("description", e.target.value)}
              className={textareaCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="tv-desc-en">{t.descEn}</label>
            <textarea
              id="tv-desc-en"
              value={form.description_en}
              maxLength={3000}
              onChange={(e) => set("description_en", e.target.value)}
              className={textareaCls}
            />
          </div>
        </div>

        {/* Topic + duration */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
          <div>
            <label className={labelCls} htmlFor="tv-module">
              {t.module} <span className="text-rose-500">*</span>
            </label>
            <select
              id="tv-module"
              value={form.module}
              onChange={(e) => changeModule(e.target.value)}
              className={`${inputCls} ${errors.module ? "!border-rose-400" : ""}`}
            >
              <option value="">—</option>
              {TUTORIAL_MODULE_KEYS.map((key) => (
                <option key={key} value={key}>{catalog.modules[key]}</option>
              ))}
            </select>
            {errorText(errors.module)}
          </div>
          <div>
            <label className={labelCls} htmlFor="tv-duration">{t.duration}</label>
            <div className="relative">
              <Clock size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="tv-duration"
                inputMode="numeric"
                value={form.duration}
                placeholder={t.durationPlaceholder}
                onChange={(e) => set("duration", e.target.value)}
                className={`${inputCls} ps-9 tabular-nums ${errors.duration ? "!border-rose-400" : ""}`}
              />
            </div>
            {errorText(errors.duration)}
          </div>
        </div>

        {/* Pages */}
        {form.module && (
          <div>
            <p className={labelCls}>{t.pages}</p>
            {modulePages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.noPagesInModule}</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {modulePages.map((page) => {
                    const on = form.page_keys.includes(page.key);
                    return (
                      <button
                        key={page.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => togglePage(page.key)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                          on
                            ? "border-violet-500 bg-violet-600 text-white shadow-sm"
                            : "border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-violet-700"
                        }`}
                      >
                        {on && <Check size={12} />}
                        {catalog.pages[page.key] ?? page.key}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t.pagesHint}</p>
              </>
            )}
          </div>
        )}

        {/* Institution types */}
        <div>
          <p className={labelCls}>{t.institutionTypes}</p>
          <div className="flex flex-wrap gap-1.5">
            {INSTITUTION_TYPES.map((type) => {
              const on = form.institution_types.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleType(type)}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    on
                      ? "border-indigo-500 bg-indigo-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {on && <Check size={12} />}
                  {INSTITUTION_TYPE_LABELS[type][lang]}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t.institutionTypesHint}</p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => set("is_active", e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
          />
          {t.activeLabel}
        </label>
      </div>

      <div className="sticky bottom-0 -mx-5 -mb-4 mt-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {c.cancel}
        </button>
        <button
          type="button"
          disabled={saving || lookingUp}
          onClick={handleSave}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-violet-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-60"
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          {saving ? c.saving : c.save}
        </button>
      </div>
    </Modal>
  );
}
