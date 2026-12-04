import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";

type FormData = {
  name: string;
  address: string;
  phone: string;
};

type Props = {
  data: FormData;
  /** Preview of the automatic login code this institution will get. */
  nextCode: string;
  errors: Record<string, string>;
  onChange: (field: keyof FormData, value: string) => void;
};

export default function BasicInfoSection({ data, nextCode, errors, onChange }: Props) {
  const t = useText(createMadrasaText);
  const fieldClass = (name: keyof FormData) => (errors[name] ? "border-red-500" : "");

  return (
    <div className="space-y-4">
      <h4 className="font-semibold text-gray-700 dark:text-slate-200">{t.basicInfo}</h4>

      <Field label={t.institutionNameRequired} error={errors.name}>
        <Input
          name="name"
          className={fieldClass("name")}
          value={data.name}
          onChange={(e) => onChange("name", e.target.value)}
        />
      </Field>

      {/* The login code is assigned by the server (501, 502, ...): shown, not typed. */}
      <Field label={t.loginCode}>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-emerald-300 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/30">
          <span className="font-mono text-base font-semibold text-emerald-800 dark:text-emerald-300">
            {nextCode || "…"}
          </span>
          <span className="text-xs text-emerald-700 dark:text-emerald-400">{t.loginCodeAuto}</span>
        </div>
      </Field>

      <Field label={t.addressOptional}>
        <Input
          name="address"
          value={data.address}
          onChange={(e) => onChange("address", e.target.value)}
        />
      </Field>

      <Field label={t.contactNumber}>
        <Input
          name="phone"
          value={data.phone}
          onChange={(e) => onChange("phone", e.target.value)}
          autoComplete="tel"
        />
      </Field>
    </div>
  );
}

type FieldProps = {
  label: string;
  children: React.ReactNode;
  error?: string;
};

function Field({ label, children, error }: FieldProps) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-600 block mb-1 dark:text-slate-400">{label}</label>

      {children}

      {error && <p className="text-xs text-red-600 mt-1 dark:text-red-400">{error}</p>}
    </div>
  );
}
