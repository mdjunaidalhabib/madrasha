import { useMemo, useState } from "react";
import ExcelUpload from "../common/ExcelUpload";
import api from "../../services/api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { StudentFullRecord } from "../../types/student";
import { downloadLockedWorkbook } from "../../utils/excelSheetLock";
import { useText, getText, commonText, useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { bulkUpdateProgressText } from "./bulkUpdate.progress.text";
import { bulkUpdateText, type BulkUpdateFieldKey } from "./bulkUpdate.text";
import { academicExcelId, academicExcelValue, appendAcademicExcelIds } from "../../utils/academicExcelIds";
import { getAcademicExcelReferences } from "../../services/academicReferencesApi";

export interface BulkUpdateExcelRow {
  id?: string | number;
  registration_no?: string | number;
  name_bn?: string;
  arabic_name?: string;
  nid?: string;
  gender?: string | number;
  dob?: string;
  age?: string | number;
  blood_group?: string;
  residency_type?: string | number;
  is_orphan?: string | number;
  previous_class_id?: string | number;
  previous_institution?: string;
  previous_result?: string;
  admission_date?: string;
  father_name?: string;
  father_arabic_name?: string;
  father_nid?: string;
  father_occupation?: string;
  mother_name?: string;
  mother_nid?: string;
  mother_occupation?: string;
  guardian_phone?: string;
  guardian_phone_2?: string;
  alt_guardian_name?: string;
  alt_guardian_relation?: string;
  alt_guardian_nid?: string;
  alt_guardian_address?: string;
  alt_guardian_phone?: string;
  reference_name?: string;
  reference_phone?: string;
  division?: string;
  district?: string;
  thana?: string;
  village?: string;
  class_id?: string | number;
  division_id?: string | number;
  academic_year?: string;
  roll?: string | number;
  current_class?: string;
  [key: string]: unknown;
}

interface BulkUpdateResultRow {
  row: number;
  id: number;
  name: string;
  status: "updated" | "unchanged" | "skipped";
  changes: Array<{ field: string; old: unknown; new: unknown }>;
  notes: string[];
  error?: string;
}

interface BulkUpdateResultData {
  updated: number;
  unchanged: number;
  skipped: number;
  preview: BulkUpdateResultRow[];
}

interface DivisionItem {
  division_id: number;
  division_name_bn: string;
}

interface ClassItem {
  class_id: number;
  class_name_bn: string;
  division_id?: number | string;
}

interface BulkUpdateModalProps {
  open: boolean;
  students: StudentFullRecord[];
  divisions: DivisionItem[];
  classes: ClassItem[];
  onClose: () => void;
  onSuccess: () => void;
}

// Order + labels must match backend STUDENT_BULK_UPDATE_FIELD_MAP
// (backend/src/modules/students/student.constants.ts) - class_id/division_id/
// academic_year/roll are intentionally excluded from this list since they're
// locked (changing them must go through প্রমোশন).
const EDITABLE_FIELDS: { key: BulkUpdateFieldKey }[] = [
  { key: "name_bn" },
  { key: "arabic_name" },
  { key: "nid" },
  { key: "gender" },
  { key: "dob" },
  { key: "age" },
  { key: "blood_group" },
  { key: "residency_type" },
  { key: "is_orphan" },
  { key: "previous_class_id" },
  { key: "previous_institution" },
  { key: "previous_result" },
  { key: "admission_date" },
  { key: "father_name" },
  { key: "father_arabic_name" },
  { key: "father_nid" },
  { key: "father_occupation" },
  { key: "mother_name" },
  { key: "mother_nid" },
  { key: "mother_occupation" },
  { key: "guardian_phone" },
  { key: "guardian_phone_2" },
  { key: "alt_guardian_name" },
  { key: "alt_guardian_relation" },
  { key: "alt_guardian_nid" },
  { key: "alt_guardian_address" },
  { key: "alt_guardian_phone" },
  { key: "reference_name" },
  { key: "reference_phone" },
  { key: "division" },
  { key: "district" },
  { key: "thana" },
  { key: "village" },
];

const LOCKED_FIELDS: { key: string }[] = [
  { key: "academic_year" },
  { key: "roll" },
];

/** Reference columns leading the sheet - shown for identification, locked in Excel. */
const SHEET_LOCKED_COLUMNS = ["registration_no", "roll", "current_class", "division_name", "academic_year"];

const DATE_FIELDS = new Set(["dob", "admission_date"]);

const normValue = (key: string, value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (DATE_FIELDS.has(key)) return String(value).slice(0, 10);
  return String(value).trim();
};

const toDateCell = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : "");

