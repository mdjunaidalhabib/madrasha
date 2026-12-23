import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronDown, Clock3, Link2, MoreVertical, Video, type LucideIcon } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { onlineClassText } from "../onlineClass.text";
import { effectiveState, minutesUntil, percent, portalCreatorName } from "../onlineClassFormat";
import type { ClassState, OnlineClassDTO, Platform } from "../onlineClass.types";
import { field } from "./ui";

/** Soft pulsing dot for anything that is live right now. */
export function LiveDot({ small = false, className = "" }: { small?: boolean; className?: string }) {
  const size = small ? "h-2 w-2" : "h-2.5 w-2.5";
  return (
    <span className={`relative inline-flex shrink-0 ${size} ${className}`} aria-hidden="true">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
      <span className={`relative inline-flex rounded-full bg-emerald-500 ${size}`} />
    </span>
  );
}

const CHIP = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] leading-6";

const STATE_TONE: Record<ClassState, string> = {
  LIVE: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  SOON: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300",
  SCHEDULED: "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  ENDED: "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300",
};

/** State chip; SOON shows a live countdown ("৪৮ মিনিট পর"). */
export function StateChip({ cls, now }: { cls: OnlineClassDTO; now: number }) {
  const t = useText(onlineClassText).common;
  const lang = useLang();
  const state = effectiveState(cls, now);
  if (state === "LIVE") {
    return (
      <span className={`${CHIP} ${STATE_TONE.LIVE}`}>
        <LiveDot small />
        {t.state.LIVE}
      </span>
    );
  }
  if (state === "SOON") {
    const mins = minutesUntil(cls.starts_at, now);
    return (
      <span className={`${CHIP} ${STATE_TONE.SOON}`}>
        <Clock3 size={13} aria-hidden="true" />
        {mins <= 0 ? t.startingNow : t.startsIn(localizeDigits(mins, lang))}
      </span>
    );
  }
  return <span className={`${CHIP} ${STATE_TONE[state]}`}>{t.state[state]}</span>;
}

const PLATFORM_STYLE: Record<Platform, { tone: string; icon: LucideIcon }> = {
  GOOGLE_MEET: {
    tone: "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-300",
    icon: Video,
  },
  ZOOM: {
    tone: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300",
    icon: Video,
  },
  OTHER: {
    tone: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300",
    icon: Link2,
  },
};

export function PlatformBadge({ platform, compact = false }: { platform: Platform; compact?: boolean }) {
  const t = useText(onlineClassText).common;
  const style = PLATFORM_STYLE[platform] ?? PLATFORM_STYLE.OTHER;
  const Icon = style.icon;
  return (
    <span className={`${CHIP} ${style.tone} ${compact ? "px-2 text-xs" : ""}`}>
      <Icon size={13} aria-hidden="true" />
      {t.platform[platform] ?? platform}
    </span>
  );
}

/** "শিক্ষক পোর্টাল: <name>" - shown only for classes a teacher created from the portal. */
export function PortalCreatorBadge({ cls, compact = false }: { cls: OnlineClassDTO; compact?: boolean }) {
  const t = useText(onlineClassText).common;
  const name = portalCreatorName(cls);
  if (!name) return null;
  return (
    <span
      title={t.createdByPortalHint}
      className={`${CHIP} border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-300 ${compact ? "px-2 text-xs" : ""}`}
    >
      {t.createdByPortal(name)}
    </span>
  );
}

/** "৩২ / ৩৬" with a hairline bar - only meaningful once anyone could join. */
export function AttendanceMeter({ joined, total, show }: { joined: number; total: number; show: boolean }) {
  const t = useText(onlineClassText).common;
  const lang = useLang();
  if (!show) return <span className="text-slate-400 dark:text-slate-500">{t.dash}</span>;
  const pct = percent(joined, total);
  const bar = pct >= 75 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className="min-w-[92px]">
      <div className="text-sm tabular-nums text-slate-800 dark:text-slate-200">
        {t.joinedOf(localizeDigits(joined, lang), localizeDigits(total, lang))}
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${
        checked ? "bg-teal-600" : "bg-slate-300 dark:bg-slate-700"
      }`}
    >
      <span
        className={`h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ${checked ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0"}`}
      />
    </button>
  );
}

