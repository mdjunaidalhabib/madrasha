import { useEffect, useState, type ReactNode } from "react";
import {
  MessageSquare,
  RefreshCw,
  Eye,
  EyeOff,
  Pencil,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import {
  type PlatformSmsConfig,
  getPlatformSmsConfig,
  savePlatformSmsConfig,
  checkPlatformSmsBalance,
} from "../../../services/superAdminApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

/**
 * Platform-wide SMS gateway account - every madrasa's SMS notifications go
 * out through this single account. Kept generic (URL + param names both
 * for sending and for balance-check) because Bangladeshi SMS gateways
 * (SSLWireless, Alpha SMS, BulkSMSBD, ...) all differ on exact param
 * names - the param-name fields let this adapt to whichever gateway is
 * in use without a code change.
 *
 * RTCOM has its own form: account code, API key and sender ID, plus every
 * other value from its API docs, prefilled from RTCOM_DEFAULTS and editable.
 */
type SmsGatewayKind = "RTCOM" | "OTHER";

const RTCOM_API_BASE = "https://api.rtcom.xyz";

/** Values from RTCOM's API docs; a field left empty is saved as its default. */
const RTCOM_DEFAULTS = {
  sendUrl: `${RTCOM_API_BASE}/onetomany`,
  sendMethod: "POST",
  paramApiKey: "api_key",
  paramSenderId: "senderid",
  paramNumber: "contacts",
  paramMessage: "msg",
  /** "auto" is resolved to text/unicode per message by the backend. */
  type: "auto",
  transactionType: "T",
  contentId: "",
  balanceUrl: `${RTCOM_API_BASE}/balance`,
  balanceMethod: "POST",
  balanceParamApiKey: "api_key",
  balancePath: "info.balance",
};
type RtcomFields = typeof RTCOM_DEFAULTS;

type RtcomFieldInfo = { key: keyof RtcomFields; label: string; hint?: string; method?: boolean; wide?: boolean };

const RTCOM_SEND_FIELDS: RtcomFieldInfo[] = [
  { key: "sendUrl", label: "SMS পাঠানোর URL", wide: true },
  { key: "sendMethod", label: "Request Method", method: true },
  { key: "type", label: "type", hint: "auto = বাংলা হলে unicode, ইংরেজি হলে text" },
  { key: "transactionType", label: "transactionType" },
  { key: "contentId", label: "contentID", hint: "না থাকলে খালি রাখুন" },
  { key: "paramApiKey", label: "API Key-এর প্যারামিটার নাম" },
  { key: "paramSenderId", label: "Sender ID-র প্যারামিটার নাম" },
  { key: "paramNumber", label: "মোবাইল নম্বরের প্যারামিটার নাম" },
  { key: "paramMessage", label: "মেসেজের প্যারামিটার নাম" },
];

const RTCOM_BALANCE_FIELDS: RtcomFieldInfo[] = [
  { key: "balanceUrl", label: "ব্যালেন্স চেকের URL", wide: true },
  { key: "balanceMethod", label: "Request Method", method: true },
  { key: "balanceParamApiKey", label: "API Key-এর প্যারামিটার নাম" },
  { key: "balancePath", label: "রেসপন্সে ব্যালেন্সের জায়গা", hint: "যেমন info.balance" },
];

const isHttpUrl = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
};

const withQuery = (base: string, params: Record<string, string>) => {
  const url = new URL(base);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
};

const withoutQuery = (full: string, keys: string[]) => {
  const url = new URL(full);
  keys.forEach((key) => url.searchParams.delete(key));
  return url.toString();
};

/** Trims every field and puts the default back where it was left empty. */
const completeRtcomFields = (fields: RtcomFields): RtcomFields => {
  const result = { ...fields };
  (Object.keys(result) as (keyof RtcomFields)[]).forEach((key) => {
    result[key] = result[key].trim() || RTCOM_DEFAULTS[key];
  });
  return result;
};