const toNum = (value: unknown): number | null => {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

type PreviewRow = {
  index: number;
  rowNumber: number;
  id: number | null;
  name: string;
  matched: StudentFullRecord | null;
  changes: { label: string; oldValue: string; newValue: string }[];
  lockedTampered: boolean;
  willSubmit: boolean;
};

const BulkUpdateModal = ({ open, students, divisions, classes, onClose, onSuccess }: BulkUpdateModalProps) => {
  const t = useText(bulkUpdateText);
  const isMadrasa = useIsMadrasa();
  // School/college/KG call the তালিমী মুরুব্বি columns রেফারেন্স.
  const fieldLabel = (key: BulkUpdateFieldKey) =>
    !isMadrasa && key === "reference_name" ? t.referenceLabel
      : !isMadrasa && key === "reference_phone" ? t.referencePhoneLabel
      : t.fields[key];
  const pt = useText(bulkUpdateProgressText);
  const progressTask = useProgressTask();
  const c = useText(commonText);
  const [excelRows, setExcelRows] = useState<BulkUpdateExcelRow[]>([]);
  const [result, setResult] = useState<BulkUpdateResultData | null>(null);
  const [loading, setLoading] = useState(false);

  const previewRows = useMemo<PreviewRow[]>(() => {
    return excelRows.map((row, index) => {
      const rowNumber = index + 1;
      // The sheet identifies students by রেজি. নং (madrasa-wide unique);
      // older exports still carry an id column, which wins when present.
      const legacyId = toNum(row.id);
      const regNo = normValue("registration_no", row.registration_no);
      const matched =
        (legacyId !== null
          ? students.find((s) => Number(s.id) === legacyId)
          : regNo
            ? students.find((s) => normValue("registration_no", s.registration_no) === regNo)
            : undefined) || null;
      const id = matched ? Number(matched.id) : legacyId;
      const name = String(row.name_bn ?? matched?.name_bn ?? "");

      if (!matched) {
        return {
          index,
          rowNumber,
          id,
          name,
          matched: null,
          changes: [],
          lockedTampered: false,
          willSubmit: false,
        };
      }

      // Columns missing from the sheet (older export) are left untouched by the server.
      const changes = EDITABLE_FIELDS.filter(({ key }) => Object.prototype.hasOwnProperty.call(row, key)).map(({ key }) => {
        const label = fieldLabel(key);
        const oldValue = normValue(key, (matched as unknown as Record<string, unknown>)[key]);
        const newValue = normValue(key, row[key]);
        return { label, oldValue, newValue };
      }).filter((c) => c.oldValue !== c.newValue);

      const lockedTampered = LOCKED_FIELDS.some(({ key }) => {
        const raw = row[key];
        if (raw === undefined || raw === null || String(raw).trim() === "") return false;
        return normValue(key, raw) !== normValue(key, (matched as unknown as Record<string, unknown>)[key]);
      });

      return {
        index,
        rowNumber,
        id,
        name,
        matched,
        changes,
        lockedTampered,
        willSubmit: changes.length > 0,
      };
    });
  }, [excelRows, students, t, isMadrasa]);

  const submitCount = previewRows.filter((r) => r.willSubmit).length;

  const regRoll = (s: StudentFullRecord) => `${s.registration_no ?? "-"} / ${s.roll ?? "-"}`;
  const regRollById = (id: number | null | undefined) => {
    const s = id ? students.find((x) => Number(x.id) === Number(id)) : undefined;
    return s ? regRoll(s) : "-";
  };

  const reset = () => {
    setExcelRows([]);
    setResult(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const downloadExport = async () => {
    if (!students.length) {
      useToastStore.getState().show(getText(bulkUpdateText).noStudentsToExport, "error");
      return;
    }

    const XLSX = await import("xlsx-js-style");
    const academicRefs = await getAcademicExcelReferences();
    const classRefs = academicRefs.classes.map((c) => ({
      id: c.class_id, local_no: c.local_no, scope_id: c.division_id ?? 0,
      scope_key: c.division_id == null ? "0" : String(academicExcelId(academicRefs.divisions.find((d) => d.division_id === c.division_id))),
    }));
    const tx = getText(bulkUpdateText);

    type ColType = "locked" | "required" | "optional";
    const columns: { key: string; type: ColType }[] = [
      ...SHEET_LOCKED_COLUMNS.map((key) => ({ key, type: "locked" as ColType })),
      ...EDITABLE_FIELDS.map(({ key }) => ({
        key: key as string,
        type: (key === "name_bn" ? "required" : "optional") as ColType,
      })),
    ];
    const divisionName = new Map(divisions.map((d) => [String(d.division_id), d.division_name_bn]));

    const headerRow = columns.map((col) => (col.type === "required" ? `${col.key} *` : col.key));

    const dataRows = students.map((s) => {
      const record = s as unknown as Record<string, unknown>;
      return columns.map((col) => {
        if (DATE_FIELDS.has(col.key)) return toDateCell(record[col.key] as string | null);
        if (col.key === "previous_class_id") return academicExcelValue(classRefs, record[col.key]);
        if (col.key === "division_name") return divisionName.get(String(s.division_id ?? "")) ?? "";
        return record[col.key] ?? "";
      });
    });

    const ws = XLSX.utils.aoa_to_sheet([
      [
        tx.sheetInstruction,
      ],
      [],
      headerRow,
      ...dataRows,
    ]);

    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: columns.length - 1 } }];
    ws["!cols"] = columns.map(() => ({ wch: 22 }));

    if (ws["A1"]) {
      ws["A1"].s = {
        font: { bold: true, color: { rgb: "92400E" }, sz: 12 },
        fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } },
        alignment: { horizontal: "left", vertical: "center", wrapText: true },
      };
    }

    const headerFill: Record<ColType, { bg: string; text: string }> = {
      required: { bg: "DC2626", text: "FFFFFF" },
      locked: { bg: "94A3B8", text: "FFFFFF" },
      optional: { bg: "E5E7EB", text: "111827" },
    };

    columns.forEach((col, index) => {
      const cell = XLSX.utils.encode_cell({ r: 2, c: index });
      if (!ws[cell]) return;
      const style = headerFill[col.type];
      ws[cell].s = {
        font: { bold: true, color: { rgb: style.text } },
        fill: { patternType: "solid", fgColor: { rgb: style.bg } },
        alignment: { horizontal: "center", vertical: "center" },
        border: {
          top: { style: "thin", color: { rgb: "CBD5E1" } },
          bottom: { style: "thin", color: { rgb: "CBD5E1" } },
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } },
        },
      };
    });

    const guideRows = [
      [tx.guideLockedColumns],
      SHEET_LOCKED_COLUMNS,
      [],
      [tx.guideGender],
      ["ID", tx.guideName],
      [1, tx.male],
      [2, tx.female],
      [],
      [tx.guideClass],
      ["ID", tx.guideClassName, tx.guideDivision, tx.previousClassCode],
      ...academicRefs.classes.map((c) => [academicExcelId(c), c.class_name_bn, academicRefs.divisions.find((d) => d.division_id === c.division_id)?.division_name_bn ?? "", academicExcelValue(classRefs, c.class_id)]),
      [],
      [tx.previousClassHint],
      [tx.previousClassExample],
      [tx.previousClassBlank],
    ];

    const guideWs = XLSX.utils.aoa_to_sheet(guideRows);
    guideWs["!cols"] = [{ wch: 15 }, { wch: 35 }, { wch: 18 }, { wch: 48 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Bulk Update");
    XLSX.utils.book_append_sheet(wb, guideWs, "Guide");
    appendAcademicExcelIds(XLSX, wb, { previous_class_id: classRefs });
    // Locked columns (grey) and the title/header rows can't be typed into -
    // only the editable columns' data cells take input.
    downloadLockedWorkbook(XLSX, wb, "student-bulk-update.xlsx", {
      sheetName: "Bulk Update",
      editableCols: columns.flatMap((col, i) => (col.type === "locked" ? [] : [i])),
      firstRow: 4,
    });
  };

  const handleDataUpload = (data: BulkUpdateExcelRow[]) => {
    setExcelRows(data);
  };

  const handleSubmit = async () => {
    // The backend keys rows by id - resolved above from রেজি. নং.
    const payload = previewRows.filter((r) => r.willSubmit).map((r) => ({ ...excelRows[r.index], id: r.id }));
    if (!payload.length) {
      useToastStore.getState().show(getText(bulkUpdateText).noChangesToSend, "error");
      return;
    }

    try {
      setLoading(true);
      const res = await progressTask.run(
        { title: pt.title, steps: [pt.stepValidate, pt.stepSave, pt.stepCompare, pt.stepFinish], estimate: true },
        () => api.post("/students/bulk-update", { students: payload }),
      );
      setResult({
        updated: res.data?.updated || 0,
        unchanged: res.data?.unchanged || 0,
        skipped: res.data?.skipped || 0,
        preview: res.data?.preview || [],
      });
      setExcelRows([]);
      onSuccess();
    } catch (err: any) {
      logger.error("BULK UPDATE SUBMIT ERROR:", err);
      useToastStore.getState().show(err?.response?.data?.message || getText(bulkUpdateText).submitFailed, "error");
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <ProgressOverlay {...progressTask.overlayProps} />
      <div className="w-full max-w-7xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
        <div className="flex items-center justify-between border-b px-6 py-4 dark:border-slate-700">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.title}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            ×
          </button>
        </div>

        <div className="max-h-[82vh] overflow-y-auto p-6">
          {result && (
            <div>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.done}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t.updatedLabel} <span className="font-semibold text-emerald-700 dark:text-emerald-400">{result.updated}</span> |
                    {t.unchangedLabel} <span className="font-semibold text-slate-600 dark:text-slate-400">{result.unchanged}</span> |
                    {t.skippedLabel} <span className="font-semibold text-red-700 dark:text-red-400">{result.skipped}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={reset}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {t.uploadAnother}
                </button>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="max-h-[420px] overflow-auto">
                  <table className="min-w-[900px] w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800">
                      <tr>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{c.serial}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{c.name}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.regRoll}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.state}</th>
                        <th className="border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.changesNotes}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.preview.map((row) => (
                        <tr key={row.row} className="border-b align-top transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800">
                          <td className="whitespace-nowrap px-3 py-3">{row.row}</td>
                          <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.name || "-"}</td>
                          <td className="whitespace-nowrap px-3 py-3">{regRollById(row.id)}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {row.status === "updated" && (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                                {t.statusUpdated}
                              </span>
                            )}
                            {row.status === "unchanged" && (
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                {t.statusUnchanged}
                              </span>
                            )}
                            {row.status === "skipped" && (
                              <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-400">
                                {t.statusSkipped}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {row.changes.length > 0 && (
                              <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                                {row.changes.map((c, i) => (
                                  <li key={i}>
                                    <span className="font-medium text-slate-700 dark:text-slate-300">{c.field}:</span>{" "}
                                    <span className="text-slate-400 line-through dark:text-slate-500">{String(c.old ?? "-")}</span> →{" "}
                                    <span className="font-medium text-slate-800 dark:text-slate-200">{String(c.new ?? "-")}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {row.notes.map((n, i) => (
                              <p key={i} className="text-xs text-amber-700 dark:text-amber-400">
                                ⚠ {n}
                              </p>
                            ))}
                            {row.error && <p className="text-xs text-red-700 dark:text-red-400">{row.error}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {!result && excelRows.length === 0 && (
            <>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold text-slate-800 dark:text-slate-200">{t.exportUpload}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.exportHint(String(students.length))}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.lockedHint}</p>
                </div>

                <button
                  type="button"
                  onClick={downloadExport}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  {t.exportExcel}
                </button>
              </div>

              <ExcelUpload<BulkUpdateExcelRow>
                buttonText={t.uploadUpdated}
                onDataUpload={handleDataUpload}
                disabled={loading}
                requiredColumns={["registration_no", "name_bn"]}
              />
            </>
          )}

          {!result && excelRows.length > 0 && (
            <div>
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.preview}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t.previewSummary(String(excelRows.length), String(submitCount))}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={reset}
                  className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  {t.clearUploaded}
                </button>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="max-h-[420px] overflow-auto">
                  <table className="min-w-[900px] w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800">
                      <tr>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{c.serial}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.regRoll}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{c.name}</th>
                        <th className="whitespace-nowrap border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.state}</th>
                        <th className="border-b px-3 py-3 text-start font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300">{t.changedFields}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row) => (
                        <tr
                          key={row.index}
                          className={`border-b align-top transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800 ${
                            !row.willSubmit ? "opacity-50" : ""
                          }`}
                        >
                          <td className="whitespace-nowrap px-3 py-3">{row.rowNumber}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {row.matched ? regRoll(row.matched) : String(excelRows[row.index]?.registration_no ?? "-")}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.name || "-"}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {!row.matched ? (
                              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-400">
                                {t.regNotMatched}
                              </span>
                            ) : row.willSubmit ? (
                              <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950/40 dark:text-blue-400">
                                {t.willChange}
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                {t.noChange}
                              </span>
                            )}
                            {row.lockedTampered && (
                              <span className="ms-1 rounded-full bg-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                                {t.willBeIgnored}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {row.changes.length > 0 && (
                              <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                                {row.changes.map((c, i) => (
                                  <li key={i}>
                                    <span className="font-medium text-slate-700 dark:text-slate-300">{c.label}:</span>{" "}
                                    <span className="text-slate-400 line-through dark:text-slate-500">{c.oldValue || "-"}</span> →{" "}
                                    <span className="font-medium text-slate-800 dark:text-slate-200">{c.newValue || "-"}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading || submitCount === 0}
                className="mt-5 w-full rounded-xl bg-green-600 py-3 font-bold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {loading ? t.sending : t.updateN(String(submitCount))}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BulkUpdateModal;
