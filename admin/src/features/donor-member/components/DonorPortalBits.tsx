import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, KeyRound, RefreshCw, Smartphone } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../../services/donorMemberApi";
import { copyText } from "../../online-class/onlineClassFormat";
import { donorPortalText } from "../donorPortal.text";
import type { DonorPaymentSource, DonorPortalAccountInfo, DonorPortalResetResult } from "../donorMember.types";
import { btn, panel, Spinner } from "./DonorBits";

const CHIP = "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs leading-5";

const SOURCE_TONE: Record<DonorPaymentSource, string> = {
  OFFICE: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PORTAL: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300",
  IMPORT: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300",
};

/** অফিস / অনলাইন / পুরনো - where a payment came from. */
export function PaymentSourceBadge({ source }: { source: DonorPaymentSource | undefined }) {
  const t = useText(donorPortalText).source;
  const key = source ?? "OFFICE";
  return <span className={`${CHIP} ${SOURCE_TONE[key] ?? SOURCE_TONE.OFFICE}`}>{t[key] ?? key}</span>;
}

const METHOD_TONE: Record<string, string> = {
  bkash: "border-pink-200 bg-pink-50 text-pink-700 dark:border-pink-900/60 dark:bg-pink-950/40 dark:text-pink-300",
  nagad: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-300",
  rocket: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300",
  bank: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300",
};

