import { useEffect, useRef, useState, type DragEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  File as FileIcon,
  FileImage,
  FileText,
  Loader2,
  Lock,
  MessageSquareWarning,
  Send,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Badge from "@madrasha/shared-ui/src/components/ui/Badge";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import {
  QP_ACCEPT,
  QP_MAX_BYTES,
  QP_MAX_FILES,
  fileExtension,
  formatBytes,
  isAllowedQpFile,
  type QpFile,
  type QpSheet,
} from "./teacherDutyQp.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";
import { DeadlineCountdown, QpStatusChip } from "./TeacherDutyQpUi";
import { formatDeadline } from "./teacherDutyQpHooks";

type PendingUpload = { key: string; name: string; size: number; progress: number; failed?: boolean };

const fileIconFor = (file: Pick<QpFile, "name" | "mime">) => {
  const ext = fileExtension(file.name);
  if (["jpg", "jpeg", "png", "webp"].includes(ext) || file.mime?.startsWith("image/")) return FileImage;
  if (ext === "pdf" || ext === "doc" || ext === "docx") return FileText;
  return FileIcon;
};
const canPreview = (file: Pick<QpFile, "name" | "mime">) =>
  ["pdf", "jpg", "jpeg", "png", "webp"].includes(fileExtension(file.name)) ||
  !!file.mime?.match(/^(image\/|application\/pdf)/);

export default function TeacherQuestionPaperSheetPage() {
  const { examId, classId, bookId } = useParams();
  const t = useText(teacherDutyQpText).qp;
  const tp = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const toast = useToastStore();
  const confirm = useConfirmStore((s) => s.show);
  const ids = { exam_id: Number(examId), class_id: Number(classId), book_id: Number(bookId) };
  const valid = ids.exam_id > 0 && ids.class_id > 0 && ids.book_id > 0;
  const { data: sheet, loading, error, reload, setData: setSheet } = useTeacherQuery<QpSheet>(
    valid ? "/teacher-portal/question-papers/sheet" : null,
    ids,
    true,
  );
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  useEffect(() => setNote(sheet?.note || ""), [sheet?.note]);

  const files = sheet?.files || [];
  const editable = !!sheet?.editable;
  const uploading = uploads.some((u) => !u.failed && u.progress < 100);
  const noteDirty = (note || "") !== (sheet?.note || "");

  const uploadFiles = async (list: FileList | File[] | null) => {
    if (!list || !editable) return;
    const picked = Array.from(list);
    const room = QP_MAX_FILES - files.length - uploads.filter((u) => !u.failed).length;
    const accepted: File[] = [];
    for (const file of picked) {
      if (!isAllowedQpFile(file)) toast.push("error", t.badType(file.name));
      else if (file.size > QP_MAX_BYTES) toast.push("error", t.tooLarge(file.name));
      else accepted.push(file);
    }
    if (accepted.length > room) {
      toast.push("error", t.tooMany(n(QP_MAX_FILES)));
      accepted.splice(Math.max(0, room));
    }
    if (accepted.length === 0) return;
    const queue = accepted.map((file, i) => ({ file, key: `${Date.now()}-${i}-${file.name}` }));
    setUploads((prev) => [...prev, ...queue.map(({ file, key }) => ({ key, name: file.name, size: file.size, progress: 0 }))]);
    // One request per file -> a real progress bar for each.
    for (const { file, key } of queue) {
      const form = new FormData();
      form.append("exam_id", String(ids.exam_id));
      form.append("class_id", String(ids.class_id));
      form.append("book_id", String(ids.book_id));
      form.append("files", file, file.name);
      try {
        const res = await teacherPortalApi.post("/teacher-portal/question-papers/files", form, {
          onUploadProgress: (e) => {
            const pct = e.total ? Math.round((e.loaded / e.total) * 100) : 0;
            setUploads((prev) => prev.map((u) => (u.key === key ? { ...u, progress: Math.min(99, pct) } : u)));
          },
        });
        const next = unwrap<QpSheet>(res);
        if (next) setSheet(next);
        setUploads((prev) => prev.filter((u) => u.key !== key));
      } catch (err: any) {
        setUploads((prev) => prev.map((u) => (u.key === key ? { ...u, failed: true } : u)));
        // Locked meanwhile (office reviewed it): show the current state.
        if (err?.response?.status === 409 || err?.response?.status === 403) {
          void reload();
          break;
        }
      }
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void uploadFiles(e.dataTransfer?.files || null);
  };

  /** The download needs the bearer token -> fetch as a blob. */
  const fetchBlob = async (file: QpFile) => {
    const res = await teacherPortalApi.get(
      `/teacher-portal/question-papers/files/${sheet?.submissionId}/${encodeURIComponent(String(file.id))}/download`,
      { responseType: "blob" },
    );
    const blob = res.data as Blob;
    return blob.type ? blob : new Blob([blob], { type: file.mime || "application/octet-stream" });
  };

  const downloadFile = async (file: QpFile) => {
    setBusyFile(String(file.id));
    try {
      const url = URL.createObjectURL(await fetchBlob(file));
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      // toasted by the interceptor
    } finally {
      setBusyFile(null);
    }
  };

  const viewFile = async (file: QpFile) => {
    // Open the tab inside the click (popup blockers), fill it once loaded.
    const win = window.open("", "_blank");
    setBusyFile(String(file.id));
    try {
      const url = URL.createObjectURL(await fetchBlob(file));
      if (win) win.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch {
      win?.close();
    } finally {
      setBusyFile(null);
    }
  };

  const deleteFile = (file: QpFile) =>
    confirm({
      title: t.deleteTitle,
      message: t.deleteMessage(file.name),
      confirmText: t.delete,
      danger: true,
      onConfirm: async () => {
        const res = await teacherPortalApi.delete(
          `/teacher-portal/question-papers/files/${sheet?.submissionId}/${encodeURIComponent(String(file.id))}`,
        );
        const next = unwrap<QpSheet>(res);
        if (next) setSheet(next);
        else void reload();
        toast.push("success", t.deleted);
      },
    });

  const saveNote = async () => {
    setSavingNote(true);
    try {
      const res = await teacherPortalApi.put("/teacher-portal/question-papers/note", { ...ids, note });
      const next = unwrap<QpSheet>(res);
      if (next) setSheet(next);
      toast.push("success", t.noteSaved);
    } catch {
      // toasted
    } finally {
      setSavingNote(false);
    }
  };

  const submit = () => {
    if (files.length === 0) {
      toast.push("error", t.submitNeedsFile);
      return;
    }
    confirm({
      title: t.submitTitle,
      message: sheet?.overdue ? `${t.submitMessage}\n${t.lateBanner}` : t.submitMessage,
      confirmText: t.submit,
      onConfirm: async () => {
        setSubmitting(true);
        try {
          if (noteDirty) await teacherPortalApi.put("/teacher-portal/question-papers/note", { ...ids, note });
          const res = await teacherPortalApi.post("/teacher-portal/question-papers/submit", ids);
          const next = unwrap<QpSheet>(res);
          if (next && typeof next === "object" && "status" in next) setSheet(next);
          else void reload();
          toast.push("success", t.submitted);
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const title = sheet?.book?.name ? `${t.sheetTitle} — ${sheet.book.name}` : t.sheetTitle;
  const subtitle = [sheet?.exam?.name, sheet?.class?.name, sheet?.class?.divisionName].filter(Boolean).join(" · ");

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        subtitle={subtitle || undefined}
        actions={
          <Link
            to={`${base}/question-papers`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft size={16} className="rtl:rotate-180" />
            {t.back}
          </Link>
        }
      />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading && !sheet ? (
        <LoadingBlock />
      ) : !sheet ? null : (
        <>
          {/* Status + deadline */}
          <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <QpStatusChip status={sheet.status} />
            <DeadlineCountdown
              deadline={sheet.deadline}
              done={sheet.status === "SUBMITTED" || sheet.status === "APPROVED"}
            />
            {sheet.overdue && (sheet.status === "SUBMITTED" || sheet.status === "APPROVED") && (
              <Badge tone="red">{t.late}</Badge>
            )}
            <span className="text-sm text-slate-600">
              {sheet.deadline ? (
                <>
                  {t.deadline}: <strong className="text-slate-800">{formatDeadline(sheet.deadline, lang)}</strong>
                </>
              ) : (
                t.noDeadline
              )}
            </span>
            {sheet.submittedAt && (
              <span className="text-xs text-slate-500 sm:ms-auto">
                {t.submittedAt}: {formatDateTime(sheet.submittedAt, lang, { dateStyle: "medium", timeStyle: "short" })}
              </span>
            )}
          </section>

          {sheet.status === "RETURNED" && (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-800" role="alert">
              <p className="flex items-center gap-2 font-bold">
                <MessageSquareWarning size={18} />
                {t.returnedBanner}
              </p>
              {sheet.reviewComment && (
                <p className="mt-2 whitespace-pre-line rounded-xl bg-white/70 px-3 py-2 text-sm">
                  <strong>{t.reviewComment}:</strong> {sheet.reviewComment}
                </p>
              )}
            </div>
          )}
          {sheet.status === "SUBMITTED" && (
            <p className="flex items-center gap-2 rounded-2xl bg-blue-50 p-3 text-sm font-medium text-blue-800">
              <Lock size={16} />
              {t.submittedBanner}
            </p>
          )}
          {sheet.status === "APPROVED" && (
            <div className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 size={16} />
                {t.approvedBanner}
              </p>
              {sheet.reviewComment && (
                <p className="mt-1 whitespace-pre-line">
                  {t.reviewComment}: {sheet.reviewComment}
                </p>
              )}
            </div>
          )}
          {editable && sheet.overdue && (
            <p className="flex items-center gap-2 rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-800">
              <AlertTriangle size={16} />
              {t.lateBanner}
            </p>
          )}
          {!editable && sheet.status !== "SUBMITTED" && sheet.status !== "APPROVED" && (
            <p className="flex items-center gap-2 rounded-2xl bg-slate-100 p-3 text-sm text-slate-700">
              <Lock size={16} />
              {t.readOnly}
            </p>
          )}

          {/* Upload area */}
          {editable && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                dragging ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-white"
              }`}
            >
              <UploadCloud size={36} className="mx-auto text-emerald-600" />
              <p className="mt-2 font-semibold text-slate-800">{t.dropHere}</p>
              <p className="mt-1 text-xs text-slate-500">{t.dropHint}</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={files.length >= QP_MAX_FILES}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <UploadCloud size={16} />
                  {t.chooseFile}
                </button>
                <button
                  type="button"
                  onClick={() => cameraInput.current?.click()}
                  disabled={files.length >= QP_MAX_FILES}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Camera size={16} />
                  {t.takePhoto}
                </button>
              </div>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={QP_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {/* Files */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="font-semibold text-slate-800">
                {t.files(n(files.length))}
                <span className="ms-1 text-xs font-normal text-slate-500">
                  / {n(QP_MAX_FILES)}
                </span>
              </h2>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <ShieldAlert size={13} />
                <span className="hidden sm:inline">{t.confidential}</span>
              </span>
            </div>
            {files.length === 0 && uploads.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">{t.noFiles}</p>
            ) : (
              <ul className="divide-y">
                {files.map((file) => {
                  const Icon = fileIconFor(file);
                  const busy = busyFile === String(file.id);
                  return (
                    <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
                        <Icon size={20} />
                      </span>
                      <button
                        type="button"
                        onClick={() => void (canPreview(file) ? viewFile(file) : downloadFile(file))}
                        className="min-w-0 flex-1 text-start"
                      >
                        <span className="block truncate font-medium text-slate-900">{file.name}</span>
                        <span className="block text-xs text-slate-500">
                          {n(formatBytes(file.size))}
                          {file.uploadedAt
                            ? ` · ${formatDateTime(file.uploadedAt, lang, { dateStyle: "medium", timeStyle: "short" })}`
                            : ""}
                        </span>
                      </button>
                      {busy ? (
                        <Loader2 size={18} className="animate-spin text-slate-400" />
                      ) : (
                        <div className="flex shrink-0 items-center gap-1">
                          {canPreview(file) && (
                            <button
                              type="button"
                              title={t.view}
                              aria-label={t.view}
                              onClick={() => void viewFile(file)}
                              className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
                            >
                              <Eye size={17} />
                            </button>
                          )}
                          <button
                            type="button"
                            title={t.download}
                            aria-label={t.download}
                            onClick={() => void downloadFile(file)}
                            className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
                          >
                            <Download size={17} />
                          </button>
                          {editable && (
                            <button
                              type="button"
                              title={t.delete}
                              aria-label={t.delete}
                              onClick={() => deleteFile(file)}
                              className="grid h-9 w-9 place-items-center rounded-lg text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
                {uploads.map((u) => (
                  <li key={u.key} className="flex items-center gap-3 px-4 py-3">
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                        u.failed ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
                      }`}
                    >
                      {u.failed ? <AlertTriangle size={20} /> : <Loader2 size={20} className="animate-spin" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{u.name}</span>
                      <span className="block text-xs text-slate-500">
                        {n(formatBytes(u.size))} · {u.failed ? t.uploadFailed : `${t.uploading} ${n(u.progress)}%`}
                      </span>
                      {!u.failed && (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${u.progress}%` }} />
                        </div>
                      )}
                    </div>
                    {u.failed && (
                      <button
                        type="button"
                        aria-label={t.delete}
                        onClick={() => setUploads((prev) => prev.filter((x) => x.key !== u.key))}
                        className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Note */}
          {(editable || sheet.note) && (
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <label htmlFor="qp-note" className="block font-semibold text-slate-800">
                {t.note}
              </label>
              <textarea
                id="qp-note"
                rows={3}
                value={note}
                readOnly={!editable}
                onChange={(e) => setNote(e.target.value)}
                placeholder={editable ? t.notePlaceholder : undefined}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100 read-only:bg-slate-50"
              />
              {editable && (
                <button
                  type="button"
                  onClick={() => void saveNote()}
                  disabled={!noteDirty || savingNote}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {savingNote ? tp.saving : t.saveNote}
                </button>
              )}
            </section>
          )}

          {/* Submit */}
          {editable && (
            <div className="teacher-marks-bar rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
              <button
                type="button"
                onClick={submit}
                disabled={submitting || uploading || files.length === 0}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                {sheet.status === "RETURNED" ? t.resubmit : t.submit}
              </button>
              {files.length === 0 && <p className="mt-1.5 text-center text-xs text-slate-500">{t.submitNeedsFile}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
