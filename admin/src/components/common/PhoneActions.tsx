import { useEffect, useRef, useState } from "react";
import { Check, Copy, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { toAsciiDigits, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { copyText } from "../../utils/copyText";
import { phoneActionsText } from "./PhoneActions.text";

/** Dialable number: ASCII digits, with the leading 0 Excel imports tend to drop put back. */
function dialNumber(value: unknown) {
  const raw = toAsciiDigits(String(value ?? "")).trim();
  const digits = raw.replace(/\D/g, "");
  if (/^1[3-9]\d{8}$/.test(digits)) return `0${digits}`;
  return raw.startsWith("+") ? `+${digits}` : digits;
}

/** International digits for wa.me, or null when the number can't be on WhatsApp (e.g. a landline). */
function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "").replace(/^00/, "");
  if (/^01[3-9]\d{8}$/.test(digits)) return `88${digits}`;
  return /^[1-9]\d{10,14}$/.test(digits) ? digits : null;
}

const iconBtn = "inline-flex h-7 w-7 max-[359px]:w-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500";

/** A phone number with its action icons on one line; on a phone too narrow for that, the icons drop below instead of overflowing. */
export function PhoneWithActions({ phone, alignEnd = false }: { phone: string | number; alignEnd?: boolean }) {
  return (
    <span className={`inline-flex max-w-full flex-wrap items-center gap-x-1 whitespace-nowrap sm:flex-nowrap ${alignEnd ? "justify-end" : ""}`}>
      <span className="tabular-nums">{phone}</span>
      <PhoneActions phone={phone} />
    </span>
  );
}

/** Icon-only copy / call / WhatsApp, inline right after a saved phone number. Renders nothing without a usable number. */
export default function PhoneActions({ phone }: { phone: unknown }) {
  const t = useText(phoneActionsText);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const number = dialNumber(phone);
  if (number.replace(/\D/g, "").length < 6) return null;
  const wa = whatsappNumber(number);

  const copy = async () => {
    const ok = await copyText(number);
    useToastStore.getState().show(ok ? t.copied(number) : t.copyFailed, ok ? "success" : "error");
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <span className="inline-flex shrink-0 items-center print:hidden">
      <button type="button" onClick={() => void copy()} title={t.copyAria(number)} aria-label={t.copyAria(number)}
        className={`${iconBtn} ${copied ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"}`}>
        {copied ? <Check size={15} strokeWidth={2.5} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      </button>
      <a href={`tel:${number}`} title={t.callAria(number)} aria-label={t.callAria(number)} className={`${iconBtn} text-blue-600 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-950`}>
        <Phone size={15} aria-hidden="true" />
      </a>
      {wa && (
        <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" title={t.whatsappAria(number)} aria-label={t.whatsappAria(number)} className={`${iconBtn} text-emerald-600 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950`}>
          <FaWhatsapp size={16} aria-hidden="true" />
        </a>
      )}
    </span>
  );
}
