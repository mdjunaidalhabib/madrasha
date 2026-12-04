import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Copy, Link2Off, Loader2, ShieldCheck, XCircle } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import {
  disconnectDomain,
  getDomainSetup,
  redeployDomainApp,
  verifyDomain,
  type DomainKind,
  type DomainSetupStatus,
  type DomainVerifyResult,
} from "../../../services/domainSetupApi";
import { domainSetupText } from "./domainSetup.text";

const POLL_MS = 15_000;
const MAX_POLLS = 60; // ~15 minutes: a Coolify redeploy + Let's Encrypt

const SECOND_LEVEL = new Set(["com", "net", "org", "edu", "ac", "gov", "co", "info", "gen"]);
/** Same rule as the backend's dnsRecordName - only for the hint box. */
function recordName(host: string) {
  const labels = host.split(".");
  const apex = labels.length >= 3 && labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2;
  return labels.length <= apex ? "@" : labels.slice(0, labels.length - apex).join(".");
}
function cleanInput(value: string) {
  return value.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split("/")[0].split(":")[0];
}
const errorMessage = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } }).response?.data?.message;

type StepState = "ok" | "fail" | "wait" | "idle";

function Step({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  const icon =
    state === "ok" ? <CheckCircle2 size={18} className="text-emerald-600" /> :
    state === "fail" ? <XCircle size={18} className="text-rose-600" /> :
    state === "wait" ? <Loader2 size={18} className="animate-spin text-amber-600" /> :
    <Circle size={18} className="text-slate-300 dark:text-slate-600" />;
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</p>
        {detail && <p className="break-words text-xs text-slate-600 dark:text-slate-400">{detail}</p>}
      </div>
    </li>
  );
}

