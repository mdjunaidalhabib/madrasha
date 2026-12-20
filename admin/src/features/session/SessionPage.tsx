import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Layers,
  CalendarPlus,
  DoorClosed,
  DoorOpen,
  GraduationCap,
  Pencil,
  Star,
  Trash2,
} from "lucide-react";
import { sessionApi, type Session } from "../../services/sessionApi";
import { cachedGet } from "../../services/api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { commonText, formatDate as formatLocalDate, getText, LOCALE_MAP, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { pickSessionForDivision, sessionsOverlap } from "@madrasha/shared-ui/src/utils/sessionScope";
import { sessionText } from "./session.text";
import { sessionProgressText } from "./session.progress.text";

type Division = { division_id: number; division_name_bn: string };

const normalizeArray = (payload: any): Session[] => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const normalizeDivisions = (payload: any): Division[] => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const GENERIC_DIVISION_KEY = "generic";

type SessionForm = { name: string; division_ids: number[]; start_date: string; end_date: string };
const emptyForm: SessionForm = { name: "", division_ids: [], start_date: "", end_date: "" };

/** Which বিভাগ are already in another শিক্ষাবর্ষ running at the same time
 *  (dates overlap) - those can't be picked. A same-time "সকল বিভাগ"
 *  session takes every বিভাগ. Mirrors SessionService.assertDivisionsFree. */
type Availability = { ready: boolean; taken: Map<number, string>; anyOther: boolean; sharedBy: string };
const divisionAvailability = (
  sessions: Session[],
  divisions: Division[],
  startDate: string,
  endDate: string,
  excludeId?: number,
): Availability => {
  const taken = new Map<number, string>();
  if (!startDate || !endDate || startDate >= endDate) return { ready: false, taken, anyOther: false, sharedBy: "" };
  const others = sessions.filter(
    (s) => s.id !== excludeId && s.startDate.slice(0, 10) <= endDate && s.endDate.slice(0, 10) >= startDate,
  );
  let sharedBy = "";
  others.forEach((s) => {
    const shared = !s.divisionIds?.length;
    if (shared && !sharedBy) sharedBy = s.name;
    (shared ? divisions.map((d) => d.division_id) : s.divisionIds!).forEach((id) => {
      if (!taken.has(id)) taken.set(id, s.name);
    });
  });
  return { ready: true, taken, anyOther: others.length > 0, sharedBy };
};

/** "সকল বিভাগ" chip + one toggle chip per free বিভাগ. Nothing picked = সকল
 *  বিভাগ, offered only while no other same-time শিক্ষাবর্ষ exists. বিভাগ in
 *  another same-time শিক্ষাবর্ষ are hidden (ones already picked stay). */
const DivisionPicker = ({
  divisions,
  value,
  onChange,
  allLabel,
  availability,
  keep = [],
  keepAll = false,
}: {
  divisions: Division[];
  value: number[];
  onChange: (next: number[]) => void;
  allLabel: string;
  availability: Availability;
  /** বিভাগ the session already had - always shown so they can be removed. */
  keep?: number[];
  /** The session already was "সকল বিভাগ" - keep that choice visible. */
  keepAll?: boolean;
}) => {
  const t = useText(sessionText);
  if (!availability.ready) {
    return <p className="text-xs text-gray-500 dark:text-slate-400">{t.pickDatesFirst}</p>;
  }
  const visible = divisions.filter(
    (d) => !availability.taken.has(d.division_id) || value.includes(d.division_id) || keep.includes(d.division_id),
  );
  const hidden = divisions.filter((d) => !visible.includes(d));
  const allowAll = !availability.anyOther || keepAll;
  const chip = (active: boolean) =>
    `inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium transition ${
      active
        ? "border-blue-600 bg-blue-600 text-white shadow-sm"
        : "border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
    }`;
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="flex flex-wrap gap-1.5" role="group">
      {allowAll && (
        <button type="button" aria-pressed={!value.length} onClick={() => onChange([])} className={chip(!value.length)}>
          {allLabel}
        </button>
      )}
      {visible.map((d) => {
        const active = value.includes(d.division_id);
        return (
          <button key={d.division_id} type="button" aria-pressed={active} onClick={() => toggle(d.division_id)} className={chip(active)}>
            {active && <Check size={12} />}
            {d.division_name_bn}
          </button>
        );
      })}
      {!visible.length && (
        <span className="text-xs text-amber-700 dark:text-amber-400">
          {availability.sharedBy ? t.allTakenByShared(availability.sharedBy) : t.noFreeDivision}
        </span>
      )}
      {hidden.length > 0 && visible.length > 0 && (
        <p className="w-full text-[11px] text-gray-500 dark:text-slate-400">
          {t.hiddenDivisions(hidden.map((d) => `${d.division_name_bn} (${availability.taken.get(d.division_id)})`).join(", "))}
        </p>
      )}
    </div>
  );
};

