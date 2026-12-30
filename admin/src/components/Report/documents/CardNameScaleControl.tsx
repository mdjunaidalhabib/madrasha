import { useRef } from "react";
import { RotateCcw } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { getText, useText } from "@madrasha/shared-ui/src/i18n";
import NumberStepper from "../../settings/NumberStepper";
import { useAuthStore } from "../../../store/authStore";
import { useBrandingStore } from "../../../store/brandingStore";
import { BRAND_LAYOUT_DEFAULTS, CARD_NAME_SCALE_LIMITS, saveBranding } from "../../../services/brandingApi";
import { hasPermission } from "../../../utils/permissions";
import { cardNameScaleText } from "./cardNameScale.text";

type NameScaleField = "id_card_name_scale" | "admit_card_name_scale";

const setStoreScale = (field: NameScaleField, value: number) => {
  const { branding, setBranding } = useBrandingStore.getState();
  if (!branding) return;
  setBranding({ ...branding, report_brand_layout: { ...branding.report_brand_layout, [field]: value } });
};

/** কার্ডে প্রতিষ্ঠানের নাম ছোট/বড় করা - প্রিভিউ সাথে সাথে বদলায়, একটু থামলে সেভ হয়; সেভ না হলে আগের মাপ ফেরে। */
export const CardNameScaleControl = ({ field }: { field: NameScaleField }) => {
  const t = useText(cardNameScaleText);
  const branding = useBrandingStore((s) => s.branding);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = !!branding && hasPermission(user, permissions, "settings.manage");
  /** প্রবেশপত্রে ১০০%-ই পুরো জায়গা - এর বেশি বড় হওয়ার সুযোগ নেই। */
  const fills = field === "admit_card_name_scale";
  const defaultValue = BRAND_LAYOUT_DEFAULTS[field];
  const value = branding?.report_brand_layout?.[field] ?? defaultValue;
  /** সর্বশেষ সেভ হওয়া মাপ - ড্রাফট শুরুর আগে ধরা হয়। */
  const savedRef = useRef<number | null>(null);

  const draft = (next: number) => {
    if (savedRef.current === null) savedRef.current = value;
    setStoreScale(field, next);
  };

  const commit = async (next: number) => {
    const previous = savedRef.current ?? value;
    savedRef.current = next;
    try {
      await saveBranding({ report_brand_layout: { [field]: next } });
    } catch {
      // এর মধ্যে আবার বদলে থাকলে নতুন মাপটাই থাকে।
      if (savedRef.current === next) {
        savedRef.current = previous;
        setStoreScale(field, previous);
      }
      useToastStore.getState().show(getText(cardNameScaleText).saveFailed, "error");
    }
  };

  return (
    <fieldset
      disabled={!canEdit}
      className="mb-3 rounded-lg border border-slate-200 p-2.5 disabled:opacity-60 dark:border-slate-700"
    >
      <div className="text-[13px] font-semibold text-gray-800 dark:text-slate-200">{t.label}</div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <NumberStepper
          value={value}
          unit="%"
          min={CARD_NAME_SCALE_LIMITS.min}
          max={fills ? 100 : CARD_NAME_SCALE_LIMITS.max}
          step={5}
          label={t.label}
          onDraft={draft}
          onCommit={commit}
        />
        {value !== defaultValue && (
          <button
            type="button"
            onClick={() => {
              draft(defaultValue);
              void commit(defaultValue);
            }}
            className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            <RotateCcw size={12} />
            {t.reset}
          </button>
        )}
      </div>
      <p className="mt-1.5 text-xs text-gray-500 dark:text-slate-400">{fills ? t.fillHint : t.hint}</p>
    </fieldset>
  );
};
