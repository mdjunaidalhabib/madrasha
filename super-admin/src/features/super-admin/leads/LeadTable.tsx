import { Link } from "react-router-dom";
import { Phone, Mail, Inbox, ChevronLeft, ChevronRight, Building2, UserX, CalendarClock, MessageCircle, ArrowRight, MapPin, Clock, Megaphone, UserCheck } from "lucide-react";
import { type Lead, type LeadStatus, districtLabel, formatNumber, isFollowUpOverdue, leadDate, leadSourceText, nextStage, pick, relativeTime, stageOptions, statusAccent, statusColors, statusLabels } from "./lead.types";
import { AgeChip, Avatar, LeadFlags, useNow } from "./LeadBadges";
import { PAGE_SIZE } from "./useLeads";
import { whatsappChatUrl } from "./leadTemplates";
import CopyPhoneButton from "./CopyPhoneButton";
import LeadNote, { type AddNote } from "./LeadNote";

export function TableSkeleton() {
  return <div role="status" aria-label="Loading" className="divide-y divide-slate-100 dark:divide-slate-800">
    {Array.from({ length: 6 }, (_, i) => <div key={i} className="flex animate-pulse items-center gap-6 px-4 py-4 sm:px-5">
      <div className="flex-1 space-y-2"><div className="h-3.5 w-48 rounded bg-slate-200 dark:bg-slate-700" /><div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" /></div>
      <div className="hidden h-3 w-24 rounded bg-slate-100 dark:bg-slate-800 md:block" />
      <div className="h-6 w-20 rounded-full bg-slate-100 dark:bg-slate-800" />
      <div className="hidden h-3 w-24 rounded bg-slate-100 dark:bg-slate-800 lg:block" />
    </div>)}
  </div>;
}

export function ErrorState({ bn, onRetry }: { bn: boolean; onRetry: () => void }) {
  return <div role="alert" className="flex flex-col items-center gap-3 p-10 text-center text-sm text-rose-600">
    <p>{bn ? "লিড লোড করা যায়নি। আবার চেষ্টা করুন।" : "Could not load leads. Please try again."}</p>
    <button type="button" onClick={onRetry} className="rounded-lg border border-rose-200 px-4 py-2 font-semibold hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950">{bn ? "আবার চেষ্টা" : "Retry"}</button>
  </div>;
}

export function EmptyState({ bn, filtered, onAdd }: { bn: boolean; filtered: boolean; onAdd: () => void }) {
  return <div className="flex flex-col items-center gap-3 p-12 text-center text-slate-500">
    <Inbox size={38} className="text-indigo-300" />
    <p className="font-semibold text-slate-700 dark:text-slate-200">{bn ? "কোনো লিড পাওয়া যায়নি" : "No leads found"}</p>
    <p className="max-w-sm text-sm">{filtered ? (bn ? "ফিল্টার পরিবর্তন করে আবার দেখুন।" : "Try changing the filters.") : (bn ? "ডেমো পেজটি শেয়ার করুন অথবা ফোনে পাওয়া লিড হাতে যোগ করুন।" : "Share the demo page or add a lead you received by phone.")}</p>
    <button type="button" onClick={onAdd} className="mt-1 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">{bn ? "নতুন লিড যোগ করুন" : "Add a lead"}</button>
  </div>;
}

/** Tel + WhatsApp (plain chat, no prefilled text) buttons; each click is logged (a NEW lead becomes CONTACTED server-side). */
export function ContactButtons({ lead, bn, onContact, size = "md" }: { lead: Lead; bn: boolean; onContact?: (lead: Lead, type: "CALL" | "WHATSAPP") => void; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "gap-1 px-2 py-0.5 text-[11px]" : "gap-1.5 px-2.5 py-1 text-xs";
  const icon = size === "sm" ? 11 : 13;
  return <span className="inline-flex flex-wrap items-center gap-1.5">
    <a href={`tel:${lead.phone}`} onClick={(e) => { e.stopPropagation(); onContact?.(lead, "CALL"); }} title={bn ? `${lead.phone} নম্বরে কল করুন` : `Call ${lead.phone}`} className={`inline-flex items-center rounded-full bg-indigo-50 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300 dark:hover:bg-indigo-900 ${cls}`}><Phone size={icon} />{bn ? "কল" : "Call"}</a>
    <a href={whatsappChatUrl(lead.phone)} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); onContact?.(lead, "WHATSAPP"); }} title={bn ? `${lead.phone} নম্বরে WhatsApp করুন` : `WhatsApp ${lead.phone}`} className={`inline-flex items-center rounded-full bg-emerald-50 font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900 ${cls}`}><MessageCircle size={icon} />WhatsApp</a>
  </span>;
}

