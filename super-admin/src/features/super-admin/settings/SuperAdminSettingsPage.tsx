import { useEffect, useRef, useState } from "react";
import { Cloud, MessageSquare, Mail, RefreshCw, ShieldCheck, Eye, EyeOff, ImageIcon } from "lucide-react";
import PageHeader from "../../../components/ui/SaPageHeader";
import LeadAlertSettingsCard from "../leads/LeadAlertSettingsCard";
import LeadConfirmEmailCard from "../leads/LeadConfirmEmailCard";
import MetaPixelSettingsCard from "../leads/MetaPixelSettingsCard";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import {
  getPlatformStorageConfig,
  testPlatformStorageConnection,
  type PlatformStorageConfig,
  type PlatformSmsConfig,
  getPlatformSmsConfig,
  savePlatformSmsConfig,
  deletePlatformSmsConfig,
  checkPlatformSmsBalance,
  getPlatformEmailConfig,
  savePlatformEmailConfig,
  deletePlatformEmailConfig,
  checkPlatformEmailConnection,
  listSuperAdmins,
  createSuperAdmin,
  deactivateSuperAdmin,
  reactivateSuperAdmin,
  type SuperAdminAccountItem,
  getPlatformAdminLogo,
  savePlatformAdminLogo,
  deletePlatformAdminLogo,
  previewPlatformAdminLogo,
  type PlatformAdminLogo,
} from "../../../services/superAdminApi";
import { useAdminAuthStore } from "../../../store/adminAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import BrandIconPreview, { type BrandIconPreviewItem } from "@madrasha/shared-ui/src/components/brand/BrandIconPreview";
import { brandIconUrl, platformIconBase } from "@madrasha/shared-ui/src/pwa/brandIcons";

/**
 * Platform-wide Super Admin settings - not tied to any one madrasa. Built
 * as a list of independent cards so more settings can be added later
 * without restructuring the page.
 */

/**
 * Logo of the MAIN ADMIN PANEL. Whatever is saved here becomes the admin
 * panel's browser favicon and its PWA app icon (desktop, mobile browser and
 * installed app). It is platform-wide and has nothing to do with any
 * madrasa's own Branding Settings logo - that one is never read or changed.
 * With no logo saved the admin panel simply has no icon (no default).
 */
const LOGO_ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const LOGO_MAX_BYTES = 5 * 1024 * 1024;

