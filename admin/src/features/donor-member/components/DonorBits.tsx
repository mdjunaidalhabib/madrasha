import type { ReactNode } from "react";
import { User } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useAuthStore } from "../../../store/authStore";
import { hasPermission } from "../../../utils/permissions";
import { donorMemberText } from "../donorMember.text";
import type { DonorMemberStatus, DonorPeriodStatus } from "../donorMember.types";

// The online-class module already has the admin's teal page kit (buttons,
// fields, panels, headings, menus) - reuse it so both modules look identical.
export { btn, field, panel } from "../../online-class/components/ui";
export {
  EmptyPanel,
  MetricTile,
  PageHeading,
  RowMenu,
  SelectField,
  ToggleSwitch,
  type RowMenuItem,
} from "../../online-class/components/OnlineClassBits";

export function useDonorPerms() {
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canRead = hasPermission(user, permissions, "donor_member.read");
  const canOwn = hasPermission(user, permissions, "donor_member.own");
  return {
    canRead,
    canManage: hasPermission(user, permissions, "donor_member.manage"),
    canCollect: hasPermission(user, permissions, "donor_member.collect"),
    /** আদায়কারী - collects for their own (linked collector's) members only. */
    canOwn,
    /** Scoped to own members by the backend (has .own but not .read). */
    ownOnly: canOwn && !canRead,
    canAccountsRead: hasPermission(user, permissions, "accounts.read"),
  };
}

const CHIP = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] leading-6";

const STATUS_TONE: Record<DonorMemberStatus, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  INACTIVE: "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
  DECEASED: "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300",
};

export function MemberStatusChip({ status }: { status: DonorMemberStatus }) {
  const t = useText(donorMemberText).common;
  return <span className={`${CHIP} ${STATUS_TONE[status] ?? STATUS_TONE.INACTIVE}`}>{t.memberStatus[status] ?? status}</span>;
}

/** Period colours - shared by the detail grid, its legend and the collect page. */
export const PERIOD_TONE: Record<DonorPeriodStatus, string> = {
  PAID: "border-emerald-300 bg-emerald-500 text-white dark:border-emerald-700 dark:bg-emerald-600",
  PARTIAL: "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100",
  DUE: "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
  WAIVED: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  ADVANCE: "border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-100",
};

export const PERIOD_DOT: Record<DonorPeriodStatus, string> = {
  PAID: "bg-emerald-500",
  PARTIAL: "bg-amber-400",
  DUE: "bg-rose-500",
  WAIVED: "bg-violet-400",
  ADVANCE: "bg-sky-500",
};

/** Small red "৳ 1,200" badge; "বকেয়া নেই" in green when nothing is due. */
export function DueBadge({ amount, text, noDueText }: { amount: number; text: string; noDueText: string }) {
  if (amount <= 0) {
    return (
      <span className={`${CHIP} border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300`}>
        {noDueText}
      </span>
    );
  }
  return (
    <span className={`${CHIP} border-rose-200 bg-rose-50 font-semibold tabular-nums text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300`}>
      {text}
    </span>
  );
}

export function MemberAvatar({ src, name, size = "md" }: { src?: string | null; name: string; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-24 w-[72px] rounded-2xl" : size === "sm" ? "h-9 w-9 rounded-full" : "h-11 w-11 rounded-full";
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden border border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500 ${box}`}>
      {src ? <img src={src} alt={name} className="h-full w-full object-cover" loading="lazy" /> : <User size={size === "lg" ? 34 : 18} aria-hidden="true" />}
    </span>
  );
}

export function Spinner({ light = false }: { light?: boolean }) {
  return (
    <span
      className={`h-4 w-4 animate-spin rounded-full border-2 ${light ? "border-white/40 border-t-white" : "border-slate-300 border-t-teal-600"}`}
      aria-hidden="true"
    />
  );
}

/** Labelled form field wrapper (label + control + hint/error). */
export function FormField({
  label,
  required,
  hint,
  error,
  children,
  className = "",
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 ${className}`}>
      <span>
        {label} {required && <span className="text-rose-600 dark:text-rose-400">*</span>}
      </span>
      {children}
      {error ? (
        <span className="text-xs font-normal text-rose-600 dark:text-rose-400">{error}</span>
      ) : hint ? (
        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}
