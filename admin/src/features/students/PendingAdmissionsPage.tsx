import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { studentPath } from "./studentRoute";
import { admissionApi } from "../../services/phase1Api";
import { studentFeeDiscountApi, type FeePreviewRow } from "../../services/phase2Api";
import { AdmissionFeeTotals, AdmissionFeeWhen } from "./AdmissionFeeTotals";
import { admissionFeeTotalsText } from "./AdmissionFeeTotals.text";
import { AdmissionFeeWarning } from "./AdmissionFeeStatus";
import { missingFeeText } from "./missingFeeText";
import { refreshSidebarCounts } from "../../services/sidebarApi";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { UserRound } from "lucide-react";
import { CardInfoList, CardInfoRow } from "../../components/common/CardInfoList";
import { PhoneWithActions } from "../../components/common/PhoneActions";
import { refreshPlanUsage } from "../../components/plans/StudentLimitAlert";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonTable, SkeletonText } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import AdmissionFormPrintButton from "../../components/admission/AdmissionFormPrintButton";
import AdmissionSourceBadge, { useAdmissionSourceLabel } from "../../components/admission/AdmissionSourceBadge";
import { normalizeBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { useText, getText, commonText, useIsMadrasa, useLang, localizeDigits, formatNumber, getLang } from "@madrasha/shared-ui/src/i18n";
import { admissionReviewText } from "./admissionReview.text";
import { admissionText } from "../../components/admission/admission.text";
import { admissionProgressText } from "./admissionReview.progress.text";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { ADMISSION_CHANGED_EVENT } from "../../hooks/useLiveSidebarCounts";

type FeeStatus = "NONE" | "DUE" | "WAIVED" | "PAID";

const normalizeFeePreviewArray = (payload: any): FeePreviewRow[] => {
  const data = payload?.data?.data || payload?.data || [];
  const list = Array.isArray(data) ? data : [];
  return list.map((row: any) => ({
    feeStructureId: row.feeStructureId,
    name: row.name,
    feeType: row.feeType,
    frequency: row.frequency,
    amount: Number(row.amount),
    waivedAmount: Number(row.waivedAmount),
    reason: row.reason ?? null,
    examLinked: Boolean(row.examLinked),
  }));
};

type PendingStudent = {
  id: number | string;
  name_bn?: string;
  arabic_name?: string | null;
  nid?: string | null;
  registration_no?: number | string | null;
  roll?: number | string | null;
  gender?: number | null;
  dob?: string | null;
  blood_group?: string | null;
  residency_type?: number | null;
  is_orphan?: number | null;
  guardian_phone?: string | null;
  guardian_phone_2?: string | null;
  father_name?: string | null;
  father_nid?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_nid?: string | null;
  mother_occupation?: string | null;
  alt_guardian_name?: string | null;
  alt_guardian_relation?: string | null;
  alt_guardian_nid?: string | null;
  alt_guardian_address?: string | null;
  alt_guardian_phone?: string | null;
  reference_name?: string | null;
  reference_phone?: string | null;
  previous_institution?: string | null;
  previous_result?: string | null;
  division?: string | null;
  district?: string | null;
  thana?: string | null;
  village?: string | null;
  image?: string | null;
  current_class?: string | null;
  admission_status?: string;
  admission_type?: "NEW" | "RE_ADMISSION";
  admission_source?: "WEBSITE" | "ADMIN" | null;
  fee_due?: number;
  fee_status?: FeeStatus;
  session_id?: number | null;
  session_name?: string | null;
  /** CURRENT = running session, ADMISSION = upcoming next-year admission session. */
  session_status?: "CURRENT" | "ADMISSION" | "OTHER";
};

/** Session name + a small "চলতি" / "আগামী ভর্তি" tag. */
function SessionBadge({ student }: { student: PendingStudent }) {
  const t = useText(admissionReviewText);
  const lang = useLang();
  if (!student.session_name) return <>{t.none}</>;
  const tag =
    student.session_status === "ADMISSION"
      ? { label: t.sessionUpcoming, cls: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800" }
      : student.session_status === "CURRENT"
        ? { label: t.sessionCurrent, cls: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800" }
        : null;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span>{localizeDigits(student.session_name, lang)}</span>
      {tag && (
        <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ring-1 ring-inset ${tag.cls}`}>{tag.label}</span>
      )}
    </span>
  );
}

const residencyLabel = (value?: number | null) => {
  const t = getText(admissionReviewText);
  return value === 1 ? t.residential : value === 2 ? t.nonResidential : t.none;
};

// admission_type is a backend enum; only the label is translated.
const admissionTypeLabel = (value?: string) =>
  value === "RE_ADMISSION" ? getText(admissionReviewText).readmission : getText(admissionReviewText).newAdmission;

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const PendingAdmissionsPage = () => {
  const t = useText(admissionReviewText);
  const lang = useLang();
  const countText = (count: number) => localizeDigits(count, lang);
  const sourceLabel = useAdmissionSourceLabel();
  const pt = useText(admissionProgressText);
  const progressTask = useProgressTask();
  const c = useText(commonText);
  const isMadrasa = useIsMadrasa();
  const at = useText(admissionText);
  const navigate = useNavigate();

  const [rows, setRows] = useState<PendingStudent[]>([]);
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "ADMIN" | "WEBSITE">("ALL");
  const [sessionFilter, setSessionFilter] = useState<"ALL" | number>("ALL");
  // Distinct sessions among the applications (e.g. চলতি 2026 + আগামী 2027) -
  // the session chips only appear when there's more than one to choose from.
  const sessionOptions = useMemo(() => {
    const map = new Map<number, { id: number; name: string; status: PendingStudent["session_status"]; count: number }>();
    for (const row of rows) {
      if (row.session_id == null) continue;
      const entry = map.get(row.session_id);
      if (entry) entry.count += 1;
      else map.set(row.session_id, { id: row.session_id, name: row.session_name || String(row.session_id), status: row.session_status, count: 1 });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);
  // A filtered-to session that no longer has applications falls back to "সব".
  useEffect(() => {
    if (sessionFilter !== "ALL" && !sessionOptions.some((s) => s.id === sessionFilter)) setSessionFilter("ALL");
  }, [sessionOptions, sessionFilter]);
  const sessionRows = useMemo(() => rows.filter((row) => sessionFilter === "ALL" || row.session_id === sessionFilter), [rows, sessionFilter]);
  const visibleRows = useMemo(() => sessionRows.filter((row) => sourceFilter === "ALL" || row.admission_source === sourceFilter), [sessionRows, sourceFilter]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // per-row "processing" state so only the clicked row's buttons spin
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const selectedRows = visibleRows.filter((row) => selectedIds.has(row.id));

  // reject modal - holds one target for a single-row reject, or several for
  // a bulk reject; either way one reason is collected and applied to all.
  const [rejectTargets, setRejectTargets] = useState<PendingStudent[] | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // detail modal
  const [detailTarget, setDetailTarget] = useState<PendingStudent | null>(null);

  // detail modal — নির্ধারিত ফি section: the determined fee list for this
  // student's class/session (from active FeeStructure rows - no Invoice
  // exists yet pre-approval), lazy-loaded whenever the modal opens, plus
  // whichever line's ছাড়/মওকুফ mini-form is currently expanded. Setting a
  // discount here only records a standing StudentFeeDiscount that gets
  // applied once invoices are actually generated at approval time (and to
  // every later MONTHLY invoice too) - see FeeService.setStudentFeeDiscount.
  const [feePreview, setFeePreview] = useState<FeePreviewRow[]>([]);
  const [feePreviewLoading, setFeePreviewLoading] = useState(false);
  const [activeDiscount, setActiveDiscount] = useState<{ feeStructureId: number } | null>(null);
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [discountBusy, setDiscountBusy] = useState(false);

  // Opens the detail modal and, in the same render, clears the previous
  // student's fee-preview data and flips the loading flag on - otherwise
  // the modal briefly re-renders with the *previous* student's stale
  // feePreview/feePreviewLoading state (the fee-preview useEffect only
  // fires after this render commits), which flashes as "এই শ্রেণির জন্য
  // কোনো নির্ধারিত ফি সেট করা নেই" for a frame before the real fetch
  // starts - looking like the section is broken.
  const openDetail = (student: PendingStudent) => {
    setFeePreview([]);
    setFeePreviewLoading(true);
    setDetailTarget(student);
  };

  const loadPending = useCallback(async (background = false) => {
    try {
      if (!background) setLoading(true);
      setError("");
      const res = await admissionApi.listPending();
      // Oldest application (lowest serial) on top, regardless of the order
      // the server/cache returned.
      setRows(normalizeArray(res).sort((a: PendingStudent, b: PendingStudent) => Number(a.id) - Number(b.id)));
    } catch (err) {
      logger.error("LOAD PENDING ADMISSIONS ERROR:", err);
      if (!background) {
        setRows([]);
        setError(getText(admissionReviewText).pendingLoadFailed);
      }
    } finally {
      if (!background) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPending();
    const refresh = () => { void loadPending(true); };
    window.addEventListener(ADMISSION_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(ADMISSION_CHANGED_EVENT, refresh);
  }, [loadPending]);

  // নতুন ↔ পুরাতন: the backend re-types the application, then the fee list
  // reloads so the right ভর্তি ফি (নতুন / পুরাতন) shows before approving.
  const [typeBusy, setTypeBusy] = useState(false);
  const handleAdmissionType = async (admissionType: "NEW" | "RE_ADMISSION") => {
    if (!detailTarget || typeBusy || (detailTarget.admission_type ?? "NEW") === admissionType) return;
    const id = detailTarget.id;
    try {
      setTypeBusy(true);
      await admissionApi.setAdmissionType(Number(id), admissionType);
      setDetailTarget((current) => (current && current.id === id ? { ...current, admission_type: admissionType } : current));
      setRows((current) => current.map((row) => (row.id === id ? { ...row, admission_type: admissionType } : row)));
      useToastStore.getState().show(t.typeChanged, "success");
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(admissionReviewText).somethingWrong;
      useToastStore.getState().show(msg, "error");
    } finally {
      setTypeBusy(false);
    }
  };

  const loadFeePreview = useCallback(async (studentId: string | number) => {
    try {
      setFeePreviewLoading(true);
      const res = await studentFeeDiscountApi.preview(Number(studentId));
      setFeePreview(normalizeFeePreviewArray(res));
    } catch (err) {
      logger.error("LOAD FEE PREVIEW ERROR:", err);
      setFeePreview([]);
    } finally {
      setFeePreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!detailTarget) {
      setFeePreview([]);
      setActiveDiscount(null);
      return;
    }
    loadFeePreview(detailTarget.id);
  }, [detailTarget, loadFeePreview]);

  const openDiscountForm = (row: FeePreviewRow) => {
    setActiveDiscount({ feeStructureId: row.feeStructureId });
    // First-time discount starts blank (Muhtamim must consciously enter an
    // amount rather than accepting a pre-filled "waive it all" default);
    // re-opening an already-discounted fee pre-fills the current values so
    // it reads as editing that discount, not starting a new one.
    setDiscountAmount(row.waivedAmount > 0 ? String(row.waivedAmount) : "");
    setDiscountReason(row.reason || "");
  };

  const handleConfirmDiscount = async () => {
    if (!activeDiscount || !detailTarget) return;
    const amount = Number(discountAmount);
    if (!amount || amount <= 0) {
      useToastStore.getState().show(t.validAmount, "error");
      return;
    }
    if (!discountReason.trim()) {
      useToastStore.getState().show(t.enterReason, "error");
      return;
    }

    try {
      setDiscountBusy(true);
      const res = await studentFeeDiscountApi.setDiscount(
        Number(detailTarget.id),
        activeDiscount.feeStructureId,
        { amount, reason: discountReason.trim() },
      );
      setFeePreview(normalizeFeePreviewArray(res));
      useToastStore.getState().show(t.discountSet, "success");
      setActiveDiscount(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(admissionReviewText).somethingWrong;
      useToastStore.getState().show(msg, "error");
    } finally {
      setDiscountBusy(false);
    }
  };

  const handleRemoveDiscount = async (feeStructureId: number) => {
    if (!detailTarget) return;
    try {
      setDiscountBusy(true);
      const res = await studentFeeDiscountApi.setDiscount(Number(detailTarget.id), feeStructureId, {
        amount: 0,
      });
      setFeePreview(normalizeFeePreviewArray(res));
      useToastStore.getState().show(t.discountRemoved, "success");
      setActiveDiscount(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(admissionReviewText).somethingWrong;
      useToastStore.getState().show(msg, "error");
    } finally {
      setDiscountBusy(false);
    }
  };

  // Refreshes the sidebar's পেন্ডিং ভর্তি অনুমোদন badge right after an
  // approve/reject so the count updates immediately instead of waiting out
  // the sidebar GET cache's TTL or a full page reload.
  const removeRows = (ids: (string | number)[]) => {
    const idSet = new Set(ids);
    setRows((prev) => prev.filter((row) => !idSet.has(row.id)));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  };

  const toggleSelect = (id: string | number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (ids: (string | number)[]) => {
    setSelectedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
      return allSelected ? new Set() : new Set(ids);
    });
  };

  // প্রযোজ্য ভর্তি ফি সেট না থাকলে আগে জিজ্ঞেস করে; নইলে সোজা অনুমোদন।
  const handleApprove = async (student: PendingStudent) => {
    let warning = "";
    try {
      setBusyId(student.id);
      const res = await studentFeeDiscountApi.summary([Number(student.id)]);
      warning = missingFeeText(res.data?.data, true);
    } catch (err) {
      logger.error("ADMISSION FEE CHECK ERROR:", err);
    } finally {
      setBusyId(null);
    }
    if (!warning) return approveOne(student);
    useConfirmStore.getState().show({
      title: t.approveTitle,
      message: warning,
      confirmText: t.approveConfirm,
      onConfirm: () => approveOne(student),
    });
  };

  const approveOne = async (student: PendingStudent) => {
    try {
      setBusyId(student.id);
      await progressTask.run(
        { title: pt.approveTitle, steps: [pt.stepValidate, pt.stepApprove, pt.stepFees, pt.stepFinish], estimate: true },
        () => admissionApi.approve(Number(student.id)),
      );
      useToastStore.getState().show(getText(admissionReviewText).approved, "success");
      removeRows([student.id]);
      refreshSidebarCounts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(admissionReviewText).approveFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setBusyId(null);
      // Seat count changed (or the limit stopped it) - update the limit alert.
      void refreshPlanUsage();
    }
  };

  /** Row ids the bulk endpoint reports as done; a failed request = none. */
  const succeededOf = async (students: PendingStudent[], request: Promise<any>) => {
    try {
      const res = await request;
      const done = new Set<number>((res.data?.data?.succeeded ?? []).map(Number));
      return students.filter((student) => done.has(Number(student.id))).map((student) => student.id);
    } catch (err) {
      logger.error("Bulk admission review failed:", err);
      return [];
    }
  };

  const handleBulkApprove = async (students: PendingStudent[]) => {
    if (students.length === 0) return;
    // মোট কত বিল হবে - শুধু তথ্যের জন্য; হিসাব না পেলেও অনুমোদন আটকায় না।
    let totalLine = "";
    try {
      setBulkBusy(true);
      const res = await studentFeeDiscountApi.summary(students.map((student) => Number(student.id)));
      const sum = res.data?.data;
      if (sum && sum.students > 0) {
        const ft = getText(admissionFeeTotalsText);
        const money = (v: number) => `৳${formatNumber(v, getLang())}`;
        totalLine =
          " " +
          ft.bulkTotal(countText(sum.students), money(sum.now_total)) +
          (sum.monthly_total > 0 ? ` · ${ft.bulkMonthly(money(sum.monthly_total))}` : "");
        const warning = missingFeeText(sum, false);
        if (warning) totalLine += `। ${warning}`;
      }
    } catch (err) {
      logger.error("BULK ADMISSION FEE SUMMARY ERROR:", err);
    } finally {
      setBulkBusy(false);
    }
    useConfirmStore.getState().show({
      title: t.approveTitle,
      message: t.approveMessage(countText(students.length)) + totalLine,
      confirmText: t.approveConfirm,
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const succeededIds = await progressTask.run(
            {
              title: pt.approveBulkTitle,
              steps: [pt.stepValidate, pt.stepApprove, pt.stepFees, pt.stepFinish],
              estimate: true,
              failedWhen: (ids: unknown[]) => ids.length === 0,
            },
            () =>
              succeededOf(students, admissionApi.approveBulk(students.map((student) => Number(student.id)))),
          );
          const failedCount = students.length - succeededIds.length;
          if (succeededIds.length > 0) {
            removeRows(succeededIds);
            refreshSidebarCounts();
          }
          if (failedCount === 0) {
            useToastStore.getState().show(getText(admissionReviewText).approvedShort, "success");
          } else if (succeededIds.length === 0) {
            useToastStore.getState().show(getText(admissionReviewText).approveFailed, "error");
          } else {
            useToastStore
              .getState()
              .show(getText(admissionReviewText).approvePartial(countText(succeededIds.length), countText(failedCount)), "error");
          }
        } finally {
          setBulkBusy(false);
          void refreshPlanUsage();
        }
      },
    });
  };

  const openRejectModal = (student: PendingStudent) => {
    setRejectTargets([student]);
    setRejectReason("");
  };

  const openBulkRejectModal = (students: PendingStudent[]) => {
    if (students.length === 0) return;
    setRejectTargets(students);
    setRejectReason("");
  };

  const handleReject = async () => {
    if (!rejectTargets || rejectTargets.length === 0) return;
    if (!rejectReason.trim()) {
      useToastStore.getState().show(t.enterRejectReason, "error");
      return;
    }

    const isBulk = rejectTargets.length > 1;
    try {
      if (isBulk) setBulkBusy(true);
      else setBusyId(rejectTargets[0].id);

      // A single reject keeps its own request so its exact error can be shown.
      const rejectSteps = {
        title: pt.rejectTitle,
        steps: [pt.stepValidate, pt.stepReject, pt.stepFinish],
        estimate: true,
        failedWhen: (r: any) => (Array.isArray(r) && r[0]?.status ? r[0].status === "rejected" : Array.isArray(r) && r.length === 0),
      };
      const results = isBulk
        ? []
        : await progressTask.run(rejectSteps, () =>
            Promise.allSettled([admissionApi.reject(Number(rejectTargets[0].id), rejectReason.trim())]),
          );
      const succeededIds = isBulk
        ? await progressTask.run(rejectSteps, () =>
            succeededOf(
              rejectTargets,
              admissionApi.rejectBulk(
                rejectTargets.map((student) => Number(student.id)),
                rejectReason.trim(),
              ),
            ),
          )
        : results[0].status === "fulfilled"
          ? [rejectTargets[0].id]
          : [];
      const failedCount = rejectTargets.length - succeededIds.length;

      if (succeededIds.length > 0) {
        removeRows(succeededIds);
        refreshSidebarCounts();
      }

      if (!isBulk) {
        if (failedCount === 0) {
          useToastStore.getState().show(t.rejected, "success");
          setRejectTargets(null);
        } else {
          const msg =
            (results[0].status === "rejected" && (results[0] as PromiseRejectedResult).reason?.response?.data
              ?.message) ||
            t.rejectFailed;
          useToastStore.getState().show(msg, "error");
        }
      } else if (failedCount === 0) {
        useToastStore.getState().show(t.rejectedShort, "success");
        setRejectTargets(null);
      } else if (succeededIds.length === 0) {
        useToastStore.getState().show(t.rejectFailed, "error");
      } else {
        useToastStore
          .getState()
          .show(t.rejectPartial(countText(succeededIds.length), countText(failedCount)), "error");
        setRejectTargets(null);
      }
    } finally {
      setBusyId(null);
      setBulkBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <ProgressOverlay {...progressTask.overlayProps} />
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">
              {t.pendingTitle}
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              {t.awaitingReview(countText(rows.length))}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row md:w-auto">
            <button
              type="button"
              onClick={() => navigate(`/students/admissions/rejected`)}
              className="h-10 w-full rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 md:w-auto"
            >
              {t.rejectedApplications}
            </button>
            <button
              type="button"
              onClick={() => navigate(`/students`)}
              className="h-10 w-full rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 md:w-auto"
            >
              {t.backToList}
            </button>
          </div>
        </div>

        {sessionOptions.length > 1 && (
          <div role="group" aria-label={t.colSession} className="mb-2 flex flex-wrap gap-1.5">
            {[{ id: "ALL" as const, name: t.sessionAll, status: undefined, count: rows.length }, ...sessionOptions].map((option) => {
              const active = sessionFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  disabled={bulkBusy}
                  onClick={() => { setSessionFilter(option.id); setSelectedIds(new Set()); }}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-sm font-medium leading-5 transition disabled:opacity-60 sm:flex-none ${active ? "border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-600" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"}`}
                >
                  <span>{option.id === "ALL" ? option.name : localizeDigits(option.name, lang)}</span>
                  {option.status === "ADMISSION" && <span className={`text-xs ${active ? "text-white/80" : "text-amber-600 dark:text-amber-400"}`}>({t.sessionUpcoming})</span>}
                  {option.status === "CURRENT" && <span className={`text-xs ${active ? "text-white/80" : "text-emerald-600 dark:text-emerald-400"}`}>({t.sessionCurrent})</span>}
                  <span className={`rounded-full px-1.5 text-xs leading-5 ${active ? "bg-white/20" : "bg-gray-100 dark:bg-slate-800"}`}>{countText(option.count)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div role="group" aria-label={t.colSource} className="flex flex-wrap gap-1.5">
            {(["ALL", "ADMIN", "WEBSITE"] as const).map((source) => (
              <button
                key={source}
                type="button"
                aria-pressed={sourceFilter === source}
                disabled={bulkBusy}
                onClick={() => { setSourceFilter(source); setSelectedIds(new Set()); }}
                className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-sm font-medium leading-5 transition disabled:opacity-60 sm:flex-none ${sourceFilter === source ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-600" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"}`}
              >
                <span>{source === "ALL" ? t.sourceAll : source === "ADMIN" ? t.sourceAdmin : t.sourceWebsite}</span>
                <span className={`rounded-full px-1.5 text-xs leading-5 ${sourceFilter === source ? "bg-white/20" : "bg-gray-100 dark:bg-slate-800"}`}>{countText(source === "ALL" ? sessionRows.length : sessionRows.filter((row) => row.admission_source === source).length)}</span>
              </button>
            ))}
          </div>
          <p aria-live="polite" className="text-sm text-gray-500 dark:text-slate-400">{t.showingApplications(countText(visibleRows.length), countText(rows.length))}</p>
        </div>

        {/* Content */}
        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          {loading ? (
            <SkeletonTable rows={6} columns={8} />
          ) : error ? (
            <div className="py-10 text-center text-sm text-red-600 dark:text-red-400">{error}</div>
          ) : visibleRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">
              {rows.length === 0 ? t.noPending : sessionRows.length === 0 ? t.noSessionApplications : t.noSourceApplications}
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="flex flex-col gap-3 sm:hidden">
                {visibleRows.map((student) => (
                  <div
                    key={student.id}
                    className="flex flex-col rounded-xl border border-gray-200 p-3 shadow-sm dark:border-slate-700"
                  >
                    <div className="mb-1 flex items-start gap-3 border-b border-gray-100 pb-3 max-[359px]:gap-2 dark:border-slate-800">
                      {student.image ? (
                        <img
                          src={student.image}
                          alt={student.name_bn || t.noName}
                          className="h-12 w-12 shrink-0 rounded-full border border-gray-200 object-cover max-[359px]:h-10 max-[359px]:w-10 dark:border-slate-700"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 max-[359px]:h-10 max-[359px]:w-10 dark:bg-blue-950/40 dark:text-blue-300">
                          <UserRound size={23} strokeWidth={1.6} aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-base font-semibold text-gray-800 dark:text-slate-100">
                          {student.name_bn || t.noName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 whitespace-nowrap max-[359px]:gap-x-1">
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-400">
                            {admissionTypeLabel(student.admission_type)}
                          </span>
                          {student.residency_type ? (
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-slate-800 dark:text-slate-300">
                              {residencyLabel(student.residency_type)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <CardInfoList>
                      <CardInfoRow label={t.colFatherName}>{student.father_name || t.none}</CardInfoRow>
                      <CardInfoRow label={t.colPhone}>{student.guardian_phone ? <span className="-mr-1.5 flex justify-end"><PhoneWithActions phone={student.guardian_phone} alignEnd /></span> : t.none}</CardInfoRow>
                      <CardInfoRow label={t.colClass}>{student.current_class || t.none}</CardInfoRow>
                      <CardInfoRow label={t.colSession}><SessionBadge student={student} /></CardInfoRow>
                      <CardInfoRow label={t.colSource}><AdmissionSourceBadge source={student.admission_source} /></CardInfoRow>
                    </CardInfoList>

                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                      <label className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-gray-200 dark:border-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(student.id)}
                          onChange={() => toggleSelect(student.id)}
                          aria-label={`${student.name_bn || t.noName} নির্বাচন`}
                          className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => openDetail(student)}
                        className="h-9 flex-1 whitespace-nowrap rounded-md px-1 border border-gray-300 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {t.details}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === student.id || bulkBusy}
                        onClick={() => handleApprove(student)}
                        className="h-9 flex-1 whitespace-nowrap rounded-md px-1 bg-green-600 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                      >
                        {t.approve}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === student.id || bulkBusy}
                        onClick={() => openRejectModal(student)}
                        className="h-9 flex-1 whitespace-nowrap rounded-md px-1 bg-red-600 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
                      >
                        {t.reject}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="min-w-full text-center text-sm [&_th]:text-center">
                  <thead>
                    <tr className="border-b border-gray-200 text-xs uppercase text-gray-500 dark:border-slate-700 dark:text-slate-400">
                      <th className="px-3 py-2 w-8">
                        <input
                          type="checkbox"
                          checked={visibleRows.length > 0 && visibleRows.every((row) => selectedIds.has(row.id))}
                          onChange={() => toggleSelectAll(visibleRows.map((row) => row.id))}
                          className="h-4 w-4 rounded border-gray-300"
                        />
                      </th>
                      <th className="px-3 py-2">{t.colName}</th>
                      <th className="px-3 py-2">{t.colFatherName}</th>
                      <th className="px-3 py-2">{t.colPhone}</th>
                      <th className="px-3 py-2">{t.colClass}</th>
                      <th className="px-3 py-2">{t.colSession}</th>
                      <th className="px-3 py-2">{t.colAdmissionType}</th>
                      <th className="px-3 py-2">{t.colSource}</th>
                      <th className="px-3 py-2">{t.colActions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((student) => (
                      <tr key={student.id} className="border-b border-gray-100 dark:border-slate-800">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(student.id)}
                            onChange={() => toggleSelect(student.id)}
                            className="h-4 w-4 rounded border-gray-300"
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-gray-800 dark:text-slate-200">
                          {student.name_bn || t.noName}
                        </td>
                        <td className="px-3 py-2">{student.father_name || t.none}</td>
                        <td className="px-3 py-2">{student.guardian_phone ? <PhoneWithActions phone={student.guardian_phone} /> : t.none}</td>
                        <td className="px-3 py-2">{student.current_class || t.none}</td>
                        <td className="px-3 py-2"><SessionBadge student={student} /></td>
                        <td className="px-3 py-2">{admissionTypeLabel(student.admission_type)}</td>
                        <td className="px-3 py-2"><AdmissionSourceBadge source={student.admission_source} /></td>
                        <td className="px-3 py-2">
                          <div className="flex justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => openDetail(student)}
                              className="h-8 rounded-md border border-gray-300 px-3 text-xs font-medium text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {t.details}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === student.id || bulkBusy}
                              onClick={() => handleApprove(student)}
                              className="h-8 rounded-md bg-green-600 px-3 text-xs font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                            >
                              {t.approve}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === student.id || bulkBusy}
                              onClick={() => openRejectModal(student)}
                              className="h-8 rounded-md bg-red-600 px-3 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
                            >
                              {t.reject}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Selection bar: sticks to the bottom of the screen while the list scrolls */}
        {selectedRows.length > 0 && (
          <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mt-2 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 py-1 pl-3 pr-1 shadow-lg dark:border-blue-900 dark:bg-slate-900">
            <span className="min-w-0 text-sm font-medium text-blue-800 dark:text-blue-300">
              {t.selectedN(countText(selectedRows.length))}
            </span>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkApprove(selectedRows)}
                className="h-8 rounded-md bg-green-600 whitespace-nowrap px-3 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
              >
                {t.approve}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => openBulkRejectModal(selectedRows)}
                className="h-8 rounded-md bg-red-600 whitespace-nowrap px-3 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
              >
                {t.reject}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Reject reason modal - single target or bulk, one reason applies to all */}
      <Modal
        open={!!rejectTargets}
        title={
          rejectTargets && rejectTargets.length > 1
            ? t.rejectReasonBulk(countText(rejectTargets.length))
            : t.rejectReasonOne(rejectTargets ? ` — ${rejectTargets[0].name_bn || ""}` : "")
        }
        onClose={() => setRejectTargets(null)}
      >
        <textarea
          value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)}
          rows={4}
          placeholder={t.rejectReasonPlaceholder}
          className="w-full rounded-md border border-gray-300 p-2 text-sm outline-none focus:border-red-500 focus:ring-1 focus:ring-red-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRejectTargets(null)}
            className="h-9 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={bulkBusy || (!!rejectTargets && rejectTargets.length === 1 && busyId === rejectTargets[0].id)}
            onClick={handleReject}
            className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            {c.confirm}
          </button>
        </div>
      </Modal>

      {/* Detail modal */}
      <Modal
        open={!!detailTarget}
        title={t.detailTitle(detailTarget ? ` — ${detailTarget.name_bn || ""}` : "")}
        onClose={() => setDetailTarget(null)}
        maxWidthClassName="max-w-2xl"
      >
        {detailTarget && (
          <div className="space-y-4 text-sm">
            {detailTarget.image && (
              <img
                src={detailTarget.image}
                alt={detailTarget.name_bn || ""}
                className="h-24 w-24 rounded-lg object-cover border border-gray-200 dark:border-slate-700"
              />
            )}

            <DetailSection title={t.studentInfo}>
              <DetailRow label={t.colName} value={detailTarget.name_bn} />
              <DetailRow label={t.arabicName} value={isMadrasa ? detailTarget.arabic_name : null} />
              <DetailRow label={t.nid} value={detailTarget.nid} />
              <DetailRow
                label={t.gender}
                value={detailTarget.gender === 1 ? t.male : detailTarget.gender === 2 ? t.female : null}
              />
              <DetailRow label={t.dob} value={detailTarget.dob ? String(detailTarget.dob).slice(0, 10) : null} />
              <DetailRow label={t.bloodGroup} value={detailTarget.blood_group} />
              <DetailRow label={t.residency} value={residencyLabel(detailTarget.residency_type)} />
              <DetailRow label={t.orphan} value={detailTarget.is_orphan === 1 ? c.yes : c.no} />
              <DetailRow label={t.colClass} value={detailTarget.current_class} />
              <DetailRow
                label={t.colSession}
                value={
                  detailTarget.session_name
                    ? `${localizeDigits(detailTarget.session_name, lang)}${
                        detailTarget.session_status === "ADMISSION"
                          ? ` (${t.sessionUpcoming})`
                          : detailTarget.session_status === "CURRENT"
                            ? ` (${t.sessionCurrent})`
                            : ""
                      }`
                    : null
                }
              />
              <div className="sm:col-span-2">
                <p className="text-xs text-gray-500 dark:text-slate-400">{t.colAdmissionType}</p>
                <div className="mt-1 inline-flex rounded-lg border border-gray-300 p-0.5 dark:border-slate-600" role="radiogroup" aria-label={t.colAdmissionType}>
                  {(["NEW", "RE_ADMISSION"] as const).map((type) => {
                    const active = (detailTarget.admission_type ?? "NEW") === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={typeBusy}
                        onClick={() => void handleAdmissionType(type)}
                        className={`rounded-md px-3 py-1 text-sm font-medium disabled:opacity-60 ${active ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
                      >
                        {type === "NEW" ? t.typeSwitchNew : t.typeSwitchOld}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{t.typeSwitchHint}</p>
              </div>
              <DetailRow label={t.colSource} value={sourceLabel(detailTarget.admission_source)} />
              <DetailRow label={t.previousInstitution} value={detailTarget.previous_institution} />
              <DetailRow label={t.previousResult} value={detailTarget.previous_result} />
            </DetailSection>

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-slate-500">{t.determinedFees}</h4>
              {feePreviewLoading ? (
                <div className="flex flex-col gap-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="rounded-lg border border-gray-100 p-2 dark:border-slate-800">
                      <SkeletonText width="w-2/5" />
                    </div>
                  ))}
                </div>
              ) : feePreview.length === 0 ? (
                <div className="text-xs text-gray-400 dark:text-slate-500">
                  {t.noFeesForClass}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {feePreview.map((row) => {
                    const net = row.amount - row.waivedAmount;
                    const isActionOpen = activeDiscount?.feeStructureId === row.feeStructureId;
                    return (
                      <div
                        key={row.feeStructureId}
                        className="rounded-lg border border-gray-100 p-2 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="text-gray-700 dark:text-slate-300">
                            {row.name}{" "}
                            <AdmissionFeeWhen row={row} />{" "}
                            <span className="text-gray-400 dark:text-slate-500">৳{row.amount}</span>
                            {row.waivedAmount > 0 && (
                              <>
                                <span className="text-purple-600 dark:text-purple-400">{t.discountAmt(String(row.waivedAmount))}</span>
                                <span className="text-green-600 dark:text-green-400">{t.netAmt(String(net))}</span>
                              </>
                            )}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDiscountForm(row)}
                              className="h-7 rounded-md border border-purple-200 px-2.5 text-xs font-medium text-purple-700 transition hover:bg-purple-50 dark:border-purple-900/50 dark:text-purple-400 dark:hover:bg-purple-950/40"
                            >
                              {row.waivedAmount > 0 ? t.editDiscount : t.setDiscount}
                            </button>
                            {row.waivedAmount > 0 && (
                              <button
                                type="button"
                                disabled={discountBusy}
                                onClick={() => handleRemoveDiscount(row.feeStructureId)}
                                className="h-7 rounded-md border border-gray-300 px-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                              >
                                {t.remove}
                              </button>
                            )}
                          </div>
                        </div>

                        {isActionOpen && (
                          <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-gray-100 pt-2 dark:border-slate-800">
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-gray-500 dark:text-slate-400">{t.discountAmount}</label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={discountAmount}
                                onChange={(e) => setDiscountAmount(normalizeBanglaDigits(e.target.value))}
                                className="h-8 w-24 rounded-md border border-gray-300 px-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>
                            <div className="min-w-[140px] flex-1">
                              <label className="mb-1 block text-[11px] font-medium text-gray-500 dark:text-slate-400">{t.reason}</label>
                              <input
                                type="text"
                                value={discountReason}
                                onChange={(e) => setDiscountReason(e.target.value)}
                                placeholder={t.reasonPlaceholder}
                                className="h-8 w-full rounded-md border border-gray-300 px-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={discountBusy}
                              onClick={handleConfirmDiscount}
                              className="h-8 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                            >
                              {c.confirm}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveDiscount(null)}
                              className="h-8 rounded-md border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {c.cancel}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <AdmissionFeeTotals rows={feePreview} />
                </div>
              )}
              {!feePreviewLoading && <AdmissionFeeWarning studentId={detailTarget.id} />}
            </div>

            <DetailSection title={t.guardianInfo}>
              <DetailRow label={t.colFatherName} value={detailTarget.father_name} />
              <DetailRow label={t.fatherNid} value={detailTarget.father_nid} />
              <DetailRow label={t.fatherOccupation} value={detailTarget.father_occupation} />
              <DetailRow label={t.motherName} value={detailTarget.mother_name} />
              <DetailRow label={t.motherNid} value={detailTarget.mother_nid} />
              <DetailRow label={t.motherOccupation} value={detailTarget.mother_occupation} />
              <DetailRow label={t.mobile} value={detailTarget.guardian_phone} phone />
              <DetailRow label={t.altMobile} value={detailTarget.guardian_phone_2} phone />
              <DetailRow label={isMadrasa ? at.talimiMurubbi : at.reference} value={detailTarget.reference_name} />
              <DetailRow label={isMadrasa ? at.talimiMurubbiPhone : at.referencePhone} value={detailTarget.reference_phone} phone />
            </DetailSection>

            {detailTarget.alt_guardian_name && (
              <DetailSection title={t.altGuardian}>
                <DetailRow label={t.colName} value={detailTarget.alt_guardian_name} />
                <DetailRow label={t.altGuardianNid} value={detailTarget.alt_guardian_nid} />
                <DetailRow label={t.relation} value={detailTarget.alt_guardian_relation} />
                <DetailRow label={t.mobile} value={detailTarget.alt_guardian_phone} phone />
                <DetailRow label={t.address} value={detailTarget.alt_guardian_address} />
              </DetailSection>
            )}

            <DetailSection title={t.address}>
              <DetailRow label={t.addrDivision} value={detailTarget.division} />
              <DetailRow label={t.district} value={detailTarget.district} />
              <DetailRow label={t.thana} value={detailTarget.thana} />
              <DetailRow label={t.village} value={detailTarget.village} />
            </DetailSection>

            <div className="flex flex-wrap justify-end gap-2 border-t pt-4 dark:border-slate-700">
              <AdmissionFormPrintButton row={detailTarget} />
              <button
                type="button"
                onClick={() => navigate(studentPath(detailTarget, "/edit"))}
                className="h-9 rounded-md border border-blue-200 px-4 text-sm font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-900/50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                {t.editInfo}
              </button>
              <button
                type="button"
                disabled={busyId === detailTarget.id}
                onClick={() => {
                  openRejectModal(detailTarget);
                  setDetailTarget(null);
                }}
                className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {t.reject}
              </button>
              <button
                type="button"
                disabled={busyId === detailTarget.id}
                onClick={() => {
                  handleApprove(detailTarget);
                  setDetailTarget(null);
                }}
                className="h-9 rounded-md bg-green-600 px-4 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60"
              >
                {t.approve}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

const DetailSection = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div>
    <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-slate-500">{title}</h4>
    <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">{children}</div>
  </div>
);

const DetailRow = ({ label, value, phone }: { label: string; value?: string | null; phone?: boolean }) =>
  value ? (
    <div className="flex justify-between gap-2 border-b border-gray-100 pb-1 dark:border-slate-800">
      <span className="text-gray-500 dark:text-slate-400">{label}</span>
      <span className="min-w-0 text-right font-medium text-gray-800 dark:text-slate-200">{phone ? <PhoneWithActions phone={value} alignEnd /> : value}</span>
    </div>
  ) : null;

export default PendingAdmissionsPage;
