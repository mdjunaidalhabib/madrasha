import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { X, Phone, Mail, MessageCircle, MessageSquareText, Building2, ChevronDown, UserCheck, CalendarClock, Save, Ban, ExternalLink, AlertTriangle, MapPin } from "lucide-react";
import {
  type Lead, type LeadStatus, type LoggableActivityType, type PersonRef, errorMessage, followUpPresets, formatNumber, fromDhakaInput,
  districtLabel, institutionTypeLabel, isFollowUpOverdue, leadDate, leadSourceText, lostReasonLabels, stageOptions, pick, relativeTime, statusLabels, toDhakaInput,
} from "./lead.types";
import { EnquiryChip, HotBadge, StageBadge, UncontactedChip, useNow } from "./LeadBadges";
import LeadTimeline, { TimelineSkeleton } from "./LeadTimeline";
import LeadMessage, { parseLeadMessage } from "./LeadMessage";
import MessageComposerDialog, { type MessageChannel } from "./MessageComposerDialog";
import { whatsappChatUrl } from "./leadTemplates";
import CopyPhoneButton from "./CopyPhoneButton";
import { field, primaryBtn } from "./LeadModal";
import { useDialog } from "./useDialog";
import { type LeadPatch, logActivity, patchLead, useLeadDetail } from "./useLeads";
import { useStageFlow } from "./useStageFlow";

const composerTypes: { type: LoggableActivityType; label: [string, string] }[] = [
  { type: "NOTE", label: ["নোট", "Note"] }, { type: "CALL", label: ["কল", "Call"] },
  { type: "MEETING", label: ["মিটিং", "Meeting"] },
];
const sectionTitle = "text-xs font-bold uppercase tracking-widest text-slate-500";

