import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Wallet, CircleCheck, X, Pencil, Check, Users } from "lucide-react";
import { cachedGet } from "../../services/api";
import {
  invoiceApi,
  paymentMethodSettingApi,
  type InvoiceStatus,
  type PaymentMethod,
  type PaymentMethodSetting,
} from "../../services/phase2Api";
import { type Session } from "../../services/sessionApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import InvoicePrintModal from "./InvoicePrintModal";
import FeeReceiptModal, { type FeeReceiptData, type FeeReceiptStudent } from "./FeeReceiptModal";
import ExamFeeBulkCollectModal from "./ExamFeeBulkCollectModal";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { commonText, formatNumber, getLang, getText, localizeDigits, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { feeInvoicesText } from "./FeeInvoicesPage.text";
import { invoiceStatusText } from "./fee.text";
import PreviousSessionDuesCard from "./PreviousSessionDuesCard";
import { AdmissionFeeStatusCard } from "../students/AdmissionFeeStatus";
import { previousDuesText } from "./PreviousSessionDues.text";
import SearchInput from "../../components/common/SearchInput";
import { searchPeople } from "../../utils/personSearch";

type StudentOption = {
  id: number;
  name_bn?: string;
  roll?: number;
  registration_no?: number | string | null;
  current_class?: string | null;
};

type InvoiceRow = {
  id: number;
  studentId: number;
  title: string;
  amount: string | number;
  paidAmount: string | number;
  waivedAmount: string | number;
  dueDate: string;
  status: InvoiceStatus;
  month?: string | null;
  student?: { nameBn?: string; roll?: number } | null;
  /** Session the invoice belongs to + carry-forward target (backend listInvoices). */
  sessionId?: number | null;
  sessionName?: string | null;
  carriedToSessionId?: number | null;
};

const remainingDue = (inv: { amount: string | number; paidAmount: string | number; waivedAmount?: string | number }) =>
  Number(inv.amount) - Number(inv.paidAmount) - Number(inv.waivedAmount || 0);

const toPositiveAmount = (value: string | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const INVOICE_STATUSES: InvoiceStatus[] = ["UNPAID", "PARTIALLY_PAID", "PAID", "OVERDUE", "WAIVED"];

const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "BKASH", "NAGAD", "BANK", "ONLINE"];

// Short forms (feeInvoicesText.monthsShort) are for the ledger table's column
// headers on narrow screens — the full month names make a 12-column table far
// wider than any phone, so mobile gets the compact form and larger screens
// get the full name.

// invoice.month is stored "YYYY-MM" (calendar month); rendered as the
// localized month name + localized-digit year for the monthly fee grid.
const monthLabelIn = (month: string, names: string[], lang: Lang) => {
  const [year, monthNum] = month.split("-");
  const name = names[Number(monthNum) - 1] || month;
  return `${name} ${localizeDigits(Number(year), lang)}`;
};

const monthShortLabelIn = (month: string, names: string[]) => {
  const monthNum = Number(month.split("-")[1]);
  return names[monthNum - 1] || month;
};

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const emptyPayCommon = {
  method: "CASH" as PaymentMethod,
  payment_method_setting_id: "",
  transaction_ref: "",
  note: "",
  paid_at: todayIso(),
};
type PayLine = { selected: boolean; amount: string };

const FeeInvoicesPage = () => {
  const t = useText(feeInvoicesText);
  const pd = useText(previousDuesText);
  const progressTask = useProgressTask();
  const c = useText(commonText);
  const st = useText(invoiceStatusText);
  const lang = useLang();
  const money = (value: number | string) => formatNumber(Number(value || 0), lang);
  const monthLabel = (month: string) => monthLabelIn(month, t.months, lang);
  const monthShortLabel = (month: string) => monthShortLabelIn(month, t.monthsShort);
  // "বকেয়া ফী" পেজ থেকে "?student_id=" দিয়ে সরাসরি এই ছাত্রকে বেছে নেওয়া
  // অবস্থায় আসার জন্য - allStudents লোড হওয়ার পর একবার প্রয়োগ হয়।
  const [searchParams] = useSearchParams();
  const preselectStudentId = searchParams.get("student_id");

  // Every student's own fee data is loaded on demand only (searched by name
  // / roll / id), instead of pulling every invoice for every student up
  // front — that "everything at once" list was both slow and cluttered.
  const [allStudents, setAllStudents] = useState<StudentOption[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentOption | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  type StudentDetail = {
    father_name?: string | null;
    guardian_phone?: string | null;
    village?: string | null;
    thana?: string | null;
    district?: string | null;
    current_class?: string | null;
    session_id?: number | null;
  };
  const [studentDetail, setStudentDetail] = useState<StudentDetail | null>(null);

  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState("");
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [checkedInvoiceIds, setCheckedInvoiceIds] = useState<Set<number>>(new Set());
  // Row-level gate: a fee row's month checkboxes stay disabled until its own
  // row header checkbox is ticked — an intentional-action guard so nobody
  // collects a month by an accidental click on the ledger grid.
  const [unlockedRows, setUnlockedRows] = useState<Set<string>>(new Set());
  // Partial amount typed directly into a row's "পরিমাণ" cell — set only
  // when a single invoice is checked, so there's no ambiguity about which
  // invoice a hand-typed number belongs to. Falls back to the full due.
  const [amountOverrides, setAmountOverrides] = useState<Record<number, string>>({});
  const effectiveAmount = useCallback(
    (inv: InvoiceRow) => {
      const override = amountOverrides[inv.id];
      return override !== undefined ? toPositiveAmount(override) : remainingDue(inv);
    },
    [amountOverrides],
  );
  // "পরিমাণ" is plain read-only text by default (fully paid at a glance) —
  // tapping the pencil next to it opens a small inline edit-in-place (value
  // + save/cancel) instead of leaving a bare number spinner sitting in the
  // grid all the time.
  const [editingAmountId, setEditingAmountId] = useState<number | null>(null);
  const [amountDraft, setAmountDraft] = useState("");

  const startEditAmount = (invoice: InvoiceRow) => {
    setEditingAmountId(invoice.id);
    setAmountDraft(String(effectiveAmount(invoice)));
  };
  const cancelEditAmount = () => setEditingAmountId(null);
  const confirmEditAmount = (invoice: InvoiceRow) => {
    setInvoiceAmountOverride(invoice, amountDraft);
    setEditingAmountId(null);
  };

  const [payTarget, setPayTarget] = useState<InvoiceRow[] | null>(null);
  const [payStudentLabel, setPayStudentLabel] = useState("");
  const [payLines, setPayLines] = useState<Record<number, PayLine>>({});
  const [payCommon, setPayCommon] = useState(emptyPayCommon);
  const [paying, setPaying] = useState(false);
  const [configuredMethods, setConfiguredMethods] = useState<PaymentMethodSetting[]>([]);

  const [printTarget, setPrintTarget] = useState<InvoiceRow | null>(null);
  // ফি গ্রহণ সফল হলে সেই লেনদেনের রশিদ (এক রশিদে সব ফি) স্বয়ংক্রিয়ভাবে খোলে।
  const [receiptData, setReceiptData] = useState<FeeReceiptData | null>(null);

  // শ্রেণিভিত্তিক পরীক্ষার ফি গ্রহণ (একসাথে বহু ছাত্র) - fee.collect_payment লাগে।
  const authUser = useAuthStore((s) => s.user);
  const authPermissions = useAuthStore((s) => s.permissions);
  const canCollect = hasPermission(authUser, authPermissions, "fee.collect_payment");
  const canWaive = hasPermission(authUser, authPermissions, "invoice.waive");
  const canManageFees = hasPermission(authUser, authPermissions, "fee.manage");
  const [bulkExamFeeOpen, setBulkExamFeeOpen] = useState(false);

  const loadConfiguredMethods = useCallback(async () => {
    try {
      const res = await paymentMethodSettingApi.list(true);
      setConfiguredMethods(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD PAYMENT METHOD SETTINGS ERROR:", err);
      setConfiguredMethods([]);
    }
  }, []);

  useEffect(() => {
    loadConfiguredMethods();
  }, [loadConfiguredMethods]);

  // Lightweight (no invoices/payments joined) list of students, loaded once,
  // used purely to power the search-by-name/roll/reg-no/id suggestions below.
  // Scoped to the current session only — otherwise every past session's
  // students (promoted, passed out, transferred) clutter the search.
  useEffect(() => {
    (async () => {
      try {
        // Every division's current session plus any upcoming admission-open
        // one - so a student already admitted into next year (e.g. 2027
        // while 2026 runs) can still be found here to collect their fees.
        const sessionsRes = await cachedGet("/sessions?for_admission=true");
        const sessions = normalizeArray(sessionsRes) as unknown as Session[];
        const sessionIds = sessions.filter((s) => s.isActive || s.isAdmissionOpen).map((s) => s.id);

        if (!sessionIds.length) {
          setAllStudents(normalizeArray(await cachedGet("/students")));
          return;
        }
        const lists = await Promise.all(sessionIds.map((id) => cachedGet(`/students?session_id=${id}`)));
        setAllStudents(lists.flatMap((res) => normalizeArray(res)));
      } catch (err) {
        logger.error("LOAD STUDENTS ERROR:", err);
        setAllStudents([]);
      }
    })();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const studentSuggestions = useMemo(() => {
    if (!studentQuery.trim()) return [];
    return searchPeople(allStudents, studentQuery).slice(0, 8);
  }, [allStudents, studentQuery]);

  const selectStudent = (student: StudentOption) => {
    setSelectedStudent(student);
    setStudentQuery("");
    setShowSuggestions(false);
  };

  useEffect(() => {
    if (!preselectStudentId || selectedStudent || allStudents.length === 0) return;
    const match = allStudents.find((s) => String(s.id) === preselectStudentId);
    if (match) selectStudent(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectStudentId, allStudents, selectedStudent]);

  const clearStudent = () => {
    setSelectedStudent(null);
    setInvoices([]);
    setStudentDetail(null);
    setStudentQuery("");
    setAmountOverrides({});
    setEditingAmountId(null);
  };

  // Full profile (guardian name, address, mobile) for the read-only info
  // card at the top of the collection sheet — the search list only carries
  // name/roll/reg-no, so this is fetched once a student is actually picked.
  useEffect(() => {
    if (!selectedStudent) {
      setStudentDetail(null);
      return;
    }
    (async () => {
      try {
        const res = await cachedGet(`/students/${selectedStudent.id}`);
        setStudentDetail((res as any)?.data?.data ?? null);
      } catch (err) {
        logger.error("LOAD STUDENT DETAIL ERROR:", err);
        setStudentDetail(null);
      }
    })();
  }, [selectedStudent]);

  const loadInvoices = useCallback(async () => {
    if (!selectedStudent) return;
    try {
      setInvoicesLoading(true);
      const res = await invoiceApi.list({
        student_id: selectedStudent.id,
        status: (invoiceStatusFilter as InvoiceStatus) || undefined,
      });
      setInvoices(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD INVOICES ERROR:", err);
      setInvoices([]);
    } finally {
      setInvoicesLoading(false);
    }
  }, [selectedStudent, invoiceStatusFilter]);

  useEffect(() => {
    loadInvoices();
    setCheckedInvoiceIds(new Set());
    setUnlockedRows(new Set());
    setAmountOverrides({});
    setEditingAmountId(null);
  }, [loadInvoices]);

  const toggleCheckedInvoice = (invoiceId: number) => {
    setCheckedInvoiceIds((prev) => {
      const next = new Set(prev);
      if (next.has(invoiceId)) next.delete(invoiceId);
      else next.add(invoiceId);
      return next;
    });
    // Unchecking clears any hand-typed partial amount so a stale number
    // doesn't resurface if the same invoice gets checked again later.
    setAmountOverrides((prev) => {
      if (!(invoiceId in prev)) return prev;
      const next = { ...prev };
      delete next[invoiceId];
      return next;
    });
    setEditingAmountId((prev) => (prev === invoiceId ? null : prev));
  };

  // Typed directly into a row's "পরিমাণ" field — the field-level partial
  // payment path (no need to open the pay dialog just to reduce an amount).
  const setInvoiceAmountOverride = (invoice: InvoiceRow, value: string) => {
    setAmountOverrides((prev) => ({ ...prev, [invoice.id]: value }));
  };

  // Opens the payment modal for one or many invoices at once (single "পেমেন্ট
  // নিন" click passes one invoice; "সব বকেয়া ফি নিন" passes every unpaid
  // invoice for that student) so both flows share one form and one API loop.
  // Amounts already typed into the ledger's "পরিমাণ" field carry straight
  // into the dialog instead of resetting back to the full due.
  const openPayModal = (targetInvoices: InvoiceRow[], studentLabel: string) => {
    const lines: Record<number, PayLine> = {};
    targetInvoices.forEach((inv) => {
      const amount = effectiveAmount(inv);
      lines[inv.id] = { selected: true, amount: amount > 0 ? String(amount) : "0" };
    });
    setPayTarget(targetInvoices);
    setPayStudentLabel(studentLabel);
    setPayLines(lines);
    setPayCommon(emptyPayCommon);
  };

  const togglePayLine = (invoiceId: number) => {
    setPayLines((prev) => ({
      ...prev,
      [invoiceId]: { ...prev[invoiceId], selected: !prev[invoiceId].selected },
    }));
  };

  const setPayLineAmount = (invoiceId: number, amount: string) => {
    setPayLines((prev) => ({ ...prev, [invoiceId]: { ...prev[invoiceId], amount } }));
  };

  const selectedPayTotal = useMemo(
    () =>
      Object.values(payLines).reduce(
        (sum, line) => (line.selected ? sum + (Number(line.amount) || 0) : sum),
        0,
      ),
    [payLines],
  );

  const handlePay = async () => {
    if (!payTarget) return;
    const selected = Object.entries(payLines).filter(
      ([, line]) => line.selected && Number(line.amount) > 0,
    );
    if (selected.length === 0) {
      useToastStore.getState().show(getText(feeInvoicesText).selectAtLeastOne, "error");
      return;
    }

    try {
      setPaying(true);
      let success = 0;
      let failed = 0;
      const paymentIds: number[] = [];
      let receiptNo: string | undefined;
      const receiptLines: FeeReceiptData["lines"] = [];
      const payAll = async ({ advance }: { advance: () => void }) => {
        for (const [invoiceIdStr, line] of selected) {
          try {
            const res: any = await invoiceApi.pay(Number(invoiceIdStr), {
              amount: Number(line.amount),
              method: payCommon.method,
              transaction_ref: payCommon.transaction_ref.trim() || undefined,
              payment_method_setting_id: payCommon.payment_method_setting_id
                ? Number(payCommon.payment_method_setting_id)
                : undefined,
              note: payCommon.note.trim() || undefined,
              paid_at: payCommon.paid_at || undefined,
              receipt_no: receiptNo,
            });
            const result = res?.data?.data ?? res?.data ?? {};
            if (!receiptNo && typeof result.receiptNo === "string") receiptNo = result.receiptNo;
            const inv = payTarget.find((x) => x.id === Number(invoiceIdStr));
            const paidNow = Number(line.amount);
            if (Number(result.paymentId)) paymentIds.push(Number(result.paymentId));
            receiptLines.push({
              title: inv?.title || `#${invoiceIdStr}`,
              month: inv?.month,
              amount: Number(inv?.amount || 0),
              paidNow,
              dueAfter:
                result.dueAmount !== undefined
                  ? Number(result.dueAmount)
                  : Math.max((inv ? remainingDue(inv) : 0) - paidNow, 0),
            });
            success += 1;
          } catch (err) {
            failed += 1;
            logger.error("PAY INVOICE ERROR:", err);
          }
          advance();
        }
      };
      // A single payment is quick - only show the overlay for several.
      if (selected.length > 1) {
        await progressTask.run(
          {
            title: t.progPayTitle,
            steps: selected.map(([invoiceIdStr], i) => {
              const inv = payTarget.find((x) => x.id === Number(invoiceIdStr));
              return t.progPayItem(
                localizeDigits(i + 1, lang),
                localizeDigits(selected.length, lang),
                inv?.title || `#${localizeDigits(invoiceIdStr, lang)}`,
              );
            }),
          },
          payAll,
        );
      } else {
        await payAll({ advance: () => undefined });
      }

      if (success > 0) {
        const method = configuredMethods.find((m) => String(m.id) === payCommon.payment_method_setting_id);
        setReceiptData({
          receiptNo,
          paymentIds,
          paidAt: payCommon.paid_at || todayIso(),
          method: payCommon.method,
          methodLabel: method?.label || null,
          transactionRef: payCommon.transaction_ref.trim() || null,
          note: payCommon.note.trim() || null,
          student: receiptStudent,
          lines: receiptLines,
        });
      }

      if (failed === 0) {
        useToastStore
          .getState()
          .show(
            success > 1
              ? getText(feeInvoicesText).paidMany(localizeDigits(success, getLang()))
              : getText(feeInvoicesText).paidOne,
            "success",
          );
        setPayTarget(null);
        setCheckedInvoiceIds(new Set());
        setAmountOverrides({});
        setEditingAmountId(null);
      } else {
        useToastStore
          .getState()
          .show(
            getText(feeInvoicesText).partialFailure(localizeDigits(success, getLang()), localizeDigits(failed, getLang())),
            "error",
          );
      }
      loadInvoices();
    } finally {
      setPaying(false);
    }
  };

  const unpaidInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== "PAID" && inv.status !== "WAIVED"),
    [invoices],
  );

  // আগের সেশনের বকেয়া: the student's own session's invoices drive the ledger;
  // dues carried forward into it, and older open dues not carried yet, are
  // shown apart (PreviousSessionDuesCard) - so two years' months never mix in
  // one ledger. Settled invoices of older sessions stay out of the ledger
  // (their history is untouched, see the student account statement).
  const studentSessionId = studentDetail?.session_id ?? null;
  const { currentInvoices, carriedInvoices, uncarriedInvoices } = useMemo(() => {
    if (studentSessionId == null) {
      return { currentInvoices: invoices, carriedInvoices: [] as InvoiceRow[], uncarriedInvoices: [] as InvoiceRow[] };
    }
    const current: InvoiceRow[] = [];
    const carried: InvoiceRow[] = [];
    const uncarried: InvoiceRow[] = [];
    for (const inv of invoices) {
      const open = inv.status !== "PAID" && inv.status !== "WAIVED" && remainingDue(inv) > 0;
      if (inv.carriedToSessionId === studentSessionId) {
        if (open) carried.push(inv);
      } else if (inv.sessionId == null || inv.sessionId === studentSessionId) {
        current.push(inv);
      } else if (open) {
        uncarried.push(inv);
      }
    }
    return { currentInvoices: current, carriedInvoices: carried, uncarriedInvoices: uncarried };
  }, [invoices, studentSessionId]);

  const invoiceSummary = useMemo(() => {
    let currentDue = 0;
    let previousDue = 0;
    let totalCollected = 0;
    for (const inv of invoices) totalCollected += Number(inv.paidAmount);
    for (const inv of currentInvoices) {
      if (inv.status !== "PAID" && inv.status !== "WAIVED") currentDue += remainingDue(inv);
    }
    for (const inv of [...carriedInvoices, ...uncarriedInvoices]) previousDue += remainingDue(inv);
    return { currentDue, previousDue, totalDue: currentDue + previousDue, totalCollected };
  }, [invoices, currentInvoices, carriedInvoices, uncarriedInvoices]);

  const checkedInvoices = useMemo(
    () => unpaidInvoices.filter((inv) => checkedInvoiceIds.has(inv.id)),
    [unpaidInvoices, checkedInvoiceIds],
  );
  const checkedTotal = useMemo(
    () => checkedInvoices.reduce((sum, inv) => sum + effectiveAmount(inv), 0),
    [checkedInvoices, effectiveAmount],
  );

  // Monthly fees (e.g. "মাসিক বেতন") are shown as one horizontal row per fee
  // name, oldest month first — grouped by title since a student can be on
  // more than one monthly fee structure at once. One-time/yearly fees (no
  // month) keep the plain list layout below the grid.
  const monthlyGroups = useMemo(() => {
    const map = new Map<string, InvoiceRow[]>();
    for (const inv of currentInvoices) {
      if (!inv.month) continue;
      if (!map.has(inv.title)) map.set(inv.title, []);
      map.get(inv.title)!.push(inv);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.month! < b.month! ? -1 : a.month! > b.month! ? 1 : 0));
    }
    return Array.from(map.entries()).map(([title, items]) => ({ title, items }));
  }, [currentInvoices]);

  const otherInvoices = useMemo(() => currentInvoices.filter((inv) => !inv.month), [currentInvoices]);

  // Every month that appears anywhere across the fee rows, oldest-first —
  // the single shared column set for the consolidated ledger table below.
  const allMonths = useMemo(() => {
    const set = new Set<string>();
    monthlyGroups.forEach((g) => g.items.forEach((inv) => set.add(inv.month!)));
    return Array.from(set).sort();
  }, [monthlyGroups]);

  const ledgerYear = useMemo(() => {
    const first = allMonths[0];
    return first ? Number(first.split("-")[0]) : new Date().getFullYear();
  }, [allMonths]);

  // The ledger table's column set is always the full year — before a
  // student is picked (nothing to derive months from) it falls back to
  // Jan–Dec of the current year, so the sheet has its shape from first load.
  const displayMonths = useMemo(() => {
    if (allMonths.length > 0) return allMonths;
    const year = new Date().getFullYear();
    return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  }, [allMonths]);

  // রশিদ/ইনভয়েস প্রিন্টে শিক্ষার্থীর পরিচয়।
  const receiptStudent = useMemo<FeeReceiptStudent>(
    () => ({
      name: selectedStudent?.name_bn || "",
      regNo: selectedStudent?.registration_no ?? null,
      className: studentDetail?.current_class || selectedStudent?.current_class || null,
      roll: selectedStudent?.roll ?? null,
      father: studentDetail?.father_name || null,
      mobile: studentDetail?.guardian_phone || null,
    }),
    [selectedStudent, studentDetail],
  );

  const studentAddress = useMemo(() => {
    if (!studentDetail) return "";
    return [studentDetail.village, studentDetail.thana, studentDetail.district].filter(Boolean).join(", ");
  }, [studentDetail]);

  return (
    <div
      className={`min-h-screen bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6 ${checkedInvoices.length > 0 ? "pb-28 sm:pb-20" : ""}`}
    >
      <ProgressOverlay {...progressTask.overlayProps} />
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">{t.title}</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              {t.subtitle}
            </p>
          </div>
          {canCollect && (
            <button
              type="button"
              onClick={() => setBulkExamFeeOpen(true)}
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-normal text-white shadow-sm transition hover:bg-emerald-700 sm:h-11"
            >
              <Users size={16} />
              {t.bulkExamFee}
            </button>
          )}
        </div>

        {/* Student search — always visible; type to find, pick a suggestion
            and the card + ledger below auto-fill. An already-selected
            student shows as a chip here with a change control. */}
        <div ref={searchBoxRef} className="relative mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          {selectedStudent && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-md bg-blue-50 px-3 py-2 text-sm dark:bg-blue-950/40">
              <span className="text-blue-800 dark:text-blue-300">
                {t.selected}: <b className="font-bold">{selectedStudent.name_bn || t.studentFallback(String(selectedStudent.id))}</b>
              </span>
              <button
                type="button"
                onClick={clearStudent}
                className="flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
              >
                <X size={12} />
                {t.change}
              </button>
            </div>
          )}
          <SearchInput
            size="lg"
            value={studentQuery}
            onChange={(next) => {
              setStudentQuery(next);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
          >
            {showSuggestions && studentQuery.trim() && (
              <div className="absolute start-0 end-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
                {studentSuggestions.length === 0 ? (
                  <div className="px-3 py-3 text-center text-sm text-gray-400 dark:text-slate-500">{t.noStudentFound}</div>
                ) : (
                  studentSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectStudent(s)}
                      className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                    >
                      <span className="text-gray-800 dark:text-slate-200">
                        {s.name_bn || t.studentFallback(String(s.id))}
                        {s.current_class ? ` · ${t.classLabel}: ${s.current_class}` : ""}
                      </span>
                      <span className="text-xs text-gray-400 dark:text-slate-500">
                        {t.roll} {s.roll ?? "-"}
                        {s.registration_no ? ` · ${t.reg} ${s.registration_no}` : ""}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </SearchInput>
        </div>

        {/* Student info card — always visible, dashes until a student is
            picked, so this sheet has its shape from the very first load. */}
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          <div className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-slate-500">
            {t.studentInfo}
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 dark:border-slate-800 dark:bg-slate-800 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: t.idNo, value: selectedStudent ? selectedStudent.registration_no ?? selectedStudent.id : "—" },
              { label: c.name, value: selectedStudent ? selectedStudent.name_bn || t.studentFallback(String(selectedStudent.id)) : "—" },
              { label: t.guardianName, value: selectedStudent ? studentDetail?.father_name || "—" : "—" },
              { label: c.address, value: selectedStudent ? studentAddress || "—" : "—" },
              { label: c.mobile, value: selectedStudent ? studentDetail?.guardian_phone || "—" : "—" },
            ].map((field) => (
              <div key={field.label} className="min-w-0 bg-white px-3 py-2.5 dark:bg-slate-900">
                <div className="text-xs font-medium text-gray-400 dark:text-slate-500">{field.label}</div>
                <div className="truncate text-base font-bold text-gray-800 dark:text-slate-100" title={String(field.value)}>
                  {field.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <select
            value={invoiceStatusFilter}
            disabled={!selectedStudent}
            onChange={(event) => setInvoiceStatusFilter(event.target.value)}
            className="h-10 w-full rounded-md border border-gray-300 px-3 text-base outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[200px]"
          >
            <option value="">{t.allStatus}</option>
            {INVOICE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {st[status]}
              </option>
            ))}
          </select>
        </div>

        {/* Summary stats — always visible, ৳০ until a student is picked */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-slate-900 sm:p-4">
            <div className="text-xs text-gray-500 dark:text-slate-400 sm:text-sm">{pd.currentDue}</div>
            <div className="mt-0.5 text-xl font-extrabold text-rose-600 dark:text-rose-400 sm:text-2xl">
              ৳{money(invoiceSummary.currentDue)}
            </div>
          </div>
          <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-slate-900 sm:p-4">
            <div className="text-xs text-gray-500 dark:text-slate-400 sm:text-sm">{pd.previousDue}</div>
            <div className="mt-0.5 text-xl font-extrabold text-amber-600 dark:text-amber-400 sm:text-2xl">
              ৳{money(invoiceSummary.previousDue)}
            </div>
          </div>
          <div className="rounded-xl bg-white p-3 text-center shadow-sm ring-1 ring-rose-100 dark:bg-slate-900 dark:ring-rose-900/40 sm:p-4">
            <div className="text-xs font-medium text-gray-600 dark:text-slate-300 sm:text-sm">{pd.totalOutstanding}</div>
            <div className="mt-0.5 text-xl font-extrabold text-rose-700 dark:text-rose-300 sm:text-2xl">
              ৳{money(invoiceSummary.totalDue)}
            </div>
          </div>
          <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-slate-900 sm:p-4">
            <div className="text-xs text-gray-500 dark:text-slate-400 sm:text-sm">{t.collected}</div>
            <div className="mt-0.5 text-xl font-extrabold text-emerald-600 dark:text-emerald-400 sm:text-2xl">
              ৳{money(invoiceSummary.totalCollected)}
            </div>
          </div>
        </div>

        {/* Fee ledger — the table frame (months, header) is always here;
            only the body reacts to loading / no-student / no-fee states.
            Each row starts locked: its month checkboxes stay disabled until
            the row's own header checkbox is ticked, so a month is only ever
            collected on a deliberate two-step action. "পরিমাণ" reflects only
            what's currently ticked (1 month × rate, 2 months × rate, ...). */}
        <AdmissionFeeStatusCard studentId={selectedStudent?.id} canManage={canManageFees} />
        <PreviousSessionDuesCard
          studentId={selectedStudent?.id ?? null}
          carried={carriedInvoices}
          uncarried={uncarriedInvoices}
          checkedIds={checkedInvoiceIds}
          onToggle={toggleCheckedInvoice}
          canCollect={canCollect}
          canWaive={canWaive}
          canManage={canManageFees}
          onChanged={loadInvoices}
          monthLabel={monthLabel}
        />

        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          <h4 className="mb-2 text-center text-sm font-semibold text-gray-700 dark:text-slate-300">
            {t.ledgerTitle(localizeDigits(ledgerYear, lang))}
          </h4>
          <p className="mb-1.5 text-center text-[11px] text-gray-400 dark:text-slate-500 sm:hidden">
            {t.scrollHint}
          </p>
          <div className="overflow-x-auto rounded-lg border border-gray-300 dark:border-slate-700">
            <table className="w-full min-w-[620px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className="sticky start-0 z-10 border border-gray-300 bg-gray-50 px-3 py-2.5 text-start text-sm font-bold text-gray-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                    {t.items}
                  </th>
                  {displayMonths.map((m) => (
                    <th
                      key={m}
                      className="border border-gray-300 bg-gray-50 px-1 py-2.5 text-center text-xs font-semibold text-gray-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:px-1.5"
                    >
                      <span className="sm:hidden">{monthShortLabel(m)}</span>
                      <span className="hidden sm:inline">{monthLabel(m).split(" ")[0]}</span>
                    </th>
                  ))}
                  <th className="border border-gray-300 bg-gray-50 px-3 py-2.5 text-center text-sm font-bold text-gray-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                    {t.amount}
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoicesLoading ? (
                  <tr>
                    <td
                      colSpan={displayMonths.length + 2}
                      className="border border-gray-300 px-2.5 py-8 text-center text-gray-400 dark:border-slate-700 dark:text-slate-500"
                    >
                      {c.loading}
                    </td>
                  </tr>
                ) : !selectedStudent ? (
                  <tr>
                    <td
                      colSpan={displayMonths.length + 2}
                      className="border border-gray-300 px-2.5 py-8 text-center text-gray-400 dark:border-slate-700 dark:text-slate-500"
                    >
                      {t.pickStudentHint}
                    </td>
                  </tr>
                ) : monthlyGroups.length === 0 && otherInvoices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={displayMonths.length + 2}
                      className="border border-gray-300 px-2.5 py-8 text-center text-gray-400 dark:border-slate-700 dark:text-slate-500"
                    >
                      {t.noFees}
                    </td>
                  </tr>
                ) : (
                  <>
                  {monthlyGroups.map((group) => {
                    const byMonth = new Map(group.items.map((inv) => [inv.month, inv]));
                    const rate = group.items[0]?.amount;
                    const rowUnpaidIds = group.items
                      .filter((inv) => inv.status !== "PAID" && inv.status !== "WAIVED")
                      .map((inv) => inv.id);
                    const unlocked = unlockedRows.has(group.title);
                    const rowCheckedItems = group.items.filter((inv) => checkedInvoiceIds.has(inv.id));
                    const rowActiveAmount = rowCheckedItems.reduce((sum, inv) => sum + effectiveAmount(inv), 0);
                    return (
                      <tr key={group.title} className="odd:bg-white even:bg-gray-50/60 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                        <td className="sticky start-0 z-10 border border-gray-300 bg-inherit px-3 py-2 dark:border-slate-700">
                          <label className="flex items-start gap-2">
                            {rowUnpaidIds.length > 0 ? (
                              <input
                                type="checkbox"
                                checked={unlocked}
                                title={t.unlockHint}
                                onChange={() => {
                                  setUnlockedRows((prev) => {
                                    const next = new Set(prev);
                                    if (unlocked) next.delete(group.title);
                                    else next.add(group.title);
                                    return next;
                                  });
                                  if (unlocked) {
                                    setCheckedInvoiceIds((prev) => {
                                      const next = new Set(prev);
                                      rowUnpaidIds.forEach((id) => next.delete(id));
                                      return next;
                                    });
                                    setAmountOverrides((prev) => {
                                      const next = { ...prev };
                                      rowUnpaidIds.forEach((id) => delete next[id]);
                                      return next;
                                    });
                                    setEditingAmountId((prev) => (prev !== null && rowUnpaidIds.includes(prev) ? null : prev));
                                  }
                                }}
                                className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 dark:border-slate-600"
                              />
                            ) : (
                              <CircleCheck size={15} className="mt-0.5 shrink-0 text-green-600 dark:text-green-400" />
                            )}
                            <span className="flex flex-col leading-tight">
                              <span className="text-sm font-semibold text-gray-800 dark:text-slate-100">{group.title}</span>
                              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                ৳{money(Number(rate || 0))}
                              </span>
                            </span>
                          </label>
                        </td>
                        {displayMonths.map((m) => {
                          const invoice = byMonth.get(m);
                          if (!invoice) {
                            return (
                              <td
                                key={m}
                                className="border border-gray-300 px-1.5 py-2 text-center text-gray-300 dark:border-slate-700 dark:text-slate-700"
                              >
                                —
                              </td>
                            );
                          }
                          const canAct = invoice.status !== "PAID" && invoice.status !== "WAIVED";
                          const checked = checkedInvoiceIds.has(invoice.id);
                          return (
                            <td
                              key={m}
                              className={`border border-gray-300 px-1.5 py-2 text-center dark:border-slate-700 ${
                                checked ? "bg-blue-50 dark:bg-blue-950/40" : ""
                              }`}
                            >
                              {invoice.status === "PAID" ? (
                                <button
                                  type="button"
                                  title={c.print}
                                  onClick={() => setPrintTarget(invoice)}
                                  className="inline-flex"
                                >
                                  <CircleCheck size={17} className="text-green-600 dark:text-green-400" />
                                </button>
                              ) : invoice.status === "WAIVED" ? (
                                <span className="text-xs font-bold text-purple-600 dark:text-purple-400">{t.waivedShort}</span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canAct || !unlocked}
                                  onChange={() => toggleCheckedInvoice(invoice.id)}
                                  className="h-4 w-4 rounded border-gray-300 disabled:opacity-30 dark:border-slate-600"
                                />
                              )}
                            </td>
                          );
                        })}
                        <td className="border border-gray-300 px-2 py-2 text-center text-sm font-bold dark:border-slate-700">
                          {rowCheckedItems.length === 1 && editingAmountId === rowCheckedItems[0].id ? (
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                autoFocus
                                value={amountDraft}
                                max={remainingDue(rowCheckedItems[0])}
                                min={0}
                                onChange={(e) => setAmountDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") confirmEditAmount(rowCheckedItems[0]);
                                  if (e.key === "Escape") cancelEditAmount();
                                }}
                                className="h-7 w-16 rounded border border-blue-400 px-1 text-center text-sm font-bold text-gray-800 outline-none dark:border-blue-500 dark:bg-slate-800 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                title={c.save}
                                onClick={() => confirmEditAmount(rowCheckedItems[0])}
                                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                title={c.cancel}
                                onClick={cancelEditAmount}
                                className="rounded p-0.5 text-gray-400 hover:bg-gray-100 dark:text-slate-500 dark:hover:bg-slate-800"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ) : rowCheckedItems.length === 1 ? (
                            <button
                              type="button"
                              onClick={() => startEditAmount(rowCheckedItems[0])}
                              title={t.partialAmountHint}
                              className="inline-flex items-center gap-1"
                            >
                              <span className={rowActiveAmount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-gray-300 dark:text-slate-600"}>
                                ৳{money(rowActiveAmount)}
                              </span>
                              <Pencil size={11} className="text-gray-400 dark:text-slate-500" />
                            </button>
                          ) : (
                            <span className={rowActiveAmount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-gray-300 dark:text-slate-600"}>
                              ৳{money(rowActiveAmount)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {/* One-time / yearly fees (ভর্তি ফি, পরীক্ষার ফি, ...) — no
                      month breakdown, so every month cell is a dash and the
                      row's own checkbox selects the whole invoice. Kept in
                      this same table so "সর্বমোট" below covers every fee,
                      not just the monthly ones. */}
                  {otherInvoices.map((invoice) => {
                    const canAct = invoice.status !== "PAID" && invoice.status !== "WAIVED";
                    const checked = checkedInvoiceIds.has(invoice.id);
                    const remaining = remainingDue(invoice);
                    return (
                      <tr
                        key={`other-${invoice.id}`}
                        className="odd:bg-white even:bg-gray-50/60 dark:odd:bg-slate-900 dark:even:bg-slate-800/40"
                      >
                        <td className="sticky start-0 z-10 border border-gray-300 bg-inherit px-3 py-2 dark:border-slate-700">
                          <label className="flex items-start gap-2">
                            {invoice.status === "PAID" ? (
                              <button
                                type="button"
                                title={c.print}
                                onClick={() => setPrintTarget(invoice)}
                                className="mt-0.5 inline-flex shrink-0"
                              >
                                <CircleCheck size={15} className="text-green-600 dark:text-green-400" />
                              </button>
                            ) : invoice.status === "WAIVED" ? (
                              <span className="mt-0.5 shrink-0 text-xs font-bold text-purple-600 dark:text-purple-400">{t.waivedShort}</span>
                            ) : (
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!canAct}
                                onChange={() => toggleCheckedInvoice(invoice.id)}
                                className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 disabled:opacity-40 dark:border-slate-600"
                              />
                            )}
                            <span className="flex flex-col leading-tight">
                              <span className="text-sm font-semibold text-gray-800 dark:text-slate-100">{invoice.title}</span>
                              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                ৳{money(Number(invoice.amount || 0))}
                              </span>
                            </span>
                          </label>
                        </td>
                        {displayMonths.map((m) => (
                          <td
                            key={m}
                            className="border border-gray-300 px-1.5 py-2 text-center text-gray-300 dark:border-slate-700 dark:text-slate-700"
                          >
                            —
                          </td>
                        ))}
                        <td className="border border-gray-300 px-2 py-2 text-center text-sm font-bold dark:border-slate-700">
                          {checked && editingAmountId === invoice.id ? (
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                autoFocus
                                value={amountDraft}
                                max={remaining}
                                min={0}
                                onChange={(e) => setAmountDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") confirmEditAmount(invoice);
                                  if (e.key === "Escape") cancelEditAmount();
                                }}
                                className="h-7 w-16 rounded border border-blue-400 px-1 text-center text-sm font-bold text-gray-800 outline-none dark:border-blue-500 dark:bg-slate-800 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                title={c.save}
                                onClick={() => confirmEditAmount(invoice)}
                                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                title={c.cancel}
                                onClick={cancelEditAmount}
                                className="rounded p-0.5 text-gray-400 hover:bg-gray-100 dark:text-slate-500 dark:hover:bg-slate-800"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ) : checked ? (
                            <button
                              type="button"
                              onClick={() => startEditAmount(invoice)}
                              title={t.partialAmountHint}
                              className="inline-flex items-center gap-1"
                            >
                              <span className="text-emerald-600 dark:text-emerald-400">৳{money(effectiveAmount(invoice))}</span>
                              <Pencil size={11} className="text-gray-400 dark:text-slate-500" />
                            </button>
                          ) : (
                            <span className="text-gray-300 dark:text-slate-600">৳{money(0)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  </>
                )}
              </tbody>
              {(monthlyGroups.length > 0 || otherInvoices.length > 0) && (
                <tfoot>
                  <tr className="bg-blue-50 dark:bg-blue-950/30">
                    <td
                      colSpan={displayMonths.length + 1}
                      className="border border-gray-300 px-3 py-2.5 text-end text-sm font-bold text-gray-800 dark:border-slate-700 dark:text-slate-100"
                    >
                      {t.grandTotal}
                    </td>
                    <td className="border border-gray-300 px-3 py-2.5 text-center text-base font-extrabold text-blue-700 dark:border-slate-700 dark:text-blue-400">
                      ৳{money(checkedTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>

      {/* Sticky collect bar — appears once at least one fee is checked, stays
          on screen while scrolling the list so the office can tick several
          months and collect them together without hunting for the button. */}
      {checkedInvoices.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 px-3 py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:px-4">
          <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-gray-600 dark:text-slate-400">
              {t.selectedCount(localizeDigits(checkedInvoices.length, lang))} ·{" "}
              <span className="font-semibold text-gray-800 dark:text-slate-100">৳{money(checkedTotal)}</span>
            </span>
            <button
              type="button"
              onClick={() => openPayModal(checkedInvoices, selectedStudent?.name_bn || "")}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition hover:bg-blue-700 sm:w-auto"
            >
              <Wallet size={14} />
              {t.collectSelected}
            </button>
          </div>
        </div>
      )}

      {/* Pay invoice(s) modal — handles both a single "পেমেন্ট নিন" click and
          "সব বকেয়া ফি নিন" (every unpaid fee for one student at once) */}
      <Modal
        open={!!payTarget}
        title={t.payTitle(payStudentLabel)}
        onClose={() => setPayTarget(null)}
        maxWidthClassName="max-w-lg"
      >
        <div className="flex flex-col gap-4">
          {payTarget && payTarget.length > 1 && (
            <div className="flex flex-col gap-2.5 rounded-lg bg-gray-50 p-2.5 dark:bg-slate-800">
              {payTarget.map((invoice) => {
                const remaining = remainingDue(invoice);
                const line = payLines[invoice.id];
                if (!line) return null;
                const isPartial = line.selected && Number(line.amount) > 0 && Number(line.amount) < remaining;
                return (
                  <div
                    key={invoice.id}
                    className="flex flex-col gap-1.5 border-b border-gray-200 pb-2.5 text-sm last:border-0 last:pb-0 dark:border-slate-700 sm:flex-row sm:items-center sm:gap-2 sm:border-0 sm:pb-0"
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={line.selected}
                        onChange={() => togglePayLine(invoice.id)}
                        className="h-4 w-4 shrink-0 rounded border-gray-300 dark:border-slate-600"
                      />
                      <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-slate-300">
                        {invoice.title} <span className="text-gray-400 dark:text-slate-500">{t.remainingParen(money(remaining))}</span>
                      </span>
                    </label>
                    <div className="flex shrink-0 items-center gap-1.5 ps-6 sm:ps-0">
                      <input
                        type="number"
                        value={line.amount}
                        disabled={!line.selected}
                        max={remaining}
                        min={0}
                        onChange={(e) => setPayLineAmount(invoice.id, e.target.value)}
                        className="h-9 w-full flex-1 rounded-md border border-gray-300 px-2 text-sm outline-none disabled:bg-gray-100 disabled:text-gray-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800/60 sm:w-24 sm:flex-none"
                      />
                      {isPartial && (
                        <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                          {t.partial}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="mt-1 flex items-center justify-between border-t border-gray-200 pt-1.5 text-sm font-semibold text-gray-800 dark:border-slate-700 dark:text-slate-100">
                <span>{t.totalToCollect}</span>
                <span>৳{money(selectedPayTotal)}</span>
              </div>
            </div>
          )}

          {payTarget && payTarget.length === 1 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.amountTaka}</label>
              <input
                type="number"
                value={payLines[payTarget[0].id]?.amount ?? ""}
                max={remainingDue(payTarget[0])}
                min={0}
                onChange={(e) => setPayLineAmount(payTarget[0].id, e.target.value)}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-base outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                {t.remainingHint(money(remainingDue(payTarget[0])))}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.method}</label>
              <select
                value={payCommon.method}
                onChange={(e) => setPayCommon((p) => ({ ...p, method: e.target.value as PaymentMethod }))}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-base outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{c.date}</label>
              <input
                type="date"
                value={payCommon.paid_at}
                max={todayIso()}
                onChange={(e) => setPayCommon((p) => ({ ...p, paid_at: e.target.value }))}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-base outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {configuredMethods.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
                {t.channel}
              </label>
              <select
                value={payCommon.payment_method_setting_id}
                onChange={(e) =>
                  setPayCommon((p) => ({ ...p, payment_method_setting_id: e.target.value }))
                }
                className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">{t.selectOptional}</option>
                {configuredMethods.map((method) => (
                  <option key={method.id} value={method.id}>
                    {method.label}
                    {method.accountNumber ? ` — ${method.accountNumber}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
              {t.transactionRef}
            </label>
            <input
              type="text"
              value={payCommon.transaction_ref}
              onChange={(e) => setPayCommon((p) => ({ ...p, transaction_ref: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.noteOptional}</label>
            <textarea
              value={payCommon.note}
              onChange={(e) => setPayCommon((p) => ({ ...p, note: e.target.value }))}
              rows={2}
              className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              placeholder={t.notePlaceholder}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setPayTarget(null)}
            className="h-10 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={paying || selectedPayTotal <= 0}
            onClick={handlePay}
            className="h-10 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {paying ? c.saving : t.confirmPay(money(selectedPayTotal))}
          </button>
        </div>
      </Modal>

      <ExamFeeBulkCollectModal
        open={bulkExamFeeOpen}
        onClose={() => setBulkExamFeeOpen(false)}
        onCompleted={() => {
          if (selectedStudent) loadInvoices();
        }}
        configuredMethods={configuredMethods}
      />

      <InvoicePrintModal
        invoice={printTarget}
        student={receiptStudent}
        onClose={() => setPrintTarget(null)}
      />
      <FeeReceiptModal data={receiptData} justPaid onClose={() => setReceiptData(null)} />
    </div>
  );
};

export default FeeInvoicesPage;
