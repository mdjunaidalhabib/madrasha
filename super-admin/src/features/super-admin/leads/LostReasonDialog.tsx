import { useState, type FormEvent } from "react";
import { Ban } from "lucide-react";
import LeadModal, { field, ghostBtn, labelCls } from "./LeadModal";
import { type LeadLostReason, leadLostReasons, lostReasonLabels, pick } from "./lead.types";

/** Asks why a lead is lost before moving it to LOST (backend requires a reason). */
export default function LostReasonDialog({ bn, institution, initialReason, initialNote, onCancel, onConfirm }: {
  bn: boolean; institution: string; initialReason?: LeadLostReason | null; initialNote?: string | null;
  onCancel: () => void; onConfirm: (reason: LeadLostReason, note: string | null) => Promise<void> | void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const [reason, setReason] = useState<LeadLostReason | "">(initialReason ?? "");
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    setBusy(true);
    try { await onConfirm(reason, note.trim() || null); } finally { setBusy(false); }
  }
  return <LeadModal title={say("কেন আগ্রহী নন?", "Why is this lead lost?")} subtitle={institution} onClose={onCancel} busy={busy} closeLabel={say("বন্ধ করুন", "Close")}>
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className={labelCls}>{say("কারণ বাছাই করুন", "Choose a reason")} <span className="text-rose-500">*</span></legend>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {leadLostReasons.map((r) => <label key={r} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${reason === r ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300"}`}>
            <input type="radio" name="lost-reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-indigo-600" />{pick(lostReasonLabels[r], bn)}
          </label>)}
        </div>
      </fieldset>
      <label className={labelCls}>{say("নোট (ঐচ্ছিক)", "Note (optional)")}
        <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={say("যেমন: আগামী বছর আবার যোগাযোগ করতে বলেছেন", "e.g. Asked us to call back next year")} className={`${field} mt-2`} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={ghostBtn}>{say("বাতিল", "Cancel")}</button>
        <button disabled={!reason || busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"><Ban size={16} />{busy ? say("সেভ হচ্ছে…", "Saving…") : say("আগ্রহী নন হিসেবে রাখুন", "Mark as lost")}</button>
      </div>
    </form>
  </LeadModal>;
}