export function EmptyPanel({
  icon: Icon,
  title,
  hint,
  action,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-100 bg-teal-50 text-teal-600 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-300">
        <Icon size={26} aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      {hint && <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeading({
  title,
  subtitle,
  actions,
  backTo,
  backLabel,
  meta,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        {backTo && (
          <Link
            to={backTo}
            className="inline-flex items-center gap-1 text-sm text-teal-700 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200"
          >
            <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
            {backLabel}
          </Link>
        )}
        <h1 className="break-words text-2xl font-bold leading-snug text-slate-900 dark:text-slate-100 sm:text-[28px]">{title}</h1>
        {subtitle && <p className="max-w-3xl text-sm leading-relaxed text-slate-500 dark:text-slate-400 sm:text-[15px]">{subtitle}</p>}
        {meta}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Native select with the chevron, styled for this module. */
export function SelectField({
  value,
  onChange,
  children,
  disabled,
  invalid,
  small,
  id,
  ariaLabel,
}: {
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  small?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${small ? field.selectSm : field.select} ${invalid ? field.invalid : ""}`}
      >
        {children}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
      />
    </div>
  );
}

export type RowMenuItem = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  hidden?: boolean;
};

/** Kebab menu rendered in a portal, so table overflow never clips it. */
export function RowMenu({ items, label }: { items: RowMenuItem[]; label: string }) {
  const visible = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const width = 200;
    const height = visible.length * 40 + 12;
    const top = rect.bottom + height + 8 > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4;
    const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
    setPos({ top, left });
  }, [open, visible.length]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.type === "mousedown" && (menuRef.current?.contains(event.target as Node) || buttonRef.current?.contains(event.target as Node))) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!visible.length) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-500 transition hover:border-slate-200 hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
      >
        <MoreVertical size={17} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: pos.top, left: pos.left, width: 200 }}
            className="animate-modalPanel fixed z-[60] overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900"
          >
            {visible.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-start text-sm transition ${
                  item.danger
                    ? "text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <item.icon size={16} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Small labelled number tile used on the list / detail / report pages. */
export function MetricTile({
  label,
  value,
  tone = "slate",
  sub,
  icon: Icon,
  live,
  loading,
}: {
  label: string;
  value: string;
  tone?: "slate" | "emerald" | "amber" | "rose" | "teal";
  sub?: string;
  icon?: LucideIcon;
  live?: boolean;
  loading?: boolean;
}) {
  const tones = {
    slate: { box: "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900", label: "text-slate-500 dark:text-slate-400", value: "text-slate-900 dark:text-slate-100", icon: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
    teal: { box: "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900", label: "text-slate-500 dark:text-slate-400", value: "text-slate-900 dark:text-slate-100", icon: "bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300" },
    emerald: { box: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30", label: "text-emerald-700 dark:text-emerald-300", value: "text-emerald-800 dark:text-emerald-200", icon: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300" },
    amber: { box: "border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30", label: "text-amber-700 dark:text-amber-300", value: "text-amber-800 dark:text-amber-200", icon: "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300" },
    rose: { box: "border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30", label: "text-rose-700 dark:text-rose-300", value: "text-rose-800 dark:text-rose-200", icon: "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300" },
  }[tone];
  return (
    <div className={`min-w-0 rounded-2xl border p-4 shadow-[0_2px_8px_-6px_rgba(15,23,42,0.15)] ${tones.box}`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`flex items-center gap-2 text-sm ${tones.label}`}>
          {live && <LiveDot />}
          <span className="truncate">{label}</span>
        </p>
        {Icon && (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tones.icon}`}>
            <Icon size={16} aria-hidden="true" />
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-16 animate-pulse rounded-lg bg-slate-200/80 dark:bg-slate-700/70" />
      ) : (
        <p className={`mt-1 text-[28px] font-semibold leading-tight tabular-nums ${tones.value}`}>{value}</p>
      )}
      {sub && !loading && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}
