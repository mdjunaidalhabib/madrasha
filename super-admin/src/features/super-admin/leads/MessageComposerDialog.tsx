import { useState } from "react";
import { MessageCircle, MessageSquareText, RotateCcw, Send } from "lucide-react";
import LeadModal, { ghostBtn } from "./LeadModal";
import { type Lead, formatNumber, pick } from "./lead.types";
import { defaultTemplateKey, fillTemplate, leadTemplates, smsUrl, whatsappChatUrl, whatsappUrl } from "./leadTemplates";

export type MessageChannel = "WHATSAPP" | "SMS";

/**
 * One composer for every WhatsApp/SMS button (table, card, board, drawer):
 * pick a short template (pre-picked by stage), review/edit, then open the app.
 * WhatsApp also offers "open chat without a message".
 */
export default function MessageComposerDialog({ lead, channel, bn, onClose, onSent }: {
  lead: Lead; channel: MessageChannel; bn: boolean; onClose: () => void; onSent: (channel: MessageChannel, templateName: string) => void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const wa = channel === "WHATSAPP";
  const byKey = (k: string) => leadTemplates.find((t) => t.key === k) ?? leadTemplates[0];
  const [key, setKey] = useState(() => byKey(defaultTemplateKey(lead.status)).key);
  const template = byKey(key);
  const [text, setText] = useState(() => fillTemplate(template.body, lead));
  const [edited, setEdited] = useState(false);

  function choose(next: string) { setKey(next); setText(fillTemplate(byKey(next).body, lead)); setEdited(false); }
  function send() {
    const body = text.trim();
    if (!body) return;
    // Open synchronously inside the click so pop-up blockers allow it.
    if (wa) window.open(whatsappUrl(lead.phone, body), "_blank", "noopener,noreferrer");
    else window.location.href = smsUrl(lead.phone, body);
    onSent(channel, `${pick(template.title, true)}${edited ? " (সম্পাদিত)" : ""}`);
  }
  function openBlank() {
    window.open(whatsappChatUrl(lead.phone), "_blank", "noopener,noreferrer");
    onSent(channel, "বার্তা ছাড়া চ্যাট");
  }

  return <LeadModal size="lg" title={wa ? say("WhatsApp বার্তা", "WhatsApp message") : say("SMS বার্তা", "SMS message")} subtitle={`${lead.name} · ${lead.phone} · ${lead.institution}`} onClose={onClose} closeLabel={say("বন্ধ করুন", "Close")}
    footer={<>
      {wa && <button type="button" onClick={openBlank} className="mr-auto inline-flex items-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold text-slate-500 hover:text-emerald-700 dark:text-slate-400">{say("বার্তা ছাড়া চ্যাট খুলুন", "Open chat only")}</button>}
      <button type="button" onClick={onClose} className={ghostBtn}>{say("বাতিল", "Cancel")}</button>
      <button type="button" onClick={send} disabled={!text.trim()} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${wa ? "bg-emerald-600 hover:bg-emerald-700" : "bg-teal-600 hover:bg-teal-700"}`}>
        <Send size={15} />{wa ? say("WhatsApp-এ পাঠান", "Send on WhatsApp") : say("SMS পাঠান", "Send SMS")}
      </button>
    </>}>
    <div className="space-y-4">
      <div role="radiogroup" aria-label={say("বার্তার ধরন", "Message type")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {leadTemplates.map((t) => <button key={t.key} type="button" role="radio" aria-checked={key === t.key} onClick={() => choose(t.key)}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${key === t.key ? (wa ? "bg-emerald-600 text-white" : "bg-teal-600 text-white") : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"}`}>{pick(t.title, bn)}</button>)}
      </div>

      <div className={`rounded-2xl p-3 sm:p-4 ${wa ? "bg-[#efeae2] dark:bg-slate-800" : "bg-slate-50 dark:bg-slate-800"}`}>
        <div className="flex justify-end">
          <label className="block w-full max-w-[34rem]">
            <span className="sr-only">{say("বার্তা", "Message")}</span>
            <textarea rows={6} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); }}
              className={`block w-full resize-y rounded-2xl rounded-tr-sm border-0 px-3.5 py-3 text-sm leading-6 text-slate-800 shadow-sm outline-none ring-1 ring-black/5 focus:ring-2 dark:text-slate-100 ${wa ? "bg-[#d9fdd3] focus:ring-emerald-500 dark:bg-emerald-950" : "bg-white focus:ring-teal-500 dark:bg-slate-900"}`} />
          </label>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">{wa ? <MessageCircle size={12} className="text-emerald-600" /> : <MessageSquareText size={12} />}{say("পাঠানোর আগে দরকার হলে বদলে নিন", "Edit before sending if needed")}</span>
          {edited
            ? <button type="button" onClick={() => choose(key)} className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-300"><RotateCcw size={11} />{say("আগের লেখায় ফিরুন", "Reset")}</button>
            : <span className="tabular-nums">{formatNumber(text.length, bn)} {say("অক্ষর", "chars")}</span>}
        </div>
      </div>
    </div>
  </LeadModal>;
}
