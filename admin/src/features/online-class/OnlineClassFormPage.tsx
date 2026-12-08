import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CalendarCheck2, CheckCircle2, Link2, Loader2, Lock, SearchX, Video } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { onlineClassApi } from "../../services/onlineClassApi";
import { onlineClassText } from "./onlineClass.text";
import {
  addDaysKey,
  daysBetweenKeys,
  dhakaDateKey,
  dhakaTimeKey,
  formatDayDate,
  formatKeyDate,
  formatTime,
  formatTimeKey,
  meetingUrlError,
  weekdayOfKey,
} from "./onlineClassFormat";
import type { CreateBody, FormOptions, OnlineClassDetail, Platform, PreviewResponse, UpdateBody } from "./onlineClass.types";
import { EmptyPanel, PageHeading, SelectField, ToggleSwitch } from "./components/OnlineClassBits";
import { useOnlineClassPerms } from "./components/onlineClassHooks";
import GuardianPreviewCard from "./components/GuardianPreviewCard";
import { btn, field, panel } from "./components/ui";

type FormState = {
  class_id: string;
  section_id: string;
  book_id: string;
  teacher_id: string;
  title: string;
  mode: "ONCE" | "WEEKLY";
  date: string;
  weekdays: number[];
  start_date: string;
  end_date: string;
  start_time: string;
  duration: number;
  platform: Platform;
  meeting_url: string;
  meeting_password: string;
  sms_reminder: boolean;
  push_reminder: boolean;
  auto_attendance: boolean;
  purdah_notice: boolean;
};

type ErrorKey =
  | "class_id"
  | "book_id"
  | "teacher_id"
  | "date"
  | "weekdays"
  | "start_date"
  | "end_date"
  | "start_time"
  | "duration"
  | "meeting_url";

const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
const DURATIONS = [15, 20, 30, 40, 45, 50, 60, 75, 90, 120, 150, 180, 240];
const MAX_RANGE_DAYS = 180;
const MAX_CLASSES = 200;
const PREVIEW_DEBOUNCE_MS = 600;
const PREVIEW_URL: Record<Platform, string> = {
  GOOGLE_MEET: "https://meet.google.com/aaa-bbbb-ccc",
  ZOOM: "https://zoom.us/j/1000000000",
  OTHER: "https://example.com/live",
};
const URL_PLACEHOLDER: Record<Platform, string> = {
  GOOGLE_MEET: "https://meet.google.com/abc-defg-hij",
  ZOOM: "https://us05web.zoom.us/j/1234567890",
  OTHER: "https://...",
};

const emptyForm = (): FormState => {
  const today = dhakaDateKey();
  return {
    class_id: "",
    section_id: "",
    book_id: "",
    teacher_id: "",
    title: "",
    mode: "ONCE",
    date: today,
    weekdays: [],
    start_date: today,
    end_date: addDaysKey(today, 30),
    start_time: "",
    duration: 45,
    platform: "GOOGLE_MEET",
    meeting_url: "",
    meeting_password: "",
    sms_reminder: true,
    push_reminder: true,
    auto_attendance: true,
    purdah_notice: false,
  };
};

const fromDetail = (cls: OnlineClassDetail): FormState => ({
  ...emptyForm(),
  class_id: String(cls.class_id),
  section_id: cls.section_id ? String(cls.section_id) : "",
  book_id: cls.book_id ? String(cls.book_id) : "",
  teacher_id: cls.teacher_id ? String(cls.teacher_id) : "",
  title: cls.title ?? "",
  mode: "ONCE",
  date: dhakaDateKey(cls.starts_at),
  start_time: dhakaTimeKey(cls.starts_at),
  duration: cls.duration_minutes,
  platform: cls.platform,
  meeting_url: cls.meeting_url,
  meeting_password: cls.meeting_password ?? "",
  sms_reminder: cls.sms_reminder,
  push_reminder: cls.push_reminder,
  auto_attendance: cls.auto_attendance,
  purdah_notice: cls.purdah_notice,
});

