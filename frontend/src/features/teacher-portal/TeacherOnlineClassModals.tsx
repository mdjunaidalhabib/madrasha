import { useEffect, useMemo, useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { teacherOnlineMsgText } from "./teacherOnlineMsg.text";
import {
  errorCode,
  errorMessage,
  fromDhakaParts,
  meetingUrlError,
  todayDhaka,
  toDhakaParts,
  type OnlineAttendanceRow,
  type OnlineAttendanceStatus,
  type OnlineClassOptions,
  type OnlinePlatform,
  type TeacherOnlineClass,
} from "./teacherOnlineMsg.types";
import { LoadingBlock } from "./TeacherUi";

const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200";
const labelCls = "mb-1 block text-sm font-medium text-slate-700";
const DURATIONS = [30, 45, 60, 90];
const PLATFORMS: OnlinePlatform[] = ["GOOGLE_MEET", "ZOOM", "OTHER"];

function FieldError({ text }: { text?: string }) {
  return text ? <p className="mt-1 text-sm text-rose-600">{text}</p> : null;
}

// ── Create / edit ──────────────────────────────────────────────────────────
export function OnlineClassFormModal({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: TeacherOnlineClass | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useText(teacherOnlineMsgText);
  const f = t.oc;
  const lang = useLang();
  const toast = useToastStore();
  const [options, setOptions] = useState<OnlineClassOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    classId: "",
    bookId: "",
    title: "",
    platform: "GOOGLE_MEET" as OnlinePlatform,
    meetingUrl: "",
    meetingPassword: "",
    date: todayDhaka(),
    time: "",
    duration: 45,
    smsReminder: false,
    repeat: false,
    until: "",
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editing) {
      const parts = toDhakaParts(editing.startsAt);
      setForm({
        classId: String(editing.classId || ""),
        bookId: editing.bookId ? String(editing.bookId) : "",
        title: editing.title || "",
        platform: editing.platform,
        meetingUrl: editing.meetingUrl || "",
        meetingPassword: editing.meetingPassword || "",
        date: parts.date,
        time: parts.time,
        duration: editing.durationMinutes || 45,
        smsReminder: false,
        repeat: false,
        until: "",
      });
    } else {
      setForm((prev) => ({ ...prev, title: "", meetingUrl: "", meetingPassword: "", time: "", repeat: false, until: "" }));
    }
    setLoadingOptions(true);
    teacherPortalApi
      .get("/teacher-portal/online-classes/options", { silent: true })
      .then((res) => setOptions(unwrap<OnlineClassOptions>(res)))
      .catch(() => setOptions({ canCreate: false, classes: [] }))
      .finally(() => setLoadingOptions(false));
  }, [open, editing]);

  const classes = useMemo(() => options?.classes || [], [options]);
  const selectedClass = classes.find((c) => String(c.classId) === form.classId);
  // The edited row's class may be one the admin assigned outside the options list.
  const classChoices =
    editing && !selectedClass && editing.classId
      ? [...classes, { classId: editing.classId, className: editing.className || "", books: [] }]
      : classes;
  const books = selectedClass?.books || (editing && editing.bookId ? [{ bookId: editing.bookId, bookName: editing.bookName || "" }] : []);
  const durations = DURATIONS.includes(form.duration) ? DURATIONS : [...DURATIONS, form.duration].sort((a, b) => a - b);

  // Single class / book: preselect it.
  useEffect(() => {
    if (!open || editing || form.classId || classes.length !== 1) return;
    setForm((prev) => ({ ...prev, classId: String(classes[0].classId) }));
  }, [open, editing, classes, form.classId]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!form.classId) next.classId = f.err.classRequired;
    const url = form.meetingUrl.trim();
    if (!url) next.meetingUrl = f.err.urlRequired;
    else {
      const e = meetingUrlError(url, form.platform);
      if (e) next.meetingUrl = e === "meet" ? f.err.urlMeet : e === "zoom" ? f.err.urlZoom : f.err.urlInvalid;
    }
    if (!form.date || !form.time) next.date = f.err.dateRequired;
    else if (new Date(fromDhakaParts(form.date, form.time)).getTime() + form.duration * 60_000 < Date.now())
      next.date = f.err.pastTime;
    if (!editing && form.repeat && (!form.until || form.until <= form.date)) next.until = f.err.untilRequired;
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    if (saving || !validate()) return;
    setSaving(true);
    const body: Record<string, unknown> = {
      class_id: Number(form.classId),
      book_id: form.bookId ? Number(form.bookId) : null,
      title: form.title.trim() || null,
      platform: form.platform,
      meeting_url: form.meetingUrl.trim(),
      meeting_password: form.meetingPassword.trim() || null,
      starts_at: fromDhakaParts(form.date, form.time),
      // Dhaka wall-clock parts too, for the admin create's date/start_time shape.
      date: form.date,
      start_time: form.time,
      duration_minutes: form.duration,
      sms_reminder: form.smsReminder,
    };
    if (!editing && form.repeat) body.repeat = { weekly: true, until: form.until };
    try {
      if (editing) await teacherPortalApi.patch(`/teacher-portal/online-classes/${editing.id}`, body, { silent: true });
      else await teacherPortalApi.post("/teacher-portal/online-classes", body, { silent: true });
      toast.push("success", editing ? f.updated : f.created);
      onSaved();
      onClose();
    } catch (err) {
      const code = errorCode(err);
      toast.push(
        "error",
        code === "ONLINE_CLASS_CREATE_DISABLED"
          ? f.err.createDisabled
          : code === "TEACHER_NOT_ASSIGNED"
            ? f.err.notAssigned
            : errorMessage(err) || f.err.urlInvalid,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? f.formEdit : f.formNew} maxWidthClassName="max-w-lg">
      {loadingOptions && !options ? (
        <LoadingBlock />
      ) : !editing && classes.length === 0 ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{f.noClasses}</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          noValidate
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="oc-class">
                {f.class}
              </label>
              <select
                id="oc-class"
                className={inputCls}
                value={form.classId}
                onChange={(e) => setForm((prev) => ({ ...prev, classId: e.target.value, bookId: "" }))}
              >
                <option value="">{f.selectClass}</option>
                {classChoices.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {c.className}
                    {"divisionName" in c && c.divisionName ? ` (${c.divisionName})` : ""}
                  </option>
                ))}
              </select>
              <FieldError text={errors.classId} />
            </div>
            <div>
              <label className={labelCls} htmlFor="oc-book">
                {f.book}
              </label>
              <select id="oc-book" className={inputCls} value={form.bookId} onChange={(e) => set("bookId", e.target.value)}>
                <option value="">{books.length ? f.selectBook : f.noBook}</option>
                {books.map((b) => (
                  <option key={b.bookId} value={b.bookId}>
                    {b.bookName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="oc-title">
              {f.topic}
            </label>
            <input
              id="oc-title"
              className={inputCls}
              maxLength={200}
              value={form.title}
              placeholder={f.topicPlaceholder}
              onChange={(e) => set("title", e.target.value)}
            />
          </div>
          <div>
            <span className={labelCls}>{f.platformLabel}</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={f.platformLabel}>
              {PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={form.platform === p}
                  onClick={() => set("platform", p)}
                  className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${
                    form.platform === p
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {t.platform[p]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="oc-url">
              {f.meetingUrl}
            </label>
            <input
              id="oc-url"
              type="url"
              inputMode="url"
              dir="ltr"
              className={inputCls}
              maxLength={500}
              value={form.meetingUrl}
              placeholder={
                form.platform === "GOOGLE_MEET"
                  ? "https://meet.google.com/abc-defg-hij"
                  : form.platform === "ZOOM"
                    ? "https://us05web.zoom.us/j/1234567890"
                    : "https://..."
              }
              onChange={(e) => set("meetingUrl", e.target.value)}
              onBlur={() => form.meetingUrl && validate()}
            />
            <FieldError text={errors.meetingUrl} />
          </div>
          <div>
            <label className={labelCls} htmlFor="oc-pass">
              {f.meetingPassword}
            </label>
            <input
              id="oc-pass"
              dir="ltr"
              className={inputCls}
              maxLength={100}
              value={form.meetingPassword}
              onChange={(e) => set("meetingPassword", e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="oc-date">
                {f.date}
              </label>
              <input
                id="oc-date"
                type="date"
                className={inputCls}
                min={editing ? undefined : todayDhaka()}
                value={form.date}
                onChange={(e) => set("date", e.target.value)}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="oc-time">
                {f.startTime}
              </label>
              <input
                id="oc-time"
                type="time"
                className={inputCls}
                value={form.time}
                onChange={(e) => set("time", e.target.value)}
              />
            </div>
          </div>
          <FieldError text={errors.date} />
          <div>
            <span className={labelCls}>{f.duration}</span>
            <div className="flex flex-wrap gap-2">
              {durations.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={form.duration === d}
                  onClick={() => set("duration", d)}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                    form.duration === d
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {f.minutes(localizeDigits(d, lang))}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-5 w-5 accent-emerald-600"
              checked={form.smsReminder}
              onChange={(e) => set("smsReminder", e.target.checked)}
            />
            {f.smsReminder}
          </label>
          {!editing && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <label className="flex items-center gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-emerald-600"
                  checked={form.repeat}
                  onChange={(e) => set("repeat", e.target.checked)}
                />
                {f.repeatWeekly}
              </label>
              {form.repeat && (
                <div>
                  <label className={labelCls} htmlFor="oc-until">
                    {f.repeatUntil}
                  </label>
                  <input
                    id="oc-until"
                    type="date"
                    className={inputCls}
                    min={form.date}
                    value={form.until}
                    onChange={(e) => set("until", e.target.value)}
                  />
                  <FieldError text={errors.until} />
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              {t.cancel}
            </Button>
            <Button type="submit" disabled={saving} className="!bg-emerald-600 hover:!bg-emerald-700">
              {saving ? t.saving : t.save}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ── Cancel ─────────────────────────────────────────────────────────────────
export function CancelClassModal({
  item,
  onClose,
  onDone,
}: {
  item: TeacherOnlineClass | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(teacherOnlineMsgText);
  const toast = useToastStore();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setReason(""), [item]);
  const submit = async () => {
    if (!item || saving) return;
    setSaving(true);
    try {
      await teacherPortalApi.post(`/teacher-portal/online-classes/${item.id}/cancel`, { reason: reason.trim() || undefined });
      toast.push("success", t.oc.cancelDone);
      onDone();
      onClose();
    } catch {
      // toasted by the interceptor
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={!!item} onClose={onClose} title={t.oc.cancelTitle} maxWidthClassName="max-w-md">
      <p className="text-sm text-slate-600">{t.oc.cancelHint}</p>
      <label className={`${labelCls} mt-4`} htmlFor="oc-cancel-reason">
        {t.oc.cancelReason}
      </label>
      <textarea
        id="oc-cancel-reason"
        rows={3}
        maxLength={300}
        className={inputCls}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t.close}
        </Button>
        <Button variant="danger" onClick={() => void submit()} disabled={saving}>
          {saving ? t.saving : t.oc.cancelConfirm}
        </Button>
      </div>
    </Modal>
  );
}

// ── Recording link ─────────────────────────────────────────────────────────
export function RecordingModal({
  item,
  onClose,
  onDone,
}: {
  item: TeacherOnlineClass | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(teacherOnlineMsgText);
  const toast = useToastStore();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setUrl(item?.recordingUrl || "");
    setError("");
  }, [item]);
  const submit = async () => {
    if (!item || saving) return;
    const value = url.trim();
    if (value && meetingUrlError(value, "OTHER")) {
      setError(t.oc.err.urlInvalid);
      return;
    }
    setSaving(true);
    try {
      await teacherPortalApi.put(`/teacher-portal/online-classes/${item.id}/recording`, { recording_url: value || null });
      toast.push("success", t.oc.recordingSaved);
      onDone();
      onClose();
    } catch {
      // toasted by the interceptor
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={!!item} onClose={onClose} title={t.oc.editRecording} maxWidthClassName="max-w-md">
      <label className={labelCls} htmlFor="oc-recording">
        {t.oc.recordingUrl}
      </label>
      <input
        id="oc-recording"
        type="url"
        inputMode="url"
        dir="ltr"
        className={inputCls}
        placeholder="https://youtu.be/..."
        maxLength={500}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <FieldError text={error} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t.close}
        </Button>
        <Button onClick={() => void submit()} disabled={saving} className="!bg-emerald-600 hover:!bg-emerald-700">
          {saving ? t.saving : t.save}
        </Button>
      </div>
    </Modal>
  );
}

// ── Manual attendance ──────────────────────────────────────────────────────
const STATUS_ON: Record<OnlineAttendanceStatus, string> = {
  PRESENT: "border-emerald-600 bg-emerald-600 text-white",
  LATE: "border-amber-500 bg-amber-500 text-white",
  ABSENT: "border-rose-600 bg-rose-600 text-white",
};

export function AttendanceModal({
  item,
  onClose,
  onDone,
}: {
  item: TeacherOnlineClass | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(teacherOnlineMsgText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const toast = useToastStore();
  const [rows, setRows] = useState<OnlineAttendanceRow[] | null>(null);
  const [marks, setMarks] = useState<Record<number, OnlineAttendanceStatus>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setRows(null);
    setMarks({});
    teacherPortalApi
      .get(`/teacher-portal/online-classes/${item.id}/attendance`)
      .then((res) => {
        const data = unwrap<{ students: OnlineAttendanceRow[] }>(res);
        const list = data?.students || [];
        setRows(list);
        const init: Record<number, OnlineAttendanceStatus> = {};
        for (const r of list) if (r.status) init[r.studentId] = r.status;
        setMarks(init);
      })
      .catch(() => setRows([]));
  }, [item]);

  const changed = (rows || []).filter((r) => marks[r.studentId] && marks[r.studentId] !== r.status);
  const submit = async () => {
    if (!item || saving || changed.length === 0) return;
    setSaving(true);
    try {
      await teacherPortalApi.put(`/teacher-portal/online-classes/${item.id}/attendance`, {
        entries: changed.map((r) => ({ student_id: r.studentId, status: marks[r.studentId] })),
      });
      toast.push("success", t.oc.attendanceSaved);
      onDone();
      onClose();
    } catch {
      // toasted by the interceptor
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={!!item} onClose={onClose} title={t.oc.attendanceTitle} maxWidthClassName="max-w-2xl">
      {item && (
        <p className="mb-3 text-sm text-slate-600">
          {[item.bookName || item.title, item.className].filter(Boolean).join(" · ")}
        </p>
      )}
      {!rows ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">{t.oc.noStudents}</p>
      ) : (
        <>
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700"
              onClick={() => setMarks(Object.fromEntries(rows.map((r) => [r.studentId, "PRESENT" as const])))}
            >
              {t.oc.allPresent}
            </button>
          </div>
          <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-xl border">
            {rows.map((r) => (
              <li key={r.studentId} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {r.roll != null && r.roll !== "" && (
                      <span className="me-2 text-sm text-slate-500">
                        {t.oc.roll} {n(r.roll)}
                      </span>
                    )}
                    {r.nameBn}
                  </p>
                  {r.joinedAt && (
                    <p className="text-xs text-slate-500">
                      {t.oc.joinedAt}: {n(toDhakaParts(r.joinedAt).time)}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:w-72 sm:shrink-0" role="radiogroup" aria-label={r.nameBn}>
                  {(["PRESENT", "LATE", "ABSENT"] as const).map((key) => {
                    const on = marks[r.studentId] === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setMarks((prev) => ({ ...prev, [r.studentId]: key }))}
                        className={`rounded-lg border px-2 py-2 text-sm font-medium transition ${
                          on ? STATUS_ON[key] : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {t.oc.status[key]}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t.close}
        </Button>
        <Button
          onClick={() => void submit()}
          disabled={saving || changed.length === 0}
          className="!bg-emerald-600 hover:!bg-emerald-700"
        >
          {saving ? t.saving : t.save}
        </Button>
      </div>
    </Modal>
  );
}
