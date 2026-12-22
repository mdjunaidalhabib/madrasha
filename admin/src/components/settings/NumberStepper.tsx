import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

// Bangla digits typed into a number box (০-৯) → ASCII, so "২৪" works too.
const toAsciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

// −  [ value ]  +  stepper used for every font-size/logo-size/height knob.
// − / + (and ↑/↓ in the box) update the preview instantly via onDraft and
// call onCommit (optional) after a short pause, so rapid clicks = one call.
// Pages with an explicit "সংরক্ষণ করুন" bar pass only onDraft.
// Typing a number saves on Enter/blur, clamped to [min, max].
export default function NumberStepper({
  value,
  unit,
  min,
  max,
  step = 1,
  label,
  onDraft,
  onCommit,
}: {
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  label: string;
  onDraft: (v: number) => void;
  onCommit?: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const timerRef = useRef<number | undefined>(undefined);
  const pendingRef = useRef<number | null>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  useEffect(() => setText(String(value)), [value]);

  const flush = () => {
    window.clearTimeout(timerRef.current);
    if (pendingRef.current !== null) {
      const v = pendingRef.current;
      pendingRef.current = null;
      commitRef.current?.(v);
    }
  };
  // Never lose a pending save when the row unmounts.
  useEffect(() => flush, []);

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));

  const bump = (dir: 1 | -1) => {
    const next = clamp(value + dir * step);
    if (next === value) return;
    onDraft(next);
    pendingRef.current = next;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, 500);
  };

  const commitText = () => {
    const raw = toAsciiDigits(text).trim();
    const n = Number(raw);
    if (raw === "" || !Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const next = clamp(n);
    setText(String(next));
    if (next !== value) {
      onDraft(next);
      pendingRef.current = next;
    }
    flush();
  };

  const btn =
    "flex h-9 w-9 shrink-0 items-center justify-center text-gray-600 transition hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-600 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <button type="button" aria-label={`${label} −`} onClick={() => bump(-1)} disabled={value <= min} className={btn}>
        <Minus size={15} />
      </button>
      <div className="flex h-9 items-center border-x border-gray-200 px-1 dark:border-slate-700">
        <input
          type="text"
          inputMode="numeric"
          aria-label={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            else if (e.key === "ArrowUp") {
              e.preventDefault();
              bump(1);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              bump(-1);
            }
          }}
          className="w-12 bg-transparent text-center text-sm font-semibold text-gray-800 outline-none dark:text-slate-100"
        />
        <span className="pr-1 text-xs text-gray-400 dark:text-slate-500">{unit}</span>
      </div>
      <button type="button" aria-label={`${label} +`} onClick={() => bump(1)} disabled={value >= max} className={btn}>
        <Plus size={15} />
      </button>
    </div>
  );
}