/** Weekly dates between start and end on the picked weekdays (client estimate). */
function countWeekly(start: string, end: string, weekdays: number[]): number {
  const span = daysBetweenKeys(start, end);
  if (span < 0 || !weekdays.length) return 0;
  let count = 0;
  for (let i = 0; i <= Math.min(span, MAX_RANGE_DAYS + 7); i += 1) {
    if (weekdays.includes(weekdayOfKey(addDaysKey(start, i)))) count += 1;
  }
  return count;
}

const toBody = (f: FormState): CreateBody => ({
  class_id: Number(f.class_id),
  // No section model on the backend yet (sections: [] always) - a non-null id is rejected.
  section_id: f.section_id ? Number(f.section_id) : null,
  book_id: f.book_id ? Number(f.book_id) : null,
  teacher_id: f.teacher_id ? Number(f.teacher_id) : null,
  title: f.title.trim() || null,
  platform: f.platform,
  meeting_url: f.meeting_url.trim(),
  meeting_password: f.meeting_password.trim() || null,
  duration_minutes: f.duration,
  mode: f.mode,
  ...(f.mode === "ONCE" ? { date: f.date } : { weekdays: [...f.weekdays].sort(), start_date: f.start_date, end_date: f.end_date }),
  start_time: f.start_time,
  sms_reminder: f.sms_reminder,
  push_reminder: f.push_reminder,
  auto_attendance: f.auto_attendance,
  purdah_notice: f.purdah_notice,
});

