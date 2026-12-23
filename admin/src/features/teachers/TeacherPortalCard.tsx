import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Lock, Power, Smartphone } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { defineText, formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { getTeacherPortalUrl } from "../../utils/publicSiteUrl";
import api from "../../services/api";

/** GET /teachers/:id/portal */
type PortalInfo = {
  hasAccount: boolean;
  isActive: boolean;
  phone: string | null;
  loginPhone: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  passwordResetAt: string | null;
};

const teacherPortalText = defineText({
  bn: {
    title: "শিক্ষক পোর্টাল",
    subtitle: "শিক্ষক মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করে নম্বর এন্ট্রি, রুটিন, হাজিরা, ছুটি ও বেতন দেখতে পারেন।",
    loading: "লোড হচ্ছে…",
    loadFailed: "পোর্টালের তথ্য লোড করা যায়নি।",
    retry: "আবার চেষ্টা করুন",
    on: "চালু",
    off: "বন্ধ",
    firstLoginPending: "প্রথম লগইন বাকি",
    passwordChangePending: "পাসওয়ার্ড পরিবর্তন বাকি",
    ready: "সক্রিয় ব্যবহারকারী",
    loginPhone: "লগইন মোবাইল",
    lastLogin: "শেষ লগইন",
    never: "এখনো লগইন করেননি",
    passwordResetAt: "শেষ পাসওয়ার্ড রিসেট",
    locked: (minutes: string) => `ভুল পাসওয়ার্ডের কারণে লক — আরও ${minutes} মিনিট`,
    lockedHint: "পাসওয়ার্ড রিসেট করলে লক সঙ্গে সঙ্গে খুলে যাবে।",
    firstLoginHint: "প্রথমবার মোবাইল নম্বর ও এর শেষ ৪ ডিজিট পাসওয়ার্ড দিয়ে লগইন করবেন, তারপর নতুন পাসওয়ার্ড সেট করবেন।",
    noPhone: "এই শিক্ষকের মোবাইল নম্বর দেওয়া নেই। পোর্টালে লগইনের জন্য আগে প্রোফাইলে মোবাইল নম্বর যোগ করুন।",
    disabledHint: "পোর্টাল বন্ধ — শিক্ষক লগইন করতে পারবেন না।",
    portalLink: "পোর্টালের লিংক",
    copy: "কপি",
    copied: "লিংক কপি হয়েছে",
    copyFailed: "কপি করা যায়নি",
    resetPassword: "পাসওয়ার্ড রিসেট",
    disable: "পোর্টাল বন্ধ করুন",
    enable: "পোর্টাল চালু করুন",
    disableTitle: "শিক্ষক পোর্টাল বন্ধ করবেন?",
    disableMessage: "বন্ধ করলে এই শিক্ষক আর পোর্টালে লগইন করতে পারবেন না এবং চালু থাকা লগইনগুলোও কাজ করবে না। পরে আবার চালু করা যাবে।",
    enableTitle: "শিক্ষক পোর্টাল চালু করবেন?",
    enableMessage: "চালু করলে এই শিক্ষক আবার তাঁর মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।",
    disabledDone: "শিক্ষক পোর্টাল বন্ধ করা হয়েছে",
    enabledDone: "শিক্ষক পোর্টাল চালু করা হয়েছে",
    statusFailed: "অবস্থা পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।",
    classTeacherOf: "ক্লাস শিক্ষক",
    classTeacherHint: "এই শ্রেণির শিক্ষার্থীদের হাজিরা শিক্ষক পোর্টাল থেকে নিতে পারবেন (হাজিরা নীতিতে চালু থাকলে)।",
    // reset dialog
    verifyTitle: "আগে পরিচয় যাচাই করুন",
    verifyWarning: "পাসওয়ার্ড রিসেটের অনুরোধ শিক্ষক নিজে করেছেন কিনা নিশ্চিত হোন — সরাসরি দেখা করে বা নিবন্ধিত নম্বরে ফোন করে পরিচয় মিলিয়ে নিন। যাচাই না করে রিসেট করবেন না।",
    identityVerified: "আমি শিক্ষকের পরিচয় যাচাই করেছি।",
    continue: "যাচাই করেছি, এগিয়ে যান",
    finalTitle: "রিসেট নিশ্চিত করুন",
    doubleCheck: "পরিচয় যাচাই করা হয়েছে এবং আমি পাসওয়ার্ড রিসেট নিশ্চিত করছি।",
    confirm: "রিসেট করলে শিক্ষক নিবন্ধিত মোবাইল নম্বরের শেষ ৪ ডিজিট দিয়ে লগইন করতে পারবেন — একদম প্রথমবারের মতো। আগের পাসওয়ার্ড ও সব লগইন সেশন বাতিল হবে, লক থাকলে খুলে যাবে।",
    reset: "রিসেট করুন",
    busy: "রিসেট হচ্ছে…",
    cancel: "বাতিল",
    done: "বন্ধ করুন",
    success: "পাসওয়ার্ড রিসেট হয়েছে",
    phone: "নিবন্ধিত মোবাইল নম্বর",
    password: "পাসওয়ার্ড: মোবাইল নম্বরের শেষ ৪ ডিজিট",
    share: "শিক্ষক এই নম্বর ও এর শেষ ৪ ডিজিট দিয়ে লগইন করবেন। পরের লগইনেই তাঁকে নতুন পাসওয়ার্ড সেট করতে হবে। আগের সব লগইন সেশন বন্ধ হয়ে গেছে।",
    failed: "পাসওয়ার্ড রিসেট করা যায়নি। আবার চেষ্টা করুন।",
  },
  en: {
    title: "Teacher portal",
    subtitle: "Teachers log in with their mobile number and password to enter marks and see their routine, attendance, leave and payslips.",
    loading: "Loading…",
    loadFailed: "Could not load portal details.",
    retry: "Try again",
    on: "Enabled",
    off: "Disabled",
    firstLoginPending: "First login pending",
    passwordChangePending: "Password change pending",
    ready: "Active user",
    loginPhone: "Login mobile",
    lastLogin: "Last login",
    never: "Never logged in",
    passwordResetAt: "Last password reset",
    locked: (minutes: string) => `Locked after wrong passwords — ${minutes} more min`,
    lockedHint: "Resetting the password unlocks it right away.",
    firstLoginHint: "For the first login use the mobile number and its last 4 digits as the password, then set a new password.",
    noPhone: "This teacher has no mobile number. Add one to the profile before they can log in to the portal.",
    disabledHint: "Portal disabled — the teacher cannot log in.",
    portalLink: "Portal link",
    copy: "Copy",
    copied: "Link copied",
    copyFailed: "Could not copy",
    resetPassword: "Reset password",
    disable: "Disable portal",
    enable: "Enable portal",
    disableTitle: "Disable the teacher portal?",
    disableMessage: "The teacher will no longer be able to log in, and existing logins will stop working. You can enable it again later.",
    enableTitle: "Enable the teacher portal?",
    enableMessage: "The teacher will be able to log in again with their mobile number and password.",
    disabledDone: "Teacher portal disabled",
    enabledDone: "Teacher portal enabled",
    statusFailed: "Could not change the status. Please try again.",
    classTeacherOf: "Class teacher",
    classTeacherHint: "Can take student attendance for these classes from the teacher portal (when enabled in the attendance policy).",
    verifyTitle: "Verify identity first",
    verifyWarning: "Make sure the teacher asked for this reset themselves — confirm their identity in person or by calling the registered number. Do not reset without verifying.",
    identityVerified: "I have verified the teacher's identity.",
    continue: "Verified, continue",
    finalTitle: "Confirm password reset",
    doubleCheck: "Identity has been verified and I confirm this password reset.",
    confirm: "The password goes back to the last 4 digits of the teacher's registered mobile number — just like the first login. Their previous password and all login sessions stop working, and any lock is cleared.",
    reset: "Reset password",
    busy: "Resetting…",
    cancel: "Cancel",
    done: "Close",
    success: "Password reset",
    phone: "Registered mobile number",
    password: "Password: last 4 digits of the mobile number",
    share: "The teacher logs in with this number and its last 4 digits. They must set a new password on the next login. All previous login sessions have been signed out.",
    failed: "Could not reset password. Please try again.",
  },
});

type Text = (typeof teacherPortalText)["bn"];

function ResetDialog({ teacherId, phone, t, onClose, onDone }: { teacherId: string | number; phone: string; t: Text; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"verify" | "confirm">("verify");
  const [verified, setVerified] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [result, setResult] = useState<{ phone: string; temporaryPassword: string } | null>(null);
  const close = () => { if (!busy) onClose(); };
  const reset = async () => {
    if (busy || step !== "confirm" || !verified || !resetConfirmed) return;
    setBusy(true); setError("");
    try {
      const response = await api.post(`/teachers/${teacherId}/portal/reset-password`, { reset_confirmed: true });
      setResult(response.data.data);
      onDone();
    } catch (err: any) {
      setError(err?.response?.data?.message || t.failed);
    } finally { setBusy(false); }
  };
  const buttonClass = "min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium disabled:opacity-50 dark:border-slate-600";
  return (
    <Modal open title={result ? t.success : step === "verify" ? t.verifyTitle : t.finalTitle} onClose={close} maxWidthClassName="max-w-lg">
      {result ? <div className="space-y-4">
        <p className="text-sm leading-6">{t.share}</p>
        <dl className="space-y-3">
          <div><dt className="text-sm">{t.phone}</dt><dd dir="ltr" className="select-all text-lg font-semibold">{result.phone}</dd></div>
          <div><dt className="text-sm">{t.password}</dt><dd dir="ltr" className="select-all rounded-lg bg-slate-100 p-3 font-mono text-xl font-bold text-slate-900">{result.temporaryPassword}</dd></div>
        </dl>
        <button type="button" className={buttonClass} onClick={close}>{t.done}</button>
      </div> : step === "verify" ? <div className="space-y-5">
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{t.verifyWarning}</p>
        <div><p className="text-sm text-slate-500 dark:text-slate-400">{t.phone}</p><p dir="ltr" className="mt-1 font-semibold">{phone}</p></div>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
          <input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-teal-700" />
          <span>{t.identityVerified}</span>
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={buttonClass} onClick={close}>{t.cancel}</button>
          <button type="button" disabled={!verified} className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={() => { if (verified) setStep("confirm"); }}>{t.continue}</button>
        </div>
      </div> : <div className="space-y-4">
        <p className="text-sm leading-6">{t.confirm}</p>
        <p dir="ltr" className="font-semibold">{phone}</p>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm leading-6 dark:border-slate-700">
          <input type="checkbox" checked={resetConfirmed} disabled={busy} onChange={(event) => setResetConfirmed(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-teal-700" />
          <span>{t.doubleCheck}</span>
        </label>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy} className={buttonClass} onClick={close}>{t.cancel}</button>
          <button type="button" disabled={busy || !verified || !resetConfirmed} className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void reset()}>{busy ? t.busy : t.reset}</button>
        </div>
      </div>}
    </Modal>
  );
}

/** Teacher profile card: portal status, login mobile, reset password, enable/disable, portal link. */
export type ClassTeacherOf = { classId: number; className: string };

export default function TeacherPortalCard({
  teacherId,
  teacherPhone,
  classTeacherOf,
}: {
  teacherId: string | number;
  teacherPhone?: string | null;
  classTeacherOf?: ClassTeacherOf[] | null;
}) {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const madrasaSlug = useAuthStore((s) => s.madrasaSlug) || "";
  const canManage = hasPermission(user, permissions, "teachers.update");
  const [info, setInfo] = useState<PortalInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true); setLoadError(false);
    try {
      const res = await api.get(`/teachers/${teacherId}/portal`);
      setInfo(res.data.data);
      setNow(Date.now());
    } catch {
      setLoadError(true);
    } finally { setLoading(false); }
  }, [teacherId]);

  // Reload when the saved phone changes (the backend syncs the login phone).
  useEffect(() => { void load(); }, [load, teacherPhone]);

  // Keep the lock countdown fresh while it's shown.
  const lockedMs = info?.lockedUntil ? new Date(info.lockedUntil).getTime() - now : 0;
  useEffect(() => {
    if (lockedMs <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [lockedMs > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const portalUrl = getTeacherPortalUrl(madrasaSlug);
  const phone = info?.phone || teacherPhone || "";
  const loginPhone = info?.loginPhone || phone;
  const toast = useToastStore.getState().show;

  const copyUrl = async () => {
    if (!portalUrl) return;
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopied(true);
      toast(t.copied, "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(t.copyFailed, "error");
    }
  };

  const toggleStatus = () => {
    if (!info) return;
    const next = !info.isActive;
    useConfirmStore.getState().show({
      title: next ? t.enableTitle : t.disableTitle,
      message: next ? t.enableMessage : t.disableMessage,
      confirmText: next ? t.enable : t.disable,
      danger: !next,
      onConfirm: async () => {
        try {
          await api.post(`/teachers/${teacherId}/portal/status`, { is_active: next });
          toast(next ? t.enabledDone : t.disabledDone, "success");
          await load();
        } catch (err: any) {
          toast(err?.response?.data?.message || t.statusFailed, "error");
        }
      },
    });
  };

  const dateTime = (value: string | null) => (value ? formatDateTime(value, lang, { dateStyle: "medium", timeStyle: "short" }) : "");
  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold";
  const outlineButton = "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <section className="rounded-xl border bg-white p-6 shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl dark:text-slate-100">
            <Smartphone className="h-5 w-5 text-teal-700 dark:text-teal-400" aria-hidden />
            {t.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.subtitle}</p>
        </div>
        {info && phone && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`${pill} ${info.isActive ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"}`}>
              {info.isActive ? t.on : t.off}
            </span>
            {info.isActive && (
              <span className={`${pill} ${!info.hasAccount || info.mustChangePassword ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
                {!info.hasAccount ? t.firstLoginPending : info.mustChangePassword ? t.passwordChangePending : t.ready}
              </span>
            )}
          </div>
        )}
      </div>

      {!!classTeacherOf?.length && (
        <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 text-sm dark:border-indigo-900/60 dark:bg-indigo-950/30">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-indigo-800 dark:text-indigo-200">{t.classTeacherOf}:</span>
            {classTeacherOf.map((item) => (
              <span key={item.classId} className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300">
                {item.className}
              </span>
            ))}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t.classTeacherHint}</p>
        </div>
      )}

      {loading && !info ? (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">{t.loading}</p>
      ) : !phone ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{t.noPhone}</p>
      ) : loadError && !info ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-red-600 dark:text-red-400">
          <span>{t.loadFailed}</span>
          <button type="button" className={outlineButton} onClick={() => void load()}>{t.retry}</button>
        </div>
      ) : info ? (
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-slate-500 dark:text-slate-400">{t.loginPhone}</dt>
              <dd dir="ltr" className="mt-0.5 text-start font-semibold text-slate-900 dark:text-slate-100">{loginPhone}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500 dark:text-slate-400">{t.lastLogin}</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{info.lastLoginAt ? dateTime(info.lastLoginAt) : t.never}</dd>
            </div>
            {info.passwordResetAt && (
              <div>
                <dt className="text-sm text-slate-500 dark:text-slate-400">{t.passwordResetAt}</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{dateTime(info.passwordResetAt)}</dd>
              </div>
            )}
          </dl>

          {lockedMs > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <Lock className="mt-1 h-4 w-4 shrink-0" aria-hidden />
              <span>{t.locked(localizeDigits(Math.max(1, Math.ceil(lockedMs / 60_000)), lang))} {t.lockedHint}</span>
            </p>
          )}
          {!info.isActive ? (
            <p className="text-sm text-rose-700 dark:text-rose-300">{t.disabledHint}</p>
          ) : (!info.hasAccount || info.mustChangePassword) && (
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.firstLoginHint}</p>
          )}

          {portalUrl && (
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t.portalLink}</p>
              <div className="mt-1 flex items-stretch gap-2">
                <code dir="ltr" className="min-w-0 flex-1 select-all truncate rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{portalUrl}</code>
                <button type="button" className={outlineButton} onClick={() => void copyUrl()}>
                  {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  {t.copy}
                </button>
              </div>
            </div>
          )}

          {canManage && (
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800" onClick={() => setResetOpen(true)}>
                <KeyRound className="h-4 w-4" aria-hidden />
                {t.resetPassword}
              </button>
              <button type="button" className={`${outlineButton} ${info.isActive ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`} onClick={toggleStatus}>
                <Power className="h-4 w-4" aria-hidden />
                {info.isActive ? t.disable : t.enable}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {resetOpen && phone && (
        <ResetDialog teacherId={teacherId} phone={loginPhone} t={t} onClose={() => setResetOpen(false)} onDone={() => void load()} />
      )}
    </section>
  );
}
