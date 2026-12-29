import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, MessageSquareText, Search } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { analyzeSms, useSmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { teacherOnlineMsgText } from "./teacherOnlineMsg.text";
import {
  errorCode,
  errorData,
  errorMessage,
  MESSAGE_MAX,
  type MessageAudience,
  type MessageOptions,
  type MessageStudent,
} from "./teacherOnlineMsg.types";
import { LoadingBlock } from "./TeacherUi";

const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200";
const labelCls = "mb-1 block text-sm font-medium text-slate-700";

export default function TeacherMessageCompose({
  open,
  options,
  initialClassId,
  onClose,
  onSent,
}: {
  open: boolean;
  options: MessageOptions | null;
  initialClassId?: number | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const tt = useText(teacherOnlineMsgText);
  const t = tt.msg;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const toast = useToastStore();
  const [classId, setClassId] = useState("");
  const [audience, setAudience] = useState<MessageAudience>("CLASS");
  const [students, setStudents] = useState<MessageStudent[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sendSms, setSendSms] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const classes = useMemo(() => options?.classes || [], [options]);
  useEffect(() => {
    if (!open) return;
    setError("");
    setConfirming(false);
    const initial = initialClassId && classes.some((c) => c.classId === initialClassId) ? initialClassId : null;
    setClassId(initial ? String(initial) : classes.length === 1 ? String(classes[0].classId) : "");
  }, [open, classes, initialClassId]);

  // Roster for the "selected students" audience.
  useEffect(() => {
    setSelected(new Set());
    setStudents(null);
    if (!open || !classId || audience !== "STUDENTS") return;
    let alive = true;
    teacherPortalApi
      .get("/teacher-portal/messages/students", { params: { class_id: classId } })
      .then((res) => alive && setStudents(unwrap<MessageStudent[]>(res) || []))
      .catch(() => alive && setStudents([]));
    return () => {
      alive = false;
    };
  }, [open, classId, audience]);

  const cls = classes.find((c) => String(c.classId) === classId);
  const recipientCount = audience === "CLASS" ? cls?.studentCount || 0 : selected.size;
  const smsEnabled = !!options?.smsEnabled;
  const limit = Number(options?.smsDailyLimit || 0);
  const smsLeft = limit > 0 ? Math.max(0, limit - Number(options?.smsUsedToday || 0)) : null;
  const seg = analyzeSms(body.trim(), useSmsLimits());
  const smsCount = sendSms ? recipientCount * Math.max(1, seg.segments) : 0;
  const overLimit = sendSms && smsLeft != null && recipientCount > smsLeft;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = students || [];
    if (!q) return list;
    return list.filter((s) => s.nameBn.toLowerCase().includes(q) || String(s.roll ?? "").includes(q));
  }, [students, query]);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const check = () => {
    if (!classId) return t.err.classRequired;
    if (audience === "STUDENTS" && selected.size === 0) return t.err.studentsRequired;
    if (!body.trim()) return t.err.bodyRequired;
    return "";
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      await teacherPortalApi.post(
        "/teacher-portal/messages",
        {
          class_id: Number(classId),
          audience,
          student_ids: audience === "STUDENTS" ? [...selected] : undefined,
          title: title.trim() || undefined,
          body: body.trim(),
          send_sms: smsEnabled && sendSms,
        },
        { silent: true },
      );
      toast.push("success", t.sent);
      setTitle("");
      setBody("");
      setSendSms(false);
      onSent();
      onClose();
    } catch (err) {
      const code = errorCode(err);
      const data = errorData(err);
      const remaining = Number(data?.remaining ?? (data?.data as Record<string, unknown> | undefined)?.remaining);
      const msg =
        code === "SMS_DAILY_LIMIT"
          ? Number.isFinite(remaining) && remaining > 0
            ? t.err.SMS_DAILY_LIMIT_LEFT(n(remaining))
            : t.err.SMS_DAILY_LIMIT
          : code === "MESSAGING_DISABLED"
            ? t.err.MESSAGING_DISABLED
            : code === "SMS_DISABLED"
              ? t.err.SMS_DISABLED
              : errorMessage(err) || t.err.bodyRequired;
      setError(msg);
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.compose} maxWidthClassName="max-w-2xl">
      {!options ? (
        <LoadingBlock />
      ) : !options.enabled ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          {t.disabled}
        </p>
      ) : confirming ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-semibold">{t.confirmTitle}</p>
            <p className="mt-1">{t.confirmBody(n(recipientCount))}</p>
            {sendSms && smsEnabled && <p className="mt-1">{t.confirmSms(n(smsCount))}</p>}
          </div>
          <div className="rounded-xl border p-3 text-sm text-slate-700">
            {title.trim() && <p className="font-semibold text-slate-900">{title.trim()}</p>}
            <p className="whitespace-pre-wrap">{body.trim()}</p>
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={sending}>
              {tt.cancel}
            </Button>
            <Button onClick={() => void send()} disabled={sending} className="!bg-emerald-600 hover:!bg-emerald-700">
              {sending ? t.sending : t.send}
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const problem = check();
            setError(problem);
            if (!problem) setConfirming(true);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="msg-class">
                {t.class}
              </label>
              <select id="msg-class" className={inputCls} value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="">{t.selectClass}</option>
                {classes.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {c.className}
                    {c.divisionName ? ` (${c.divisionName})` : ""} · {n(c.studentCount)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className={labelCls}>{t.audience}</span>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t.audience}>
                {(["CLASS", "STUDENTS"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={audience === key}
                    onClick={() => setAudience(key)}
                    className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${
                      audience === key
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {key === "CLASS" ? t.wholeClass : t.selectedStudents}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {audience === "STUDENTS" && classId && (
            <div className="rounded-xl border">
              <div className="flex flex-wrap items-center gap-2 border-b p-2">
                <div className="relative min-w-0 flex-1">
                  <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    className={`${inputCls} ps-9 !py-2`}
                    placeholder={t.search}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="rounded-lg border px-3 py-2 text-sm font-medium text-slate-700"
                  onClick={() => setSelected(new Set([...selected, ...filtered.map((s) => s.studentId)]))}
                >
                  {t.selectAll}
                </button>
                <button
                  type="button"
                  className="rounded-lg border px-3 py-2 text-sm font-medium text-slate-700"
                  onClick={() => setSelected(new Set())}
                >
                  {t.clearAll}
                </button>
              </div>
              {!students ? (
                <LoadingBlock />
              ) : (
                <ul className="max-h-64 divide-y overflow-y-auto">
                  {filtered.map((s) => (
                    <li key={s.studentId}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-emerald-600"
                          checked={selected.has(s.studentId)}
                          onChange={() => toggle(s.studentId)}
                        />
                        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-xs text-slate-500">
                          {s.photo ? <img src={s.photo} alt="" className="h-full w-full object-cover" /> : s.nameBn.slice(0, 1)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">
                            {s.roll != null && s.roll !== "" && <span className="me-1.5 text-slate-500">{n(s.roll)}.</span>}
                            {s.nameBn}
                          </span>
                          {s.guardianPhone && (
                            <span className="block text-xs text-slate-500" dir="ltr">
                              {n(s.guardianPhone)}
                            </span>
                          )}
                        </span>
                        {!s.hasPortal && (
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                            {t.noPortal}
                          </span>
                        )}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <p className="border-t px-3 py-2 text-xs text-slate-600">
                {t.selectedCount(n(selected.size), n(students?.length || 0))}
              </p>
            </div>
          )}

          <div>
            <label className={labelCls} htmlFor="msg-title">
              {t.subject}
            </label>
            <input
              id="msg-title"
              className={inputCls}
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700" htmlFor="msg-body">
                {t.body}
              </label>
              <span className={`text-xs ${body.length >= MESSAGE_MAX ? "text-rose-600" : "text-slate-500"}`}>
                {t.counter(n(body.length), n(MESSAGE_MAX))}
              </span>
            </div>
            <textarea
              id="msg-body"
              rows={5}
              maxLength={MESSAGE_MAX}
              className={inputCls}
              placeholder={t.bodyPlaceholder}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          {smsEnabled && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-emerald-600"
                    checked={sendSms}
                    disabled={smsLeft === 0}
                    onChange={(e) => setSendSms(e.target.checked)}
                  />
                  <MessageSquareText size={17} className="text-slate-500" />
                  {t.sendSms}
                </label>
                <span className="flex flex-wrap gap-1.5 text-xs">
                  <span className={`rounded-full px-2 py-0.5 ${smsLeft === 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                    {smsLeft == null ? t.smsUnlimited : t.smsLeft(n(smsLeft))}
                  </span>
                  {options.smsBalance != null && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t.smsBalance(n(options.smsBalance))}</span>
                  )}
                </span>
              </div>
              {sendSms && (
                <>
                  <p className="text-xs text-slate-600">
                    {t.smsHint(n(seg.length), n(seg.capacity), n(Math.max(1, seg.segments)))}
                  </p>
                  <p className="text-xs text-slate-500">{t.smsPrefixNote}</p>
                  {overLimit && <p className="text-xs font-medium text-rose-600">{t.smsOverLimit}</p>}
                </>
              )}
            </div>
          )}

          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {tt.cancel}
            </Button>
            <Button type="submit" disabled={overLimit} className="!bg-emerald-600 hover:!bg-emerald-700">
              {t.send}
              {recipientCount > 0 ? ` (${n(recipientCount)})` : ""}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
