import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Eye, MessageSquareText, RefreshCw, RotateCcw, Save, Send } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type {
  DonorArea,
  DonorCollector,
  DonorReminderFilter,
  DonorReminderLog,
  DonorReminderPreview,
  DonorReminderSendResult,
  DonorReminderSettings,
} from "./donorMember.types";
import { currentMonthDhaka, monthLabel, smsSegments, taka } from "./donorMemberFormat";
import { btn, EmptyPanel, field, MetricTile, PageHeading, panel, SelectField, Spinner, ToggleSwitch } from "./components/DonorBits";

const PLACEHOLDERS = ["name", "memberNo", "due", "months", "madrasa"] as const;
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const MONTH_OPTIONS = [1, 2, 3, 6, 12];
const LOG_STATUSES = ["SENT", "FAILED", "SKIPPED"];

export default function DonorRemindersPage() {
  const t = useText(donorMemberText);
  const r = useText(donorOpsText).reminders;

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading title={r.title} subtitle={r.subtitle} backTo="/donor-members" backLabel={t.common.backToList} />
      <SettingsCard />
      <ManualSendCard />
      <LogsCard />
    </div>
  );
}

function SettingsCard() {
  const t = useText(donorMemberText);
  const r = useText(donorOpsText).reminders;
  const lang = useLang();
  const [settings, setSettings] = useState<DonorReminderSettings | null>(null);
  const [template, setTemplate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [templateError, setTemplateError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const defaultTemplate = settings?.defaultTemplate || r.defaultTemplate;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await donorMemberApi.reminderSettings();
      setSettings(data);
      setTemplate(data.template ?? data.defaultTemplate ?? r.defaultTemplate);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [r.defaultTemplate]);

  useEffect(() => {
    void load();
  }, [load]);

  const preview = useMemo(
    () => PLACEHOLDERS.reduce((text, key) => text.split(`{${key}}`).join(r.sample[key]), template),
    [template, r.sample],
  );

  const insert = (key: string) => {
    const token = `{${key}}`;
    const el = textareaRef.current;
    if (!el) {
      setTemplate((prev) => prev + token);
      return;
    }
    const start = el.selectionStart ?? template.length;
    const end = el.selectionEnd ?? template.length;
    const next = template.slice(0, start) + token + template.slice(end);
    setTemplate(next);
    setTemplateError("");
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    if (!settings) return;
    if (!template.trim()) {
      setTemplateError(r.templateRequired);
      return;
    }
    setSaving(true);
    try {
      const body = {
        autoEnabled: settings.autoEnabled,
        dayOfMonth: settings.dayOfMonth,
        minDueMonths: settings.minDueMonths,
        // Same as the default -> store null so future default changes apply.
        template: template.trim() === defaultTemplate.trim() ? null : template.trim(),
      };
      await donorMemberApi.saveReminderSettings(body);
      setSettings((prev) => (prev ? { ...prev, template: body.template } : prev));
      useToastStore.getState().show(r.saved, "success");
    } catch {
      // interceptor toasts
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  if (error || !settings) {
    return (
      <section className={panel}>
        <EmptyPanel
          icon={RefreshCw}
          title={t.common.loadFailed}
          action={
            <button type="button" className={btn.secondary} onClick={() => void load()}>
              <RefreshCw size={15} aria-hidden="true" />
              {t.common.retry}
            </button>
          }
        />
      </section>
    );
  }

  const segments = smsSegments(preview);

  return (
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
        <BellRing size={18} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
        {r.settingsTitle}
      </h2>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{r.autoEnabled}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{r.autoHint}</span>
            </span>
            <ToggleSwitch checked={settings.autoEnabled} onChange={(v) => setSettings((prev) => (prev ? { ...prev, autoEnabled: v } : prev))} label={r.autoEnabled} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              <span>{r.dayOfMonth}</span>
              <SelectField
                value={settings.dayOfMonth}
                onChange={(v) => setSettings((prev) => (prev ? { ...prev, dayOfMonth: Number(v) } : prev))}
                ariaLabel={r.dayOfMonth}
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {r.dayOption(localizeDigits(d, lang))}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              <span>{r.minDueMonths}</span>
              <SelectField
                value={settings.minDueMonths}
                onChange={(v) => setSettings((prev) => (prev ? { ...prev, minDueMonths: Number(v) } : prev))}
                ariaLabel={r.minDueMonths}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {r.monthsOrMore(localizeDigits(m, lang))}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span className="flex items-center justify-between gap-2">
              {r.template}
              {template !== defaultTemplate && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-normal text-teal-700 hover:underline dark:text-teal-300"
                  onClick={() => {
                    setTemplate(defaultTemplate);
                    setTemplateError("");
                  }}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  {r.resetTemplate}
                </button>
              )}
            </span>
            <textarea
              ref={textareaRef}
              className={`${field.input} h-auto min-h-[120px] py-2.5 leading-relaxed ${templateError ? field.invalid : ""}`}
              value={template}
              maxLength={600}
              onChange={(e) => {
                setTemplateError("");
                setTemplate(e.target.value);
              }}
            />
            {templateError ? (
              <span className="text-xs font-normal text-rose-600 dark:text-rose-400">{templateError}</span>
            ) : (
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{r.templateHint}</span>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {PLACEHOLDERS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => insert(key)}
                  className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-[13px] font-normal text-teal-800 transition hover:bg-teal-100 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-200"
                >
                  <code className="text-xs opacity-70">{`{${key}}`}</code>
                  {r.placeholders[key]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{r.livePreview}</span>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
            <div className="ms-auto max-w-[360px] rounded-2xl rounded-ee-md bg-teal-600 px-4 py-3 text-[15px] leading-relaxed text-white shadow-sm dark:bg-teal-700">
              {preview || "…"}
            </div>
            <p className="mt-2 text-end text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {r.charCount(localizeDigits([...preview].length, lang), localizeDigits(segments, lang))}
            </p>
          </div>
          <div className="mt-auto flex justify-end">
            <button type="button" className={btn.primary} onClick={() => void save()} disabled={saving}>
              {saving ? <Spinner light /> : <Save size={16} aria-hidden="true" />}
              {r.save}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function ManualSendCard() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const r = o.reminders;
  const lang = useLang();
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [areaId, setAreaId] = useState("");
  const [collectorId, setCollectorId] = useState("");
  const [minMonths, setMinMonths] = useState("1");
  const [preview, setPreview] = useState<DonorReminderPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<DonorReminderSendResult | null>(null);
  const num = (value: number) => localizeDigits(value, lang);

  useEffect(() => {
    donorMemberApi.areas().then(setAreas).catch(() => undefined);
    donorMemberApi.collectors().then(setCollectors).catch(() => undefined);
  }, []);

  // Any filter change invalidates the old preview.
  useEffect(() => {
    setPreview(null);
    setResult(null);
  }, [areaId, collectorId, minMonths]);

  const filter = (): DonorReminderFilter => ({
    minDueMonths: Number(minMonths) || 1,
    areaId: areaId ? Number(areaId) : undefined,
    collectorId: collectorId ? Number(collectorId) : undefined,
  });

  const runPreview = async () => {
    setPreviewing(true);
    setResult(null);
    try {
      setPreview(await donorMemberApi.reminderPreview(filter()));
    } catch {
      setPreview(null);
    } finally {
      setPreviewing(false);
    }
  };

  const send = () => {
    if (!preview?.recipients.length) return;
    // Send exactly the previewed members.
    const body: DonorReminderFilter = { ...filter(), memberNos: preview.recipients.map((x) => x.memberNo) };
    useConfirmStore.getState().show({
      title: r.sendConfirmTitle,
      message: r.sendConfirm(num(preview.recipients.length), num(preview.smsCount || preview.recipients.length)),
      confirmText: r.send(num(preview.recipients.length)),
      onConfirm: async () => {
        setSending(true);
        try {
          const res = await donorMemberApi.sendReminders(body);
          setResult(res);
          setPreview(null);
          useToastStore.getState().show(r.result(num(res.sent), num(res.failed), num(res.skipped)), res.failed ? "error" : "success");
        } catch {
          // interceptor toasts
        } finally {
          setSending(false);
        }
      },
    });
  };

  return (
    <section className={`${panel} overflow-hidden`}>
      <div className="border-b border-slate-100 p-4 dark:border-slate-800 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <MessageSquareText size={18} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
          {r.manualTitle}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{r.manualHint}</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-48">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{o.common.area}</span>
            <SelectField value={areaId} onChange={setAreaId} ariaLabel={o.common.area}>
              <option value="">{o.common.allAreas}</option>
              {areas
                .filter((a) => a.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </SelectField>
          </div>
          <div className="w-full sm:w-48">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{o.common.collector}</span>
            <SelectField value={collectorId} onChange={setCollectorId} ariaLabel={o.common.collector}>
              <option value="">{o.common.allCollectors}</option>
              {collectors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="w-full sm:w-48">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{r.minDueMonths}</span>
            <SelectField value={minMonths} onChange={setMinMonths} ariaLabel={r.minDueMonths}>
              {MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {r.monthsOrMore(num(m))}
                </option>
              ))}
            </SelectField>
          </div>
          <button type="button" className={btn.secondary} onClick={() => void runPreview()} disabled={previewing || sending}>
            {previewing ? <Spinner /> : <Eye size={16} aria-hidden="true" />}
            {previewing ? r.previewing : r.previewBtn}
          </button>
        </div>
      </div>

      {result && (
        <div className="grid grid-cols-3 gap-3 p-4 sm:p-5">
          <MetricTile label={r.sent} value={num(result.sent)} tone="emerald" />
          <MetricTile label={r.failed} value={num(result.failed)} tone={result.failed ? "rose" : "slate"} />
          <MetricTile label={r.skipped} value={num(result.skipped)} tone="slate" />
        </div>
      )}

      {preview && (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600 dark:text-slate-400">{r.smsTotal(num(preview.smsCount))}</p>
            <button type="button" className={btn.primary} disabled={!preview.recipients.length || sending} onClick={send}>
              {sending ? <Spinner light /> : <Send size={16} aria-hidden="true" />}
              {sending ? r.sending : r.send(num(preview.recipients.length))}
            </button>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">{r.recipientsTitle(num(preview.recipients.length))}</h3>
            {preview.recipients.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">{r.noRecipients}</p>
            ) : (
              <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[760px] border-collapse text-[15px]">
                  <thead className="sticky top-0">
                    <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      <th className="py-2.5 pe-3 ps-4 text-start font-medium">{r.col.member}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{r.col.phone}</th>
                      <th className="px-3 py-2.5 text-end font-medium">{r.col.due}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{r.col.months}</th>
                      <th className="py-2.5 pe-4 ps-3 text-start font-medium">{r.col.text}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.recipients.map((row) => (
                      <tr key={row.memberNo} className="border-t border-slate-100 align-top dark:border-slate-800">
                        <td className="py-2.5 pe-3 ps-4 text-slate-900 dark:text-slate-100">
                          {row.name}
                          <span className="block text-[13px] text-slate-500">
                            {t.common.memberNo} {num(row.memberNo)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{localizeDigits(row.phone, lang)}</td>
                        <td className="px-3 py-2.5 text-end font-semibold tabular-nums text-rose-700 dark:text-rose-300">{taka(row.due, lang)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{t.common.dueMonths(num(row.months))}</td>
                        <td className="py-2.5 pe-4 ps-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{row.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {preview.skipped.length > 0 && (
            <details className="rounded-xl border border-slate-200 dark:border-slate-800">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300">{r.skippedTitle(num(preview.skipped.length))}</summary>
              <ul className="max-h-[260px] divide-y divide-slate-100 overflow-auto border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {preview.skipped.map((row) => (
                  <li key={row.memberNo} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="text-slate-800 dark:text-slate-200">
                      {row.name} <span className="text-slate-500">({num(row.memberNo)})</span>
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[13px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {r.skipReason[row.reason] ?? row.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

function LogsCard() {
  const t = useText(donorMemberText);
  const r = useText(donorOpsText).reminders;
  const lang = useLang();
  const [month, setMonth] = useState(currentMonthDhaka());
  const [status, setStatus] = useState("");
  const [logs, setLogs] = useState<DonorReminderLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLogs(await donorMemberApi.reminderLogs({ month: month || undefined, status: status || undefined }));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [month, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const time = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return localizeDigits(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true }).format(d),
      lang,
    );
  };

  const STATUS_TONE: Record<string, string> = {
    SENT: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
    FAILED: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
    SKIPPED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  };

  return (
    <section className={`${panel} overflow-hidden`}>
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{r.logsTitle}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            {r.logsMonth}
            <input type="month" className={`${field.input} h-9 w-44 rounded-lg text-sm`} value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <div className="w-40">
            <SelectField small value={status} onChange={setStatus} ariaLabel={r.allStatuses}>
              <option value="">{r.allStatuses}</option>
              {LOG_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {r.logStatus[s]}
                </option>
              ))}
            </SelectField>
          </div>
          <button type="button" className={btn.outlineSm} onClick={() => void load()} title={r.reload} aria-label={r.reload}>
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
      {loading ? (
        <div className="h-40 animate-pulse bg-slate-50 dark:bg-slate-800/40" />
      ) : error ? (
        <EmptyPanel icon={RefreshCw} title={t.common.loadFailed} />
      ) : logs.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{r.noLogs}</p>
      ) : (
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full min-w-[720px] border-collapse text-[15px]">
            <thead className="sticky top-0">
              <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <th className="py-2.5 pe-3 ps-5 text-start font-medium">{r.logCol.time}</th>
                <th className="px-3 py-2.5 text-start font-medium">{r.logCol.member}</th>
                <th className="px-3 py-2.5 text-start font-medium">{r.logCol.month}</th>
                <th className="px-3 py-2.5 text-start font-medium">{r.logCol.kind}</th>
                <th className="px-3 py-2.5 text-start font-medium">{r.logCol.status}</th>
                <th className="py-2.5 pe-5 ps-3 text-start font-medium">{r.logCol.error}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2.5 pe-3 ps-5 tabular-nums text-slate-600 dark:text-slate-400">{time(log.createdAt)}</td>
                  <td className="px-3 py-2.5 text-slate-900 dark:text-slate-100">
                    {log.member ? (
                      <>
                        {log.member.name} <span className="text-[13px] text-slate-500">({localizeDigits(log.member.memberNo, lang)})</span>
                      </>
                    ) : (
                      t.common.dash
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{monthLabel(log.month, t, lang)}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{r.logKind[log.kind] ?? log.kind}</td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-[13px] ${STATUS_TONE[log.status] ?? STATUS_TONE.SKIPPED}`}>{r.logStatus[log.status] ?? log.status}</span>
                  </td>
                  <td className="max-w-[260px] truncate py-2.5 pe-5 ps-3 text-sm text-slate-500 dark:text-slate-400" title={log.error || ""}>
                    {log.error || t.common.dash}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
