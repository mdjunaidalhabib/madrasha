import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, ExternalLink, Globe, Inbox, Info, LogIn, RefreshCw, Save } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { copyText } from "../online-class/onlineClassFormat";
import { donorMemberText } from "./donorMember.text";
import { donorPortalText } from "./donorPortal.text";
import type { DonorPortalSettings } from "./donorMember.types";
import { btn, EmptyPanel, field, PageHeading, panel, Spinner, ToggleSwitch } from "./components/DonorBits";

const INSTRUCTIONS_MAX = 4000;

export default function DonorPortalSettingsPage() {
  const t = useText(donorMemberText);
  const p = useText(donorPortalText).portal;
  const lang = useLang();
  const [settings, setSettings] = useState<DonorPortalSettings | null>(null);
  const [saved, setSaved] = useState<DonorPortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await donorMemberApi.portalSettings();
      setSettings(data);
      setSaved(data);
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

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const data = await donorMemberApi.savePortalSettings({
        enabled: settings.enabled,
        allowOnlineClaim: settings.allowOnlineClaim,
        payInstructions: settings.payInstructions?.trim() || null,
      });
      const next = { ...settings, ...data, portalUrl: data.portalUrl || settings.portalUrl, portalPath: data.portalPath || settings.portalPath };
      setSettings(next);
      setSaved(next);
      useToastStore.getState().show(p.saved, "success");
    } catch {
      // interceptor toasts
    } finally {
      setSaving(false);
    }
  };

  const set = (patch: Partial<DonorPortalSettings>) => setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
  const dirty =
    !!settings &&
    !!saved &&
    (settings.enabled !== saved.enabled ||
      settings.allowOnlineClaim !== saved.allowOnlineClaim ||
      (settings.payInstructions ?? "") !== (saved.payInstructions ?? ""));

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
      <PageHeading
        title={p.title}
        subtitle={p.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <Link to="/donor-members/claims" className={btn.secondary}>
            <Inbox size={16} aria-hidden="true" />
            {p.claimsLink}
          </Link>
        }
      />

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : error || !settings ? (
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
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className={`${panel} space-y-4 p-4 sm:p-5`}>
            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-slate-800 dark:text-slate-100">{p.enabled}</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{p.enabledHint}</span>
              </span>
              <ToggleSwitch checked={settings.enabled} onChange={(v) => set({ enabled: v })} label={p.enabled} />
            </div>

            <div
              className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 transition dark:border-slate-700 ${
                settings.enabled ? "" : "opacity-60"
              }`}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{p.allowClaim}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">{p.allowClaimHint}</span>
              </span>
              <ToggleSwitch checked={settings.allowOnlineClaim} onChange={(v) => set({ allowOnlineClaim: v })} label={p.allowClaim} />
            </div>

            <label className={field.label}>
              <span>{p.instructions}</span>
              <textarea
                className={`${field.input} h-auto min-h-[120px] py-2.5 leading-relaxed`}
                maxLength={INSTRUCTIONS_MAX}
                value={settings.payInstructions ?? ""}
                placeholder={p.instructionsPlaceholder}
                onChange={(e) => set({ payInstructions: e.target.value })}
              />
              <span className="flex justify-between gap-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                <span>{p.instructionsHint}</span>
                <span className="tabular-nums">
                  {localizeDigits((settings.payInstructions ?? "").length, lang)}/{localizeDigits(INSTRUCTIONS_MAX, lang)}
                </span>
              </span>
            </label>

            {settings.hasPaymentMethods === false && settings.allowOnlineClaim && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                {p.noMethods}
              </p>
            )}

            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-sm text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
              <Info size={15} className="shrink-0" aria-hidden="true" />
              {p.methodsNote}
              <Link to="/settings/website?tab=donations" className="font-medium underline underline-offset-2">
                {p.methodsLink}
              </Link>
            </p>

            <div className="flex justify-end">
              <button type="button" className={btn.primary} onClick={() => void save()} disabled={saving || !dirty}>
                {saving ? <Spinner light /> : <Save size={16} aria-hidden="true" />}
                {p.save}
              </button>
            </div>
          </section>

          <aside className="min-w-0 space-y-5">
            <PortalLinkCard url={settings.portalUrl || null} path={settings.portalPath || null} live={!!saved?.enabled} />

            <section className={`${panel} p-4 sm:p-5`}>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <LogIn size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
                {p.guideTitle}
              </h2>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {p.guide.map((line, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-700 dark:bg-teal-950/50 dark:text-teal-300">
                      {localizeDigits(i + 1, lang)}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

function PortalLinkCard({ url, path, live }: { url: string | null; path: string | null; live: boolean }) {
  const p = useText(donorPortalText).portal;
  return (
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
        <Globe size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
        {p.linkTitle}
      </h2>
      {!url ? (
        <div className="mt-3 space-y-2 text-sm text-slate-500 dark:text-slate-400">
          <p>{p.noLink}</p>
          {path && (
            <p dir="ltr" className="rounded-lg bg-slate-100 px-3 py-2 text-center font-mono text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              {path}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{p.linkHint}</p>
          <div className="mt-4 flex justify-center">
            <div className={`rounded-2xl border border-slate-200 bg-white p-3 ${live ? "" : "opacity-50"}`}>
              <QRCodeSVG value={url} size={168} level="M" marginSize={1} />
            </div>
          </div>
          <p dir="ltr" className="mt-3 break-all rounded-lg bg-slate-100 px-3 py-2 text-center font-mono text-sm text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {url}
          </p>
          {!live && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{p.offNotice}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={btn.soft}
              onClick={async () => {
                if (await copyText(url)) useToastStore.getState().show(p.copied, "success");
              }}
            >
              {p.copy}
            </button>
            <a href={url} target="_blank" rel="noopener noreferrer" className={btn.outlineSm}>
              <ExternalLink size={14} aria-hidden="true" />
              {p.open}
            </a>
          </div>
        </>
      )}
    </section>
  );
}
