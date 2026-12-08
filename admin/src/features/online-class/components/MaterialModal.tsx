import { useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, Link2, Loader2, Paperclip } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { readImageUploadFile } from "@madrasha/shared-ui/src/utils/imageUpload";
import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { uploadApi } from "../../../services/phase4Api";
import { onlineClassApi } from "../../../services/onlineClassApi";
import { onlineClassText } from "../onlineClass.text";
import { formatFileSize, isHttpUrl } from "../onlineClassFormat";
import type { MaterialDTO, MaterialKind } from "../onlineClass.types";
import { btn, field } from "./ui";

const KINDS: { kind: MaterialKind; icon: typeof Link2 }[] = [
  { kind: "TEXT", icon: FileText },
  { kind: "LINK", icon: Link2 },
  { kind: "FILE", icon: Paperclip },
];

/**
 * Adds a material to a class. Files go through the app's existing image
 * upload endpoint (POST /uploads/image, images only) and are saved as
 * kind FILE with the returned URL; documents are added as a LINK.
 */
export default function MaterialModal({
  open,
  classId,
  onClose,
  onAdded,
}: {
  open: boolean;
  classId: number;
  onClose: () => void;
  onAdded: (material: MaterialDTO) => void;
}) {
  const text = useText(onlineClassText);
  const t = text.detail;
  const lang = useLang();
  const m = t.materialModal;
  const [kind, setKind] = useState<MaterialKind>("TEXT");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setKind("TEXT");
    setTitle("");
    setUrl("");
    setBody("");
    setFile(null);
    setPreview(null);
    setError("");
    setBusy(false);
  }, [open]);

  const pickFile = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const dataUri = await readImageUploadFile(picked);
      setFile(picked);
      setPreview(dataUri);
      setError("");
      if (!title.trim()) setTitle(picked.name.replace(/\.[^.]+$/, ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : m.uploadFailed);
    }
  };

  const submit = async () => {
    if (!title.trim()) return setError(m.titleRequired);
    if (kind === "LINK" && !isHttpUrl(url)) return setError(m.urlRequired);
    if (kind === "TEXT" && !body.trim()) return setError(m.bodyRequired);
    if (kind === "FILE" && (!file || !preview)) return setError(m.fileRequired);
    setError("");
    setBusy(true);
    try {
      let payload: { kind: MaterialKind; title: string; url?: string; body?: string; file_size?: number } = { kind, title: title.trim() };
      if (kind === "LINK") payload = { ...payload, url: url.trim(), body: body.trim() || undefined };
      if (kind === "TEXT") payload = { ...payload, body: body.trim() };
      if (kind === "FILE" && preview) {
        const res = await uploadApi.uploadImage(preview, "misc");
        const uploaded = res.data?.data;
        if (!uploaded?.url) {
          setError(m.uploadFailed);
          setBusy(false);
          return;
        }
        payload = { ...payload, url: uploaded.url, file_size: uploaded.bytes || file?.size };
      }
      const created = await onlineClassApi.addMaterial(classId, payload);
      useToastStore.getState().show(t.materialAdded, "success");
      onAdded(created);
      onClose();
    } catch {
      // interceptor toasts the server message
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={m.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <div role="radiogroup" aria-label={m.title} className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
          {KINDS.map(({ kind: k, icon: Icon }) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                setError("");
              }}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm transition ${
                kind === k ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200" : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              {t.kindLabel[k]}
            </button>
          ))}
        </div>

        {kind === "FILE" && (
          <div>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="flex w-full items-center gap-3 rounded-xl border border-dashed border-teal-300 bg-teal-50/60 p-3 text-start transition hover:bg-teal-50 dark:border-teal-800 dark:bg-teal-950/20 dark:hover:bg-teal-950/40"
            >
              {preview ? (
                <img src={preview} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-slate-700" />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-white text-teal-600 ring-1 ring-teal-100 dark:bg-slate-900 dark:text-teal-300 dark:ring-teal-900/60">
                  <ImagePlus size={24} aria-hidden="true" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block text-sm font-medium text-teal-800 dark:text-teal-200">{file ? m.fileChange : m.fileLabel}</span>
                {file && (
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    {file.name} · {formatFileSize(file.size, lang)}
                  </span>
                )}
              </span>
            </button>
            <p className={`${field.hint} mt-2 leading-relaxed`}>{m.fileHint}</p>
          </div>
        )}

        <label className={field.label}>
          {m.titleLabel}
          <input type="text" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder={m.titlePlaceholder} className={field.input} />
        </label>

        {kind === "LINK" && (
          <label className={field.label}>
            {m.urlLabel}
            <input type="url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={m.urlPlaceholder} className={field.input} />
          </label>
        )}

        {kind === "TEXT" && (
          <label className={field.label}>
            {m.bodyLabel}
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={m.bodyPlaceholder}
              className={`${field.input} h-auto min-h-[110px] py-2.5 leading-relaxed`}
            />
          </label>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {text.form.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {busy && kind === "FILE" ? m.uploading : m.add}
          </button>
        </div>
      </div>
    </Modal>
  );
}
