import { useState } from "react";
import { Building2, CheckCircle2 } from "lucide-react";
import LeadModal from "./LeadModal";

/** Shown when a card is dropped on CONVERTED: create the institution now, or only mark it. */
export default function ConvertChoiceDialog({ bn, institution, onCancel, onCreate, onMarkOnly }: {
  bn: boolean; institution: string; onCancel: () => void; onCreate: () => void; onMarkOnly: () => Promise<void> | void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const [busy, setBusy] = useState(false);
  const option = "flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition disabled:opacity-50";
  return <LeadModal title={say("গ্রাহক হয়েছেন", "Mark as converted")} subtitle={institution} onClose={onCancel} busy={busy} closeLabel={say("বন্ধ করুন", "Close")}>
    <div className="space-y-3">
      <button type="button" data-autofocus disabled={busy} onClick={onCreate} className={`${option} border-indigo-200 bg-indigo-50 hover:border-indigo-400 dark:border-indigo-900 dark:bg-indigo-950`}>
        <Building2 className="mt-0.5 shrink-0 text-indigo-600 dark:text-indigo-300" size={20} />
        <span><span className="block text-sm font-bold text-indigo-800 dark:text-indigo-200">{say("প্রতিষ্ঠান তৈরি করুন", "Create institution")}</span><span className="mt-1 block text-xs text-indigo-700/80 dark:text-indigo-300/80">{say("লিডের তথ্য দিয়ে নতুন প্রতিষ্ঠান ফর্ম খুলবে; তৈরি হলে লিডটি স্বয়ংক্রিয়ভাবে যুক্ত হবে।", "Opens the new-institution form prefilled from this lead; it links automatically once created.")}</span></span>
      </button>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onMarkOnly(); } finally { setBusy(false); } }} className={`${option} border-slate-200 hover:border-emerald-300 dark:border-slate-700`}>
        <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={20} />
        <span><span className="block text-sm font-bold text-slate-800 dark:text-white">{busy ? say("সেভ হচ্ছে…", "Saving…") : say("শুধু গ্রাহক হিসেবে চিহ্নিত করুন", "Just mark as converted")}</span><span className="mt-1 block text-xs text-slate-500">{say("প্রতিষ্ঠান পরে তৈরি করা যাবে।", "You can create the institution later.")}</span></span>
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className="w-full rounded-xl py-2 text-sm font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">{say("বাতিল", "Cancel")}</button>
    </div>
  </LeadModal>;
}
