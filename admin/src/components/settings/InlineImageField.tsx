import { useState } from "react";
import { Pencil, Images, ZoomIn, Crop, Eraser, Loader2 } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import BrandImageBox from "./BrandImageBox";
import ImageLightbox from "./ImageLightbox";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { uploadApi, type UploadFolder } from "../../services/phase4Api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import SignatureCropDialog, { type ImageCropMode } from "./SignatureCropDialog";
import { commonText, getText, useText } from "@madrasha/shared-ui/src/i18n";
import { settingsUiText } from "./settingsUi.text";

export default function InlineImageField({
  label,
  hint,
  value,
  folder,
  shape,
  ratioLabel,
  cropMode,
  onSave,
}: {
  label: string;
  hint?: string;
  value: string | null | undefined;
  folder?: UploadFolder;
  shape?: "square" | "wide";
  ratioLabel?: string;
  /** BrandImageBox-এর cropMode - আপলোডের আগে অংশ মার্ক করা। */
  cropMode?: ImageCropMode;
  onSave: (value: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || "");
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(false);
  /** আগের ছবি আবার এডিট (ব্যাকগ্রাউন্ড মোছা / অংশ ঠিক করা): লোড হচ্ছে বা ডায়ালগে খোলা। */
  const [fixing, setFixing] = useState(false);
  const [fixSource, setFixSource] = useState<string | null>(null);
  const t = useText(settingsUiText);
  const c = useText(commonText);

  const startEdit = () => {
    setDraft(value || "");
    setEditing(true);
  };

  const cancel = () => setEditing(false);

  // Uploading already persists the file to cloud storage - as soon as that
  // succeeds, save it as this field's value right away, no separate "Save"
  // click needed. The backend owns cleanup of the replaced image.
  const handleUploaded = async (url: string | null) => {
    if (!url) return;
    setSaving(true);
    try {
      await onSave(url);
      setEditing(false);
    } catch {
      // error toast already shown by onSave
    } finally {
      setSaving(false);
    }
  };

  const errorMessage = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

  const startFix = async () => {
    if (!value || fixing) return;
    setFixing(true);
    try {
      setFixSource(await uploadApi.imageSource(value));
    } catch (err) {
      logger.error("IMAGE SOURCE LOAD ERROR:", err);
      useToastStore.getState().show(errorMessage(err, getText(settingsUiText).fixLoadFailed), "error");
    } finally {
      setFixing(false);
    }
  };

  const saveFixed = async (dataUrl: string) => {
    setFixSource(null);
    setFixing(true);
    try {
      const res = await uploadApi.uploadImage(dataUrl, folder);
      const url = res.data?.data?.uploaded ? res.data.data.url : null;
      if (!url) throw new Error("upload failed");
      await onSave(url);
    } catch (err) {
      // onSave নিজের টোস্ট দেখায়; আপলোড ব্যর্থ হলে এখানে।
      if (!(err instanceof Error && err.message === "save failed")) {
        logger.error("IMAGE FIX UPLOAD ERROR:", err);
        useToastStore.getState().show(errorMessage(err, getText(settingsUiText).uploadFailed), "error");
      }
    } finally {
      setFixing(false);
    }
  };

  const remove = () => {
    useConfirmStore.getState().show({
      title: t.deleteImage,
      message: t.deleteImageConfirm(label),
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        setSaving(true);
        try {
          await onSave("");
          setDraft("");
          setEditing(false);
        } catch {
          // error toast already shown by onSave
        } finally {
          setSaving(false);
        }
      },
    });
  };

  if (!editing) {
    return (
      <div className="group flex items-center gap-3 rounded-xl border border-gray-100 px-4 py-3 transition hover:border-gray-200 hover:bg-gray-50/60 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/60">
        {value ? (
          <button
            type="button"
            onClick={() => setViewing(true)}
            className={`group/thumb relative shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-gray-200 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 ${
              shape === "wide" ? "h-14 w-24" : "h-14 w-14"
            }`}
            title={t.viewLarge}
          >
            <img src={value} alt={label} className="h-full w-full object-contain" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition group-hover/thumb:opacity-100">
              <ZoomIn size={18} />
            </span>
          </button>
        ) : (
          <div
            className={`flex shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-300 dark:bg-slate-800 dark:text-slate-600 ${
              shape === "wide" ? "h-14 w-24" : "h-14 w-14"
            }`}
          >
            <Images size={20} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400">{label}</p>
          <p className="text-sm text-gray-900 dark:text-slate-100">
            {value ? t.uploaded : <span className="text-gray-400 dark:text-slate-500">{t.notAdded}</span>}
          </p>
        </div>
        {cropMode && value && (
          <button
            type="button"
            onClick={startFix}
            disabled={fixing}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-700 transition hover:bg-blue-50 disabled:opacity-60 dark:border-blue-900/60 dark:text-blue-300 dark:hover:bg-blue-950/40"
            title={cropMode === "signature" ? t.fixImageHint : t.fixAreaHint}
          >
            {fixing ? <Loader2 size={14} className="animate-spin" /> : cropMode === "signature" ? <Eraser size={14} /> : <Crop size={14} />}
            <span className="hidden sm:inline">{cropMode === "signature" ? t.fixImage : t.fixArea}</span>
          </button>
        )}
        <button
          type="button"
          onClick={startEdit}
          className="shrink-0 rounded-lg p-1.5 text-gray-400 opacity-100 transition hover:bg-blue-50 hover:text-blue-600 dark:text-slate-500 dark:hover:bg-blue-950/40 dark:hover:text-blue-400 sm:opacity-0 sm:group-hover:opacity-100"
          title={t.editTitle}
        >
          <Pencil size={14} />
        </button>
        {viewing && value && (
          <ImageLightbox src={value} alt={label} onClose={() => setViewing(false)} />
        )}
        {fixSource && (
          <SignatureCropDialog src={fixSource} mode={cropMode} onCancel={() => setFixSource(null)} onConfirm={saveFixed} />
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
      <div className="max-w-xs">
        <BrandImageBox
          label={label}
          hint={hint}
          folder={folder}
          shape={shape}
          ratioLabel={ratioLabel}
          cropMode={cropMode}
          value={draft}
          onChange={setDraft}
          onUploaded={handleUploaded}
          onRemove={remove}
        />
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={cancel}>
          {c.cancel}
        </Button>
        {value && (
          <Button type="button" variant="danger" disabled={saving} onClick={remove}>
            {saving ? t.deleting : c.delete}
          </Button>
        )}
      </div>
    </div>
  );
}
