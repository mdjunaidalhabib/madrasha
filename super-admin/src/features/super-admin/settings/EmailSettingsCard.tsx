import { useEffect, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import {
  getPlatformEmailConfig,
  savePlatformEmailConfig,
  deletePlatformEmailConfig,
  checkPlatformEmailConnection,
} from "../../../services/superAdminApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

/** Platform-wide SMTP account used to send every madrasa's Email
 * notifications. SMTP has no balance concept, so this offers a
 * connection test instead. */
export default function EmailSettingsCard() {
  const toast = useToastStore((s) => s.show);

  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [secure, setSecure] = useState(false);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; errorMessage?: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPlatformEmailConfig()
      .then((data) => {
        if (cancelled) return;
        setConfigured(data.configured);
        setHost(data.host || "");
        setPort(data.port ? String(data.port) : "587");
        setSecure(Boolean(data.secure));
        setUser(data.user || "");
        setFromName(data.from_name || "");
        setFromEmail(data.from_email || "");
      })
      .catch((err) => {
        logger.error("LOAD PLATFORM EMAIL CONFIG ERROR:", err);
        toast("Email কনফিগারেশন লোড করা যায়নি", "error");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    if (!host.trim() || !user.trim() || !pass.trim() || !fromEmail.trim()) {
      toast("Host, User, Password ও From Email — সবগুলো আবশ্যক", "error");
      return;
    }
    setSaving(true);
    try {
      await savePlatformEmailConfig({
        host: host.trim(),
        port: port ? Number(port) : 587,
        secure,
        user: user.trim(),
        pass: pass.trim(),
        from_name: fromName.trim() || undefined,
        from_email: fromEmail.trim(),
      });
      setConfigured(true);
      setPass("");
      setTestResult(null);
      toast("Email কনফিগারেশন সেভ হয়েছে", "success");
    } catch (err) {
      logger.error("SAVE PLATFORM EMAIL CONFIG ERROR:", err);
      toast("সেভ করা যায়নি", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    useConfirmStore.getState().show({
      title: "Email কনফিগারেশন মুছুন",
      message: "প্ল্যাটফর্ম SMTP অ্যাকাউন্ট সরিয়ে ফেলতে চান? এরপর কোনো মাদ্রাসা থেকেই Email পাঠানো যাবে না।",
      confirmText: "মুছুন",
      danger: true,
      onConfirm: async () => {
        try {
          await deletePlatformEmailConfig();
          setConfigured(false);
          setHost("");
          setUser("");
          setPass("");
          setFromEmail("");
          setTestResult(null);
          toast("কনফিগারেশন মুছে ফেলা হয়েছে", "success");
        } catch (err) {
          logger.error("DELETE PLATFORM EMAIL CONFIG ERROR:", err);
          toast("মুছে ফেলা যায়নি", "error");
        }
      },
    });
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      const result = await checkPlatformEmailConnection();
      setTestResult(result);
      if (!result.success) toast(result.errorMessage || "সংযোগ ব্যর্থ হয়েছে", "error");
    } catch (err: any) {
      const msg = err?.response?.data?.message || "সংযোগ পরীক্ষা করা যায়নি";
      logger.error("TEST PLATFORM EMAIL CONNECTION ERROR:", err);
      setTestResult({ success: false, errorMessage: msg });
      toast(msg, "error");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-violet-50 p-2 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400">
            <Mail size={20} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Email (SMTP)</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              সব মাদ্রাসার Email নোটিফিকেশন এই একটি SMTP অ্যাকাউন্ট থেকে পাঠানো হবে।
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
            configured ? "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
          }`}
        >
          {loading ? "..." : configured ? "কনফিগার করা আছে" : "কনফিগার করা নেই"}
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 dark:text-slate-400">লোড হচ্ছে...</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">SMTP Host</label>
            <input className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.example.com" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">Port</label>
            <input className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={port} onChange={(e) => setPort(e.target.value)} placeholder="587" />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm dark:text-slate-200">
              <input type="checkbox" checked={secure} onChange={(e) => setSecure(e.target.checked)} />
              Secure (SSL, port 465)
            </label>
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">User</label>
            <input className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={user} onChange={(e) => setUser(e.target.value)} placeholder="you@example.com" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">Password</label>
            <input type="password" className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={configured ? "•••••••••• (পরিবর্তনে নতুন মান দিন)" : ""} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">From Name</label>
            <input className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Madrasa Management" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">From Email</label>
            <input className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="noreply@example.com" />
          </div>
        </div>
      )}
      {!loading && (
        <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
          সেভ করার পর Password আর কখনো দেখানো হয় না — পরিবর্তন করতে হলে আবার নতুন করে লিখুন।
        </p>
      )}

      {configured && testResult && (
        <div
          className={`mt-4 rounded-md border px-3 py-2 text-sm ${
            testResult.success
              ? "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
          }`}
        >
          {testResult.success ? "SMTP সংযোগ সফল" : testResult.errorMessage || "সংযোগ ব্যর্থ হয়েছে"}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {configured && (
            <Button variant="danger" onClick={remove} disabled={loading || saving}>
              মুছুন
            </Button>
          )}
          {configured && (
            <button
              type="button"
              onClick={testConnection}
              disabled={testing}
              className="flex h-9 items-center gap-2 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw size={14} className={testing ? "animate-spin" : ""} />
              {testing ? "পরীক্ষা হচ্ছে..." : "সংযোগ পরীক্ষা করুন"}
            </button>
          )}
        </div>
        <Button onClick={save} disabled={loading || saving}>
          {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
        </Button>
      </div>
    </div>
  );
}
