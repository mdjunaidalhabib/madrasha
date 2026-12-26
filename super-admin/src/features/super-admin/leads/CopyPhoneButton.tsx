import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";

/** Clipboard API first; falls back to a hidden textarea for http / older WebViews. */
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const el = document.createElement("textarea");
    el.value = text; el.setAttribute("readonly", ""); el.style.position = "fixed"; el.style.opacity = "0";
    document.body.appendChild(el); el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  } catch { return false; }
}

/**
 * Icon-only copy button that sits right after a phone number, so it can be
 * pasted into any calling app (Brilliant, IP phone…) — a web page can't open
 * the Android dialer chooser. Tick + toast on success. Not logged as a call.
 */
export default function CopyPhoneButton({ phone, bn, size = 13 }: { phone: string; bn: boolean; size?: number }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    const ok = await copyText(phone);
    useToastStore.getState().show(ok ? (bn ? `${phone} নম্বর কপি হয়েছে` : `${phone} copied`) : (bn ? "নম্বর কপি করা যায়নি" : "Could not copy the number"), ok ? "success" : "error");
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  }

  const label = bn ? `${phone} নম্বর কপি করুন` : `Copy ${phone}`;
  return <button type="button" onClick={(e) => void copy(e)} title={label} aria-label={label}
    className={`inline-flex shrink-0 items-center justify-center rounded-md p-1 transition ${copied ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-300"}`}>
    {copied ? <Check size={size} strokeWidth={2.5} /> : <Copy size={size} />}
  </button>;
}