/** The fixed params (acode, type, ...) are stored in the URLs' query string. */
const rtcomConfig = (accountCode: string, f: RtcomFields) => ({
  provider: "RTCOM",
  api_url: withQuery(f.sendUrl, {
    acode: accountCode,
    type: f.type,
    transactionType: f.transactionType,
    contentID: f.contentId,
  }),
  http_method: f.sendMethod,
  param_api_key: f.paramApiKey,
  param_sender_id: f.paramSenderId,
  param_number: f.paramNumber,
  param_message: f.paramMessage,
  balance_url: withQuery(f.balanceUrl, { acode: accountCode }),
  balance_http_method: f.balanceMethod,
  balance_param_api_key: f.balanceParamApiKey,
  balance_response_path: f.balancePath,
});

/** Reverse of rtcomConfig, for showing a saved config in the form. */
const rtcomFieldsFrom = (data: Partial<PlatformSmsConfig>): RtcomFields => {
  const url = data.api_url || "";
  const balanceUrl = data.balance_url || "";
  const query = isHttpUrl(url) ? new URL(url).searchParams : new URLSearchParams();
  return completeRtcomFields({
    sendUrl: isHttpUrl(url) ? withoutQuery(url, ["acode", "type", "transactionType", "contentID"]) : "",
    sendMethod: data.http_method || "",
    paramApiKey: data.param_api_key || "",
    paramSenderId: data.param_sender_id || "",
    paramNumber: data.param_number || "",
    paramMessage: data.param_message || "",
    type: query.get("type") || "",
    transactionType: query.get("transactionType") || "",
    contentId: query.get("contentID") || "",
    balanceUrl: isHttpUrl(balanceUrl) ? withoutQuery(balanceUrl, ["acode"]) : "",
    balanceMethod: data.balance_http_method || "",
    balanceParamApiKey: data.balance_param_api_key || "",
    balancePath: data.balance_response_path || "",
  });
};

/** The provider check keeps RTCOM selected after its URL has been edited. */
const isRtcomConfig = (data: Partial<PlatformSmsConfig>) =>
  data.provider === "RTCOM" || (data.api_url || "").startsWith(`${RTCOM_API_BASE}/`);

/** Account code inside a saved RTCOM URL ("" when it isn't a real number). */
const rtcomAccountCode = (url: string) => /[?&]acode=(\d+)(?:&|$)/.exec(url)?.[1] ?? "";

/** "1.4000" -> "1.40". Whole numbers (may be an SMS count) and text stay as sent. */
const formatBalance = (balance: number | string) =>
  /^-?\d+\.\d+$/.test(String(balance).trim()) ? Number(balance).toFixed(2) : String(balance);

type SectionKey = "account" | "send" | "balance";

const INPUT_CLASS =
  "w-full rounded border px-3 py-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900 dark:disabled:text-slate-300";

function SectionActions({ saving, onCancel, onSave }: { saving: boolean; onCancel?: () => void; onSave: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="h-9 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          বাতিল
        </button>
      )}
      <Button onClick={onSave} disabled={saving}>
        {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
      </Button>
    </div>
  );
}

