import type { ReactNode } from "react";
import { Printer } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { commonText, formatNumber, usePrintLang, useText } from "@madrasha/shared-ui/src/i18n";
import { ReportBackground, ReportBrandHeader, ReportWatermark } from "../ReportBranding";
import SignatureImage, { type SignatureSource } from "../SignatureImage";
import { amountInWords } from "../../../features/accounts/amountInWords";

/**
 * সব রশিদ/ভাউচার/ইনভয়েসের (হিসাব বিভাগ, ফি আদায়) এক রকম পেশাদার নকশা:
 * ব্র্যান্ড হেডার → রঙিন শিরোনাম → নং/তারিখ বক্স → তথ্য → টাকার বক্স (কথায়) → স্বাক্ষর → নোট।
 * A5 পোর্ট্রেটে ছাপা হয়।
 */

export type ReceiptTone = "income" | "expense" | "neutral";

const TONES: Record<ReceiptTone, { border: string; bg: string; soft: string; text: string }> = {
  income: { border: "border-emerald-700", bg: "bg-emerald-700", soft: "bg-emerald-50", text: "text-emerald-800" },
  expense: { border: "border-rose-700", bg: "bg-rose-700", soft: "bg-rose-50", text: "text-rose-800" },
  neutral: { border: "border-slate-700", bg: "bg-slate-800", soft: "bg-slate-50", text: "text-slate-900" },
};

const A5_PRINT_STYLE_ID = "receipt-a5-print-style";
// নাম ("A5") না দিয়ে mm মাপ - কিছু ব্রাউজার/প্রিন্টার ড্রাইভারে নামের সাইজ মেলে না, তখন কাগজ বাছাই খোলা থাকে।
const A5_PAGE_CSS = "@media print { @page { size: 148mm 210mm; margin: 0; } }";

const printReceiptA5 = () => {
  document.getElementById(A5_PRINT_STYLE_ID)?.remove();
  const style = document.createElement("style");
  style.id = A5_PRINT_STYLE_ID;
  style.textContent = A5_PAGE_CSS;
  document.head.appendChild(style);

  const cleanup = () => {
    document.getElementById(A5_PRINT_STYLE_ID)?.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);

  window.print();
};

/** মডাল + প্রিন্ট-এরিয়া + ব্র্যান্ডিং + নিচের বাটন। */
export function ReceiptModalShell({
  open,
  modalTitle,
  onClose,
  printLabel,
  children,
  extraActions,
}: {
  open: boolean;
  modalTitle: string;
  onClose: () => void;
  printLabel: string;
  children: ReactNode;
  extraActions?: ReactNode;
}) {
  const c = useText(commonText);
  const { lang, dir } = usePrintLang();
  if (!open) return null;
  return (
    <Modal open={open} title={modalTitle} onClose={onClose} maxWidthClassName="max-w-xl">
      {/* মডাল খোলা থাকলেই A5 @page বসে থাকে - বাটন ছাড়া Ctrl+P / ব্রাউজার মেনু দিয়ে ছাপলেও
          কাগজ A5 লক থাকে; পরে লোড হওয়া কোনো CSS চাঙ্কের @page যেন না জেতে তাই বাটনেও আবার বসানো হয়। */}
      <style>{A5_PAGE_CSS}</style>
      <div
        lang={lang}
        dir={dir}
        className="print-area print-receipt relative overflow-hidden rounded-xl border border-slate-200 bg-white p-6 text-[14px] text-slate-900"
      >
        <ReportBackground />
        <ReportWatermark />
        <ReportBrandHeader />
        <div className="report-content-body relative">{children}</div>
      </div>

      <div className="no-print mt-4 flex flex-wrap justify-end gap-2">
        {extraActions}
        <Button variant="secondary" onClick={onClose}>
          {c.close}
        </Button>
        <Button onClick={printReceiptA5}>
          <Printer size={16} className="me-1 inline" /> {printLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function ReceiptTitle({ tone, children }: { tone: ReceiptTone; children: ReactNode }) {
  return (
    <div className="mt-1 flex justify-center">
      <span className={`rounded-full ${TONES[tone].bg} px-6 py-1.5 text-lg font-bold tracking-wide text-white`}>
        {children}
      </span>
    </div>
  );
}

/** বাম বক্স (নং) ও ডান বক্স (তারিখ)। */
export function ReceiptMetaBoxes({
  tone,
  items,
}: {
  tone: ReceiptTone;
  items: { label: string; value: string; strong?: boolean }[];
}) {
  return (
    <div className="mt-4 flex flex-wrap items-stretch justify-between gap-2 text-[13px]">
      {items.map((item) => (
        <div key={item.label} className={`rounded-md border ${TONES[tone].border} px-3 py-1.5`}>
          <span className="font-semibold">{item.label}:</span>{" "}
          <span className={`font-bold ${item.strong ? TONES[tone].text : ""}`}>{item.value}</span>
        </div>
      ))}
    </div>
  );
}

/** লেবেল : মান - নিচে ডট-দাগ, হাতে লেখা রশিদের মতো। */
export function InfoLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 items-end gap-2 py-[5px]">
      <span className="shrink-0 font-semibold text-slate-700">{label}:</span>
      <span className="min-w-0 flex-1 border-b border-dotted border-slate-500 pb-0.5 font-semibold text-slate-900">
        {value}
      </span>
    </div>
  );
}

/** বড় টাকার বক্স + "কথায়" লাইন। */
export function AmountBox({
  tone,
  label,
  amount,
  inWordsLabel,
  children,
}: {
  tone: ReceiptTone;
  label: string;
  amount: number;
  inWordsLabel: string;
  /** Optional extra row(s) under the words line (e.g. remaining due). */
  children?: ReactNode;
}) {
  const { lang } = usePrintLang();
  const t = TONES[tone];
  return (
    <div className={`mt-5 overflow-hidden rounded-lg border-2 ${t.border}`}>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <span className="text-[15px] font-semibold">{label}</span>
        <span className={`text-2xl font-extrabold ${t.text}`}>৳ {formatNumber(amount, lang)}</span>
      </div>
      <div className={`border-t ${t.border} ${t.soft} px-4 py-2 text-[13px]`}>
        <span className="font-semibold">{inWordsLabel}:</span> {amountInWords(amount, lang)}
      </div>
      {children}
    </div>
  );
}

export type ReceiptSigner = { caption: string; source?: SignatureSource };

/** নিচে সমান ভাগে স্বাক্ষরের দাগ (ছবি থাকলে source অনুযায়ী দাগের উপরে)। */
export function ReceiptSignatures({ signers }: { signers: ReceiptSigner[] }) {
  return (
    <div
      className="mt-14 grid items-end gap-3 text-center text-[12.5px] font-semibold text-slate-800"
      style={{ gridTemplateColumns: `repeat(${signers.length}, minmax(0, 1fr))` }}
    >
      {signers.map((signer) => (
        <div key={signer.caption} className="flex flex-col items-center">
          {signer.source && <SignatureImage source={signer.source} />}
          <span className="w-full border-t border-slate-600 pt-1">{signer.caption}</span>
        </div>
      ))}
    </div>
  );
}

export function ReceiptFootNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 border-t border-dashed border-slate-300 pt-2 text-center text-[11px] text-slate-500">
      {children}
    </p>
  );
}