function AdminLogoSettingsCard() {
  const toast = useToastStore((s) => s.show);
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<PlatformAdminLogo>({ configured: false });
  const [pending, setPending] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPlatformAdminLogo()
      .then((data) => !cancelled && setCurrent(data))
      .catch((err) => {
        logger.error("LOAD ADMIN PANEL LOGO ERROR:", err);
        toast("লোগোর তথ্য লোড করা যায়নি", "error");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Icons shown in the preview: a freshly picked (unsaved) logo is rendered by
  // the server on request; a saved logo shows the real, live icon URLs.
  const [pendingIcons, setPendingIcons] = useState<BrandIconPreviewItem[]>([]);
  const [iconsLoading, setIconsLoading] = useState(false);
  const [iconsFailed, setIconsFailed] = useState(false);

  useEffect(() => {
    if (!pending) {
      setPendingIcons([]);
      setIconsFailed(false);
      return;
    }
    let cancelled = false;
    setIconsLoading(true);
    setIconsFailed(false);
    previewPlatformAdminLogo(pending)
      .then((icons) => !cancelled && setPendingIcons(icons))
      .catch((err) => {
        logger.error("PREVIEW ADMIN PANEL ICONS ERROR:", err);
        if (!cancelled) {
          setPendingIcons([]);
          setIconsFailed(true);
        }
      })
      .finally(() => !cancelled && setIconsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [pending]);

  const savedIcons: BrandIconPreviewItem[] = current.configured
    ? ["favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "maskable-512.png"].map((file) => ({
        file,
        size: Number(file.match(/(\d+)/)?.[1] ?? 180),
        src: brandIconUrl({ base: platformIconBase(), version: current.version }, file),
      }))
    : [];

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    if (!LOGO_ACCEPT.includes(file.type)) {
      toast("শুধু PNG, JPG, WebP বা SVG ছবি দিন", "error");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast("ছবি ৫ MB-এর বেশি হতে পারবে না", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPending(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => toast("ছবিটি পড়া যায়নি", "error");
    reader.readAsDataURL(file);
  };

  const save = async () => {
    if (!pending) return;
    setSaving(true);
    try {
      const data = await savePlatformAdminLogo(pending);
      setCurrent(data);
      setPending(null);
      toast("লোগো সেভ হয়েছে — EMS শেয়ার প্রিভিউ, অ্যাডমিন প্যানেলের Favicon ও PWA আইকন আপডেট হবে", "success");
    } catch (err: any) {
      logger.error("SAVE ADMIN PANEL LOGO ERROR:", err);
      toast(err?.response?.data?.message || "লোগো সেভ করা যায়নি", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    useConfirmStore.getState().show({
      title: "অ্যাডমিন প্যানেলের লোগো মুছুন",
      message: "লোগো মুছলে অ্যাডমিন প্যানেলের Favicon ও PWA আইকন খালি থাকবে (কোনো ডিফল্ট আইকন দেখানো হবে না)। কোনো মাদ্রাসার ব্র্যান্ডিং লোগো এতে বদলাবে না।",
      confirmText: "মুছুন",
      danger: true,
      onConfirm: async () => {
        try {
          await deletePlatformAdminLogo();
          setCurrent({ configured: false });
          setPending(null);
          toast("লোগো মুছে ফেলা হয়েছে", "success");
        } catch (err) {
          logger.error("DELETE ADMIN PANEL LOGO ERROR:", err);
          toast("মুছে ফেলা যায়নি", "error");
        }
      },
    });
  };

  const configured = current.configured;
  const preview = pending ?? (current.configured ? current.logo : null);

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-sky-50 p-2 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400">
            <ImageIcon size={20} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">অ্যাডমিন প্যানেলের লোগো (Favicon ও PWA আইকন)</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              এই লোগোটিই EMS লিংক শেয়ারের প্রিভিউ ব্যানার, মূল অ্যাডমিন প্যানেলের ব্রাউজার Favicon এবং PWA অ্যাপ আইকন হিসেবে ব্যবহার হবে। এটি কোনো মাদ্রাসার ব্র্যান্ডিং লোগো
              বদলায় না।
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
            configured ? "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
          }`}
        >
          {loading ? "..." : configured ? "লোগো সেট করা আছে" : "লোগো সেট করা নেই"}
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 dark:text-slate-400">লোড হচ্ছে...</p>
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-gray-300 bg-gray-50 dark:border-slate-600 dark:bg-slate-800">
            {preview ? (
              <img src={preview} alt="Admin panel logo" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="px-2 text-center text-xs text-gray-400 dark:text-slate-500">কোনো লোগো নেই</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <p>PNG / JPG / WebP / SVG, সর্বোচ্চ ৫ MB। বর্গাকার (square) ছবি সবচেয়ে ভালো দেখায়; স্বচ্ছ (transparent) PNG দিলে Favicon-এ ব্যাকগ্রাউন্ড থাকবে না।</p>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              লোগো না থাকলে অ্যাডমিন প্যানেলে কোনো আইকনই দেখানো হবে না — কোনো ডিফল্ট আইকন নেই। পরিবর্তন ব্রাউজারে কয়েক মিনিটের মধ্যে প্রতিফলিত হয়;
              ইনস্টল করা PWA-তে আইকন ব্রাউজার/ফোনের নিজস্ব আপডেট চক্র অনুযায়ী বদলায়।
            </p>
            {pending && <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">নতুন লোগো বাছাই করা হয়েছে — “সেভ করুন” চাপলে কার্যকর হবে।</p>}
          </div>
        </div>
      )}

      {!loading && (
        <BrandIconPreview
          icons={pending ? pendingIcons : savedIcons}
          loading={!!pending && iconsLoading}
          error={!!pending && iconsFailed}
          tabTitle="EMS Admin"
          note={pending ? "এটি নতুন লোগোর প্রিভিউ — “সেভ করুন” চাপলে কার্যকর হবে।" : "অ্যাডমিন প্যানেলে এই আইকনগুলোই এখন চালু আছে।"}
        />
      )}

      <input ref={fileRef} type="file" accept={LOGO_ACCEPT.join(",")} className="hidden" onChange={pick} />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {configured && (
            <Button variant="danger" onClick={remove} disabled={loading || saving}>
              লোগো মুছুন
            </Button>
          )}
          {pending && (
            <Button variant="secondary" onClick={() => setPending(null)} disabled={saving}>
              বাতিল
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={loading || saving}>
            {configured ? "লোগো পরিবর্তন" : "লোগো বাছাই করুন"}
          </Button>
          <Button onClick={save} disabled={loading || saving || !pending}>
            {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * The single Cloudflare R2 bucket every upload goes to (each madrasa under
 * madrasas/<slug>/). Configured only through the server's R2_* env vars -
 * this card just shows the status and can test the connection.
 */
function StorageSettingsCard() {
  const toast = useToastStore((s) => s.show);

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PlatformStorageConfig | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPlatformStorageConfig()
      .then((data) => !cancelled && setConfig(data))
      .catch((err) => {
        logger.error("LOAD PLATFORM STORAGE CONFIG ERROR:", err);
        toast("স্টোরেজের অবস্থা লোড করা যায়নি", "error");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const test = async () => {
    setTesting(true);
    try {
      const result = await testPlatformStorageConnection();
      if (result.ok) toast("R2 বাকেটের সাথে সংযোগ সফল", "success");
      else toast(`সংযোগ হয়নি: ${result.message || ""}`, "error");
    } catch (err) {
      logger.error("TEST PLATFORM STORAGE ERROR:", err);
      toast("পরীক্ষা করা যায়নি", "error");
    } finally {
      setTesting(false);
    }
  };

  const configured = config?.configured === true;

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-orange-50 p-2 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
            <Cloud size={20} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Cloudflare R2 (Platform Storage)</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              সব মাদ্রাসার ছবি এই এক বাকেটে জমা হয় — প্রতিটি মাদ্রাসা নিজের ফোল্ডারে (
              <code className="text-xs">madrasas/&lt;slug&gt;/</code>)। প্রোফাইল ছবি ৩০০×৪০০ WebP, অন্য ছবি ছোট করে WebP হিসেবে রাখা হয়।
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
      ) : config?.configured ? (
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">Bucket</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100">{config.bucket}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">Public URL</dt>
            <dd className="break-all font-mono text-slate-900 dark:text-slate-100">{config.public_url}</dd>
          </div>
        </dl>
      ) : (
        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          সার্ভারের <code>backend/.env</code>-এ এই মানগুলো দিয়ে backend রিস্টার্ট করুন:
          <code className="mt-1 block font-mono text-xs">{(config && !config.configured ? config.missing : []).join(", ")}</code>
        </div>
      )}

      <p className="mt-3 text-xs text-gray-500 dark:text-slate-400">
        নিরাপত্তার জন্য R2-এর key শুধু সার্ভারের <code>.env</code>-এ থাকে, এখান থেকে দেখা বা বদলানো যায় না।
      </p>

      {configured && (
        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={test} disabled={testing}>
            {testing ? "পরীক্ষা চলছে..." : "সংযোগ পরীক্ষা"}
          </Button>
        </div>
      )}
    </div>
  );
}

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

function SmsSettingsCard() {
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

/** Platform-wide SMTP account used to send every madrasa's Email
 * notifications. SMTP has no balance concept, so this offers a
 * connection test instead. */
function EmailSettingsCard() {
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

const emptyNewAdmin = { name: "", email: "", password: "" };

/** Manage other super-admin logins (teammates) - previously there was
 * exactly one hardcoded (.env-seeded) super admin with no way to add more.
 * Deactivating (not deleting) is reversible and the backend blocks
 * deactivating your own row or the last remaining active admin. */
function SuperAdminAccountsCard() {
  const toast = useToastStore((s) => s.show);
  const currentAdminId = useAdminAuthStore((s) => s.admin?.id);

  const [loading, setLoading] = useState(true);
  const [admins, setAdmins] = useState<SuperAdminAccountItem[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [newAdmin, setNewAdmin] = useState(emptyNewAdmin);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await listSuperAdmins();
      setAdmins(res?.data ?? []);
    } catch (err) {
      logger.error("LIST SUPER ADMINS ERROR:", err);
      toast("অ্যাডমিন লিস্ট লোড করা যায়নি", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCount = admins.filter((a) => a.is_active).length;

  const create = async () => {
    if (!newAdmin.name.trim()) return toast("নাম দিন", "error");
    if (!newAdmin.email.trim()) return toast("Email দিন", "error");
    if (newAdmin.password.length < 6) return toast("Password কমপক্ষে ৬ অক্ষরের হতে হবে", "error");

    setCreating(true);
    try {
      await createSuperAdmin({
        name: newAdmin.name.trim(),
        email: newAdmin.email.trim(),
        password: newAdmin.password,
      });
      toast("নতুন সুপার অ্যাডমিন যুক্ত হয়েছে", "success");
      setNewAdmin(emptyNewAdmin);
      setShowForm(false);
      await load();
    } catch (err: any) {
      toast(err?.response?.data?.message || "যুক্ত করা যায়নি", "error");
    } finally {
      setCreating(false);
    }
  };

  const reactivate = async (admin: SuperAdminAccountItem) => {
    setBusyId(admin.id);
    try {
      await reactivateSuperAdmin(admin.id);
      toast("সক্রিয় করা হয়েছে", "success");
      await load();
    } catch (err: any) {
      toast(err?.response?.data?.message || "সক্রিয় করা যায়নি", "error");
    } finally {
      setBusyId(null);
    }
  };

  const deactivate = (admin: SuperAdminAccountItem) => {
    useConfirmStore.getState().show({
      title: "সুপার অ্যাডমিন নিষ্ক্রিয় করুন",
      message: `"${admin.name}" (${admin.email}) কে নিষ্ক্রিয় করতে চান? পরে আবার সক্রিয় করা যাবে।`,
      confirmText: "নিষ্ক্রিয় করুন",
      danger: true,
      onConfirm: async () => {
        setBusyId(admin.id);
        try {
          await deactivateSuperAdmin(admin.id);
          toast("নিষ্ক্রিয় করা হয়েছে", "success");
          await load();
        } catch (err: any) {
          toast(err?.response?.data?.message || "নিষ্ক্রিয় করা যায়নি", "error");
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const toggleActive = (admin: SuperAdminAccountItem) =>
    admin.is_active ? deactivate(admin) : reactivate(admin);

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">সুপার অ্যাডমিন অ্যাকাউন্ট</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              এই প্যানেলে লগইন করতে পারা টিমমেটদের অ্যাকাউন্ট এখান থেকে যুক্ত/নিষ্ক্রিয় করুন।
            </p>
          </div>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          {showForm ? "বাতিল" : "+ নতুন অ্যাডমিন"}
        </Button>
      </div>

      {showForm && (
        <div className="mb-4 space-y-2 rounded-lg border bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
          <input
            placeholder="Name"
            autoComplete="off"
            value={newAdmin.name}
            onChange={(e) => setNewAdmin((prev) => ({ ...prev, name: e.target.value }))}
            className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <input
            type="email"
            placeholder="Email"
            autoComplete="off"
            value={newAdmin.email}
            onChange={(e) => setNewAdmin((prev) => ({ ...prev, email: e.target.value }))}
            className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <div className="relative">
            <input
              type={passwordVisible ? "text" : "password"}
              placeholder="Password"
              autoComplete="new-password"
              value={newAdmin.password}
              onChange={(e) => setNewAdmin((prev) => ({ ...prev, password: e.target.value }))}
              className="w-full rounded border px-3 py-2 pe-10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setPasswordVisible((v) => !v)}
              className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-200"
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              tabIndex={-1}
            >
              {passwordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <Button onClick={create} disabled={creating} className="w-full sm:w-auto">
            {creating ? "যুক্ত হচ্ছে..." : "যুক্ত করুন"}
          </Button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500 dark:text-slate-400">লোড হচ্ছে...</p>
      ) : (
        <div className="space-y-2">
          {admins.map((admin) => {
            const isSelf = admin.id === currentAdminId;
            const isLastActive = Boolean(admin.is_active) && activeCount <= 1;
            const disableToggle = busyId === admin.id || (Boolean(admin.is_active) && (isSelf || isLastActive));

            return (
              <div
                key={admin.id}
                className="flex flex-col gap-2 rounded-lg border bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900 dark:text-slate-100">{admin.name}</span>
                    {isSelf && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400">
                        আপনি
                      </span>
                    )}
                    {admin.is_active ? (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700 dark:bg-green-950/40 dark:text-green-400">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-400">
                        Inactive
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-gray-500 dark:text-slate-400">{admin.email}</div>
                </div>

                <Button
                  variant={admin.is_active ? "danger" : "secondary"}
                  onClick={() => toggleActive(admin)}
                  disabled={disableToggle}
                  title={
                    admin.is_active && isSelf
                      ? "নিজের অ্যাকাউন্ট নিজে নিষ্ক্রিয় করা যায় না"
                      : admin.is_active && isLastActive
                        ? "শেষ সক্রিয় অ্যাডমিন নিষ্ক্রিয় করা যায় না"
                        : undefined
                  }
                  className="self-start sm:self-auto"
                >
                  {busyId === admin.id ? "..." : admin.is_active ? "নিষ্ক্রিয় করুন" : "সক্রিয় করুন"}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SuperAdminSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="প্ল্যাটফর্ম সেটিংস" subtitle="প্ল্যাটফর্ম-ওয়াইড কনফিগারেশন — নির্দিষ্ট কোনো মাদ্রাসার জন্য নয়" />
      <AdminLogoSettingsCard />
      <StorageSettingsCard />
      <SmsSettingsCard />
      <EmailSettingsCard />
      <LeadAlertSettingsCard />
      <LeadConfirmEmailCard />
      <MetaPixelSettingsCard />
      <SuperAdminAccountsCard />
    </div>
  );
}
