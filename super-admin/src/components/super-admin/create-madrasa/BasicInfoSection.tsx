import { KeyRound } from "lucide-react";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import { FieldError, FormGroup, labelCls } from "./formUi";

type FormData = {
  name: string;
  address: string;
  phone: string;
  loginCode: string;
};

type Props = {
  data: FormData;
  errors: Record<string, string>;
  codeAvailability: "idle" | "checking" | "available" | "taken" | "invalid";
  onChange: (field: keyof FormData, value: string) => void;
};

export default function BasicInfoSection({ data, errors, codeAvailability, onChange }: Props) {
  const t = useText(createMadrasaText);
  // 16px text on phones: iOS Safari zooms the page into inputs smaller than that.
  const inputCls = "text-base sm:text-sm";

  return (
    <FormGroup>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="create-name" className={labelCls}>{t.institutionNameRequired}</label>
          <Input
            id="create-name"
            name="name"
            autoComplete="organization"
            placeholder={t.namePlaceholder}
            invalid={!!errors.name}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "create-name-error" : undefined}
            className={inputCls}
            value={data.name}
            onChange={(e) => onChange("name", e.target.value)}
          />
          <FieldError id="create-name-error">{errors.name}</FieldError>
        </div>

        <div>
          <label htmlFor="create-phone" className={labelCls}>{t.contactNumber}</label>
          <Input
            id="create-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder={t.phonePlaceholder}
            className={inputCls}
            value={data.phone}
            onChange={(e) => onChange("phone", e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="create-login-code" className={labelCls}>{t.loginCode}</label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
            <Input
              id="create-login-code"
              name="slug"
              autoComplete="off"
              className={`${inputCls} ps-10 font-mono tracking-wider`}
              value={data.loginCode}
              onChange={(e) => onChange("loginCode", e.target.value)}
            />
          </div>
          {errors.loginCode ? (
            <FieldError id="create-login-code-error">{errors.loginCode}</FieldError>
          ) : codeAvailability !== "idle" ? (
            <p aria-live="polite" className={`mt-1.5 text-xs font-medium ${codeAvailability === "taken" ? "text-rose-600 dark:text-rose-400" : codeAvailability === "available" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>
              {codeAvailability === "taken" ? t.loginCodeTaken : codeAvailability === "invalid" ? t.loginCodeInvalid : codeAvailability === "available" ? t.loginCodeAvailable : t.loginCodeChecking}
            </p>
          ) : null}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="create-address" className={labelCls}>{t.addressOptional}</label>
          <Input
            id="create-address"
            name="address"
            autoComplete="street-address"
            placeholder={t.addressPlaceholder}
            className={inputCls}
            value={data.address}
            onChange={(e) => onChange("address", e.target.value)}
          />
        </div>
      </div>
    </FormGroup>
  );
}