/** Stage select + one-click "next stage" button, shared by table rows and mobile cards. */
function StageControl({ lead, bn, onStage, block = false }: { lead: Lead; bn: boolean; onStage: (lead: Lead, to: LeadStatus) => void; block?: boolean }) {
  const say = (b: string, e: string) => bn ? b : e;
  const next = nextStage[lead.status];
  return <div className={block ? "grid grid-cols-2 gap-2" : ""}>
    <label className={block ? (next ? "block min-w-0" : "col-span-2 block") : "block"}>
      <span className="sr-only">{say("ধাপ পরিবর্তন", "Change stage")}</span>
      <select value={lead.status} onChange={(e) => onStage(lead, e.target.value as LeadStatus)} className={`${block ? "w-full py-1.5 text-sm" : "w-40 py-1.5 text-xs"} cursor-pointer rounded-lg border-0 px-2.5 font-semibold outline-none ring-1 ring-inset ring-black/5 focus:ring-2 focus:ring-indigo-500 ${statusColors[lead.status]}`}>
        {stageOptions(lead.status).map((s) => <option key={s} value={s}>{pick(statusLabels[s], bn)}</option>)}
      </select>
    </label>
    {next && <button type="button" onClick={() => onStage(lead, next)} title={say("এক ক্লিকে পরের ধাপে নিন", "Move to the next stage")} className={`${block ? "min-w-0 justify-center py-1.5 text-sm" : "mt-2 py-1 text-[11px]"} inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800`}>
      {!block && <>{say("পরের ধাপ", "Next")}: </>}<span className="truncate">{pick(statusLabels[next], bn)}</span><ArrowRight size={block ? 15 : 12} className="shrink-0 rtl:rotate-180" />
    </button>}
  </div>;
}

