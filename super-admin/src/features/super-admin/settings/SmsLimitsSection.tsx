import { useCallback, useEffect, useState } from "react";
import { formatNumber, toAsciiDigits } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import type { SmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { getPlatformSmsLimits, savePlatformSmsLimits } from "../../../services/superAdminApi";
import { INPUT_CLASS, SettingsSection } from "./SettingsSection";

const FIELDS: { key: keyof SmsLimits; label: string }[] = [
  { key: "unicodeSingle", label: "বাংলা: ১টি SMS-এ সর্বোচ্চ অক্ষর" },
  { key: "unicodeMulti", label: "বাংলা: একাধিক SMS হলে প্রতিটিতে অক্ষর" },
  { key: "gsmSingle", label: "ইংরেজি: ১টি SMS-এ সর্বোচ্চ অক্ষর" },
  { key: "gsmMulti", label: "ইংরেজি: একাধিক SMS হলে প্রতিটিতে অক্ষর" },
];

type Draft = Record<keyof SmsLimits, string>;
const toDraft = (limits: SmsLimits) =>
  Object.fromEntries(FIELDS.map(({ key }) => [key, String(limits[key])])) as Draft;

/** Characters per SMS: the single source for every institution's charge and
 * for the counters on every page that writes an SMS. */
export default function SmsLimitsSection() {
  const toast = useToastStore((s) => s.show);
  const [saved, setSaved] = useState<{ limits: SmsLimits; defaults: SmsLimits } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getPlatformSmsLimits()
      .then(setSaved)
      .catch((err) => {
        logger.error("LOAD SMS LIMITS ERROR:", err);
        setFailed(true);
      });
  }, []);

  useEffect(load, [load]);

  const save = async () => {
    if (!draft || !saved) return;
    const limits = Object.fromEntries(
      FIELDS.map(({ key }) => [key, Number(toAsciiDigits(draft[key]).trim())]),
    ) as unknown as SmsLimits;
    if (Object.values(limits).some((value) => !Number.isInteger(value) || value < 20 || value > 1000)) {
      toast("প্রতিটি ঘরে ২০ থেকে ১০০০-এর মধ্যে সংখ্যা দিন", "error");
      return;
    }
    if (limits.unicodeMulti > limits.unicodeSingle || limits.gsmMulti > limits.gsmSingle) {
      toast("একাধিক SMS-এর সীমা ১টি SMS-এর সীমার বেশি হবে না", "error");
      return;
    }
    setSaving(true);
    try {
      setSaved({ ...saved, limits: await savePlatformSmsLimits(limits) });
      setDraft(null);
      toast("SMS-এর অক্ষরের সীমা সেভ হয়েছে", "success");
    } catch (err: any) {
      logger.error("SAVE SMS LIMITS ERROR:", err);
      toast(err?.response?.data?.message || "সেভ করা যায়নি", "error");
    } finally {
      setSaving(false);
    }
  };

  const shown = draft ?? (saved && toDraft(saved.limits));

  return (
    <SettingsSection
      title="SMS-এর অক্ষরের সীমা"
      locked={!draft}
      canEdit={!!saved && !draft}
      showActions={!!draft}
      saving={saving}
      onEdit={() => saved && setDraft(toDraft(saved.limits))}
      onCancel={() => setDraft(null)}
      onSave={save}
    >
      {failed ? (
        <p className="text-sm text-red-600 dark:text-red-400 sm:col-span-2">সীমা লোড করা যায়নি, পেজটি রিফ্রেশ করুন।</p>
      ) : (
        FIELDS.map(({ key, label }) => (
          <div key={key}>
            <label htmlFor={`sms-limit-${key}`} className="mb-1 block text-sm font-semibold dark:text-slate-200">
              {label}
            </label>
            <input
              id={`sms-limit-${key}`}
              className={INPUT_CLASS}
              inputMode="numeric"
              autoComplete="off"
              value={shown?.[key] ?? ""}
              onChange={(e) => {
                const { value } = e.target;
                setDraft((prev) => prev && { ...prev, [key]: value });
              }}
            />
            {saved && (
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                সাধারণ মান {formatNumber(saved.defaults[key], "bn")}
              </p>
            )}
          </div>
        ))
      )}
      <p className="text-sm text-amber-700 dark:text-amber-400 sm:col-span-2">
        এখানে বদলালে সব প্রতিষ্ঠানের SMS গণনা ও টাকা কাটার হিসাব একসাথে বদলাবে। গেটওয়ের নিয়ম বদলালে তবেই বদলান।
      </p>
    </SettingsSection>
  );
}
