import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { commonText, formatDate as formatLangDate, localizeDigits, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { trashText } from "./trash.text";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { CardInfoList, CardInfoRow } from "../../components/common/CardInfoList";
import { PhoneWithActions } from "../../components/common/PhoneActions";

type TrashText = typeof trashText.bn;

type TabKey = "students" | "teachers" | "staff" | "exams" | "divisions" | "classes" | "books" | "results" | "donor-members";

interface TrashStudentRow {
  id: number | string;
  name_bn?: string | null;
  roll?: number | string | null;
  registration_no?: number | string | null;
  current_class?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashTeacherRow {
  id: number | string;
  name_bn?: string | null;
  registration_no?: number | string | null;
  phone?: string | null;
  academic_division_name?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashExamRow {
  id: number | string;
  name?: string | null;
  year?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashDivisionRow {
  id: number | string;
  name_bn?: string | null;
  name?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashClassRow {
  id: number | string;
  class_name_bn?: string | null;
  class_name?: string | null;
  division_name_bn?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashBookRow {
  id: number | string;
  book_name_bn?: string | null;
  book_name?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashResultRow {
  id: number | string;
  exam_name?: string | null;
  exam_year?: string | null;
  class_name_bn?: string | null;
  class_name?: string | null;
  status?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

interface TrashDonorMemberRow {
  id: number | string;
  memberNo?: number | null;
  name?: string | null;
  phone?: string | null;
  area?: string | null;
  deleted_at?: string | null;
  days_remaining: number;
}

type TrashRow =
  | TrashStudentRow
  | TrashTeacherRow
  | TrashExamRow
  | TrashDivisionRow
  | TrashClassRow
  | TrashBookRow
  | TrashResultRow
  | TrashDonorMemberRow;

const BASE_TABS: TabKey[] = ["students", "teachers", "staff", "exams", "divisions", "classes", "books", "results"];
// দাতা সদস্য tab only for users who may manage donor members (its trash API
// is gated by donor_member.manage).
const DONOR_TAB: TabKey = "donor-members";

// "all" is a virtual view: every tab's rows in one list, newest deletion first.
type ViewKey = "all" | TabKey;

interface TrashItem {
  tab: TabKey;
  row: TrashRow;
}

// Ids are only unique within one tab, so selection/busy state keys on both.
const itemKey = (tab: TabKey, id: string | number) => `${tab}:${id}`;

// Different tabs key their display name under different fields (results
// don't have a single "name" at all — they're identified by exam + class).
const getRowName = (tab: TabKey, row: TrashRow): string => {
  switch (tab) {
    case "exams":
      return (row as TrashExamRow).name || "";
    case "divisions":
      return (row as TrashDivisionRow).name_bn || "";
    case "classes":
      return (row as TrashClassRow).class_name_bn || "";
    case "books":
      return (row as TrashBookRow).book_name_bn || "";
    case "results": {
      const r = row as TrashResultRow;
      return [r.exam_name, r.class_name_bn].filter(Boolean).join(" - ");
    }
    case "donor-members":
      return (row as TrashDonorMemberRow).name || "";
    default:
      return (row as TrashStudentRow | TrashTeacherRow).name_bn || "";
  }
};

const extractArray = (res: any): any[] => {
  const data = res?.data?.data ?? res?.data ?? [];
  return Array.isArray(data) ? data : [];
};

const formatDate = (value: string | null | undefined, lang: Lang) => {
  if (!value) return "-";
  return formatLangDate(value, lang, { day: "numeric", month: "long", year: "numeric" }) || "-";
};

const daysBadge = (days: number, t: TrashText, lang: Lang) => {
  const label = days <= 0 ? t.deletesToday : t.daysLeft(localizeDigits(days, lang));
  const classes =
    days <= 1
      ? "bg-red-100 text-red-700 border-red-300"
      : days <= 3
        ? "bg-amber-100 text-amber-700 border-amber-300"
        : "bg-gray-100 text-gray-600 border-gray-300";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${classes}`}>
      ⏳ {label}
    </span>
  );
};

export default function TrashPage() {
  const t = useText(trashText);
  const c = useText(commonText);
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);
  const progressTask = useProgressTask();
  const authUser = useAuthStore((s) => s.user);
  const authPermissions = useAuthStore((s) => s.permissions);
  const canDonor = hasPermission(authUser, authPermissions, "donor_member.manage");
  const TABS: TabKey[] = canDonor ? [...BASE_TABS, DONOR_TAB] : BASE_TABS;
  const VIEWS: ViewKey[] = ["all", ...TABS];
  const [activeTab, setActiveTab] = useState<ViewKey>("all");
  const [rowsByTab, setRowsByTab] = useState<Record<TabKey, TrashRow[]>>({
    students: [],
    teachers: [],
    staff: [],
    exams: [],
    divisions: [],
    classes: [],
    books: [],
    results: [],
    "donor-members": [],
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Load every tab up front (not just the active one) so the tab counts and
  // the combined "all" view are available immediately.
  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [students, teachers, staff, exams, divisions, classes, books, results, donorMembers] = await Promise.all([
        api.get("/trash/students"),
        api.get("/trash/teachers"),
        api.get("/trash/staff"),
        api.get("/trash/exams"),
        api.get("/trash/divisions"),
        api.get("/trash/classes"),
        api.get("/trash/books"),
        api.get("/trash/results"),
        // Optional module: a failure here (module off / no permission) must
        // never break the rest of the trash.
        canDonor ? api.get("/trash/donor-members", { silent: true }).catch(() => null) : Promise.resolve(null),
      ]);
      setRowsByTab({
        students: extractArray(students),
        teachers: extractArray(teachers),
        staff: extractArray(staff),
        exams: extractArray(exams),
        divisions: extractArray(divisions),
        classes: extractArray(classes),
        books: extractArray(books),
        results: extractArray(results),
        "donor-members": extractArray(donorMembers),
      });
    } catch (err) {
      logger.error("LOAD TRASH ERROR:", err);
      useToastStore.getState().show(t.loadFailed, "error");
    } finally {
      setLoading(false);
    }
  }, [canDonor]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const removeItems = (targets: TrashItem[]) => {
    const keys = new Set(targets.map((it) => itemKey(it.tab, it.row.id)));
    const tabs = new Set(targets.map((it) => it.tab));
    setRowsByTab((prev) => {
      const next = { ...prev };
      tabs.forEach((tab) => {
        next[tab] = prev[tab].filter((row) => !keys.has(itemKey(tab, row.id)));
      });
      return next;
    });
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => next.delete(k));
      return next;
    });
  };

  const removeRow = (tab: TabKey, row: TrashRow) => removeItems([{ tab, row }]);

  const toggleSelect = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = (keys: string[]) => {
    setSelected((prev) => {
      const allSelected = keys.length > 0 && keys.every((k) => prev.has(k));
      const next = new Set(prev);
      keys.forEach((k) => (allSelected ? next.delete(k) : next.add(k)));
      return next;
    });
  };

  type RestoreImpactRow = {
    result_master_id: number;
    exam_name: string;
    exam_year: string | null;
  };

  // A restored student is missing from already-processed results of their
  // class; the server re-opens those results. Ask what would be affected
  // first so the confirm dialog can warn (best effort - a failed lookup
  // just falls back to the plain confirm message).
  const fetchStudentRestoreImpact = async (id: number | string): Promise<RestoreImpactRow[]> => {
    try {
      const res = await api.get(`/trash/students/${id}/restore-impact`);
      return Array.isArray(res.data?.data) ? res.data.data : [];
    } catch {
      return [];
    }
  };

  const examLabel = (r: RestoreImpactRow) => (r.exam_year ? `${r.exam_name} (${r.exam_year})` : r.exam_name);

  const handleRestore = async (tab: TabKey, row: TrashRow) => {
    const name = getRowName(tab, row);
    let message = t.restoreMessage(name || "");
    if (tab === "students") {
      const impact = await fetchStudentRestoreImpact(row.id);
      const reopen = impact.map(examLabel);
      if (reopen.length) message += t.restoreImpactReopen(reopen.join(", "));
    }
    useConfirmStore.getState().show({
      title: t.restoreTitle,
      message,
      confirmText: t.restore,
      onConfirm: async () => {
        try {
          setBusyId(itemKey(tab, row.id));
          const res = await progressTask.run(
            {
              title: t.progRestoreTitle,
              steps: tab === "students" ? [t.progRestoreOneStep1, t.progRestoreOneStep2] : [t.progRestoreOneStep1],
              estimate: tab === "students",
            },
            async ({ advance }) => {
              const r = await api.post(`/trash/${tab}/${row.id}/restore`);
              advance();
              return r;
            },
          );
          const reopened = res.data?.data?.reopened;
          useToastStore
            .getState()
            .show(
              Array.isArray(reopened) && reopened.length
                ? t.restoredReopened(n(reopened.length))
                : t.restored,
              "success",
            );
          removeRow(tab, row);
        } catch (err: any) {
          useToastStore
            .getState()
            .show(err?.response?.data?.message || t.restoreFailed, "error");
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handlePermanentDelete = (tab: TabKey, row: TrashRow) => {
    const name = getRowName(tab, row);
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: tab === DONOR_TAB ? t.deleteDonorMessage(name || "") : t.deleteMessage(name || ""),
      confirmText: t.deleteForever,
      danger: true,
      onConfirm: async () => {
        try {
          setBusyId(itemKey(tab, row.id));
          await api.delete(`/trash/${tab}/${row.id}`);
          useToastStore.getState().show(t.deletedForever, "success");
          removeRow(tab, row);
        } catch (err: any) {
          useToastStore
            .getState()
            .show(err?.response?.data?.message || t.deleteFailed, "error");
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleBulkRestore = async (targetRows: TrashItem[]) => {
    if (targetRows.length === 0) return;
    let message = t.bulkRestoreMessage(n(targetRows.length));
    const studentRows = targetRows.filter((it) => it.tab === "students");
    if (studentRows.length) {
      // Same class => same results; list each affected result only once.
      const impacts = (await Promise.all(studentRows.map((it) => fetchStudentRestoreImpact(it.row.id)))).flat();
      const seen = new Set<number>();
      const unique = impacts.filter((r) => (seen.has(r.result_master_id) ? false : (seen.add(r.result_master_id), true)));
      const reopen = unique.map(examLabel);
      if (reopen.length) message += t.restoreImpactReopen(reopen.join(", "));
    }
    useConfirmStore.getState().show({
      title: t.restoreTitle,
      message,
      confirmText: t.restore,
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const succeeded = await progressTask.run(
            {
              title: t.progBulkRestoreTitle,
              steps: targetRows.map(({ tab, row }, i) =>
                t.progItemRestore(getRowName(tab, row) || String(row.id), n(i + 1), n(targetRows.length)),
              ),
            },
            async ({ advance }) => {
              const ok: TrashItem[] = [];
              for (const item of targetRows) {
                try {
                  await api.post(`/trash/${item.tab}/${item.row.id}/restore`);
                  ok.push(item);
                } catch {
                  // counted as failed below
                }
                advance();
              }
              return ok;
            },
          );
          const failedCount = targetRows.length - succeeded.length;
          if (succeeded.length > 0) removeItems(succeeded);
          if (failedCount === 0) {
            useToastStore.getState().show(t.restored, "success");
          } else if (succeeded.length === 0) {
            useToastStore.getState().show(t.restoreFailed, "error");
          } else {
            useToastStore
              .getState()
              .show(t.bulkRestorePartial(n(succeeded.length), n(failedCount)), "error");
          }
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  const handleBulkDelete = (targetRows: TrashItem[]) => {
    if (targetRows.length === 0) return;
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.bulkDeleteMessage(n(targetRows.length)),
      confirmText: t.deleteForever,
      danger: true,
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const succeeded = await progressTask.run(
            {
              title: t.progBulkDeleteTitle,
              steps: targetRows.map(({ tab, row }, i) =>
                t.progItemDelete(getRowName(tab, row) || String(row.id), n(i + 1), n(targetRows.length)),
              ),
            },
            async ({ advance }) => {
              const ok: TrashItem[] = [];
              for (const item of targetRows) {
                try {
                  await api.delete(`/trash/${item.tab}/${item.row.id}`);
                  ok.push(item);
                } catch {
                  // counted as failed below
                }
                advance();
              }
              return ok;
            },
          );
          const failedCount = targetRows.length - succeeded.length;
          if (succeeded.length > 0) removeItems(succeeded);
          if (failedCount === 0) {
            useToastStore.getState().show(t.deletedForever, "success");
          } else if (succeeded.length === 0) {
            useToastStore.getState().show(t.deleteFailed, "error");
          } else {
            useToastStore
              .getState()
              .show(t.bulkDeletePartial(n(succeeded.length), n(failedCount)), "error");
          }
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  const isAll = activeTab === "all";
  const items: TrashItem[] =
    activeTab === "all"
      ? TABS.flatMap((tab) => rowsByTab[tab].map((row) => ({ tab, row }))).sort(
          (a, b) => new Date(b.row.deleted_at || 0).getTime() - new Date(a.row.deleted_at || 0).getTime(),
        )
      : rowsByTab[activeTab].map((row) => ({ tab: activeTab, row }));
  const itemKeys = items.map((it) => itemKey(it.tab, it.row.id));
  const selectedItems = items.filter((it) => selected.has(itemKey(it.tab, it.row.id)));
  const allVisibleSelected = itemKeys.length > 0 && itemKeys.every((k) => selected.has(k));
  const totalCount = TABS.reduce((sum, tab) => sum + rowsByTab[tab].length, 0);

  // A row's extra fields: one line each on the mobile cards, joined in the "all" table.
  const detailFields = (tab: TabKey, row: TrashRow): { label: string; value: string; phone?: boolean }[] => {
    const text = (value: string | number | null | undefined) => (value == null || value === "" ? t.none : String(value));
    const phoneField = (value?: string | null) => ({ label: t.phone, value: text(value), phone: Boolean(value) });
    switch (tab) {
      case "students": {
        const r = row as TrashStudentRow;
        return [{ label: t.roll, value: text(r.roll) }, { label: t.class, value: text(r.current_class) }];
      }
      case "teachers":
      case "staff": {
        const r = row as TrashTeacherRow;
        return [{ label: t.regNo, value: text(r.registration_no) }, phoneField(r.phone)];
      }
      case "exams":
        return [{ label: t.year, value: text((row as TrashExamRow).year) }];
      case "classes":
        return [{ label: t.division, value: text((row as TrashClassRow).division_name_bn) }];
      case "results": {
        const r = row as TrashResultRow;
        return [{ label: t.year, value: text(r.exam_year) }, { label: t.state, value: text(r.status) }];
      }
      case "donor-members": {
        const r = row as TrashDonorMemberRow;
        return [{ label: t.memberNo, value: r.memberNo != null ? localizeDigits(r.memberNo, lang) : t.none }, phoneField(r.phone)];
      }
      default:
        return [];
    }
  };
  const detailText = (tab: TabKey, row: TrashRow) =>
    detailFields(tab, row).map((field) => `${field.label}: ${field.value}`).join(" | ");

  const typeBadge = (tab: TabKey) => (
    <span className="inline-block whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
      {t.tabs[tab]}
    </span>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <ProgressOverlay {...progressTask.overlayProps} />
      <div className="mx-auto max-w-6xl">
        <div className="mb-4">
          <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">🗑️ {t.title}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
            {t.subtitle}
          </p>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {VIEWS.map((tab) => {
            const count = tab === "all" ? totalCount : rowsByTab[tab].length;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`inline-flex items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                  activeTab === tab
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm dark:border-blue-500 dark:bg-blue-500"
                    : "border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:text-blue-400"
                }`}
              >
                {tab === "all" ? t.allTab : t.tabs[tab]}
                <span
                  className={`ms-1.5 rounded-full px-1.5 py-0.5 text-[11px] ${
                    activeTab === tab
                      ? "bg-white/25 text-white"
                      : count > 0
                        ? "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400"
                        : "bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {n(count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          {loading ? (
            <SkeletonTable rows={5} columns={4} />
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">{t.empty}</div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="flex flex-col gap-3 sm:hidden">
                <label className="flex items-center gap-2 px-1 text-sm text-gray-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => toggleSelectAll(itemKeys)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  {t.selectAll}
                </label>
                {items.map(({ tab, row }) => {
                  const key = itemKey(tab, row.id);
                  return (
                    <div key={key} className="flex flex-col rounded-xl border border-gray-200 p-3 shadow-sm dark:border-slate-700">
                      <div className="mb-1 border-b border-gray-100 pb-3 dark:border-slate-800">
                        <p className="break-words text-base font-semibold text-gray-800 dark:text-slate-100">{getRowName(tab, row) || t.none}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {isAll && typeBadge(tab)}
                          {daysBadge(row.days_remaining, t, lang)}
                        </div>
                      </div>

                      <CardInfoList>
                        {detailFields(tab, row).map((field) => (
                          <CardInfoRow key={field.label} label={field.label}>
                            {field.phone ? <span className="-mr-1.5 flex justify-end"><PhoneWithActions phone={field.value} alignEnd /></span> : field.value}
                          </CardInfoRow>
                        ))}
                        <CardInfoRow label={t.deletedAt}>{formatDate(row.deleted_at, lang)}</CardInfoRow>
                      </CardInfoList>

                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                        <label className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-gray-200 dark:border-slate-700">
                          <input
                            type="checkbox"
                            checked={selected.has(key)}
                            onChange={() => toggleSelect(key)}
                            aria-label={`${getRowName(tab, row) || t.none} নির্বাচন`}
                            className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === key || bulkBusy}
                          onClick={() => handleRestore(tab, row)}
                          className="h-9 flex-1 whitespace-nowrap rounded-md px-1 bg-green-600 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                        >
                          {t.restore}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === key || bulkBusy}
                          onClick={() => handlePermanentDelete(tab, row)}
                          className="h-9 flex-1 whitespace-nowrap rounded-md px-1 bg-red-600 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
                        >
                          {c.delete}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="min-w-full text-start text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-xs uppercase text-gray-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-3 py-2 w-8">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={() => toggleSelectAll(itemKeys)}
                          className="h-4 w-4 rounded border-gray-300"
                        />
                      </th>
                      <th className="px-3 py-2">{c.name}</th>
                      {isAll && (
                        <>
                          <th className="px-3 py-2">{t.type}</th>
                          <th className="px-3 py-2">{t.details}</th>
                        </>
                      )}
                      {activeTab === "students" && (
                        <>
                          <th className="px-3 py-2">{t.roll}</th>
                          <th className="px-3 py-2">{t.class}</th>
                        </>
                      )}
                      {(activeTab === "teachers" || activeTab === "staff") && (
                        <>
                          <th className="px-3 py-2">{t.regNo}</th>
                          <th className="px-3 py-2">{t.phone}</th>
                        </>
                      )}
                      {activeTab === "exams" && <th className="px-3 py-2">{t.year}</th>}
                      {activeTab === "classes" && <th className="px-3 py-2">{t.division}</th>}
                      {activeTab === "results" && (
                        <>
                          <th className="px-3 py-2">{t.year}</th>
                          <th className="px-3 py-2">{t.state}</th>
                        </>
                      )}
                      {activeTab === DONOR_TAB && (
                        <>
                          <th className="px-3 py-2">{t.memberNo}</th>
                          <th className="px-3 py-2">{t.phone}</th>
                          <th className="px-3 py-2">{t.area}</th>
                        </>
                      )}
                      <th className="px-3 py-2">{t.deletedAt}</th>
                      <th className="px-3 py-2">{t.validity}</th>
                      <th className="px-3 py-2 text-end">{c.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(({ tab, row }) => {
                      const key = itemKey(tab, row.id);
                      return (
                        <tr key={key} className="border-b border-gray-100 dark:border-slate-800">
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={selected.has(key)}
                              onChange={() => toggleSelect(key)}
                              className="h-4 w-4 rounded border-gray-300"
                            />
                          </td>
                          <td className="px-3 py-2 font-medium text-gray-800 dark:text-slate-100">
                            {getRowName(tab, row)}
                          </td>
                          {isAll && (
                            <>
                              <td className="px-3 py-2">{typeBadge(tab)}</td>
                              <td className="px-3 py-2 text-xs text-gray-500 dark:text-slate-400">
                                {detailText(tab, row) || t.none}
                              </td>
                            </>
                          )}
                          {activeTab === "students" && (
                            <>
                              <td className="px-3 py-2">{(row as TrashStudentRow).roll ?? t.none}</td>
                              <td className="px-3 py-2">
                                {(row as TrashStudentRow).current_class || t.none}
                              </td>
                            </>
                          )}
                          {(activeTab === "teachers" || activeTab === "staff") && (
                            <>
                              <td className="px-3 py-2">
                                {(row as TrashTeacherRow).registration_no ?? t.none}
                              </td>
                              <td className="px-3 py-2">{(row as TrashTeacherRow).phone || t.none}</td>
                            </>
                          )}
                          {activeTab === "exams" && (
                            <td className="px-3 py-2">{(row as TrashExamRow).year || t.none}</td>
                          )}
                          {activeTab === "classes" && (
                            <td className="px-3 py-2">{(row as TrashClassRow).division_name_bn || t.none}</td>
                          )}
                          {activeTab === "results" && (
                            <>
                              <td className="px-3 py-2">{(row as TrashResultRow).exam_year || t.none}</td>
                              <td className="px-3 py-2">{(row as TrashResultRow).status || t.none}</td>
                            </>
                          )}
                          {activeTab === DONOR_TAB && (
                            <>
                              <td className="px-3 py-2">
                                {(row as TrashDonorMemberRow).memberNo != null
                                  ? localizeDigits((row as TrashDonorMemberRow).memberNo as number, lang)
                                  : t.none}
                              </td>
                              <td className="px-3 py-2">{(row as TrashDonorMemberRow).phone || t.none}</td>
                              <td className="px-3 py-2">{(row as TrashDonorMemberRow).area || t.none}</td>
                            </>
                          )}
                          <td className="px-3 py-2 text-gray-500 dark:text-slate-400">{formatDate(row.deleted_at, lang)}</td>
                          <td className="px-3 py-2">{daysBadge(row.days_remaining, t, lang)}</td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={busyId === key || bulkBusy}
                                onClick={() => handleRestore(tab, row)}
                                className="h-8 rounded-md bg-green-600 px-3 text-xs font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                              >
                                {t.restore}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === key || bulkBusy}
                                onClick={() => handlePermanentDelete(tab, row)}
                                className="h-8 rounded-md bg-red-600 px-3 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
                              >
                                {t.permanentDelete}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Selection bar: sticks to the bottom of the screen while the list scrolls */}
        {selectedItems.length > 0 && (
          <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mt-2 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 py-1 pl-3 pr-1 shadow-lg dark:border-blue-900 dark:bg-slate-900">
            <span className="min-w-0 text-sm font-medium text-blue-800 dark:text-blue-300">
              {t.selectedCount(n(selectedItems.length))}
            </span>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkRestore(selectedItems)}
                className="h-8 rounded-md bg-green-600 whitespace-nowrap px-3 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
              >
                {t.restore}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkDelete(selectedItems)}
                className="h-8 rounded-md bg-red-600 whitespace-nowrap px-3 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
              >
                {c.delete}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
