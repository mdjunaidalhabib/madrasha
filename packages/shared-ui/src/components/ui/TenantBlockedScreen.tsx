import { Lock, Clock3, ArrowLeft } from "lucide-react";
import { useText } from "../../i18n";
import { uiText } from "./ui.text";

export type TenantBlockStatus = 410 | 423;

export interface TenantBlockInfo {
  status: TenantBlockStatus;
  message?: string;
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
  // A closed account's heading and text already say everything; the raw
  // server line under it only repeated it in harsher words.
  return { status, message: status === 423 ? err?.response?.data?.message : undefined };
}

interface TenantBlockedScreenProps extends TenantBlockInfo {
  onBack?: () => void;
  backLabel?: string;
}

/**
 * Shown in place of a login form (or in place of an already-authenticated
 * dashboard, after redirecting back to login) when the backend's
 * tenantMiddleware rejects a request with 410 (madrasa deleted) or 423
 * (madrasa suspended). Shared between the admin panel and the guardian
 * portal so both present the same clear, non-retryable block screen instead
 * of a toast the user could just dismiss and keep hammering login/requests.
 */
export default function TenantBlockedScreen({
  status,
  message,
  onBack,
  backLabel,
}: TenantBlockedScreenProps) {
  const t = useText(uiText);
  const isDeleted = status === 410;
  const Icon = isDeleted ? Lock : Clock3;
  const heading = isDeleted ? t.tenantDeletedHeading : t.tenantSuspendedHeading;
  const explanation = isDeleted ? t.tenantDeletedText : t.tenantSuspendedText;
  const badgeColor = isDeleted ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-600";
  // Older stashed blocks (before the server sent codes) may still carry the
  // closed account's raw server line - never show it under the heading.
  const detail = isDeleted ? undefined : message;

  return (
    <div className="space-y-5 py-2 text-center" role="alert">
      <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${badgeColor}`}>
        <Icon size={28} />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-gray-900">{heading}</h2>
        {detail && <p className="text-sm font-medium text-gray-700">{detail}</p>}
        <p className="text-sm leading-relaxed text-gray-500">{explanation}</p>
      </div>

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
