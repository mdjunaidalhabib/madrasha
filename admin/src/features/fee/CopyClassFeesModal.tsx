import { useEffect, useMemo, useState } from "react";
import { Copy } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { feeStructureApi } from "../../services/phase2Api";
import type { Session } from "../../services/sessionApi";
import { buildBuckets, defaultSessionName, sessionNames, type MatrixDivision } from "./feeMatrix";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD_INPUT, FIELD_LABEL, SECTION_TITLE, type FeeStructureRow } from "./feeStructure.types";
import { feeSummaryText } from "./FeeSummary.text";

/** এক শ্রেণির আলাদা (নিজস্ব) ফি অন্য শ্রেণিগুলোতে কপি
 * (backend FeeService.copyClassStructures)। উৎস ও লক্ষ্য একই সেশনের হতে হয় -
 * ফি কাঠামো সেশনভিত্তিক, আর কোনো বিভাগের নিজস্ব সেশন থাকলে সেটা আলাদা। */
export default function CopyClassFeesModal({
  open,
  onClose,
  onDone,
  sessions,
  divisionClasses,
  rows,
  initialSourceClassId,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  sessions: Session[];
  divisionClasses: MatrixDivision[];
  rows: FeeStructureRow[];
  initialSourceClassId?: number | null;
}) {
  const t = useText(feeSummaryText);
  const c = useText(commonText);
  const lang = useLang();
  const [sessionName, setSessionName] = useState("");
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [targets, setTargets] = useState<Set<number>>(new Set());
  const [overwrite, setOverwrite] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceId(initialSourceClassId ?? null);
    setTargets(new Set());
    setOverwrite(false);
    // উৎস শ্রেণির আলাদা ফি যে সেশনে আছে সেটাই আগে বাছাই হয়; নাহলে চলমান সেশন।
    const ownRow = initialSourceClassId != null ? rows.find((r) => r.classId === initialSourceClassId) : undefined;
    const ownSession = ownRow ? sessions.find((s) => s.id === ownRow.sessionId)?.name : undefined;
    setSessionName(ownSession ?? defaultSessionName(sessions));
  }, [open, initialSourceClassId, rows, sessions]);

  const buckets = useMemo(() => buildBuckets(sessionName, sessions, divisionClasses), [sessionName, sessions, divisionClasses]);
  const bucket = useMemo(
    () => buckets.find((b) => b.divisions.some((d) => d.classes.some((cl) => cl.classId === sourceId))) ?? null,
    [buckets, sourceId],
  );
  const sourceRows = useMemo(
    () =>
      bucket && sourceId != null
        ? rows.filter((r) => r.classId === sourceId && r.sessionId === bucket.session.id && r.examId == null)
        : [],
    [rows, bucket, sourceId],
  );

  const toggle = (id: number) =>
    setTargets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    if (!bucket || sourceId == null || !targets.size) return;
    setSaving(true);
    try {
      const res = await feeStructureApi.copyClassFees({
        source_class_id: sourceId,
        target_class_ids: [...targets],
        session_id: bucket.session.id,
        overwrite,
      });
      const d = res.data?.data;
      const n = (v: number | undefined) => formatNumber(v ?? 0, lang);
      useToastStore.getState().show(t.copyDone(n(d?.created), n(d?.updated), n(d?.skipped), n(d?.invoicesCreated)), "success");
      onDone();
      onClose();
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || t.copyFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title={t.copyTitle} onClose={() => !saving && onClose()} maxWidthClassName="max-w-2xl">
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_2fr]">
          <div>
            <label className={FIELD_LABEL}>{t.session}</label>
            <select
              value={sessionName}
              onChange={(e) => {
                setSessionName(e.target.value);
                setTargets(new Set());
              }}
              className={FIELD_INPUT}
            >
              {sessionNames(sessions).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL}>{t.copySource}</label>
            <select
              value={sourceId ?? ""}
              onChange={(e) => {
                setSourceId(e.target.value ? Number(e.target.value) : null);
                setTargets(new Set());
              }}
              className={FIELD_INPUT}
            >
              <option value="">{c.select}</option>
              {divisionClasses.map((d) => (
                <optgroup key={d.id} label={d.name}>
                  {d.classes.map((cl) => (
                    <option key={cl.classId} value={cl.classId}>
                      {cl.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        {sourceId != null && (
          <section>
            <h3 className={SECTION_TITLE}>{t.copyPreview}</h3>
            {sourceRows.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                {t.copyNoOwn}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {sourceRows.map((r) => (
                  <span
                    key={r.id}
                    className={`rounded-md border px-2 py-1 text-xs ${
                      r.isActive
                        ? "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                        : "border-gray-200 bg-gray-50 text-gray-500 line-through dark:border-slate-700 dark:bg-slate-800"
                    }`}
                  >
                    {r.name}: {Number(r.amount) > 0 ? `৳${formatNumber(r.amount, lang)}` : t.exempt} · {t.freqShort[r.frequency]}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {bucket && sourceRows.length > 0 && (
          <section>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className={`${SECTION_TITLE} mb-0`}>{t.copyTargets}</h3>
              {buckets.length > 1 && <span className="text-[11px] text-gray-400">{t.copySameSessionNote}</span>}
            </div>
            <div className="max-h-64 space-y-3 overflow-y-auto rounded-lg border border-gray-200 p-3 dark:border-slate-700">
              {bucket.divisions.map((d) => {
                const ids = d.classes.map((cl) => cl.classId).filter((id) => id !== sourceId);
                if (!ids.length) return null;
                const allOn = ids.every((id) => targets.has(id));
                return (
                  <div key={d.id}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-700 dark:text-slate-300">{d.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setTargets((prev) => {
                            const next = new Set(prev);
                            ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
                            return next;
                          })
                        }
                        className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {t.copySelectAll}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {d.classes
                        .filter((cl) => cl.classId !== sourceId)
                        .map((cl) => (
                          <label
                            key={cl.classId}
                            className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm transition ${
                              targets.has(cl.classId)
                                ? "border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
                                : "border-gray-200 text-gray-700 hover:border-gray-300 dark:border-slate-700 dark:text-slate-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={targets.has(cl.classId)}
                              onChange={() => toggle(cl.classId)}
                              className="h-4 w-4 rounded border-gray-300 text-blue-600"
                            />
                            <span className="truncate">{cl.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-gray-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              <span>
                {t.copyOverwrite}
                <span className="block text-xs text-gray-500 dark:text-slate-400">{t.copyOverwriteHint}</span>
              </span>
            </label>
          </section>
        )}
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={saving} className={BTN_SECONDARY}>
          {c.cancel}
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={saving || !targets.size || !sourceRows.length}
          className={`${BTN_PRIMARY} sm:min-w-[140px]`}
        >
          {!saving && <Copy size={15} />}
          {saving ? t.copying : `${t.copySubmit}${targets.size ? ` (${formatNumber(targets.size, lang)})` : ""}`}
        </button>
      </div>
    </Modal>
  );
}
