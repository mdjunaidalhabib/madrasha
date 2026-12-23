import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Info, MessageSquareText, RefreshCw, Save, Video, Wallet, X } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { ToggleSwitch } from "../../components/settings/ToggleSwitch";
import { teacherPortalAdminApi, type TeacherPortalSettings } from "../../services/teacherPortalAdminApi";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { teacherPortalAdminText } from "./teacherPortalAdmin.text";

const KEYS: (keyof TeacherPortalSettings)[] = ["guardianMessaging", "teacherSms", "smsDailyLimit", "onlineClassCreate"];

const panel = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";
const secondaryBtn =
  "inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";
const primaryBtn =
  "inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function TeacherPortalSettingsPage() {
  const t = useText(teacherPortalAdminText).settings;
  const lang = useLang();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = hasPermission(user, permissions, "teachers.update");

  const [saved, setSaved] = useState<TeacherPortalSettings | null>(null);
  const [draft, setDraft] = useState<TeacherPortalSettings | null>(null);
  const [limitInput, setLimitInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await teacherPortalAdminApi.settings();
      setSaved(data);
      setDraft(data);
      setLimitInput(String(data.smsDailyLimit));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<TeacherPortalSettings>) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

  const limitValid = /^\d+$/.test(limitInput.trim());
  const changedCount = draft && saved ? KEYS.filter((key) => draft[key] !== saved[key]).length : 0;

  const onLimitChange = (value: string) => {
    // Accept Bangla digits too - store ASCII.
    const ascii = value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^\d]/g, "");
    setLimitInput(ascii);
    if (ascii !== "") set({ smsDailyLimit: Math.min(100000, Number(ascii)) });
  };

  const reset = () => {
    if (!saved) return;
    setDraft(saved);
    setLimitInput(String(saved.smsDailyLimit));
  };

  const save = async () => {
    if (!draft || !limitValid) return;
    setSaving(true);
    try {
      const data = await teacherPortalAdminApi.saveSettings(draft);
      setSaved(data);
      setDraft(data);
      setLimitInput(String(data.smsDailyLimit));
      useToastStore.getState().show(t.saved, "success");
    } catch {
      // api interceptor shows the error toast
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl p-3 pb-8 sm:p-4 md:p-6">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <>
            <Link to="/teacher_staff/all_teacher" className={secondaryBtn}>
              {t.backToList}
            </Link>
            <Link to="/communication/teacher-messages" className={secondaryBtn}>
              <MessageSquareText size={16} aria-hidden="true" />
              {t.messagesLink}
            </Link>
          </>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : error || !draft ? (
        <div className={`${panel} flex flex-col items-center gap-3 p-10 text-center text-slate-600 dark:text-slate-300`}>
          <p>{t.loadFailed}</p>
          <button type="button" className={secondaryBtn} onClick={() => void load()}>
            <RefreshCw size={15} aria-hidden="true" />
            {t.retry}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {!canEdit && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              {t.readOnly}
            </p>
          )}

          <section className={`${panel} space-y-3 p-4 sm:p-5`}>
            <SectionTitle icon={<MessageSquareText size={18} aria-hidden="true" />}>{t.sectionMessaging}</SectionTitle>

            <SettingRow title={t.guardianMessaging} hint={t.guardianMessagingHint}>
              <ToggleSwitch
                checked={draft.guardianMessaging}
                disabled={!canEdit}
                title={t.guardianMessaging}
                onChange={(v) => set({ guardianMessaging: v })}
              />
            </SettingRow>

            <SettingRow
              title={t.teacherSms}
              hint={draft.guardianMessaging ? t.teacherSmsHint : t.smsNeedsMessaging}
              muted={!draft.guardianMessaging}
            >
              <ToggleSwitch
                checked={draft.teacherSms}
                disabled={!canEdit || !draft.guardianMessaging}
                title={t.teacherSms}
                onChange={(v) => set({ teacherSms: v })}
              />
            </SettingRow>

            <div
              className={`rounded-xl border border-slate-200 px-4 py-3 transition dark:border-slate-700 ${
                draft.guardianMessaging && draft.teacherSms ? "" : "opacity-60"
              }`}
            >
              <label className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{t.smsDailyLimit}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {t.smsDailyLimitHint}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={localizeDigits(limitInput, lang)}
                    disabled={!canEdit || !draft.guardianMessaging || !draft.teacherSms}
                    onChange={(e) => onLimitChange(e.target.value)}
                    className={`h-10 w-32 rounded-lg border bg-white px-3 text-right text-sm tabular-nums text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed dark:bg-slate-800 dark:text-slate-100 ${
                      limitValid ? "border-slate-300 focus:border-blue-500 dark:border-slate-600" : "border-red-400"
                    }`}
                  />
                  <span className={`text-xs ${limitValid ? "text-slate-500 dark:text-slate-400" : "text-red-600 dark:text-red-400"}`}>
                    {!limitValid
                      ? t.invalidLimit
                      : draft.smsDailyLimit === 0
                        ? t.unlimited
                        : t.perDay(localizeDigits(draft.smsDailyLimit, lang))}
                  </span>
                </span>
              </label>
            </div>

            <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-sm text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
              <Wallet size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              {t.smsCostNote}
            </p>
          </section>

          <section className={`${panel} space-y-3 p-4 sm:p-5`}>
            <SectionTitle icon={<Video size={18} aria-hidden="true" />}>{t.sectionOnlineClass}</SectionTitle>
            <SettingRow title={t.onlineClassCreate} hint={t.onlineClassCreateHint}>
              <ToggleSwitch
                checked={draft.onlineClassCreate}
                disabled={!canEdit}
                title={t.onlineClassCreate}
                onChange={(v) => set({ onlineClassCreate: v })}
              />
            </SettingRow>
          </section>

          {canEdit && (
            <div className="sticky bottom-0 z-20 flex flex-col gap-3 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:flex-row sm:items-center sm:justify-between">
              <div
                className={`text-sm ${changedCount > 0 ? "font-semibold text-blue-700 dark:text-blue-300" : "text-gray-500 dark:text-slate-400"}`}
                aria-live="polite"
              >
                {changedCount > 0 ? t.changes(localizeDigits(changedCount, lang)) : t.noChanges}
              </div>
              <div className="flex items-center gap-2 sm:shrink-0">
                <button
                  type="button"
                  onClick={reset}
                  disabled={saving || changedCount === 0}
                  className={`${secondaryBtn} flex-1 justify-center sm:flex-none`}
                >
                  <X size={15} aria-hidden="true" />
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || changedCount === 0 || !limitValid}
                  className={`${primaryBtn} flex-1 justify-center sm:flex-none`}
                >
                  <Save size={15} aria-hidden="true" />
                  {saving ? t.saving : t.save}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
      <span className="text-blue-600 dark:text-blue-400">{icon}</span>
      {children}
    </h2>
  );
}

function SettingRow({ title, hint, muted, children }: { title: string; hint: string; muted?: boolean; children: ReactNode }) {
  return (
    <div
      className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 transition dark:border-slate-700 ${
        muted ? "opacity-60" : ""
      }`}
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">{hint}</span>
      </span>
      {children}
    </div>
  );
}