const formatDate = (value: string, lang: Lang) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatLocalDate(date, lang, { year: "numeric", month: "short", day: "numeric" });
};

const SessionPage = () => {
  const navigate = useNavigate();
  const t = useText(sessionText);
  const pt = useText(sessionProgressText);
  const progressTask = useProgressTask();
  const c = useText(commonText);
  const lang = useLang();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<Session | null>(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  // useConfirmStore-এর onConfirm শেষে finally ব্লকে hide() কল হয়, তাই এখান
  // থেকে দ্বিতীয় useConfirmStore.show() ডাকলে সেটা সাথে সাথে বন্ধ হয়ে যাবে —
  // তাই "ছাত্র আছে" কেসের জন্য আলাদা লোকাল স্টেট + Modal ব্যবহার করা হচ্ছে।
  const [blockedDelete, setBlockedDelete] = useState<{
    session: Session;
    message: string;
    action: "students" | "trash" | "rejected" | "fee_structures" | "fee_locked";
  } | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const res = await sessionApi.list();
      setSessions(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD SESSIONS ERROR:", err);
      setSessions([]);
    }
  }, []);

  const loadDivisions = useCallback(async () => {
    try {
      const res = await cachedGet("/madrasa-divisions");
      setDivisions(normalizeDivisions(res));
    } catch (err) {
      logger.error("LOAD DIVISIONS ERROR:", err);
      setDivisions([]);
    }
  }, []);

  useEffect(() => {
    loadSessions();
    loadDivisions();
  }, [loadSessions, loadDivisions]);

  const divisionName = useCallback(
    (id: number, session?: Session) => {
      const own = session?.divisions?.find((d) => d.id === id);
      return (
        own?.nameBn ||
        own?.name ||
        divisions.find((d) => d.division_id === id)?.division_name_bn ||
        t.divisionN(String(id))
      );
    },
    [divisions, t],
  );

  // একই বিভাগ-সেট অনুযায়ী গ্রুপ (যেমন "নূরানী · নাজেরা") — "সাধারণ (সকল
  // বিভাগ)" সবসময় প্রথমে, তারপর বিভাগের ক্রম অনুযায়ী। খালি গ্রুপ দেখানো হয় না।
  const groupedSessions = useMemo(() => {
    type Group = { key: string; label: string; order: number; items: Session[] };
    const order = new Map(divisions.map((d, i) => [d.division_id, i]));
    const groups = new Map<string, Group>();
    sessions.forEach((s) => {
      const ids = [...(s.divisionIds ?? [])].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
      const key = ids.length ? ids.join("-") : GENERIC_DIVISION_KEY;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          label: ids.length ? ids.map((id) => divisionName(id, s)).join(" · ") : t.generic,
          order: ids.length ? Math.min(...ids.map((id) => order.get(id) ?? 1e9)) : -1,
          items: [],
        });
      }
      groups.get(key)!.items.push(s);
    });
    return [...groups.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "bn"));
  }, [sessions, divisions, divisionName, t]);

  // প্রতিটি বিভাগ এখন কোন চলতি সেশনে, আর নতুন ভর্তি কোথায় যাচ্ছে — একাধিক
  // শিক্ষাবর্ষ চালানো প্রতিষ্ঠানের জন্য এক নজরের মানচিত্র।
  const coverage = useMemo(
    () =>
      divisions.map((d) => {
        const current = pickSessionForDivision(sessions, d.division_id, (s) => s.isActive);
        const admission = pickSessionForDivision(sessions, d.division_id, (s) => !!s.isAdmissionOpen);
        return {
          id: d.division_id,
          name: d.division_name_bn,
          current,
          viaShared: !!current && !current.divisionIds?.length,
          admission,
        };
      }),
    [divisions, sessions],
  );
  const showCoverage = divisions.length > 1 && sessions.some((s) => s.divisionIds?.length);

  const createAvailability = useMemo(
    () => divisionAvailability(sessions, divisions, form.start_date, form.end_date),
    [sessions, divisions, form.start_date, form.end_date],
  );
  const editAvailability = useMemo(
    () => divisionAvailability(sessions, divisions, editForm.start_date, editForm.end_date, editTarget?.id),
    [sessions, divisions, editForm.start_date, editForm.end_date, editTarget?.id],
  );

  // তারিখ বদলালে যে বিভাগ এখন অন্য শিক্ষাবর্ষে পড়ে গেছে, সেটি বাছাই থেকে বাদ।
  useEffect(() => {
    if (!createAvailability.ready) return;
    setForm((p) => {
      const next = p.division_ids.filter((id) => !createAvailability.taken.has(id));
      return next.length === p.division_ids.length ? p : { ...p, division_ids: next };
    });
  }, [createAvailability]);

  const handleCreate = async () => {
    if (!form.name.trim() || !form.start_date || !form.end_date) {
      useToastStore.getState().show(getText(sessionText).fillRequired, "error");
      return;
    }
    if (form.start_date >= form.end_date) {
      useToastStore.getState().show(getText(sessionText).startBeforeEnd, "error");
      return;
    }
    // "সকল বিভাগ" (কিছুই বাছাই না) শুধু তখনই, যখন এই সময়ে অন্য কোনো শিক্ষাবর্ষ নেই।
    if (divisions.length > 0 && !form.division_ids.length && createAvailability.anyOther) {
      useToastStore.getState().show(getText(sessionText).pickDivision, "error");
      return;
    }
    try {
      setSaving(true);
      await sessionApi.create(
        {
          name: form.name.trim(),
          start_date: form.start_date,
          end_date: form.end_date,
          division_ids: form.division_ids,
        },
        { silent: true },
      );
      useToastStore.getState().show(getText(sessionText).created, "success");
      setForm(emptyForm);
      loadSessions();
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(sessionText).createFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (session: Session) => {
    setEditTarget(session);
    setEditError("");
    setEditForm({
      name: session.name,
      division_ids: [...(session.divisionIds ?? [])],
      start_date: session.startDate.slice(0, 10),
      end_date: session.endDate.slice(0, 10),
    });
  };

  const handleUpdate = async () => {
    if (!editTarget) return;
    if (!editForm.name.trim() || !editForm.start_date || !editForm.end_date) {
      useToastStore.getState().show(getText(sessionText).fillRequired, "error");
      return;
    }
    if (editForm.start_date >= editForm.end_date) {
      useToastStore.getState().show(getText(sessionText).startBeforeEnd, "error");
      return;
    }
    const wasShared = !editTarget.divisionIds?.length;
    const datesChanged =
      editForm.start_date !== editTarget.startDate.slice(0, 10) || editForm.end_date !== editTarget.endDate.slice(0, 10);
    if (
      divisions.length > 0 &&
      !editForm.division_ids.length &&
      editAvailability.anyOther &&
      (!wasShared || datesChanged)
    ) {
      setEditError(getText(sessionText).pickDivision);
      return;
    }
    try {
      setEditSaving(true);
      setEditError("");
      await sessionApi.update(
        editTarget.id,
        {
          name: editForm.name.trim(),
          start_date: editForm.start_date,
          end_date: editForm.end_date,
          division_ids: editForm.division_ids,
        },
        { silent: true },
      );
      useToastStore.getState().show(getText(sessionText).updated, "success");
      setEditTarget(null);
      loadSessions();
    } catch (err: any) {
      // Shown inside the modal, next to the fields that caused it, instead
      // of a toast stacked behind the overlay.
      const msg = err?.response?.data?.message || getText(sessionText).updateFailed;
      setEditError(typeof msg === "string" ? msg : getText(sessionText).updateFailed);
    } finally {
      setEditSaving(false);
    }
  };

  // চলতি সেশন বদলানো বড় সিদ্ধান্ত (ফি/হাজিরা/পরীক্ষা/ড্যাশবোর্ড সব নতুন
  // সেশনে চলে যায়), তাই আগে নিশ্চিত করা হয় — একই বিভাগ-বাকেটের বর্তমান
  // চলতি সেশনের নাম বার্তায় দেখানো হয় যাতে কী বদলাচ্ছে তা স্পষ্ট থাকে।
  const handleSetCurrent = (session: Session) => {
    const prev = sessions.find((s) => s.isActive && s.id !== session.id && sessionsOverlap(s, session));
    useConfirmStore.getState().show({
      title: t.setCurrentConfirmTitle(session.name),
      message: t.setCurrentConfirmMessage(session.name, prev?.name || ""),
      confirmText: t.makeCurrent,
      onConfirm: async () => {
        try {
          await sessionApi.setCurrent(session.id, { silent: true });
          useToastStore.getState().show(getText(sessionText).nowActive(session.name), "success");
          loadSessions();
        } catch (err: any) {
          const msg = err?.response?.data?.message || getText(sessionText).setActiveFailed;
          useToastStore.getState().show(msg, "error");
        }
      },
    });
  };

  const [admissionBusyId, setAdmissionBusyId] = useState<number | null>(null);

  const handleToggleAdmission = async (session: Session) => {
    const open = !session.isAdmissionOpen;
    try {
      setAdmissionBusyId(session.id);
      await sessionApi.setAdmission(session.id, open, { silent: true });
      const text = getText(sessionText);
      useToastStore.getState().show(open ? text.admissionOpened(session.name) : text.admissionClosed(session.name), "success");
      await loadSessions();
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(sessionText).admissionFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setAdmissionBusyId(null);
    }
  };

  const handleDelete = (session: Session) => {
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.deleteMessage(session.name),
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await progressTask.run(
            { title: pt.deleteTitle, steps: [pt.stepCheck, pt.stepDelete, pt.stepFinish], estimate: true },
            () => sessionApi.remove(session.id, { silent: true }),
          );
          useToastStore.getState().show(getText(sessionText).deleted, "success");
          setSessions((prev) => prev.filter((s) => s.id !== session.id));
        } catch (err: any) {
          const msg = err?.response?.data?.message || getText(sessionText).deleteFailed;
          // ট্র্যাশে থাকা ছাত্র এবং বাতিল হওয়া আবেদন কোনোটাই ছাত্র-তালিকায়
          // দেখা যায় না, তাই প্রতিটার জন্য আলাদা "কোথায় গিয়ে ঠিক করবে" পথ -
          // ট্র্যাশ পেজ, সরাসরি এক-ক্লিক মুছে ফেলা, বা ছাত্র তালিকা। ইনভয়েস
          // থাকা ফি কাঠামোর কেসে কোনো অ্যাকশন বাটন নেই - হিসাবের তথ্য সুরক্ষার
          // জন্য এটা কখনও bulk-delete করা হয় না, শুধু কারণটা স্পষ্ট করে জানানো হয়।
          if (typeof msg !== "string") {
            useToastStore.getState().show(msg, "error");
          } else if (msg.includes("ট্র্যাশ")) {
            setBlockedDelete({ session, message: msg, action: "trash" });
          } else if (msg.includes("বাতিল হওয়া")) {
            setBlockedDelete({ session, message: msg, action: "rejected" });
          } else if (msg.includes("ইনভয়েস/পেমেন্ট")) {
            setBlockedDelete({ session, message: msg, action: "fee_locked" });
          } else if (msg.includes("ফি কাঠামো")) {
            setBlockedDelete({ session, message: msg, action: "fee_structures" });
          } else if (msg.includes("ছাত্র")) {
            setBlockedDelete({ session, message: msg, action: "students" });
          } else {
            useToastStore.getState().show(msg, "error");
          }
        }
      },
    });
  };

  const handleCleanupFeeStructures = (session: Session) => {
    useConfirmStore.getState().show({
      title: t.feeDeleteTitle,
      message: t.feeDeleteMessage(session.name),
      confirmText: c.delete,
      danger: true,
      onConfirm: async () => {
        try {
          await progressTask.run(
            { title: pt.feeTitle, steps: [pt.stepFeeCheck, pt.stepFeeDelete, pt.stepFinish], estimate: true },
            () => sessionApi.removeUnusedFeeStructures(session.id, { silent: true }),
          );
          useToastStore
            .getState()
            .show(getText(sessionText).feeDeleted, "success");
        } catch (err: any) {
          const msg = err?.response?.data?.message || getText(sessionText).deleteFailed;
          useToastStore.getState().show(msg, "error");
        }
      },
    });
  };

  return (
    <div className="min-h-screen bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <ProgressOverlay {...progressTask.overlayProps} />
      <div className="mx-auto max-w-3xl">
        <div className="mb-4">
          <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">{t.title}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
            {t.subtitle}
          </p>
        </div>

        <div className="mb-4 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-slate-300">{t.newSession}</h2>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <input
              type="text"
              placeholder={t.namePlaceholder}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[180px]"
            />
            <input
              type="date"
              value={form.start_date}
              onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[160px]"
            />
            <input
              type="date"
              value={form.end_date}
              onChange={(e) => setForm((p) => ({ ...p, end_date: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[160px]"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleCreate}
              className="h-9 w-full rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60 sm:w-auto"
            >
              {c.create}
            </button>
          </div>
          {divisions.length > 0 && (
            <div className="mt-3 border-t border-gray-100 pt-3 dark:border-slate-800">
              <div className="mb-1.5 text-xs font-medium text-gray-600 dark:text-slate-400">{t.divisionsLabel}</div>
              <DivisionPicker
                divisions={divisions}
                value={form.division_ids}
                onChange={(division_ids) => setForm((p) => ({ ...p, division_ids }))}
                allLabel={t.allDivisions}
                availability={createAvailability}
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500 dark:text-slate-400">{t.divisionsHint}</p>
            </div>
          )}
        </div>

        {showCoverage && (
          <div className="mb-4 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-white dark:bg-slate-700">
                <Layers size={14} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100">{t.coverageTitle}</h2>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">{t.coverageHint}</p>
              </div>
            </div>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {coverage.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-gray-100 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <span className="font-medium text-gray-800 dark:text-slate-200">{row.name}</span>
                  <span className="flex flex-wrap items-center gap-1 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ${
                        row.current
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-900"
                          : "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-900"
                      }`}
                    >
                      <Star size={10} className="fill-current" />
                      {row.current?.name || t.summaryNone}
                      {row.viaShared && <span className="font-normal opacity-75">({t.coverageViaShared})</span>}
                    </span>
                    {row.admission && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700 ring-1 ring-inset ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900">
                        <GraduationCap size={11} />
                        {t.coverageAdmissionTo(row.admission.name)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* আগামী বছরের ভর্তির ৩-ধাপ গাইড — চলতি সেশন না বদলেই ভর্তি নেওয়ার পথটা
            প্রথম দেখাতেই বোঝা যায়। */}
        <div className="mb-4 overflow-hidden rounded-xl border border-violet-100 bg-gradient-to-br from-violet-50 via-white to-emerald-50 p-3 shadow-sm dark:border-violet-900/40 dark:from-violet-950/30 dark:via-slate-900 dark:to-emerald-950/20 sm:p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm shadow-violet-600/30">
              <CalendarClock size={15} />
            </span>
            <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100">{t.guideTitle}</h2>
          </div>
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { icon: CalendarPlus, title: t.guideStep1Title, body: t.guideStep1Body, tone: "bg-blue-600" },
              { icon: DoorOpen, title: t.guideStep2Title, body: t.guideStep2Body, tone: "bg-violet-600" },
              { icon: Star, title: t.guideStep3Title, body: t.guideStep3Body, tone: "bg-emerald-600" },
            ].map((step, index) => (
              <li
                key={step.title}
                className="relative rounded-lg border border-white/70 bg-white/80 p-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="mb-1.5 flex items-center gap-2">
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${step.tone}`}>
                    {(index + 1).toLocaleString(LOCALE_MAP[lang])}
                  </span>
                  <step.icon size={14} className="text-gray-400 dark:text-slate-500" />
                  <span className="text-[13px] font-semibold text-gray-800 dark:text-slate-100">{step.title}</span>
                </div>
                <p className="text-xs leading-relaxed text-gray-600 dark:text-slate-400">{step.body}</p>
                {index < 2 && (
                  <ArrowRight
                    size={16}
                    className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white text-violet-400 dark:bg-slate-900 sm:block"
                  />
                )}
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          {sessions.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">{t.noSessions}</div>
          ) : (
            <div className="flex flex-col gap-6">
              {groupedSessions.map((group) => {
                const current = group.items.find((s) => s.isActive);
                const admission = group.items.find((s) => s.isAdmissionOpen);
                return (
                  <section key={group.key}>
                    {/* বিভাগ-হেডার: এক নজরে চলতি সেশন আর কোন সেশনে ভর্তি যাচ্ছে */}
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2 dark:border-slate-800">
                      <h3 className="text-sm font-semibold text-gray-800 dark:text-slate-200">{group.label}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-900">
                          <Star size={10} className="fill-current" />
                          {t.summaryCurrent}: <b className="font-semibold">{current?.name || t.summaryNone}</b>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700 ring-1 ring-inset ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900">
                          <GraduationCap size={11} />
                          {t.summaryAdmission}:{" "}
                          <b className="font-semibold">{admission?.name || (current ? t.summaryAdmissionSame : t.summaryNone)}</b>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      {group.items.map((session) => {
                        const accent = session.isActive
                          ? "before:bg-emerald-500"
                          : session.isAdmissionOpen
                            ? "before:bg-violet-500"
                            : "before:bg-gray-200 dark:before:bg-slate-700";
                        const surface = session.isActive
                          ? "border-emerald-100 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/10"
                          : session.isAdmissionOpen
                            ? "border-violet-200 bg-violet-50/50 dark:border-violet-900/60 dark:bg-violet-950/20"
                            : "border-gray-100 hover:border-blue-200 dark:border-slate-800 dark:hover:border-blue-800";
                        const busy = admissionBusyId === session.id;
                        return (
                          <div
                            key={session.id}
                            className={`relative flex flex-col gap-2 overflow-hidden rounded-lg border py-2.5 pl-4 pr-3 text-sm transition before:absolute before:inset-y-0 before:left-0 before:w-1 sm:flex-row sm:items-center ${accent} ${surface}`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[15px] font-semibold text-gray-800 dark:text-slate-100">{session.name}</span>
                                {session.isActive && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                    <Star size={9} className="fill-current" />
                                    {t.currentBadge}
                                  </span>
                                )}
                                {session.isAdmissionOpen && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                    <span className="relative flex h-1.5 w-1.5">
                                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
                                    </span>
                                    {t.admissionBadge}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
                                {formatDate(session.startDate, lang)} – {formatDate(session.endDate, lang)}
                              </div>
                              {!!session.studentsLeftAfterEnd && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:ring-amber-900">
                                  <AlertTriangle size={12} className="shrink-0" />
                                  <span>{t.endedPending(session.studentsLeftAfterEnd.toLocaleString(LOCALE_MAP[lang]))}</span>
                                  <button
                                    type="button"
                                    onClick={() => navigate("/students/promotion")}
                                    className="font-semibold underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200"
                                  >
                                    {t.goToPromotion}
                                  </button>
                                </div>
                              )}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1">
                              {!session.isActive && (
                                <button
                                  type="button"
                                  title={t.openAdmissionTitle}
                                  disabled={busy}
                                  onClick={() => handleToggleAdmission(session)}
                                  className={
                                    session.isAdmissionOpen
                                      ? "flex items-center gap-1 rounded-md border border-violet-300 bg-white px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-60 dark:border-violet-800 dark:bg-slate-900 dark:text-violet-300 dark:hover:bg-violet-950/40"
                                      : "flex items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-xs font-medium text-white shadow-sm hover:bg-violet-700 disabled:opacity-60"
                                  }
                                >
                                  {session.isAdmissionOpen ? <DoorClosed size={12} /> : <DoorOpen size={12} />}
                                  {session.isAdmissionOpen ? t.closeAdmission : t.openAdmission}
                                </button>
                              )}
                              {!session.isActive && (
                                <button
                                  type="button"
                                  title={t.setActiveTitle}
                                  onClick={() => handleSetCurrent(session)}
                                  className="flex items-center gap-1 rounded-md border border-amber-200 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-400 dark:hover:bg-amber-950/40"
                                >
                                  <Star size={12} />
                                  {t.makeCurrent}
                                </button>
                              )}
                              <button
                                type="button"
                                title={c.edit}
                                onClick={() => openEditModal(session)}
                                className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                title={c.delete}
                                onClick={() => handleDelete(session)}
                                className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal open={!!editTarget} title={t.editTitle(editTarget?.name || "")} onClose={() => setEditTarget(null)}>
        <div className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{c.name}</label>
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.divisionsLabel}</label>
            <DivisionPicker
              divisions={divisions}
              value={editForm.division_ids}
              onChange={(division_ids) => setEditForm((p) => ({ ...p, division_ids }))}
              allLabel={t.allDivisions}
              availability={editAvailability}
              keep={editTarget?.divisionIds ?? []}
              keepAll={!!editTarget && !editTarget.divisionIds?.length}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500 dark:text-slate-400">{t.divisionsHint}</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.startDate}</label>
            <input
              type="date"
              value={editForm.start_date}
              onChange={(e) => setEditForm((p) => ({ ...p, start_date: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">{t.endDate}</label>
            <input
              type="date"
              value={editForm.end_date}
              onChange={(e) => setEditForm((p) => ({ ...p, end_date: e.target.value }))}
              className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          {editError ? (
            <div
              role="alert"
              className="flex gap-2 rounded-md bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-950/30 dark:text-red-300 dark:ring-red-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{editError}</span>
            </div>
          ) : (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              {t.editHint}
            </p>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditTarget(null)}
            className="h-9 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={editSaving}
            onClick={handleUpdate}
            className="h-9 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {editSaving ? c.saving : c.save}
          </button>
        </div>
      </Modal>

      <Modal open={!!blockedDelete} title={t.cannotDelete} onClose={() => setBlockedDelete(null)}>
        <p className="text-sm text-gray-700 dark:text-slate-300">{blockedDelete?.message}</p>
        <div className="mt-4 flex justify-end gap-2">
          {blockedDelete?.action === "fee_locked" ? (
            <button
              type="button"
              onClick={() => setBlockedDelete(null)}
              className="h-9 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t.understood}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setBlockedDelete(null)}
                className="h-9 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!blockedDelete) return;
                  const { session: blockedSession, action } = blockedDelete;
                  setBlockedDelete(null);
                  if (action === "trash") {
                    navigate("/settings/trash");
                  } else if (action === "rejected") {
                    navigate(`/students/admissions/rejected?session=${blockedSession.id}`);
                  } else if (action === "fee_structures") {
                    handleCleanupFeeStructures(blockedSession);
                  } else {
                    navigate(`/students?session=${blockedSession.id}`);
                  }
                }}
                className="h-9 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
              >
                {blockedDelete?.action === "trash"
                  ? t.goToTrash
                  : blockedDelete?.action === "rejected"
                    ? t.viewRejected
                    : blockedDelete?.action === "fee_structures"
                      ? t.deleteFeeStructures
                      : t.goToStudents}
              </button>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default SessionPage;
