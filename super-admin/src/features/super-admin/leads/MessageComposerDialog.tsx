import { useMemo, useState } from "react";
import { MessageCircle, MessageSquareText, Send } from "lucide-react";
import LeadModal, { field, ghostBtn, labelCls } from "./LeadModal";
import { type Lead, formatNumber, pick } from "./lead.types";
import { fillTemplate, leadTemplates, smsUrl, whatsappUrl } from "./leadTemplates";

export type MessageChannel = "WHATSAPP" | "SMS";

/** Pick a template, preview/edit the filled text, then open WhatsApp / the SMS app. */
export default function MessageComposerDialog({ lead, channel, bn, onClose, onSent }: {
  lead: Lead; channel: MessageChannel; bn: boolean; onClose: () => void; onSent: (channel: MessageChannel, templateName: string) => void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const [key, setKey] = useState(leadTemplates[0].key);
  const template = leadTemplates.find((t) => t.key === key) ?? leadTemplates[0];
  const filled = useMemo(() => fillTemplate(template.body, lead), [template, lead]);
  const [text, setText] = useState(filled);
  const [edited, setEdited] = useState(false);
  const wa = channel === "WHATSAPP";

  function choose(next: string) {
    const t = leadTemplates.find((x) => x.key === next) ?? leadTemplates[0];
    setKey(t.key); setText(fillTemplate(t.body, lead)); setEdited(false);
  }
  function send() {
    const body = text.trim();
    if (!body) return;
    // Open synchronously inside the click so pop-up blockers allow it.
    if (wa) window.open(whatsappUrl(lead.phone, body), "_blank", "noopener,noreferrer");
    else window.location.href = smsUrl(lead.phone, body);
    onSent(channel, `${pick(template.title, true)}${edited ? " (সম্পাদিত)" : ""}`);
  }

  return <LeadModal size="lg" title={wa ? say("WhatsApp বার্তা পাঠান", "Send WhatsApp message") : say("SMS পাঠান", "Send SMS")} subtitle={`${lead.name} · ${lead.phone}`} onClose={onClose} closeLabel={say("বন্ধ করুন", "Close")}
    footer={<>
      <button type="button" onClick={onClose} className={ghostBtn}>{say("বাতিল", "Cancel")}</button>
      <button type="button" onClick={send} disabled={!text.trim()} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${wa ? "bg-emerald-600 hover:bg-emerald-700" : "bg-teal-600 hover:bg-teal-700"}`}>
        {wa ? <MessageCircle size={16} /> : <MessageSquareText size={16} />}<Send size={14} />{wa ? say("WhatsApp-এ খুলুন", "Open in WhatsApp") : say("SMS অ্যাপে খুলুন", "Open SMS app")}
      </button>
    </>}>
    <div className="space-y-5">
      <fieldset>
        <legend className={labelCls}>{say("টেমপ্লেট", "Template")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {leadTemplates.map((t) => <button key={t.key} type="button" aria-pressed={key === t.key} onClick={() => choose(t.key)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${key === t.key ? "border-indigo-500 bg-indigo-600 text-white" : "border-slate-200 text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:text-slate-300"}`}>{pick(t.title, bn)}</button>)}
        </div>
      </fieldset>
      <label className={labelCls}>{say("বার্তা (পাঠানোর আগে দেখে নিন)", "Message (review before sending)")}
        <textarea rows={8} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); }} className={`${field} mt-2 leading-6`} />
      </label>
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{formatNumber(text.length, bn)} {say("অক্ষর", "characters")}</span>
        {edited && <button type="button" onClick={() => choose(key)} className="font-semibold text-indigo-600 hover:underline dark:text-indigo-300">{say("টেমপ্লেটে ফিরে যান", "Reset to template")}</button>}
      </div>
      <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500 dark:bg-slate-800 dark:text-slate-400">{say("পাঠানোর পর কার্যক্রমের তালিকায় স্বয়ংক্রিয়ভাবে লগ হবে।", "It will be logged in the activity timeline automatically.")}</p>
    </div>
  </LeadModal>;
}
