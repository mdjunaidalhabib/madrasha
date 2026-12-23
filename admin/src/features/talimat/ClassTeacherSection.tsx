import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, UserRound, X } from "lucide-react";
import { defineText, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Card from "@madrasha/shared-ui/src/components/ui/Card";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import api from "../../services/api";
import SearchInput from "../../components/common/SearchInput";

const text = defineText({
  bn: {
    title: "ক্লাস শিক্ষক",
    hint: "প্রতিটি {{class}}ের জন্য একজন ক্লাস শিক্ষক বাছাই করুন। ক্লাস শিক্ষক শিক্ষক পোর্টাল থেকে ওই {{class}}ের শিক্ষার্থীদের হাজিরা নিতে পারবেন (হাজিরা নীতিতে চালু থাকলে)।",
    search: "{{class}} বা {{teacher}} খুঁজুন…",
    class: "{{class}}",
    classTeacher: "ক্লাস শিক্ষক",
    none: "নির্ধারিত নেই",
    pick: "{{teacher}} নির্বাচন করুন",
    searchTeacher: "{{teacher}}ের নাম খুঁজুন…",
    noTeacherMatch: "কোনো {{teacher}} পাওয়া যায়নি",
    clear: "সরান",
    clearLabel: (name: string) => `${name}-এর ক্লাস শিক্ষক সরান`,
    saving: "সংরক্ষণ হচ্ছে…",
    saved: "সংরক্ষিত",
    saveFailed: "ক্লাস শিক্ষক সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
    loading: "{{class}}ের তালিকা লোড হচ্ছে…",
    loadError: "ক্লাস শিক্ষকের তথ্য লোড করা যায়নি।",
    retry: "আবার চেষ্টা করুন",
    empty: "কোনো সক্রিয় {{class}} পাওয়া যায়নি।",
    noResults: "এই খোঁজে কিছু পাওয়া যায়নি।",
    assignedCount: (done: string, total: string) => `${done}/${total} {{class}}ে ক্লাস শিক্ষক আছেন`,
    otherDivision: "অন্যান্য",
  },
  en: {
    title: "Class teachers",
    hint: "Choose one class teacher for each {{class}}. A class teacher can take student attendance for that {{class}} from the teacher portal (when enabled in the attendance policy).",
    search: "Search {{class}} or {{teacher}}…",
    class: "{{class}}",
    classTeacher: "Class teacher",
    none: "Not assigned",
    pick: "Select {{teacher}}",
    searchTeacher: "Search {{teacher}} name…",
    noTeacherMatch: "No {{teacher}} found",
    clear: "Remove",
    clearLabel: (name: string) => `Remove the class teacher of ${name}`,
    saving: "Saving…",
    saved: "Saved",
    saveFailed: "Could not save the class teacher. Please try again.",
    loading: "Loading {{class}} list…",
    loadError: "Could not load class teacher data.",
    retry: "Try again",
    empty: "No active {{class}} found.",
    noResults: "Nothing matches this search.",
    assignedCount: (done: string, total: string) => `${done}/${total} {{class}}es have a class teacher`,
    otherDivision: "Other",
  },
});

type TeacherOption = {
  id: number;
  name_bn: string;
  phone?: string | null;
  is_active?: number | boolean | string | null;
  isActive?: number | boolean | string | null;
};
type ClassTeacher = { id: number; name: string; photo?: string | null; phone?: string | null };
type Row = {
  classId: number;
  className: string;
  divisionId: number | null;
  divisionName: string | null;
  sortOrder?: number;
  classTeacher: ClassTeacher | null;
};
type RowState = "saving" | "saved" | "error";

function TeacherPicker({
  teachers,
  value,
  disabled,
  onPick,
}: {
  teachers: TeacherOption[];
  value: ClassTeacher | null;
  disabled: boolean;
  onPick: (teacher: TeacherOption) => void;
}) {
  const t = useText(text);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLocaleLowerCase();
  // Only active teachers can be class teachers (the API rejects others);
  // the /teachers list may still carry inactive / নিষ্ক্রিয় rows.
  const matches = teachers.filter(
    (teacher) =>
      ![0, 2, false, "0", "2"].includes((teacher.is_active ?? teacher.isActive ?? 1) as never) &&
      (!q ||
      teacher.name_bn?.toLocaleLowerCase().includes(q) ||
      String(teacher.phone || "").includes(q)),
  );

  return (
    <div ref={boxRef} className="relative w-full min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setOpen((prev) => !prev);
        }}
        className="flex h-10 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-start text-sm text-slate-800 outline-none transition hover:border-indigo-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <UserRound size={16} className="shrink-0 text-slate-400" />
        <span className={`min-w-0 flex-1 truncate ${value ? "" : "text-slate-400"}`}>
          {value?.name || t.pick}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <SearchInput placeholder={t.searchTeacher} value={query} onChange={setQuery} autoFocus />
          <ul role="listbox" className="mt-2 max-h-60 overflow-y-auto">
            {matches.length ? (
              matches.map((teacher) => {
                const active = Number(teacher.id) === Number(value?.id);
                return (
                  <li key={teacher.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setOpen(false);
                        if (!active) onPick(teacher);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition hover:bg-indigo-50 dark:hover:bg-slate-800 ${active ? "font-semibold text-indigo-700 dark:text-indigo-300" : ""}`}
                    >
                      <span className="min-w-0 flex-1 break-words">{teacher.name_bn}</span>
                      {active && <Check size={15} className="shrink-0" />}
                    </button>
                  </li>
                );
              })
            ) : (
              <li className="px-2.5 py-3 text-center text-sm text-slate-500">{t.noTeacherMatch}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** "ক্লাস শিক্ষক" tab of the teacher-assignment page: one teacher per class, saved per row. */
export default function ClassTeacherSection({ teachers }: { teachers: TeacherOption[] }) {
  const t = useText(text);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [rowState, setRowState] = useState<Record<number, RowState>>({});
  const savedTimers = useRef<Record<number, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get("/teacher-assignments/class-teachers");
      const data = Array.isArray(res.data) ? res.data : res.data?.data;
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const timers = savedTimers.current;
    return () => Object.values(timers).forEach((id) => window.clearTimeout(id));
  }, [load]);

  const save = async (row: Row, teacher: TeacherOption | null) => {
    setRowState((prev) => ({ ...prev, [row.classId]: "saving" }));
    try {
      const res = await api.put(`/teacher-assignments/class-teachers/${row.classId}`, {
        teacher_id: teacher ? Number(teacher.id) : null,
      });
      const updated: Partial<Row> | undefined = res.data?.data ?? res.data;
      const nextTeacher: ClassTeacher | null =
        updated && "classTeacher" in updated
          ? (updated.classTeacher ?? null)
          : teacher
            ? { id: Number(teacher.id), name: teacher.name_bn, phone: teacher.phone ?? null }
            : null;
      setRows((prev) =>
        prev.map((r) => (r.classId === row.classId ? { ...r, classTeacher: nextTeacher } : r)),
      );
      setRowState((prev) => ({ ...prev, [row.classId]: "saved" }));
      window.clearTimeout(savedTimers.current[row.classId]);
      savedTimers.current[row.classId] = window.setTimeout(
        () =>
          setRowState((prev) => {
            const next = { ...prev };
            if (next[row.classId] === "saved") delete next[row.classId];
            return next;
          }),
        2500,
      );
    } catch (err: any) {
      setRowState((prev) => ({ ...prev, [row.classId]: "error" }));
      useToastStore.getState().push("error", err?.response?.data?.message || t.saveFailed);
    }
  };

  const q = query.trim().toLocaleLowerCase();
  const visible = rows.filter(
    (r) =>
      !q ||
      r.className?.toLocaleLowerCase().includes(q) ||
      r.divisionName?.toLocaleLowerCase().includes(q) ||
      r.classTeacher?.name?.toLocaleLowerCase().includes(q),
  );
  // Rows arrive in class order; group them by বিভাগ while keeping that order.
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; rows: Row[] }>();
    visible.forEach((row) => {
      const key = String(row.divisionId ?? "none");
      if (!map.has(key)) map.set(key, { name: row.divisionName || t.otherDivision, rows: [] });
      map.get(key)!.rows.push(row);
    });
    return [...map.values()];
  }, [visible, t.otherDivision]);
  const assignedCount = rows.filter((r) => r.classTeacher).length;

  if (loading)
    return (
      <div role="status" className="rounded-2xl border border-dashed border-slate-300 p-12 text-center text-slate-500 dark:border-slate-700">
        {t.loading}
      </div>
    );
  if (loadError)
    return (
      <Card>
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>{t.loadError}</p>
          <Button variant="secondary" onClick={() => void load()}>
            {t.retry}
          </Button>
        </div>
      </Card>
    );

  return (
    <section className="space-y-4" aria-label={t.title}>
      <Card padding="sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.hint}</p>
            <p className="mt-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {t.assignedCount(String(assignedCount), String(rows.length))}
            </p>
          </div>
          <div className="w-full md:w-72 md:shrink-0">
            <SearchInput placeholder={t.search} value={query} onChange={setQuery} />
          </div>
        </div>
      </Card>
      {!groups.length ? (
        <Card>
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {rows.length ? t.noResults : t.empty}
          </p>
        </Card>
      ) : (
        groups.map((group) => (
          <Card key={group.name} padding="sm">
            <h3 className="mb-3 font-semibold text-slate-800 dark:text-slate-100">{group.name}</h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {group.rows.map((row) => {
                const state = rowState[row.classId];
                const busy = state === "saving";
                return (
                  <li
                    key={row.classId}
                    className="grid items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,320px)_auto_96px]"
                  >
                    <span className="min-w-0 break-words text-sm font-medium">{row.className}</span>
                    <TeacherPicker
                      teachers={teachers}
                      value={row.classTeacher}
                      disabled={busy}
                      onPick={(teacher) => void save(row, teacher)}
                    />
                    <Button
                      variant="ghost"
                      className="gap-1 px-2 py-1 text-xs"
                      disabled={busy || !row.classTeacher}
                      aria-label={t.clearLabel(row.className)}
                      onClick={() => void save(row, null)}
                    >
                      <X size={14} />
                      {t.clear}
                    </Button>
                    <span aria-live="polite" className="text-xs">
                      {state === "saving" && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Loader2 size={13} className="animate-spin" />
                          {t.saving}
                        </span>
                      )}
                      {state === "saved" && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check size={13} />
                          {t.saved}
                        </span>
                      )}
                      {!state && !row.classTeacher && (
                        <span className="text-slate-400">{t.none}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))
      )}
    </section>
  );
}