export default function LeadDrawer({ leadId, initial, bn, assignees, myId, onClose, onChanged }: {
  leadId: number; initial: Lead | null; bn: boolean; assignees: PersonRef[]; myId: number | null; onClose: () => void; onChanged: () => void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const navigate = useNavigate();
  const now = useNow();
  const ref = useRef<HTMLElement>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useLeadDetail(leadId, reloadKey);
  const lead: Lead | null = detail.data ?? initial;
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [composer, setComposer] = useState<MessageChannel | null>(null);
  const [logType, setLogType] = useState<LoggableActivityType>("NOTE");
  const [logBody, setLogBody] = useState("");
  const [followUp, setFollowUp] = useState(toDhakaInput(initial?.followUpAt ?? null));
  useDialog(ref, onClose, !!saving);

  useEffect(() => { if (detail.data) setFollowUp(toDhakaInput(detail.data.followUpAt)); }, [detail.data?.followUpAt]); // keep input in sync with server

  const changed = () => { setReloadKey((v) => v + 1); onChanged(); };
  const stage = useStageFlow(bn, { onSaved: () => changed(), onRollback: () => setError(say("ধাপ পরিবর্তন হয়নি। আবার চেষ্টা করুন।", "Could not change the stage.")) });

  async function run(key: string, task: () => Promise<unknown>, failMsg: string) {
    setSaving(key); setError("");
    try { await task(); changed(); return true; }
    catch (err) { setError(errorMessage(err, failMsg)); return false; }
    finally { setSaving(null); }
  }
  const patch = (key: string, body: LeadPatch) => run(key, () => patchLead(leadId, body), say("আপডেট হয়নি। আবার চেষ্টা করুন।", "Could not update. Please try again."));
  const log = (type: LoggableActivityType, body?: string) => run(`log-${type}`, () => logActivity(leadId, type, body), say("কার্যক্রম সেভ হয়নি।", "Could not log the activity."));

  async function saveLog() {
    const body = logBody.trim();
    if (logType === "NOTE" && !body) return;
    if (await log(logType, body || undefined)) setLogBody("");
  }

  const followUpDirty = lead ? followUp !== toDhakaInput(lead.followUpAt) : false;
  const converted = lead?.status === "CONVERTED";

  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm" onClick={() => { if (!saving) onClose(); }}>
    <section ref={ref} id="lead-dialog" role="dialog" aria-modal="true" aria-labelledby="lead-title" onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl dark:bg-slate-900">
      {/* Header */}
      <header className="border-b border-slate-100 p-4 sm:p-6 dark:border-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-500">LEAD #{formatNumber(leadId, bn)}</p>
            <h2 id="lead-title" className="mt-1.5 break-words text-lg font-bold sm:text-xl text-slate-900 dark:text-white">{lead?.institution ?? say("লোড হচ্ছে…", "Loading…")}</h2>
            {lead && <p className="mt-1 text-sm text-slate-500">{lead.name} · {say("ধরন", "Type")}: {institutionTypeLabel(lead.institutionType, bn)}{lead.studentCount ? ` · ${say("শিক্ষার্থী", "Students")} ${lead.studentCount}` : ""}{lead.district ? <> · <span className="inline-flex items-center gap-0.5 font-medium text-slate-600 dark:text-slate-300"><MapPin size={13} aria-hidden="true" />{districtLabel(lead.district, bn)}</span></> : null}</p>}
            {lead && <div className="mt-2.5 flex flex-wrap items-center gap-1.5"><StageBadge status={lead.status} bn={bn} />{lead.hot && <HotBadge bn={bn} />}<EnquiryChip count={lead.enquiryCount} bn={bn} /><UncontactedChip lead={lead} bn={bn} now={now} /></div>}
          </div>
          <button type="button" disabled={!!saving} aria-label={say("বন্ধ করুন", "Close")} onClick={onClose} className="shrink-0 rounded-full bg-slate-100 p-2 text-slate-500 disabled:opacity-50 dark:bg-slate-800"><X size={20} /></button>
        </div>
        {lead && <div className="mt-5 grid grid-cols-3 gap-2">
          <a href={`tel:${lead.phone}`} onClick={() => { void log("CALL"); }} title={lead.phone} className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 p-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><Phone size={16} />{say("কল", "Call")}</a>
          <a href={whatsappChatUrl(lead.phone)} target="_blank" rel="noopener noreferrer" onClick={() => { void log("WHATSAPP"); }} title={lead.phone} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300"><MessageCircle size={16} />WhatsApp</a>
          <button type="button" onClick={() => setComposer("SMS")} className="flex items-center justify-center gap-2 rounded-xl bg-teal-50 p-2.5 text-sm font-semibold text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300"><MessageSquareText size={16} />SMS</button>
        </div>}
        {lead && <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500"><span className="inline-flex items-center tabular-nums">{lead.phone}<CopyPhoneButton phone={lead.phone} bn={bn} /></span>{lead.email ? <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-300"><Mail size={12} />{lead.email}</a> : <span className="inline-flex items-center gap-1"><Mail size={12} />{say("ইমেইল", "Email")}: —</span>}{!(lead.message && parseLeadMessage(lead.message).hasPlan) && <span>{say("প্ল্যান", "Plan")}: —</span>}</p>}
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:space-y-7 sm:p-6">
        {detail.error && !lead && <div role="alert" className="text-center text-sm text-rose-600">{say("লিড লোড করা যায়নি।", "Could not load the lead.")} <button className="underline" onClick={detail.reload}>{say("আবার চেষ্টা", "Retry")}</button></div>}
        {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{error}</p>}

        {lead && <>
          {/* Conversion */}
          {converted && lead.convertedMadrasa ? <Link to={`/madrasas/${lead.convertedMadrasa.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 hover:border-emerald-400 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            <span className="flex items-center gap-3"><Building2 size={20} /><span><span className="block text-xs font-semibold opacity-80">{say("যুক্ত প্রতিষ্ঠান", "Linked institution")}</span><span className="block font-bold">{lead.convertedMadrasa.name}</span></span></span><ExternalLink size={16} />
          </Link> : <button type="button" onClick={() => navigate(`/madrasas/new?fromLead=${lead.id}`)} className={`${primaryBtn} w-full py-3 text-base`}><Building2 size={18} />{say("প্রতিষ্ঠান তৈরি করুন", "Create institution")}</button>}

          {lead.status === "LOST" && lead.lostReason && <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-800">
            <p className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200"><Ban size={15} />{say("কারণ", "Reason")}: {pick(lostReasonLabels[lead.lostReason], bn)}</p>
            {lead.lostNote && <p className="mt-1.5 text-slate-500">{lead.lostNote}</p>}
          </div>}

          {/* Pipeline controls */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">{say("ধাপ", "Stage")}
              <select value={lead.status} disabled={!!saving} onChange={(e) => stage.request(lead, e.target.value as LeadStatus)} className={`${field} mt-2`}>
                {stageOptions(lead.status).map((s) => <option key={s} value={s}>{pick(statusLabels[s], bn)}</option>)}
              </select>
            </label>
            <div>
              <div className="flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300">
                <label htmlFor="lead-assignee">{say("দায়িত্বে", "Owner")}</label>
                {myId && lead.assignedTo?.id !== myId && <button type="button" disabled={!!saving} onClick={() => patch("assign", { assignedToId: myId })} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-300"><UserCheck size={13} />{say("আমাকে দিন", "Assign to me")}</button>}
              </div>
              <select id="lead-assignee" value={lead.assignedTo?.id ?? ""} disabled={!!saving} onChange={(e) => patch("assign", { assignedToId: e.target.value ? Number(e.target.value) : null })} className={`${field} mt-2`}>
                <option value="">{say("দায়িত্বহীন", "Unassigned")}</option>
                {lead.assignedTo && !assignees.some((a) => a.id === lead.assignedTo!.id) && <option value={lead.assignedTo.id}>{lead.assignedTo.name}</option>}
                {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === myId ? say(" (আমি)", " (me)") : ""}</option>)}
              </select>
            </div>
          </div>

          {/* Follow-up */}
          <div>
            <label htmlFor="lead-followup" className="flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5"><CalendarClock size={15} />{say("পরবর্তী ফলোআপ (বাংলাদেশ সময়)", "Next follow-up (Bangladesh time)")}</span>
              {lead.followUpAt && <span className={`text-xs ${isFollowUpOverdue(lead, now) ? "font-semibold text-rose-600" : "text-slate-500"}`}>{relativeTime(lead.followUpAt, bn, now)}</span>}
            </label>
            <div className="mt-2 flex gap-2">
              <input id="lead-followup" type="datetime-local" value={followUp} disabled={!!saving} onChange={(e) => setFollowUp(e.target.value)} className={field} />
              <button type="button" disabled={!followUpDirty || !!saving} onClick={() => patch("followup", { followUpAt: fromDhakaInput(followUp) })} className={`${primaryBtn} shrink-0 px-3`} aria-label={say("ফলোআপ সেভ করুন", "Save follow-up")}><Save size={16} /></button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {followUpPresets.map((p) => <button key={p.key} type="button" disabled={!!saving} onClick={() => { const at = p.at(); setFollowUp(toDhakaInput(at)); void patch("followup", { followUpAt: at }); }} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300">{pick(p.label, bn)}</button>)}
              {lead.followUpAt && <button type="button" disabled={!!saving} onClick={() => { setFollowUp(""); void patch("followup", { followUpAt: null }); }} className="rounded-full px-3 py-1 text-xs font-medium text-slate-400 hover:text-rose-600 disabled:opacity-50">{say("মুছুন", "Clear")}</button>}
            </div>
          </div>

          {/* Visitor message */}
          {lead.message && <LeadMessage message={lead.message} bn={bn} />}

          {/* Quick log */}
          <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
            <div role="radiogroup" aria-label={say("কার্যক্রমের ধরন", "Activity type")} className="flex flex-wrap gap-1.5">
              {composerTypes.map((c) => <button key={c.type} type="button" role="radio" aria-checked={logType === c.type} onClick={() => setLogType(c.type)} className={`rounded-full px-3 py-1 text-xs font-semibold transition ${logType === c.type ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"}`}>{pick(c.label, bn)}</button>)}
            </div>
            <textarea rows={3} maxLength={5000} value={logBody} disabled={!!saving} onChange={(e) => setLogBody(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void saveLog(); } }} aria-label={say("কার্যক্রমের বিবরণ", "Activity details")} placeholder={logType === "NOTE" ? say("আলোচনার বিষয় ও পরবর্তী পদক্ষেপ লিখুন…", "What was discussed, what's next…") : say("সংক্ষেপে লিখুন (ঐচ্ছিক)…", "Short summary (optional)…")} className={`${field} mt-3`} />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Ctrl + Enter</span>
              <button type="button" disabled={!!saving || (logType === "NOTE" && !logBody.trim())} onClick={() => void saveLog()} className={`${primaryBtn} py-2`}><Save size={15} />{saving === `log-${logType}` ? say("সেভ হচ্ছে…", "Saving…") : say("লগ করুন", "Log activity")}</button>
            </div>
          </div>

          {/* Timeline */}
          <div>
            <h3 className={sectionTitle}>{say("কার্যক্রম", "Activity")}</h3>
            <div className="mt-4">
              {detail.data ? <LeadTimeline activities={detail.data.activities ?? []} legacyNotes={detail.data.notes} bn={bn} now={now} /> : detail.error ? <p className="text-sm text-rose-600">{say("কার্যক্রম লোড হয়নি।", "Could not load activity.")} <button className="underline" onClick={detail.reload}>{say("আবার চেষ্টা", "Retry")}</button></p> : <TimelineSkeleton />}
            </div>
          </div>

          {/* Attribution */}
          <details className="group border-t border-slate-200 pt-5 dark:border-slate-700">
            <summary className={`${sectionTitle} flex cursor-pointer list-none items-center justify-between`}>{say("ক্যাম্পেইন তথ্য", "Campaign attribution")}<ChevronDown size={16} className="transition group-open:rotate-180" /></summary>
            <dl className="mt-4 space-y-3 text-xs">{([
              [say("উৎস", "Source"), leadSourceText(lead, bn)], ["Medium", lead.utmMedium], ["Campaign", lead.utmCampaign], ["Content", lead.utmContent], ["Term", lead.utmTerm],
              ["Facebook click ID", lead.fbclid], [say("পেজ", "Page"), lead.landingPath], [say("তৈরি হয়েছে", "Received"), leadDate(lead.createdAt, bn)],
              [say("সর্বশেষ অনুরোধ", "Last enquiry"), lead.lastEnquiryAt ? leadDate(lead.lastEnquiryAt, bn) : null],
              [say("প্রথম যোগাযোগ", "First contacted"), lead.firstContactedAt ? leadDate(lead.firstContactedAt, bn) : null],
            ] as [string, string | null][]).map(([label, value]) => <div key={label} className="grid grid-cols-[110px_1fr] gap-3 sm:grid-cols-[130px_1fr]"><dt className="text-slate-500">{label}</dt><dd className="break-all text-slate-800 dark:text-slate-300">{value || "—"}</dd></div>)}</dl>
          </details>
        </>}
      </div>
    </section>
    {stage.dialog}
    {composer && lead && <MessageComposerDialog lead={lead} channel={composer} bn={bn} onClose={() => setComposer(null)} onSent={(ch, name) => { setComposer(null); void log(ch, name); }} />}
  </div>;
}
