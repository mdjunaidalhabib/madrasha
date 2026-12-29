import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Loader2, type LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  label: string;
  busy?: boolean;
  disabled?: boolean;
  hint: string;
  options: { key: string; label: string; hint: string; onSelect: () => void }[];
  /** Extra control between the hint and the options (e.g. a checkbox). */
  children?: ReactNode;
  note?: string;
};

/** রিপোর্টের শিরোনামের পাশের ডাউনলোড-মেনু (QR, PVC কার্ড)। */
const ReportHeaderMenu = ({ icon: Icon, label, busy, disabled, hint, options, children, note }: Props) => {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={disabled || busy}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[13px] font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />}
        {label}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="absolute start-0 z-30 mt-1 w-72 max-w-[85vw] rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:end-0 sm:start-auto">
          <p className="px-2 pb-2 pt-1 text-xs text-slate-600 dark:text-slate-400">{hint}</p>
          {children}
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => {
                setOpen(false);
                option.onSelect();
              }}
              className="block w-full rounded-md px-2 py-2 text-start transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{option.label}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{option.hint}</span>
            </button>
          ))}
          {note && (
            <p className="mt-1 border-t border-slate-200 px-2 pb-1 pt-2 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {note}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default ReportHeaderMenu;
