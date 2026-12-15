import { Lock, Clock3, ArrowLeft, Phone, ShieldCheck } from "lucide-react";
import { useText } from "../../i18n";
import { uiText } from "./ui.text";

export type TenantBlockStatus = 410 | 423;

/** The institution's PUBLIC contact the server sends with a block (branding
 * phones - never the private account columns). */
export interface TenantBlockInstitution {
  name?: string | null;
  phones?: string[];
}

export interface TenantBlockInfo {
  status: TenantBlockStatus;
  /** Kept for stashed blocks from older builds; never shown for 423 - the
   * server line can mention billing, which staff/guardians must not see. */
  message?: string;
  code?: string;
  institution?: TenantBlockInstitution | null;
}

/** True when the server says the institution code itself matched nothing -
 * a typing mistake, to be shown as a normal form error, never as a block. */
export function isTenantNotFoundError(err: any): boolean {
  return err?.response?.status === 410 && err?.response?.data?.code === "TENANT_NOT_FOUND";
}

/** The block (closed / suspended account) an API error describes, if any. */
export function tenantBlockFromError(err: any): TenantBlockInfo | null {
  const status = err?.response?.status;
  if (status !== 410 && status !== 423) return null;
  if (isTenantNotFoundError(err)) return null;
  const data = err?.response?.data ?? {};
  const institution = data.institution && typeof data.institution === "object"
    ? { name: data.institution.name ?? null, phones: Array.isArray(data.institution.phones) ? data.institution.phones : [] }
    : null;
  return { status, code: typeof data.code === "string" ? data.code : undefined, institution };
}

interface TenantBlockedScreenProps extends TenantBlockInfo {
  /** guardian = parents (institution office contact); staff = admin-panel
   * users (refer to the institution's authority). Neither ever sees the
   * reason - that is shown to the account owner inside the admin panel. */
  audience?: "staff" | "guardian";
  onBack?: () => void;
  backLabel?: string;
}

/**
 * Shown in place of a login form (or in place of an already-authenticated
 * page, after redirecting back to login) when the backend's tenantMiddleware
 * rejects a request with 410 (institution deleted) or 423 (suspended / plan
 * lapsed). Calm, neutral wording: a pause, not an error, and the data is safe.
 */
export default function TenantBlockedScreen({
  status,
  institution,
  audience = "staff",
  onBack,
  backLabel,
}: TenantBlockedScreenProps) {
  const t = useText(uiText);
  const isDeleted = status === 410;
  const guardian = audience === "guardian";
  const Icon = isDeleted ? Lock : Clock3;
  const heading = isDeleted
    ? t.tenantDeletedHeading
    : guardian ? t.guardianSuspendedHeading : t.tenantSuspendedHeading;
  const explanation = isDeleted
    ? t.tenantDeletedText
    : guardian ? t.guardianSuspendedText : t.tenantSuspendedText;
  const badgeColor = isDeleted ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-600";
  const phones = guardian && !isDeleted ? (institution?.phones ?? []).filter(Boolean) : [];

  return (
    <div className="space-y-5 py-2 text-center" role="alert">
      <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${badgeColor}`}>
        <Icon size={28} />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-gray-900">{heading}</h2>
        <p className="text-sm leading-relaxed text-gray-500">{explanation}</p>
      </div>

      {!isDeleted && (
        <p className="mx-auto flex max-w-sm items-start justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-left text-xs leading-relaxed text-emerald-800">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t.dataSafeNote}</span>
        </p>
      )}

      {phones.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-gray-500">
            {institution?.name ? `${institution.name} · ` : ""}
            {t.contactInstitution}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {phones.map((phone) => (
              <a
                key={phone}
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                dir="ltr"
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                <Phone size={14} aria-hidden="true" />
                {phone}
              </a>
            ))}
          </div>
        </div>
      )}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline"
        >
          <ArrowLeft size={14} className="rtl:rotate-180" />
          {backLabel || t.loginWithOther}
        </button>
      )}
    </div>
  );
}
