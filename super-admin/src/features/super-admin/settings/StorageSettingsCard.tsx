import { useEffect, useState } from "react";
import { Cloud } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { getPlatformStorageConfig, testPlatformStorageConnection, type PlatformStorageConfig } from "../../../services/superAdminApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

/**
 * The single Cloudflare R2 bucket every upload goes to (each madrasa under
 * madrasas/<slug>/). Configured only through the server's R2_* env vars -
 * this card just shows the status and can test the connection.
 */
export default function StorageSettingsCard() {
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
