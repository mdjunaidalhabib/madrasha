import { Check } from "lucide-react";
import {
  ADMISSION_FORM_BLUE_ID,
  ADMISSION_FORM_DESIGNS,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admissionFormDesigns";
import { useText } from "@madrasha/shared-ui/src/i18n";
import SectionCard from "../../../components/settings/SectionCard";
import AdmissionFormSheet from "../../../components/Report/documents/AdmissionFormSheet";
import { brandingText } from "./branding.text";

type Props = {
  /** সংরক্ষিত/ড্রাফট ডিজাইনের id; null = নীল লেটারহেড। */
  value: number | null;
  onChange: (value: number | null) => void;
};

/**
 * রিপোর্ট ডিজাইন → "ভর্তি ফরমের ডিজাইন": প্রতিষ্ঠানের ডিফল্ট ডিজাইন। ছোট ছবিগুলো আসল
 * ফরমই (ফাঁকা), ছোট করে আঁকা - তাই ডিজাইন বদলালে এখানেও নিজে থেকে বদলায়।
 */
export default function AdmissionFormDesignPicker({ value, onChange }: Props) {
  const t = useText(brandingText);
  const selectedId = value ?? ADMISSION_FORM_BLUE_ID;
  return (
    <SectionCard title={t.admissionDesignTitle} hint={t.admissionDesignHint}>
      <div role="radiogroup" aria-label={t.admissionDesignTitle} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {ADMISSION_FORM_DESIGNS.map((design) => {
          const selected = design.id === selectedId;
          return (
            <button
              key={design.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={design.name}
              title={design.description}
              onClick={() => onChange(design.id === ADMISSION_FORM_BLUE_ID ? null : design.id)}
              className={`relative min-w-0 rounded-xl border-2 p-2 text-start transition ${
                selected
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40"
                  : "border-gray-200 hover:border-blue-300 dark:border-slate-700 dark:hover:border-slate-500"
              }`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none w-full select-none overflow-hidden rounded border border-gray-200 bg-white dark:border-slate-600"
                style={{ aspectRatio: "210 / 297" }}
              >
                <AdmissionFormSheet blank designId={design.id} />
              </div>
              <span
                className={`mt-2 block text-sm font-medium ${
                  selected ? "text-blue-700 dark:text-blue-300" : "text-gray-700 dark:text-slate-300"
                }`}
              >
                {design.name}
              </span>
              {selected && (
                <span className="absolute end-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shadow">
                  <Check size={14} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}
