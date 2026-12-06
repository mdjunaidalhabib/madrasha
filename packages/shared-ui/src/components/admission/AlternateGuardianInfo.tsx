import type { AdmissionFormData, AdmissionFormErrors } from "./types";
import { useText, useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import { admissionText } from "./admission.text";
import ScriptInput from "@madrasha/shared-ui/src/components/ui/ScriptInput";
import NumericInput from "@madrasha/shared-ui/src/components/ui/NumericInput";

interface Props {
  errors: AdmissionFormErrors;
  setErrors: React.Dispatch<React.SetStateAction<AdmissionFormErrors>>;
  formData: AdmissionFormData;
  setFormData: React.Dispatch<React.SetStateAction<AdmissionFormData>>;
}

const inputClass =
  "border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-green-500 border-gray-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

const AlternateGuardianInfo: React.FC<Props> = ({ formData, setFormData, errors, setErrors }) => {
  const t = useText(admissionText);
  const isMadrasa = useIsMadrasa();
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const field = e.target.name as keyof AdmissionFormData;
    setFormData((prev) => ({ ...prev, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  return (
    <div className="bg-white shadow-lg p-6 rounded-xl border border-gray-200 mt-6 dark:bg-slate-900 dark:border-slate-700">
      <div className="border-b pb-3 mb-6 dark:border-slate-700">
        <h2 className="text-xl font-semibold text-gray-700 dark:text-slate-100">{t.altGuardianInfo}</h2>
      </div>

      {formData.hasAltGuardian && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5">
          <div className="flex flex-col">
            <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.guardianNameBn}</label>
            <ScriptInput
              scriptLang="bn"
              name="altGuardianName"
              value={formData.altGuardianName || ""}
              onChange={handleChange}
              placeholder={t.enterName}
              className={inputClass}
            />
          </div>

          {isMadrasa && (
          <div className="flex flex-col">
            <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.guardianNameAr}</label>
            <ScriptInput
              scriptLang="ar"
              name="altGuardianArabicName"
              value={formData.altGuardianArabicName || ""}
              onChange={handleChange}
              placeholder="اسم ولي الأمر"
              className={inputClass}
            />
          </div>
          )}

          <div className="flex flex-col">
            <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.guardianNameEn}</label>
            <ScriptInput
              scriptLang="en"
              name="altGuardianNameEn"
              value={formData.altGuardianNameEn || ""}
              onChange={handleChange}
              placeholder="Guardian's Name"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.guardianNid}</label>
            <NumericInput
              name="altGuardianNid"
              value={formData.altGuardianNid || ""}
              onChange={handleChange}
              placeholder={t.guardianNidPlaceholder}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">
              {t.relation}
            </label>
            <input
              name="altGuardianRelation"
              value={formData.altGuardianRelation || ""}
              onChange={handleChange}
              placeholder={t.relationPlaceholder}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col">
            <label htmlFor="altGuardianPhone" className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">
              {t.mobileNo}
            </label>
            <NumericInput
              id="altGuardianPhone"
              name="altGuardianPhone"
              aria-invalid={Boolean(errors.altGuardianPhone)}
              aria-describedby={errors.altGuardianPhone ? "altGuardianPhone-error" : undefined}
              value={formData.altGuardianPhone || ""}
              onChange={handleChange}
              placeholder={t.mobileNo}
              className={`${inputClass} ${errors.altGuardianPhone ? "border-red-500 focus:ring-red-500 dark:border-red-600" : ""}`}
            />
            {errors.altGuardianPhone && <p id="altGuardianPhone-error" className="text-red-500 text-xs mt-1 dark:text-red-400">{errors.altGuardianPhone}</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export default AlternateGuardianInfo;
