import { useEffect, useMemo, useState } from "react";
import { BellRing, CheckCircle2, ClipboardList, Phone } from "lucide-react";
import api from "../../services/api";
import Card from "@madrasha/shared-ui/src/components/ui/Card";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { defineText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";

const text = defineText({
  bn: {
    title: "নম্বর জমা বাকি",
    subtitle: "যেসব শিক্ষক শিক্ষক পোর্টাল থেকে এখনো নম্বর জমা দেননি",
    selectExam: "পরীক্ষা নির্বাচন",
    noExam: "কোনো সক্রিয় পরীক্ষা নেই",
    allDone: "সবাই নম্বর জমা দিয়েছেন",
    allDoneHint: "এই পরীক্ষায় কোনো শিক্ষকের নম্বর জমা বাকি নেই।",
    loadFailed: "তালিকা লোড করা যায়নি",
    teachers: (n: string) => `${n} জন শিক্ষক`,
    books: (n: string) => `${n}টি বিষয়`,
    status: { NOT_STARTED: "শুরু হয়নি", DRAFT: "খসড়া", REJECTED: "ফেরত পাঠানো" } as Record<string, string>,
    progress: (a: string, b: string) => `${a}/${b} জন`,
    noPhone: "মোবাইল নেই",
    remindAll: "সবাইকে রিমাইন্ডার SMS",
    remindOne: "SMS",
    confirmTitle: "রিমাইন্ডার SMS পাঠাবেন?",
    confirmAll: (n: string) => `${n} জন শিক্ষকের কাছে নম্বর জমার রিমাইন্ডার SMS যাবে। খরচ প্রতিষ্ঠানের SMS ব্যালেন্স থেকে কাটা হবে।`,
    confirmOne: (name: string) => `${name}-এর কাছে নম্বর জমার রিমাইন্ডার SMS যাবে। খরচ প্রতিষ্ঠানের SMS ব্যালেন্স থেকে কাটা হবে।`,
    send: "পাঠান",
    result: (sent: string, failed: string, skipped: string) => `পাঠানো ${sent}, ব্যর্থ ${failed}, মোবাইল নেই ${skipped}`,
    sendFailed: "রিমাইন্ডার পাঠানো যায়নি",
  },
  en: {
    title: "Marks pending",
    subtitle: "Teachers who have not yet submitted marks from the teacher portal",
    selectExam: "Select exam",
    noExam: "No active exam",
    allDone: "Everyone has submitted",
    allDoneHint: "No teacher has marks pending for this exam.",
    loadFailed: "Could not load the list",
    teachers: (n: string) => `${n} teacher(s)`,
    books: (n: string) => `${n} subject(s)`,
    status: { NOT_STARTED: "Not started", DRAFT: "Draft", REJECTED: "Sent back" } as Record<string, string>,
    progress: (a: string, b: string) => `${a}/${b} students`,
    noPhone: "No mobile",
    remindAll: "Reminder SMS to all",
    remindOne: "SMS",
    confirmTitle: "Send reminder SMS?",
    confirmAll: (n: string) => `A marks reminder SMS will go to ${n} teacher(s). The cost is taken from the institution's SMS balance.`,
    confirmOne: (name: string) => `A marks reminder SMS will go to ${name}. The cost is taken from the institution's SMS balance.`,
    send: "Send",
    result: (sent: string, failed: string, skipped: string) => `Sent ${sent}, failed ${failed}, no mobile ${skipped}`,
    sendFailed: "Could not send the reminder",
  },
});

type PendingTeacher = {
  teacherId: number;
  name: string;
  phone: string | null;
  pending: { classId: number; className: string | null; bookId: number; bookName: string | null; status: string; enteredCount: number; studentCount: number }[];
};

const STATUS_TONE: Record<string, string> = {
  NOT_STARTED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  DRAFT: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  REJECTED: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
};

/**
 * তালিমাত dashboard - which teachers still owe marks (teacher portal নম্বর
 * এন্ট্রি) for one exam, with a reminder SMS (all or one teacher).
 * GET /teacher-portal-admin/marks-pending, POST /teacher-portal-admin/marks-reminder.
 */
export default function MarksPendingCard({ exams }: { exams: { examId: number; name: string; year: string }[] }) {
  const t = useText(text);
  const lang = useLang();
  const n = (value: number) => formatNumber(Number(value || 0), lang);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canRemind = hasPermission(user, permissions, "marks.verify") || hasPermission(user, permissions, "result.manage");

  const [examId, setExamId] = useState<number | "">("");
  const [teachers, setTeachers] = useState<PendingTeacher[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState<number | "all" | null>(null);

  useEffect(() => {
    if (examId === "" && exams.length) setExamId(exams[0].examId);
  }, [exams, examId]);

  useEffect(() => {
    if (examId === "") return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    api
      .get("/teacher-portal-admin/marks-pending", { params: { exam_id: examId }, silent: true } as any)
      .then((res) => {
        if (!cancelled) setTeachers(res.data?.data?.teachers ?? []);
      })
      .catch((err) => {
        logger.error("LOAD MARKS PENDING ERROR:", err);
        if (!cancelled) {
          setTeachers(null);
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [examId]);

  const bookCount = useMemo(() => (teachers ?? []).reduce((sum, x) => sum + x.pending.length, 0), [teachers]);
  const withPhone = useMemo(() => (teachers ?? []).filter((x) => String(x.phone ?? "").trim()).length, [teachers]);

  const remind = (target: PendingTeacher | "all") => {
    if (examId === "" || sending !== null) return;
    useConfirmStore.getState().show({
      title: t.confirmTitle,
      message: target === "all" ? t.confirmAll(n(withPhone)) : t.confirmOne(target.name),
      confirmText: t.send,
      onConfirm: async () => {
        setSending(target === "all" ? "all" : target.teacherId);
        try {
          const res = await api.post("/teacher-portal-admin/marks-reminder", {
            exam_id: examId,
            ...(target === "all" ? {} : { teacher_ids: [target.teacherId] }),
          });
          const d = res.data?.data ?? {};
          useToastStore.getState().push(d.sent > 0 ? "success" : "error", t.result(n(d.sent), n(d.failed), n(d.skipped)));
        } catch (err: any) {
          useToastStore.getState().push("error", err?.response?.data?.message || t.sendFailed);
        } finally {
          setSending(null);
        }
      },
    });
  };

  const selectClass =
    "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
        <div className="flex items-center gap-2.5">
          <span className="rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 p-2 text-white shadow-md shadow-amber-500/20">
            <ClipboardList size={18} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.title}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {exams.length > 0 && (
            <select value={examId} onChange={(e) => setExamId(e.target.value ? Number(e.target.value) : "")} className={selectClass} aria-label={t.selectExam}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {e.name} ({e.year})
                </option>
              ))}
            </select>
          )}
          {canRemind && !!teachers?.length && withPhone > 0 && (
            <button
              type="button"
              onClick={() => remind("all")}
              disabled={sending !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              <BellRing size={15} />
              {t.remindAll}
            </button>
          )}
        </div>
      </div>

      {exams.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-400 dark:text-slate-500">{t.noExam}</p>
      ) : loading && !teachers ? (
        <div className="space-y-2 p-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : failed ? (
        <p className="px-5 py-8 text-center text-sm text-rose-500">{t.loadFailed}</p>
      ) : !teachers?.length ? (
        <div className="flex flex-col items-center gap-1 px-5 py-8 text-center">
          <CheckCircle2 className="text-emerald-500" size={28} />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t.allDone}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">{t.allDoneHint}</p>
        </div>
      ) : (
        <>
          <p className="px-5 pt-3 text-sm text-slate-500 dark:text-slate-400">
            {t.teachers(n(teachers.length))} · {t.books(n(bookCount))}
          </p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {teachers.map((teacher) => (
              <li key={teacher.teacherId} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">{teacher.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <Phone size={12} />
                    {teacher.phone || t.noPhone}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {teacher.pending.map((p) => (
                      <span
                        key={`${p.classId}:${p.bookId}`}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[p.status] ?? STATUS_TONE.NOT_STARTED}`}
                      >
                        {p.className} · {p.bookName} · {t.status[p.status] ?? p.status}
                        {p.studentCount > 0 && <span className="opacity-70">({t.progress(n(p.enteredCount), n(p.studentCount))})</span>}
                      </span>
                    ))}
                  </div>
                </div>
                {canRemind && String(teacher.phone ?? "").trim() && (
                  <button
                    type="button"
                    onClick={() => remind(teacher)}
                    disabled={sending !== null}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-300 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-60 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900/30"
                  >
                    <BellRing size={13} />
                    {sending === teacher.teacherId ? "…" : t.remindOne}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