export default function OnlineClassFormPage() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const isEdit = editId !== null;
  const t = useText(onlineClassText);
  const lang = useLang();
  const navigate = useNavigate();
  const { canManage } = useOnlineClassPerms();
  const num = (n: number) => localizeDigits(n, lang);

  const [options, setOptions] = useState<FormOptions>({ classes: [], teachers: [] });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [initial, setInitial] = useState<FormState | null>(null);
  const [existing, setExisting] = useState<OnlineClassDetail | null>(null);
  const [loadingClass, setLoadingClass] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  const [applySeries, setApplySeries] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<ErrorKey, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    onlineClassApi
      .formOptions()
      .then(setOptions)
      .catch(() => undefined)
      .finally(() => setOptionsLoading(false));
  }, []);

  useEffect(() => {
    if (!isEdit || !editId) return;
    setLoadingClass(true);
    onlineClassApi
      .get(editId)
      .then((cls) => {
        const next = fromDetail(cls);
        setExisting(cls);
        setForm(next);
        setInitial(next);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoadingClass(false));
  }, [editId, isEdit]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const touch = (key: ErrorKey) => setTouched((prev) => ({ ...prev, [key]: true }));

  const selectedClass = options.classes.find((cls) => String(cls.id) === form.class_id);
  const sections = selectedClass?.sections ?? [];
  const books = selectedClass?.books ?? [];
  const bookName = books.find((b) => String(b.id) === form.book_id)?.name ?? existing?.book_name ?? "";
  const teacherName = options.teachers.find((x) => String(x.id) === form.teacher_id)?.name ?? "";
  const sectionName = sections.find((s) => String(s.id) === form.section_id)?.name ?? "";
  const classLabel = selectedClass ? (sectionName ? `${selectedClass.name} (${sectionName})` : selectedClass.name) : "";

  const localCount = form.mode === "ONCE" ? (form.date ? 1 : 0) : countWeekly(form.start_date, form.end_date, form.weekdays);

  const errors = useMemo(() => {
    const e: Partial<Record<ErrorKey, string>> = {};
    const today = dhakaDateKey();
    if (!form.class_id) e.class_id = t.form.err.classRequired;
    // Book/teacher are required for new classes; an older class saved without them stays editable.
    if (!isEdit && form.class_id && books.length > 0 && !form.book_id) e.book_id = t.form.err.bookRequired;
    if (!isEdit && options.teachers.length > 0 && !form.teacher_id) e.teacher_id = t.form.err.teacherRequired;
    if (form.mode === "ONCE") {
      if (!form.date) e.date = t.form.err.dateRequired;
      else if (!isEdit && form.date < today) e.date = t.form.err.datePast;
    } else {
      if (!form.weekdays.length) e.weekdays = t.form.err.weekdaysRequired;
      if (!form.start_date) e.start_date = t.form.err.startDateRequired;
      else if (form.start_date < today) e.start_date = t.form.err.datePast;
      if (!form.end_date) e.end_date = t.form.err.endDateRequired;
      else if (form.start_date && form.end_date < form.start_date) e.end_date = t.form.err.endBeforeStart;
      else if (form.start_date && daysBetweenKeys(form.start_date, form.end_date) > MAX_RANGE_DAYS) e.end_date = t.form.err.rangeTooLong;
      if (!e.weekdays && !e.end_date && !e.start_date) {
        if (localCount > MAX_CLASSES) e.weekdays = t.form.err.tooMany;
        else if (localCount === 0) e.weekdays = t.form.err.noneToCreate;
      }
    }
    if (!/^\d{2}:\d{2}$/.test(form.start_time)) e.start_time = t.form.err.timeRequired;
    if (!(form.duration >= 15 && form.duration <= 240)) e.duration = t.form.err.durationRange;
    const urlErr = meetingUrlError(form.meeting_url, form.platform);
    if (urlErr) e.meeting_url = t.form.err[urlErr];
    return e;
  }, [form, books.length, options.teachers.length, isEdit, localCount, t]);

  const showError = (key: ErrorKey) => (submitted || touched[key] ? errors[key] : undefined);

  // Debounced server preview (count + conflicts) - create mode only.
  const scheduleReady = !errors.class_id && !errors.date && !errors.weekdays && !errors.start_date && !errors.end_date && !errors.start_time && !errors.duration;
  const previewKey = JSON.stringify({ ...toBody(form), meeting_url: "", meeting_password: null });
  useEffect(() => {
    if (isEdit || !scheduleReady) {
      previewAbort.current?.abort();
      setPreview(null);
      setPreviewLoading(false);
      return;
    }
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      previewAbort.current?.abort();
      const controller = new AbortController();
      previewAbort.current = controller;
      const body = toBody(form);
      // The link is typed after the schedule - preview only needs a valid-looking one.
      if (meetingUrlError(body.meeting_url, body.platform)) body.meeting_url = PREVIEW_URL[body.platform];
      onlineClassApi
        .preview(body, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setPreview(res);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPreview(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setPreviewLoading(false);
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, isEdit, scheduleReady]);

  useEffect(() => () => previewAbort.current?.abort(), []);

  const totalCount = preview?.count ?? localCount;

  const changeClass = (value: string) => {
    setForm((f) => ({ ...f, class_id: value, section_id: "", book_id: "" }));
    touch("class_id");
  };

  const toggleWeekday = (day: number) => {
    setForm((f) => ({ ...f, weekdays: f.weekdays.includes(day) ? f.weekdays.filter((d) => d !== day) : [...f.weekdays, day] }));
    touch("weekdays");
  };

  const buildPatch = (): UpdateBody => {
    if (!initial) return {};
    const body = toBody(form);
    const before = toBody(initial);
    const patch: UpdateBody = {};
    const keys: (keyof UpdateBody)[] = [
      "class_id",
      "section_id",
      "book_id",
      "teacher_id",
      "title",
      "platform",
      "meeting_url",
      "meeting_password",
      "duration_minutes",
      "sms_reminder",
      "push_reminder",
      "auto_attendance",
      "purdah_notice",
    ];
    for (const key of keys) {
      const a = (body as unknown as Record<string, unknown>)[key];
      const b = (before as unknown as Record<string, unknown>)[key];
      if (a !== b) (patch as Record<string, unknown>)[key] = a;
    }
    if (form.date !== initial.date || form.start_time !== initial.start_time) {
      patch.date = form.date;
      patch.start_time = form.start_time;
    }
    return patch;
  };

  const submit = async () => {
    setSubmitted(true);
    if (Object.keys(errors).length) {
      useToastStore.getState().show(t.form.err.fix, "error");
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    try {
      if (isEdit && editId) {
        const patch = buildPatch();
        if (!Object.keys(patch).length) {
          useToastStore.getState().show(t.form.noChanges, "info");
          setSaving(false);
          return;
        }
        if (existing?.series_id && applySeries) patch.apply_to_series = true;
        await onlineClassApi.update(editId, patch);
        useToastStore.getState().show(t.form.updated, "success");
        navigate(`/online-classes/${editId}`);
      } else {
        const res = await onlineClassApi.create(toBody(form));
        useToastStore.getState().show(t.form.created(num(res?.created ?? totalCount)), "success");
        if (res?.created === 1 && res.ids?.[0]) navigate(`/online-classes/${res.ids[0]}`);
        else navigate(form.mode === "ONCE" && form.date === dhakaDateKey() ? "/online-classes" : "/online-classes?tab=upcoming");
      }
    } catch {
      // interceptor shows the server's message
    } finally {
      setSaving(false);
    }
  };

  if (!canManage) {
    return (
      <div className={`${panel} mx-auto max-w-xl`}>
        <EmptyPanel icon={Lock} title={t.detail.readOnly} />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={`${panel} mx-auto max-w-xl`}>
        <EmptyPanel
          icon={SearchX}
          title={t.form.notFound}
          action={
            <Link to="/online-classes" className={btn.secondary}>
              {t.form.backToList}
            </Link>
          }
        />
      </div>
    );
  }

  const busy = loadingClass || optionsLoading;
  const durations = DURATIONS.includes(form.duration) ? DURATIONS : [...DURATIONS, form.duration].sort((a, b) => a - b);
  const hasConflicts = !!preview && preview.conflicts.length > 0;

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-8">
      <PageHeading
        backTo={isEdit && editId ? `/online-classes/${editId}` : "/online-classes"}
        backLabel={isEdit ? t.common.details : t.detail.back}
        title={isEdit ? t.form.titleEdit : t.form.titleNew}
        subtitle={isEdit ? t.form.subtitleEdit : t.form.subtitleNew}
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <form
          className="min-w-0 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {/* 1. Class info */}
          <Section step={1} title={t.form.sections.info} busy={busy}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t.form.cls} required error={showError("class_id")}>
                <SelectField value={form.class_id} onChange={changeClass} invalid={!!showError("class_id")} ariaLabel={t.form.cls}>
                  <option value="">{t.form.select}</option>
                  {options.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </SelectField>
              </Field>
              {sections.length > 0 && (
                <Field label={t.form.section} optional={t.form.optional}>
                  <SelectField value={form.section_id} onChange={(v) => set("section_id", v)} ariaLabel={t.form.section}>
                    <option value="">{t.form.allSections}</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </SelectField>
                </Field>
              )}
              <Field
                label={t.form.book}
                required={!isEdit && books.length > 0}
                error={showError("book_id")}
                hint={!selectedClass ? t.form.selectClassFirst : books.length === 0 ? t.form.noBooks : t.form.bookHint}
              >
                <SelectField
                  value={form.book_id}
                  onChange={(v) => {
                    set("book_id", v);
                    touch("book_id");
                  }}
                  disabled={!selectedClass || books.length === 0}
                  invalid={!!showError("book_id")}
                  ariaLabel={t.form.book}
                >
                  <option value="">{t.form.select}</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </SelectField>
              </Field>
              <Field label={t.form.teacher} required={!isEdit && options.teachers.length > 0} error={showError("teacher_id")}>
                <SelectField
                  value={form.teacher_id}
                  onChange={(v) => {
                    set("teacher_id", v);
                    touch("teacher_id");
                  }}
                  invalid={!!showError("teacher_id")}
                  ariaLabel={t.form.teacher}
                >
                  <option value="">{t.form.select}</option>
                  {options.teachers.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </SelectField>
              </Field>
              <div className={sections.length > 0 ? "sm:col-span-2" : ""}>
                <Field label={t.form.topic} optional={t.form.optional}>
                  <input
                    type="text"
                    value={form.title}
                    maxLength={150}
                    onChange={(e) => set("title", e.target.value)}
                    placeholder={t.form.topicPlaceholder}
                    className={field.input}
                  />
                </Field>
              </div>
            </div>
          </Section>

          {/* 2. Schedule */}
          <Section step={2} title={t.form.sections.schedule} busy={busy}>
            {isEdit ? (
              existing?.series_id && (
                <div className="mb-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                  <CalendarCheck2 size={16} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
                  {t.form.seriesNotice}
                </div>
              )
            ) : (
              <div role="radiogroup" aria-label={t.form.sections.schedule} className="mb-4 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                {(["ONCE", "WEEKLY"] as const).map((mode) => {
                  const active = form.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => set("mode", mode)}
                      className={`h-10 rounded-lg px-4 text-sm transition ${
                        active ? "bg-white font-semibold text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200" : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      }`}
                    >
                      {mode === "ONCE" ? t.form.modeOnce : t.form.modeWeekly}
                    </button>
                  );
                })}
              </div>
            )}

            {form.mode === "WEEKLY" && !isEdit && (
              <div className="mb-4">
                <div className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">{t.form.weekdaysLabel}</div>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t.form.weekdaysLabel}>
                  {WEEK_ORDER.map((day) => {
                    const active = form.weekdays.includes(day);
                    const weekend = day === 5;
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleWeekday(day)}
                        className={`h-11 min-w-[64px] rounded-full px-4 text-[15px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                          active
                            ? "bg-teal-700 font-semibold text-white shadow-sm shadow-teal-900/20 dark:bg-teal-600"
                            : weekend
                              ? "border border-slate-200 bg-slate-100 text-slate-500 hover:border-teal-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500"
                              : "border border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-teal-700 dark:hover:text-teal-200"
                        }`}
                      >
                        {t.common.weekdaysShort[day]}
                      </button>
                    );
                  })}
                </div>
                {showError("weekdays") && <p className={`${field.error} mt-2`}>{showError("weekdays")}</p>}
              </div>
            )}

            <div className={`grid grid-cols-2 gap-4 ${form.mode === "WEEKLY" && !isEdit ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
              {form.mode === "ONCE" || isEdit ? (
                <Field label={t.form.date} required error={showError("date")}>
                  <input
                    type="date"
                    value={form.date}
                    min={isEdit ? undefined : dhakaDateKey()}
                    onChange={(e) => set("date", e.target.value)}
                    onBlur={() => touch("date")}
                    aria-invalid={!!showError("date") || undefined}
                    className={`${field.input} ${showError("date") ? field.invalid : ""}`}
                  />
                </Field>
              ) : null}
              <Field label={t.form.startTime} required error={showError("start_time")} hint={form.start_time ? formatTimeKey(form.start_time, lang, t) : undefined}>
                <input
                  type="time"
                  value={form.start_time}
                  onChange={(e) => set("start_time", e.target.value)}
                  onBlur={() => touch("start_time")}
                  aria-invalid={!!showError("start_time") || undefined}
                  className={`${field.input} ${showError("start_time") ? field.invalid : ""}`}
                />
              </Field>
              <Field label={t.form.duration} error={showError("duration")}>
                <SelectField value={form.duration} onChange={(v) => set("duration", Number(v))} ariaLabel={t.form.duration}>
                  {durations.map((d) => (
                    <option key={d} value={d}>
                      {d < 60
                        ? t.common.minutes(num(d))
                        : d % 60
                          ? t.common.hoursMinutes(num(Math.floor(d / 60)), num(d % 60))
                          : t.common.hours(num(d / 60))}
                    </option>
                  ))}
                </SelectField>
              </Field>
              {form.mode === "WEEKLY" && !isEdit && (
                <>
                  <Field label={t.form.startDate} required error={showError("start_date")}>
                    <input
                      type="date"
                      value={form.start_date}
                      min={dhakaDateKey()}
                      onChange={(e) => set("start_date", e.target.value)}
                      onBlur={() => touch("start_date")}
                      aria-invalid={!!showError("start_date") || undefined}
                      className={`${field.input} ${showError("start_date") ? field.invalid : ""}`}
                    />
                  </Field>
                  <Field label={t.form.endDate} required error={showError("end_date")}>
                    <input
                      type="date"
                      value={form.end_date}
                      min={form.start_date || dhakaDateKey()}
                      max={form.start_date ? addDaysKey(form.start_date, MAX_RANGE_DAYS) : undefined}
                      onChange={(e) => set("end_date", e.target.value)}
                      onBlur={() => touch("end_date")}
                      aria-invalid={!!showError("end_date") || undefined}
                      className={`${field.input} ${showError("end_date") ? field.invalid : ""}`}
                    />
                  </Field>
                </>
              )}
            </div>

            {!isEdit && scheduleReady && (
              <div
                className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                  hasConflicts
                    ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                    : "border-teal-200 bg-teal-50/70 text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-100"
                }`}
                aria-live="polite"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {hasConflicts ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                  <span className="font-semibold">{totalCount > 0 ? t.form.previewCount(num(totalCount)) : t.form.previewNone}</span>
                  {previewLoading && (
                    <span className="inline-flex items-center gap-1 text-xs opacity-75">
                      <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      {t.form.calculating}
                    </span>
                  )}
                </div>
                {preview && preview.dates.length > 1 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {preview.dates.slice(0, 8).map((d) => (
                      <span key={d} className="rounded-md bg-white/80 px-2 text-xs leading-6 text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-slate-900/60 dark:text-slate-300 dark:ring-slate-700">
                        {/^\d{4}-\d{2}-\d{2}$/.test(d) ? formatKeyDate(d, lang, t) : formatDayDate(d, lang, t)}
                      </span>
                    ))}
                    {preview.dates.length > 8 && <span className="px-1 text-xs leading-6 opacity-75">{t.form.moreDates(num(preview.dates.length - 8))}</span>}
                  </div>
                )}
                {hasConflicts && (
                  <div className="mt-3 border-t border-amber-200/80 pt-2.5 dark:border-amber-900/50">
                    <div className="mb-1.5">{t.form.conflictsTitle(num(preview.conflicts.length))}</div>
                    <ul className="space-y-1">
                      {preview.conflicts.slice(0, 5).map((cf, i) => (
                        <li key={`${cf.starts_at}-${i}`} className="flex flex-wrap gap-x-2 text-[13px]">
                          <span className="tabular-nums">
                            {formatDayDate(cf.starts_at, lang, t)}, {formatTime(cf.starts_at, lang, t)}
                          </span>
                          <span className="opacity-80">— {[cf.title, cf.class_name, cf.teacher_name].filter(Boolean).join(" · ")}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Section>

          {/* 3. Platform & link */}
          <Section step={3} title={t.form.sections.platform} busy={busy}>
            <div role="radiogroup" aria-label={t.form.sections.platform} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(["GOOGLE_MEET", "ZOOM", "OTHER"] as Platform[]).map((p) => {
                const active = form.platform === p;
                const Icon = p === "OTHER" ? Link2 : Video;
                return (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => set("platform", p)}
                    className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                      active
                        ? "border-teal-500 bg-teal-50/70 ring-1 ring-teal-500 dark:border-teal-600 dark:bg-teal-950/30 dark:ring-teal-600"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600"
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        p === "GOOGLE_MEET"
                          ? "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300"
                          : p === "ZOOM"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                            : "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                      }`}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold text-slate-900 dark:text-slate-100">{t.common.platform[p]}</span>
                      <span className="mt-0.5 block text-[13px] text-slate-500 dark:text-slate-400">{t.form.platformDesc[p]}</span>
                    </span>
                    {active && <CheckCircle2 size={18} className="absolute end-3 top-3 text-teal-600 dark:text-teal-400" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field label={t.form.meetingUrl} required error={showError("meeting_url")}>
                  <input
                    type="url"
                    inputMode="url"
                    dir="ltr"
                    value={form.meeting_url}
                    onChange={(e) => set("meeting_url", e.target.value)}
                    onBlur={() => touch("meeting_url")}
                    placeholder={URL_PLACEHOLDER[form.platform]}
                    aria-invalid={!!showError("meeting_url") || undefined}
                    className={`${field.input} ${showError("meeting_url") ? field.invalid : ""}`}
                  />
                </Field>
              </div>
              <Field label={t.form.meetingPassword} optional={t.form.optional}>
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  value={form.meeting_password}
                  onChange={(e) => set("meeting_password", e.target.value)}
                  placeholder={t.common.dash}
                  className={field.input}
                />
              </Field>
            </div>
            <p className={`${field.hint} mt-2 text-[13px]`}>{form.mode === "WEEKLY" && !isEdit ? t.form.linkHintWeekly : t.form.linkHintOnce}</p>
          </Section>

          {/* 4. Notifications & rules */}
          <Section step={4} title={t.form.sections.rules} busy={busy}>
            <div className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  ["sms_reminder", t.form.toggles.smsTitle, t.form.toggles.smsDesc],
                  ["push_reminder", t.form.toggles.pushTitle, t.form.toggles.pushDesc],
                  ["auto_attendance", t.form.toggles.autoTitle, t.form.toggles.autoDesc],
                  ["purdah_notice", t.form.toggles.purdahTitle, t.form.toggles.purdahDesc],
                ] as const
              ).map(([key, title, desc]) => (
                <div key={key} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium text-slate-900 dark:text-slate-100">{title}</div>
                    <div className="text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">{desc}</div>
                  </div>
                  <ToggleSwitch checked={form[key]} onChange={(v) => set(key, v)} label={title} />
                </div>
              ))}
            </div>
          </Section>

          {isEdit && existing?.series_id && (
            <label className={`${panel} flex cursor-pointer items-start gap-3 p-4`}>
              <input
                type="checkbox"
                checked={applySeries}
                onChange={(e) => setApplySeries(e.target.checked)}
                className="mt-1 h-[18px] w-[18px] shrink-0 accent-teal-600"
              />
              <span>
                <span className="block text-[15px] text-slate-900 dark:text-slate-100">{t.form.applySeries}</span>
                <span className="block text-[13px] text-slate-500 dark:text-slate-400">{t.form.applySeriesHint}</span>
              </span>
            </label>
          )}

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-slate-200/90 bg-white/90 p-3 shadow-[0_-6px_20px_-12px_rgba(15,23,42,0.25)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
            <Link to={isEdit && editId ? `/online-classes/${editId}` : "/online-classes"} className={btn.secondary}>
              {t.form.cancel}
            </Link>
            <button type="submit" className={`${btn.primary} min-w-[180px]`} disabled={saving || busy}>
              {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              {saving
                ? t.form.saving
                : isEdit
                  ? t.form.saveChanges
                  : totalCount > 1
                    ? t.form.saveCount(num(totalCount))
                    : t.form.save}
            </button>
          </div>
        </form>

        <aside className="lg:sticky lg:top-2">
          <GuardianPreviewCard
            bookName={bookName}
            className={classLabel}
            teacherName={teacherName}
            title={form.title.trim()}
            platform={form.platform}
            mode={isEdit ? "ONCE" : form.mode}
            date={form.date}
            weekdays={form.weekdays}
            startTime={form.start_time}
            duration={form.duration}
            purdah={form.purdah_notice}
            autoAttendance={form.auto_attendance}
          />
        </aside>
      </div>
    </div>
  );
}

function Section({ step, title, busy, children }: { step: number; title: string; busy?: boolean; children: ReactNode }) {
  const lang = useLang();
  return (
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="mb-4 flex items-center gap-2.5 text-[17px] font-semibold text-slate-900 dark:text-slate-100">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white dark:bg-teal-600">
          {localizeDigits(step, lang)}
        </span>
        {title}
      </h2>
      {busy ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3.5 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-11 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function Field({
  label,
  required,
  optional,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className={field.label}>
      <span>
        {label}
        {required && <span className="ms-0.5 text-rose-500">*</span>}
        {optional && <span className="ms-1.5 text-xs font-normal text-slate-400 dark:text-slate-500">({optional})</span>}
      </span>
      {children}
      {error ? <span className={field.error}>{error}</span> : hint ? <span className={field.hint}>{hint}</span> : null}
    </label>
  );
}
