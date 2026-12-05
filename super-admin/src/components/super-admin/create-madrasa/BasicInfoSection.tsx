import { KeyRound } from "lucide-react";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import { FieldError, FormGroup, labelCls } from "./formUi";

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

        {/* The login code is assigned by the server (501, 502, ...): shown, not typed. */}
        <div>
          <span className={labelCls}>{t.loginCode}</span>
          <div className="flex min-h-[46px] items-center gap-3 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/60 px-3 py-2 dark:border-indigo-900 dark:bg-indigo-950/30">
            <KeyRound className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
            <span className="font-mono text-base font-bold tracking-wider text-indigo-800 dark:text-indigo-200">
              {nextCode || "…"}
            </span>
            <span className="ms-auto truncate text-xs text-indigo-700/80 dark:text-indigo-300/80">{t.loginCodeAuto}</span>
          </div>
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