/** Phone layout: one card per lead with big tap targets instead of a wide table. */
function LeadCards({ rows, bn, now, onOpen, onStage, onContact, onAddNote }: {
  rows: Lead[]; bn: boolean; now: number; onOpen: (lead: Lead) => void; onStage: (lead: Lead, to: LeadStatus) => void; onContact: (lead: Lead, type: "CALL" | "WHATSAPP") => void; onAddNote: AddNote;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const round = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full";
  const metaItem = "inline-flex min-w-0 max-w-full items-center gap-1";
  // Each lead is its own raised card on a tinted background, with a stage-coloured stripe.
  return <ul className="space-y-3 bg-slate-100/70 p-3 dark:bg-slate-950/60">
    {rows.map((lead) => {
      const overdue = isFollowUpOverdue(lead, now);
      return <li key={lead.id} className="relative space-y-2.5 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pl-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {/* Name gets the full width; call / WhatsApp sit level with the number, email right under it. */}
        <div>
          <button type="button" onClick={() => onOpen(lead)} className="flex w-full items-start justify-between gap-2 text-left">
            <span className="min-w-0">
              <span className="block break-words font-semibold text-slate-900 dark:text-white">{lead.institution}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{lead.name}{lead.district && <span className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-slate-600 dark:text-slate-300"><MapPin size={11} aria-hidden="true" />{districtLabel(lead.district, bn)}</span>}</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400 rtl:rotate-180" />
          </button>
          <div className="mt-1 flex items-center gap-2.5">
            <p className="flex min-w-0 flex-1 items-center text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{lead.phone}<CopyPhoneButton phone={lead.phone} bn={bn} size={15} /></p>
            <a href={`tel:${lead.phone}`} onClick={() => onContact(lead, "CALL")} aria-label={say(`${lead.phone} নম্বরে কল করুন`, `Call ${lead.phone}`)} className={`${round} bg-indigo-600 text-white active:bg-indigo-700`}><Phone size={15} aria-hidden="true" /></a>
            <a href={whatsappChatUrl(lead.phone)} target="_blank" rel="noopener noreferrer" onClick={() => onContact(lead, "WHATSAPP")} aria-label={say(`${lead.phone} নম্বরে WhatsApp করুন`, `WhatsApp ${lead.phone}`)} className={`${round} bg-emerald-600 text-white active:bg-emerald-700`}><MessageCircle size={15} aria-hidden="true" /></a>
          </div>
          {lead.email && <a href={`mailto:${lead.email}`} title={lead.email} className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-600 active:text-indigo-700 dark:text-slate-300"><Mail size={13} aria-hidden="true" className="shrink-0 text-slate-400" /><span className="truncate">{lead.email}</span></a>}
        </div>
        <LeadNote lead={lead} bn={bn} now={now} onAddNote={onAddNote} />
        <StageControl lead={lead} bn={bn} onStage={onStage} block />
        {/* Everything else flows in one wrapping line instead of a row each. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <LeadFlags lead={lead} bn={bn} now={now} inline />
          {lead.followUpAt && <span className={`${metaItem} text-xs ${overdue ? "font-semibold text-rose-600 dark:text-rose-400" : ""}`}><CalendarClock size={13} aria-hidden="true" className="shrink-0" />{overdue ? say("ফলোআপ পেরিয়েছে · ", "Overdue · ") : say("ফলোআপ · ", "Follow-up · ")}{leadDate(lead.followUpAt, bn)} ({relativeTime(lead.followUpAt, bn, now)})</span>}
          <span className={`${metaItem} tabular-nums`}><Clock size={12} aria-hidden="true" className="shrink-0" />{leadDate(lead.createdAt, bn)} · {relativeTime(lead.createdAt, bn, now)}</span>
          {lead.assignedTo ? <span className={metaItem}><UserCheck size={12} aria-hidden="true" className="shrink-0" /><span className="truncate">{lead.assignedTo.name}</span></span> : <span className={metaItem}><UserX size={12} aria-hidden="true" className="shrink-0" />{say("দায়িত্বহীন", "Unassigned")}</span>}
          <span className={metaItem}><Megaphone size={12} aria-hidden="true" className="shrink-0" /><span className="truncate">{leadSourceText(lead, bn)}{lead.utmCampaign ? ` · ${lead.utmCampaign}` : ""}</span></span>
        </div>
        {lead.status === "CONVERTED" && lead.convertedMadrasa && <Link to={`/madrasas/${lead.convertedMadrasa.id}`} className="flex items-center gap-1 truncate text-xs font-semibold text-emerald-700 dark:text-emerald-300"><Building2 size={13} className="shrink-0" /><span className="truncate">{lead.convertedMadrasa.name}</span></Link>}
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 !mt-0 w-1.5 ${statusAccent[lead.status]}`} />
      </li>;
    })}
  </ul>;
}

export default function LeadTable({ rows, total, page, loading, bn, onOpen, onPage, onStage, onContact, onAddNote }: {
  rows: Lead[]; total: number; page: number; loading: boolean; bn: boolean; onOpen: (lead: Lead) => void; onPage: (page: number) => void;
  onStage: (lead: Lead, to: LeadStatus) => void; onContact: (lead: Lead, type: "CALL" | "WHATSAPP") => void; onAddNote: AddNote;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const now = useNow();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const heads = [say("প্রতিষ্ঠান ও যোগাযোগ", "Institution & contact"), say("উৎস / ক্যাম্পেইন", "Source / campaign"), say("ধাপ", "Stage"), say("দায়িত্বে", "Owner"), say("পরবর্তী ফলোআপ", "Next follow-up")];
  return <>
    <div className="md:hidden"><LeadCards rows={rows} bn={bn} now={now} onOpen={onOpen} onStage={onStage} onContact={onContact} onAddNote={onAddNote} /></div>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>{heads.map((h) => <th scope="col" className="whitespace-nowrap px-5 py-3 font-medium" key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((lead) => {
          const overdue = isFollowUpOverdue(lead, now);
          return <tr key={lead.id} onClick={() => onOpen(lead)} className="cursor-pointer border-t border-slate-100 align-top transition hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:bg-slate-800/50">
            <td className="px-5 py-4">
              <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(lead); }} className="text-left font-semibold text-slate-900 hover:text-indigo-700 focus:outline-none focus-visible:underline dark:text-white dark:hover:text-indigo-300">{lead.institution}</button>
              <p className="mt-1 text-xs text-slate-500">{lead.name}{lead.district && <span className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-slate-600 dark:text-slate-300"><MapPin size={11} aria-hidden="true" />{districtLabel(lead.district, bn)}</span>}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">{lead.phone}<CopyPhoneButton phone={lead.phone} bn={bn} /></span>
                <ContactButtons lead={lead} bn={bn} onContact={onContact} />
                {lead.email && <a onClick={(e) => e.stopPropagation()} className="inline-flex max-w-[14rem] items-center gap-1 truncate text-xs font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400" href={`mailto:${lead.email}`} title={lead.email}><Mail size={12} className="shrink-0" /><span className="truncate">{lead.email}</span></a>}
                <AgeChip date={lead.createdAt} bn={bn} now={now} />
              </div>
              <div className="mt-1.5"><LeadFlags lead={lead} bn={bn} now={now} /></div>
              <div className="mt-2 max-w-md"><LeadNote lead={lead} bn={bn} now={now} onAddNote={onAddNote} /></div>
            </td>
            <td className="max-w-56 px-5 py-4">
              <p className="truncate font-medium text-slate-700 dark:text-slate-300">{leadSourceText(lead, bn)}</p>
              <p className="mt-1 truncate text-xs text-slate-500" title={lead.utmCampaign || ""}>{lead.utmCampaign || "—"}</p>
              <p className="mt-1 whitespace-nowrap text-[11px] text-slate-400">{leadDate(lead.createdAt, bn)}</p>
            </td>
            <td className="px-5 py-4" onClick={(e) => e.stopPropagation()}>
              <StageControl lead={lead} bn={bn} onStage={onStage} />
              {lead.status === "CONVERTED" && lead.convertedMadrasa && <Link onClick={(e) => e.stopPropagation()} to={`/madrasas/${lead.convertedMadrasa.id}`} className="mt-2 flex max-w-44 items-center gap-1 truncate text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"><Building2 size={12} className="shrink-0" /><span className="truncate">{lead.convertedMadrasa.name}</span></Link>}
            </td>
            <td className="whitespace-nowrap px-5 py-4 text-xs">
              {lead.assignedTo ? <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300"><Avatar name={lead.assignedTo.name} />{lead.assignedTo.name}</span> : <span className="inline-flex items-center gap-1 text-slate-400"><UserX size={13} />{say("দায়িত্বহীন", "Unassigned")}</span>}
            </td>
            <td className="whitespace-nowrap px-5 py-4 text-xs">
              {lead.followUpAt ? <div className={overdue ? "font-semibold text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-300"}>
                <span className="inline-flex items-center gap-1"><CalendarClock size={13} />{leadDate(lead.followUpAt, bn)}</span>
                <p className="mt-1 text-[11px] font-normal opacity-80">{overdue ? say("সময় পেরিয়েছে · ", "Overdue · ") : ""}{relativeTime(lead.followUpAt, bn, now)}</p>
              </div> : <span className="text-slate-400">—</span>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-4 text-xs text-slate-500 sm:px-5 dark:border-slate-700">
      <span>{formatNumber(total, bn)} {say("টি লিড", "leads")} · {say("পৃষ্ঠা", "Page")} {formatNumber(page, bn)} / {formatNumber(pages, bn)}</span>
      <div className="flex gap-2">
        <button type="button" aria-label={say("আগের পৃষ্ঠা", "Previous page")} disabled={page <= 1 || loading} onClick={() => onPage(page - 1)} className="rounded-lg border p-2.5 disabled:opacity-30 dark:border-slate-700"><ChevronLeft size={16} className="rtl:rotate-180" /></button>
        <button type="button" aria-label={say("পরের পৃষ্ঠা", "Next page")} disabled={page >= pages || loading} onClick={() => onPage(page + 1)} className="rounded-lg border p-2.5 disabled:opacity-30 dark:border-slate-700"><ChevronRight size={16} className="rtl:rotate-180" /></button>
      </div>
    </div>
  </>;
}
