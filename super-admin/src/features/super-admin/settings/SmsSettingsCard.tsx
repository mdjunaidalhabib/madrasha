import { useEffect, useState } from "react";
import {
  MessageSquare,
  RefreshCw,
  Eye,
  EyeOff,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import {
  type PlatformSmsConfig,
  getPlatformSmsConfig,
  savePlatformSmsConfig,
  deletePlatformSmsConfig,
  checkPlatformSmsBalance,
} from "../../../services/superAdminApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

/**
 * Platform-wide SMS gateway account - every madrasa's SMS notifications go
 * out through this single account. Kept generic (URL + param names both
 * for sending and for balance-check) because Bangladeshi SMS gateways
 * (SSLWireless, Alpha SMS, BulkSMSBD, ...) all differ on exact param
 * names - the "অ্যাডভান্সড" fields let this adapt to whichever gateway is
 * in use without a code change.
 *
 * RTCOM has its own short form (account code, API key, sender ID); its URLs
 * and param names are fixed by rtcomConfig below.
 */
type SmsGatewayKind = "RTCOM" | "OTHER";

const RTCOM_API_BASE = "https://api.rtcom.xyz";

/** `type=auto` is resolved to text/unicode per message by the backend. */
const rtcomConfig = (accountCode: string) => ({
  provider: "RTCOM",
  api_url: `${RTCOM_API_BASE}/onetomany?acode=${accountCode}&type=auto&transactionType=T&contentID=`,
  http_method: "POST",
  param_api_key: "api_key",
  param_sender_id: "senderid",
  param_number: "contacts",
  param_message: "msg",
  balance_url: `${RTCOM_API_BASE}/balance?acode=${accountCode}`,
  balance_http_method: "POST",
  balance_param_api_key: "api_key",
  balance_response_path: "info.balance",
});

const isRtcomUrl = (url: string) => url.startsWith(`${RTCOM_API_BASE}/`);

/** Account code inside a saved RTCOM URL ("" when it isn't a real number). */
const rtcomAccountCode = (url: string) => /[?&]acode=(\d+)(?:&|$)/.exec(url)?.[1] ?? "";

export default function SmsSettingsCard() {
  const toast = useToastStore((s) => s.show);

  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [kind, setKind] = useState<SmsGatewayKind>("RTCOM");
  const [accountCode, setAccountCode] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [provider, setProvider] = useState("");
  const [apiUrl, setApiUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [senderId, setSenderId] = useState("");
  const [httpMethod, setHttpMethod] = useState("GET");
  const [paramApiKey, setParamApiKey] = useState("api_key");
  const [paramSenderId, setParamSenderId] = useState("senderid");
  const [paramNumber, setParamNumber] = useState("number");
  const [paramMessage, setParamMessage] = useState("message");
  const [balanceUrl, setBalanceUrl] = useState("");
  const [balanceHttpMethod, setBalanceHttpMethod] = useState("GET");
  const [balanceParamApiKey, setBalanceParamApiKey] = useState("api_key");
  const [balanceResponsePath, setBalanceResponsePath] = useState("balance");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [balanceResult, setBalanceResult] = useState<{
    success: boolean;
    balance?: number | string;
    raw?: string;
    errorMessage?: string;
  } | null>(null);

  const fillGenericFields = (data: Partial<PlatformSmsConfig>) => {
    setProvider(data.provider || "");
    setApiUrl(data.api_url || "");
    setHttpMethod(data.http_method || "GET");
    setParamApiKey(data.param_api_key || "api_key");
    setParamSenderId(data.param_sender_id || "senderid");
    setParamNumber(data.param_number || "number");
    setParamMessage(data.param_message || "message");
    setBalanceUrl(data.balance_url || "");
    setBalanceHttpMethod(data.balance_http_method || "GET");
    setBalanceParamApiKey(data.balance_param_api_key || "api_key");
    setBalanceResponsePath(data.balance_response_path || "balance");
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPlatformSmsConfig()
      .then((data) => {
        if (cancelled) return;
        setConfigured(data.configured);
        setSenderId(data.sender_id || "");
        if (data.configured) {
          const url = data.api_url || "";
          setKind(isRtcomUrl(url) ? "RTCOM" : "OTHER");
          setAccountCode(isRtcomUrl(url) ? rtcomAccountCode(url) : "");
        }
        fillGenericFields(data);
      })
      .catch((err) => {
        logger.error("LOAD PLATFORM SMS CONFIG ERROR:", err);
        toast("SMS কনফিগারেশন লোড করা যায়নি", "error");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    const isRtcom = kind === "RTCOM";
    if (isRtcom) {
      if (!/^\d+$/.test(accountCode.trim())) {
        toast("সঠিক Account Code দিন (শুধু সংখ্যা)", "error");
        return;
      }
      if (!senderId.trim()) {
        toast("RTCOM-এর জন্য Sender ID আবশ্যক", "error");
        return;
      }
      if (!apiKey.trim()) {
        toast("সেভ করতে API Key লিখুন", "error");
        return;
      }
    } else if (!apiUrl.trim() || !apiKey.trim()) {
      toast("API URL ও API Key আবশ্যক", "error");
      return;
    }
    const rtcom = rtcomConfig(accountCode.trim());
    setSaving(true);
    try {
      await savePlatformSmsConfig({
        api_key: apiKey.trim(),
        sender_id: senderId.trim() || undefined,
        ...(isRtcom
          ? rtcom
          : {
              provider: provider.trim() || undefined,
              api_url: apiUrl.trim(),
              http_method: httpMethod,
              param_api_key: paramApiKey.trim() || undefined,
              param_sender_id: paramSenderId.trim() || undefined,
              param_number: paramNumber.trim() || undefined,
              param_message: paramMessage.trim() || undefined,
              balance_url: balanceUrl.trim() || undefined,
              balance_http_method: balanceHttpMethod,
              balance_param_api_key: balanceParamApiKey.trim() || undefined,
              balance_response_path: balanceResponsePath.trim() || undefined,
            }),
      });
      if (isRtcom) fillGenericFields(rtcom);
      setConfigured(true);
      setApiKey("");
      setBalanceResult(null);
      toast("SMS গেটওয়ে কনফিগারেশন সেভ হয়েছে", "success");
    } catch (err) {
      logger.error("SAVE PLATFORM SMS CONFIG ERROR:", err);
      toast("সেভ করা যায়নি", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    useConfirmStore.getState().show({
      title: "SMS গেটওয়ে কনফিগারেশন মুছুন",
      message: "প্ল্যাটফর্ম SMS অ্যাকাউন্ট সরিয়ে ফেলতে চান? এরপর কোনো মাদ্রাসা থেকেই SMS পাঠানো যাবে না।",
      confirmText: "মুছুন",
      danger: true,
      onConfirm: async () => {
        try {
          await deletePlatformSmsConfig();
          setConfigured(false);
          setApiUrl("");
          setAccountCode("");
          setApiKey("");
          setBalanceResult(null);
          toast("কনফিগারেশন মুছে ফেলা হয়েছে", "success");
        } catch (err) {
          logger.error("DELETE PLATFORM SMS CONFIG ERROR:", err);
          toast("মুছে ফেলা যায়নি", "error");
        }
      },
    });
  };

  const checkBalance = async () => {
    setChecking(true);
    try {
      const result = await checkPlatformSmsBalance();
      setBalanceResult(result);
      if (!result.success) toast(result.errorMessage || "ব্যালেন্স চেক করা যায়নি", "error");
    } catch (err: any) {
      const msg = err?.response?.data?.message || "ব্যালেন্স চেক করা যায়নি";
      logger.error("CHECK PLATFORM SMS BALANCE ERROR:", err);
      setBalanceResult({ success: false, errorMessage: msg });
      toast(msg, "error");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <MessageSquare size={20} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">SMS গেটওয়ে</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              সব মাদ্রাসার SMS নোটিফিকেশন এই একটি অ্যাকাউন্ট থেকে পাঠানো হবে।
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
        <>
          <div className="mb-4 inline-flex rounded-lg border p-1 dark:border-slate-700" role="group" aria-label="SMS গেটওয়ে বাছাই">
            {(["RTCOM", "OTHER"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
                  kind === k
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {k === "RTCOM" ? "RTCOM" : "অন্যান্য"}
              </button>
            ))}
          </div>

          {kind === "RTCOM" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="rtcom-acode" className="mb-1 block text-sm font-semibold dark:text-slate-200">Account Code</label>
                <input
                  id="rtcom-acode"
                  inputMode="numeric"
                  autoComplete="off"
                  className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  value={accountCode}
                  onChange={(e) => setAccountCode(e.target.value)}
                  placeholder="RTCOM প্যানেলের উপরে লেখা থাকে"
                />
              </div>
              <div>
                <label htmlFor="rtcom-sender" className="mb-1 block text-sm font-semibold dark:text-slate-200">Sender ID</label>
                <input
                  id="rtcom-sender"
                  autoComplete="off"
                  className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  placeholder="অনুমোদিত নম্বর, যেমন 8809XXXXXXXXX"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rtcom-key" className="mb-1 block text-sm font-semibold dark:text-slate-200">API Key</label>
                <div className="relative">
                  <input
                    id="rtcom-key"
                    type={showKey ? "text" : "password"}
                    autoComplete="new-password"
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 pr-11"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={configured ? "সেভ করা আছে — কিছু বদলাতে চাইলে আবার লিখুন" : "RTCOM প্যানেল থেকে কপি করুন"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? "API Key লুকান" : "API Key দেখান"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 dark:text-slate-400"
                  >
                    {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold dark:text-slate-200">গেটওয়ে (ঐচ্ছিক লেবেল)</label>
                  <input
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    placeholder="e.g. BulkSMSBD"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold dark:text-slate-200">Sender ID</label>
                  <input
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={senderId}
                    onChange={(e) => setSenderId(e.target.value)}
                    placeholder="ঐচ্ছিক"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-sm font-semibold dark:text-slate-200">API URL</label>
                  <input
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold dark:text-slate-200">API Key</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={configured ? "•••••••••• (পরিবর্তনে নতুন মান দিন)" : ""}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold dark:text-slate-200">HTTP Method</label>
                  <select
                    className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={httpMethod}
                    onChange={(e) => setHttpMethod(e.target.value)}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="mt-3 text-xs font-medium text-blue-600 underline dark:text-blue-400"
              >
                {showAdvanced ? "অ্যাডভান্সড সেটিংস লুকান" : "অ্যাডভান্সড সেটিংস (প্যারামিটার নাম, ব্যালেন্স চেক)"}
              </button>

              {showAdvanced && (
                <div className="mt-3 space-y-3 rounded-md border border-dashed border-gray-300 p-3 dark:border-slate-700">
                  <p className="text-xs text-gray-500 dark:text-slate-400">
                    গেটওয়ে যে প্যারামিটার নাম প্রত্যাশা করে, সেগুলো এখানে মিলিয়ে দিন (ডিফল্টে না মিললে SMS পাঠানো ব্যর্থ হবে)।
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">param: api key</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={paramApiKey} onChange={(e) => setParamApiKey(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">param: sender id</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={paramSenderId} onChange={(e) => setParamSenderId(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">param: number</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={paramNumber} onChange={(e) => setParamNumber(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">param: message</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={paramMessage} onChange={(e) => setParamMessage(e.target.value)} />
                    </div>
                  </div>

                  <p className="text-xs text-gray-500 dark:text-slate-400">
                    ব্যালেন্স চেক করার এন্ডপয়েন্ট (না দিলে ব্যালেন্স চেক ফিচার কাজ করবে না):
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">Balance URL</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={balanceUrl} onChange={(e) => setBalanceUrl(e.target.value)} placeholder="https://..." />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">Method</label>
                      <select className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={balanceHttpMethod} onChange={(e) => setBalanceHttpMethod(e.target.value)}>
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">param: api key</label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={balanceParamApiKey} onChange={(e) => setBalanceParamApiKey(e.target.value)} />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-semibold dark:text-slate-200">
                        Response এ ব্যালেন্স ফিল্ডের path (dot-path, যেমন "balance" বা "data.balance")
                      </label>
                      <input className="w-full rounded border px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" value={balanceResponsePath} onChange={(e) => setBalanceResponsePath(e.target.value)} />
                    </div>
                  </div>
                </div>
              )}

            </>
          )}

          <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
            সেভ করার পর API Key আর কখনো দেখানো হয় না — পরিবর্তন করতে হলে আবার নতুন করে লিখুন।
          </p>
        </>
      )}

      {configured && balanceResult && (
        <div
          className={`mt-4 rounded-md border px-3 py-2 text-sm ${
            balanceResult.success
              ? "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
          }`}
        >
          {balanceResult.success
            ? balanceResult.balance !== undefined
              ? `ব্যালেন্স: ${balanceResult.balance}`
              : balanceResult.raw
                ? `গেটওয়ে সাড়া: ${balanceResult.raw}`
                : "গেটওয়ে সংযুক্ত আছে"
            : balanceResult.errorMessage || "চেক করা যায়নি"}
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
              onClick={checkBalance}
              disabled={checking}
              className="flex h-9 items-center gap-2 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw size={14} className={checking ? "animate-spin" : ""} />
              {checking ? "চেক হচ্ছে..." : "ব্যালেন্স চেক করুন"}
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