/** One group of fields: read-only until its pencil is pressed. */
function SettingsSection({
  title,
  locked,
  canEdit,
  showActions,
  saving,
  onEdit,
  onCancel,
  onSave,
  children,
}: {
  title: string;
  locked: boolean;
  canEdit: boolean;
  showActions: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-xl border p-4 ${showActions ? "border-indigo-400 dark:border-indigo-500" : "dark:border-slate-700"}`}>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        {canEdit && (
          <button
            type="button"
            onClick={onEdit}
            title={`${title} এডিট করুন`}
            aria-label={`${title} এডিট করুন`}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
          >
            <Pencil size={18} />
          </button>
        )}
      </div>
      <fieldset disabled={locked || saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {children}
      </fieldset>
      {showActions && (
        <div className="mt-4">
          <SectionActions saving={saving} onCancel={onCancel} onSave={onSave} />
        </div>
      )}
    </section>
  );
}

export default function SmsSettingsCard() {
  const toast = useToastStore((s) => s.show);

  const [loading, setLoading] = useState(true);
  /** Last loaded/saved config - what "বাতিল" goes back to. */
  const [savedConfig, setSavedConfig] = useState<PlatformSmsConfig>({ configured: false });
  const [editing, setEditing] = useState<SectionKey | null>(null);
  const { configured } = savedConfig;
  const [kind, setKind] = useState<SmsGatewayKind>("RTCOM");
  /** Another gateway needs its own key and URLs, so every section opens. */
  const kindChanged = configured && kind !== (isRtcomConfig(savedConfig) ? "RTCOM" : "OTHER");
  const allOpen = !configured || kindChanged;
  const needsKey = allOpen;
  const [accountCode, setAccountCode] = useState("");
  const [rtcomFields, setRtcomFields] = useState<RtcomFields>(RTCOM_DEFAULTS);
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

  const showConfig = (data: PlatformSmsConfig) => {
    const isRtcom = !data.configured || isRtcomConfig(data);
    setSavedConfig(data);
    setKind(isRtcom ? "RTCOM" : "OTHER");
    setAccountCode(isRtcom ? rtcomAccountCode(data.api_url || "") : "");
    setRtcomFields(isRtcom ? rtcomFieldsFrom(data) : RTCOM_DEFAULTS);
    setSenderId(data.sender_id || "");
    setApiKey("");
    setShowKey(false);
    fillGenericFields(data);
    setEditing(null);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPlatformSmsConfig()
      .then((data) => {
        if (cancelled) return;
        showConfig(data);
        if (data.configured) checkBalance();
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
    const fields = completeRtcomFields(rtcomFields);
    if (isRtcom) {
      if (!/^\d+$/.test(accountCode.trim())) {
        toast("সঠিক Account Code দিন (শুধু সংখ্যা)", "error");
        return;
      }
      if (!senderId.trim()) {
        toast("RTCOM-এর জন্য Sender ID আবশ্যক", "error");
        return;
      }
      if (needsKey && !apiKey.trim()) {
        toast("API Key লিখুন", "error");
        return;
      }
      if (!isHttpUrl(fields.sendUrl) || !isHttpUrl(fields.balanceUrl)) {
        toast("সঠিক URL দিন (https:// সহ)", "error");
        return;
      }
    } else if (!apiUrl.trim() || (needsKey && !apiKey.trim())) {
      toast("API URL ও API Key আবশ্যক", "error");
      return;
    }
    const rtcom = isRtcom ? rtcomConfig(accountCode.trim(), fields) : null;
    setSaving(true);
    try {
      const config = {
        sender_id: senderId.trim() || undefined,
        ...(rtcom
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
      };
      await savePlatformSmsConfig({ ...config, api_key: apiKey.trim() || undefined });
      showConfig({ configured: true, ...config });
      checkBalance();
      toast("SMS গেটওয়ে কনফিগারেশন সেভ হয়েছে", "success");
    } catch (err) {
      logger.error("SAVE PLATFORM SMS CONFIG ERROR:", err);
      toast("সেভ করা যায়নি", "error");
    } finally {
      setSaving(false);
    }
  };

  const checkBalance = async () => {
    setChecking(true);
    setBalanceResult(null);
    try {
      const result = await checkPlatformSmsBalance();
      setBalanceResult(result);
    } catch (err: any) {
      const msg = err?.response?.data?.message || "ব্যালেন্স চেক করা যায়নি";
      logger.error("CHECK PLATFORM SMS BALANCE ERROR:", err);
      setBalanceResult({ success: false, errorMessage: msg });
    } finally {
      setChecking(false);
    }
  };

  const renderField = (field: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    hint?: string;
    method?: boolean;
    wide?: boolean;
  }) => {
    const props = {
      id: field.id,
      className: INPUT_CLASS,
      value: field.value,
      onChange: (e: { target: { value: string } }) => field.onChange(e.target.value),
    };
    return (
      <div key={field.id} className={field.wide ? "sm:col-span-2" : undefined}>
        <label htmlFor={field.id} className="mb-1 block text-sm font-semibold dark:text-slate-200">{field.label}</label>
        {field.method ? (
          <select {...props}>
            <option value="POST">POST</option>
            <option value="GET">GET</option>
          </select>
        ) : (
          <input {...props} autoComplete="off" spellCheck={false} placeholder={field.placeholder} />
        )}
        {field.hint && <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{field.hint}</p>}
      </div>
    );
  };

  const renderRtcomField = ({ key, ...info }: RtcomFieldInfo) =>
    renderField({
      ...info,
      id: `rtcom-${key}`,
      value: rtcomFields[key],
      placeholder: RTCOM_DEFAULTS[key],
      onChange: (value) => setRtcomFields((prev) => ({ ...prev, [key]: value })),
    });

  const resetButton = (fields: RtcomFieldInfo[]) => (
    <button
      type="button"
      onClick={() =>
        setRtcomFields((prev) => ({
          ...prev,
          ...Object.fromEntries(fields.map(({ key }) => [key, RTCOM_DEFAULTS[key]])),
        }))
      }
      className="text-sm font-medium text-blue-600 underline dark:text-blue-400"
    >
      ডিফল্ট মান ফিরিয়ে আনুন
    </button>
  );

  const isLocked = (section: SectionKey) => !allOpen && editing !== section;
  const sectionProps = (section: SectionKey) => ({
    locked: isLocked(section),
    canEdit: !allOpen && editing === null,
    showActions: !allOpen && editing === section,
    saving,
    onEdit: () => setEditing(section),
    onCancel: () => showConfig(savedConfig),
    onSave: save,
  });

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
        <div className="space-y-4">
          {configured && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                balanceResult && !balanceResult.success
                  ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                  : "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300"
              }`}
            >
              <div className="min-w-0" aria-live="polite">
                <p className="text-sm font-semibold">ব্যালেন্স</p>
                {balanceResult?.success && balanceResult.balance !== undefined ? (
                  <p className="text-2xl font-bold">{formatBalance(balanceResult.balance)}</p>
                ) : (
                  <p className="break-words text-sm">
                    {!balanceResult
                      ? "চেক হচ্ছে..."
                      : balanceResult.success
                        ? balanceResult.raw
                          ? `গেটওয়ে সাড়া: ${balanceResult.raw}`
                          : "গেটওয়ে সংযুক্ত আছে"
                        : balanceResult.errorMessage || "চেক করা যায়নি"}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={checkBalance}
                disabled={checking}
                title="ব্যালেন্স রিফ্রেশ করুন"
                aria-label="ব্যালেন্স রিফ্রেশ করুন"
                className="shrink-0 rounded-lg p-2 transition hover:bg-black/5 disabled:opacity-60 dark:hover:bg-white/10"
              >
                <RefreshCw size={18} className={checking ? "animate-spin" : ""} />
              </button>
            </div>
          )}

          <SettingsSection title="অ্যাকাউন্ট" {...sectionProps("account")}>
            <div className="sm:col-span-2">
              <div className="inline-flex rounded-lg border p-1 dark:border-slate-700" role="group" aria-label="SMS গেটওয়ে বাছাই">
                {(["RTCOM", "OTHER"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
                      kind === k
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 enabled:hover:bg-slate-50 disabled:opacity-60 dark:text-slate-300 dark:enabled:hover:bg-slate-800"
                    }`}
                  >
                    {k === "RTCOM" ? "RTCOM" : "অন্যান্য"}
                  </button>
                ))}
              </div>
            </div>
            {kind === "RTCOM"
              ? renderField({
                  id: "sms-acode",
                  label: "Account Code",
                  value: accountCode,
                  onChange: setAccountCode,
                  placeholder: "RTCOM প্যানেলের উপরে লেখা থাকে",
                })
              : renderField({
                  id: "sms-provider",
                  label: "গেটওয়ে (ঐচ্ছিক লেবেল)",
                  value: provider,
                  onChange: setProvider,
                  placeholder: "e.g. BulkSMSBD",
                })}
            {renderField({
              id: "sms-sender",
              label: "Sender ID",
              value: senderId,
              onChange: setSenderId,
              placeholder: kind === "RTCOM" ? "অনুমোদিত নম্বর, যেমন 8809XXXXXXXXX" : "ঐচ্ছিক",
            })}
            <div className="sm:col-span-2">
              <label htmlFor="sms-key" className="mb-1 block text-sm font-semibold dark:text-slate-200">API Key</label>
              <div className="relative">
                <input
                  id="sms-key"
                  type={showKey ? "text" : "password"}
                  autoComplete="new-password"
                  className={`${INPUT_CLASS} pr-11`}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={needsKey ? "গেটওয়ের প্যানেল থেকে কপি করুন" : "•••••••••• সেভ করা আছে"}
                />
                {!isLocked("account") && (
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? "API Key লুকান" : "API Key দেখান"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 dark:text-slate-400"
                  >
                    {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                )}
              </div>
              {!isLocked("account") && (
                <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                  {needsKey
                    ? "API Key একবার সেভ করলেই থাকবে, নিরাপত্তার জন্য পরে আর দেখানো হবে না।"
                    : "শুধু Key বদলাতে চাইলে নতুনটি লিখুন, না হলে খালি রাখুন।"}
                </p>
              )}
            </div>
          </SettingsSection>

          <SettingsSection title="SMS পাঠানোর API" {...sectionProps("send")}>
            {kind === "RTCOM" ? (
              <>
                {RTCOM_SEND_FIELDS.map(renderRtcomField)}
                {!isLocked("send") && <div className="sm:col-span-2">{resetButton(RTCOM_SEND_FIELDS)}</div>}
              </>
            ) : (
              <>
                {renderField({ id: "sms-url", label: "API URL", value: apiUrl, onChange: setApiUrl, placeholder: "https://...", wide: true })}
                {renderField({ id: "sms-method", label: "HTTP Method", value: httpMethod, onChange: setHttpMethod, method: true })}
                {renderField({ id: "sms-p-key", label: "API Key-এর প্যারামিটার নাম", value: paramApiKey, onChange: setParamApiKey })}
                {renderField({ id: "sms-p-sender", label: "Sender ID-র প্যারামিটার নাম", value: paramSenderId, onChange: setParamSenderId })}
                {renderField({ id: "sms-p-number", label: "মোবাইল নম্বরের প্যারামিটার নাম", value: paramNumber, onChange: setParamNumber })}
                {renderField({ id: "sms-p-message", label: "মেসেজের প্যারামিটার নাম", value: paramMessage, onChange: setParamMessage })}
              </>
            )}
          </SettingsSection>

          <SettingsSection title="ব্যালেন্স চেকের API" {...sectionProps("balance")}>
            {kind === "RTCOM" ? (
              <>
                {RTCOM_BALANCE_FIELDS.map(renderRtcomField)}
                {!isLocked("balance") && <div className="sm:col-span-2">{resetButton(RTCOM_BALANCE_FIELDS)}</div>}
              </>
            ) : (
              <>
                {renderField({ id: "sms-b-url", label: "ব্যালেন্স চেকের URL", value: balanceUrl, onChange: setBalanceUrl, placeholder: "https://...", hint: "না দিলে ব্যালেন্স দেখা যাবে না", wide: true })}
                {renderField({ id: "sms-b-method", label: "HTTP Method", value: balanceHttpMethod, onChange: setBalanceHttpMethod, method: true })}
                {renderField({ id: "sms-b-key", label: "API Key-এর প্যারামিটার নাম", value: balanceParamApiKey, onChange: setBalanceParamApiKey })}
                {renderField({ id: "sms-b-path", label: "রেসপন্সে ব্যালেন্সের জায়গা", value: balanceResponsePath, onChange: setBalanceResponsePath, hint: "যেমন balance বা data.balance" })}
              </>
            )}
          </SettingsSection>

          {allOpen && (
            <SectionActions
              saving={saving}
              onCancel={configured ? () => showConfig(savedConfig) : undefined}
              onSave={save}
            />
          )}
        </div>
      )}
    </div>
  );
}