function DomainCard({
  madrasaId,
  kind,
  status,
  onChanged,
}: {
  madrasaId: number;
  kind: DomainKind;
  status: DomainSetupStatus;
  onChanged: (kind: DomainKind, domain: string | null) => void;
}) {
  const t = useText(domainSetupText);
  const show = useToastStore((s) => s.show);
  const saved = status[kind].domain;
  const [input, setInput] = useState(saved || "");
  const [result, setResult] = useState<DomainVerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [polls, setPolls] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
    clearTimeout(timer.current);
  }, []);

  const host = cleanInput(input);
  const isSaved = Boolean(saved) && host === saved;
  const ips = result?.record.values.length ? result.record.values : status.target_ips;
  const waiting = Boolean(result && !result.connected && result.dns.ok && !result.server.error && polls > 0 && polls < MAX_POLLS);

  const run = useCallback(
    async (domain: string, attempt: number, force = false) => {
      clearTimeout(timer.current);
      setBusy(true);
      try {
        const data = await verifyDomain(madrasaId, kind, domain, force);
        if (!alive.current) return;
        setResult(data);
        if (data.connected) {
          setPolls(0);
          if (data.changed) show(t.done(data.domain), "success");
          onChanged(kind, data.domain);
          return;
        }
        // DNS fine and the server side is (being) set up -> keep checking SSL.
        const keepWaiting = data.dns.ok && !data.server.error && attempt < MAX_POLLS;
        setPolls(keepWaiting ? attempt + 1 : attempt);
        if (keepWaiting) timer.current = setTimeout(() => void run(domain, attempt + 1), POLL_MS);
      } catch (error) {
        if (alive.current) show(errorMessage(error) || t.failed, "error");
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [kind, madrasaId, onChanged, show, t],
  );

  const confirmForce = () =>
    useConfirmStore.getState().show({
      title: t.forceTitle,
      message: t.forceMessage,
      confirmText: t.force,
      danger: true,
      onConfirm: () => run(host, MAX_POLLS, true),
    });

  // Saved domain -> disconnect + remove from server. Unsaved attempt (it may
  // already be on the Coolify app) -> remove from server only.
  const removeTarget = saved || host;
  const confirmDisconnect = () =>
    removeTarget &&
    useConfirmStore.getState().show({
      title: saved ? t.disconnectTitle : t.removeTitle,
      message: saved ? t.disconnectMessage(removeTarget) : t.removeMessage(removeTarget),
      confirmText: saved ? t.disconnect : t.removeFromServer,
      danger: true,
      onConfirm: async () => {
        try {
          const data = await disconnectDomain(madrasaId, kind, removeTarget);
          clearTimeout(timer.current);
          setResult(null);
          setPolls(0);
          setInput("");
          if (saved) onChanged(kind, null);
          if (data.server_error) show(t.serverError(data.server_error), "error");
          else show(saved ? t.disconnected : data.server_removed ? t.removedFromServer : t.notOnServer, "success");
        } catch (error) {
          show(errorMessage(error) || t.failed, "error");
        }
      },
    });

  const redeploy = async () => {
    setBusy(true);
    try {
      await redeployDomainApp(madrasaId, kind);
      show(t.redeployStarted, "success");
      // Coolify needs a while to rebuild - start the normal SSL wait loop.
      setPolls(1);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(host, 1), POLL_MS);
    } catch (error) {
      show(errorMessage(error) || t.failed, "error");
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      show(t.copied, "success");
    } catch {
      /* clipboard blocked - value is visible anyway */
    }
  };

  // Step states for the current result.
  const r = result && result.domain === host ? result : null;
  const dnsDetail = !r ? undefined : r.dns.ok ? t.dnsOk : r.dns.found_a.length ? t.dnsWrong(r.dns.found_a.join(", "), r.dns.expected.join(", ")) : t.dnsMissing;
  const serverState: StepState = !r || !r.dns.ok ? "idle" : r.server.error ? "fail" : r.server.mode === "manual" ? (r.ssl.ok ? "ok" : "wait") : r.server.changed ? "wait" : "ok";
  const serverDetail = !r || !r.dns.ok ? undefined : r.server.error ? t.serverError(r.server.error) : r.server.mode === "manual" ? t.serverManual(r.domain) : r.server.changed ? t.serverRestarting : t.serverAuto;
  const sslState: StepState = !r || !r.dns.ok || r.server.error ? "idle" : r.ssl.ok ? "ok" : waiting || busy ? "wait" : "fail";
  const sslDetail = sslState === "ok" ? t.sslOk : sslState === "wait" ? t.sslWaiting : sslState === "fail" ? t.sslGaveUp : undefined;

  const title = kind === "website" ? t.websiteTitle : t.adminTitle;
  const hint = kind === "website" ? t.websiteHint : t.adminHint;

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
            saved ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {saved ? <ShieldCheck size={14} aria-hidden="true" /> : null}
          {saved ? `${t.connected}: ${saved}` : t.notConnected}
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          aria-label={title}
          className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          placeholder={kind === "website" ? "school.com" : "admin.school.com"}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            clearTimeout(timer.current);
            setPolls(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && host && !busy) {
              e.preventDefault();
              void run(host, 0);
            }
          }}
        />
        <Button type="button" className="shrink-0" disabled={!host || busy} onClick={() => void run(host, 0)}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          {busy ? t.checking : r ? t.recheck : t.verify}
        </Button>
        {(saved || (host && status.automation[kind])) && (
          <Button type="button" variant="secondary" className="shrink-0" disabled={busy} onClick={confirmDisconnect}>
            <Link2Off size={16} aria-hidden="true" />
            {saved ? t.disconnect : t.removeFromServer}
          </Button>
        )}
      </div>

      {host && !isSaved && (
        <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">{t.dnsBox}</p>
          {ips.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500 dark:text-slate-400">
                  <tr><th className="pr-4 font-medium">{t.type}</th><th className="pr-4 font-medium">{t.name}</th><th className="font-medium">{t.value}</th></tr>
                </thead>
                <tbody className="font-mono text-slate-900 dark:text-slate-100">
                  {ips.map((ip) => (
                    <tr key={ip}>
                      <td className="pr-4">A</td>
                      <td className="pr-4">
                        {recordName(host)}
                        <button type="button" onClick={() => void copy(recordName(host))} aria-label={`${t.copy} ${t.name}`} className="ml-1 align-middle text-slate-400 hover:text-teal-600"><Copy size={13} /></button>
                      </td>
                      <td>
                        {ip}
                        <button type="button" onClick={() => void copy(ip)} aria-label={`${t.copy} ${t.value}`} className="ml-1 align-middle text-slate-400 hover:text-teal-600"><Copy size={13} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-300">{t.noTarget}</p>
          )}
        </div>
      )}

      {r && (
        <ol className="space-y-2" aria-live="polite">
          <Step state={r.dns.ok ? "ok" : "fail"} label={t.stepDns} detail={dnsDetail} />
          {r.dns.stray_aaaa && <li className="pl-6 text-xs text-amber-700 dark:text-amber-300">{t.strayAaaa}</li>}
          <Step state={serverState} label={t.stepServer} detail={serverDetail} />
          <Step state={sslState} label={t.stepSsl} detail={sslDetail} />
          <Step state={r.connected ? "ok" : "idle"} label={t.stepDone} detail={r.connected ? t.done(r.domain) : undefined} />
        </ol>
      )}

      {r && !r.connected && !busy && !waiting && r.dns.ok && r.server.mode === "coolify" && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
          <p className="flex-1 text-xs text-amber-800 dark:text-amber-200">{t.redeployHint}</p>
          <Button type="button" variant="secondary" className="shrink-0" onClick={() => void redeploy()}>
            {t.redeploy}
          </Button>
        </div>
      )}

      {r && !r.connected && !busy && !waiting && (
        <button type="button" onClick={confirmForce} className="text-xs text-slate-500 underline hover:text-rose-600 dark:text-slate-400">
          {t.force}
        </button>
      )}
    </section>
  );
}

/** Website + admin domain setup for one institution: the super admin types
 * a domain and presses verify; the backend checks DNS, adds it to Coolify
 * (proxy + SSL) and saves it once https works. */
export default function DomainSetupSection({
  madrasaId,
  onChanged,
}: {
  madrasaId: number;
  onChanged: (kind: DomainKind, domain: string | null) => void;
}) {
  const t = useText(domainSetupText);
  const [status, setStatus] = useState<DomainSetupStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDomainSetup(madrasaId)
      .then((data) => !cancelled && setStatus(data))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [madrasaId]);

  const handleChanged = useCallback(
    (kind: DomainKind, domain: string | null) => {
      setStatus((prev) => (prev ? { ...prev, [kind]: { domain } } : prev));
      onChanged(kind, domain);
    },
    [onChanged],
  );

  if (failed) return <p role="alert" className="text-sm text-rose-700 dark:text-rose-300 md:col-span-2">{t.loadFailed}</p>;
  if (!status) return <p role="status" className="text-sm text-slate-500 md:col-span-2"><Loader2 size={16} className="mr-1 inline animate-spin" aria-hidden="true" /></p>;

  return (
    <div className="space-y-3 md:col-span-2">
      {(!status.automation.website || !status.automation.admin) && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{t.automationOff}</p>
      )}
      <DomainCard madrasaId={madrasaId} kind="website" status={status} onChanged={handleChanged} />
      <DomainCard madrasaId={madrasaId} kind="admin" status={status} onChanged={handleChanged} />
    </div>
  );
}