/** বিকাশ / নগদ / রকেট / ব্যাংক / অন্যান্য */
export function ClaimMethodBadge({ method }: { method: string }) {
  const t = useText(donorPortalText).methods;
  const key = method.toLowerCase();
  return (
    <span className={`${CHIP} text-[13px] font-medium ${METHOD_TONE[key] ?? "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
      {t[key] ?? method}
    </span>
  );
}

/** Small icon button that copies `value` and flips to a tick for a moment. */
export function CopyButton({ value, label, copiedText }: { value: string; label: string; copiedText: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), 1500);
    return () => window.clearTimeout(timer);
  }, [done]);
  return (
    <button
      type="button"
      className={`${btn.icon} h-8 w-8`}
      title={label}
      aria-label={label}
      onClick={async () => {
        if (await copyText(value)) {
          setDone(true);
          useToastStore.getState().show(copiedText, "success");
        }
      }}
    >
      {done ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
    </button>
  );
}

/**
 * পোর্টাল পাসওয়ার্ড রিসেট - mirrors the student guardian-password reset
 * (verify identity -> confirm -> show the temporary password with copy).
 */
export function PortalPasswordResetDialog({ memberNo, phone, onClose, onDone }: { memberNo: number; phone: string; onClose: () => void; onDone: () => void }) {
  const t = useText(donorPortalText).reset;
  const lang = useLang();
  const [step, setStep] = useState<"verify" | "confirm">("verify");
  const [verified, setVerified] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<DonorPortalResetResult | null>(null);
  const close = () => {
    if (!busy) onClose();
  };

  const reset = async () => {
    if (busy || !verified || !confirmed) return;
    setBusy(true);
    setError("");
    try {
      const data = await donorMemberApi.resetPortalPassword(memberNo);
      setResult({ phone: data.phone || phone, temporaryPassword: data.temporaryPassword });
      onDone();
    } catch (err) {
      const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      setError(typeof message === "string" && message ? message : t.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={result ? t.success : step === "verify" ? t.verifyTitle : t.finalTitle} onClose={close} maxWidthClassName="max-w-lg">
      {result ? (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-slate-700 dark:text-slate-300">{t.share}</p>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-slate-500 dark:text-slate-400">{t.phone}</dt>
              <dd dir="ltr" className="select-all text-lg font-semibold text-slate-900 dark:text-slate-100">
                {result.phone}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500 dark:text-slate-400">{t.password}</dt>
              <dd className="mt-1 flex items-center gap-2">
                <span dir="ltr" className="flex-1 select-all rounded-lg bg-slate-100 p-3 font-mono text-xl font-bold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                  {result.temporaryPassword}
                </span>
                <CopyButton value={result.temporaryPassword} label={t.copy} copiedText={t.copied} />
              </dd>
            </div>
          </dl>
          <div className="flex justify-end">
            <button type="button" className={btn.secondary} onClick={close}>
              {t.close}
            </button>
          </div>
        </div>
      ) : step === "verify" ? (
        <div className="space-y-5">
          <p
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {t.verifyWarning}
          </p>
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.phone}</p>
            <p dir="ltr" className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              {localizeDigits(phone, lang)}
            </p>
          </div>
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-teal-700" />
            <span>{t.verified}</span>
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={close}>
              {t.cancel}
            </button>
            <button type="button" className={btn.primary} disabled={!verified} onClick={() => verified && setStep("confirm")}>
              {t.continue}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-slate-700 dark:text-slate-300">{t.confirm}</p>
          <p dir="ltr" className="font-semibold text-slate-900 dark:text-slate-100">
            {localizeDigits(phone, lang)}
          </p>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm leading-6 text-slate-700 dark:border-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-teal-700"
            />
            <span>{t.doubleCheck}</span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn.secondary} disabled={busy} onClick={close}>
              {t.cancel}
            </button>
            <button type="button" className={btn.primary} disabled={busy || !verified || !confirmed} onClick={() => void reset()}>
              {busy && <Spinner light />}
              {busy ? t.busy : t.submit}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** "পোর্টাল লগইন" card on the member detail page (manage permission). */
export function PortalLoginCard({ memberNo, memberPhone }: { memberNo: number; memberPhone: string | null }) {
  const t = useText(donorPortalText).portalCard;
  const lang = useLang();
  const [info, setInfo] = useState<DonorPortalAccountInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInfo(await donorMemberApi.portalAccount(memberNo));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [memberNo]);

  useEffect(() => {
    void load();
  }, [load]);

  const phone = info?.phone || memberPhone;
  const locked = !!info?.lockedUntil && new Date(info.lockedUntil).getTime() > Date.now();
  const status = !info?.hasAccount ? t.notCreated : !info.isActive ? t.inactive : locked ? t.locked : info.mustChangePassword ? t.mustChange : t.active;
  const tone = !info?.hasAccount
    ? "text-slate-500 dark:text-slate-400"
    : !info.isActive || locked
      ? "text-rose-600 dark:text-rose-400"
      : info.mustChangePassword
        ? "text-amber-700 dark:text-amber-300"
        : "text-emerald-700 dark:text-emerald-300";

  return (
    <section className={`${panel} p-4 sm:p-5`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.title}</h2>
        <Smartphone size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
      </div>
      {loading ? (
        <div className="mt-3 h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      ) : !phone ? (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{t.noPhone}</p>
      ) : failed ? (
        <div className="mt-3 flex items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span>{t.loadFailed}</span>
          <button type="button" className={btn.icon} onClick={() => void load()} aria-label={t.loadFailed}>
            <RefreshCw size={15} />
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <div className="flex items-start justify-between gap-3 py-2">
              <dt className="text-slate-500 dark:text-slate-400">{t.phone}</dt>
              <dd className="tabular-nums text-slate-800 dark:text-slate-200">{localizeDigits(phone, lang)}</dd>
            </div>
            <div className="flex items-start justify-between gap-3 py-2">
              <dt className="text-slate-500 dark:text-slate-400">{t.status}</dt>
              <dd className={`text-end font-medium ${tone}`}>{status}</dd>
            </div>
            {info?.hasAccount && (
              <div className="flex items-start justify-between gap-3 py-2">
                <dt className="text-slate-500 dark:text-slate-400">{t.lastLogin}</dt>
                <dd className="text-end text-slate-800 dark:text-slate-200">
                  {info.lastLoginAt ? formatDateTime(info.lastLoginAt, lang, { dateStyle: "medium", timeStyle: "short" }) : t.never}
                </dd>
              </div>
            )}
          </dl>
          {!info?.hasAccount && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.notCreatedHint}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={`${btn.soft} flex-1`} onClick={() => setResetOpen(true)}>
              <KeyRound size={15} aria-hidden="true" />
              {t.reset}
            </button>
            <Link to="/donor-members/portal" className={btn.outlineSm}>
              {t.openSettings}
            </Link>
          </div>
        </>
      )}
      {resetOpen && phone && (
        <PortalPasswordResetDialog memberNo={memberNo} phone={phone} onClose={() => setResetOpen(false)} onDone={() => void load()} />
      )}
    </section>
  );
}
