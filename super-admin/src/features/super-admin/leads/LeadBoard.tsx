import { useState, type DragEvent } from "react";
import { CalendarClock, GripVertical } from "lucide-react";
import { type Lead, type LeadBoardData, type LeadStatus, activeLeadStatuses, formatNumber, isFollowUpOverdue, leadStatuses, pick, relativeTime, stageOptions, statusAccent, statusLabels } from "./lead.types";
import { ContactButtons } from "./LeadTable";
import CopyPhoneButton from "./CopyPhoneButton";
import LeadNote, { type AddNote } from "./LeadNote";
import { AgeChip, Avatar, LeadFlags, useNow } from "./LeadBadges";

const DRAG_TYPE = "application/x-lead-id";

export function BoardSkeleton() {
  return <div role="status" aria-label="Loading" className="flex gap-4 overflow-x-auto p-5">
    {activeLeadStatuses.map((s) => <div key={s} className="w-72 shrink-0 animate-pulse space-y-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/50">
      <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-700" />
      {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-white dark:bg-slate-800" />)}
    </div>)}
  </div>;
}

function LeadCard({ lead, bn, now, onOpen, onMove, onContact, onAddNote, dragging, setDragging }: {
  lead: Lead; bn: boolean; now: number; onOpen: () => void; onMove: (to: LeadStatus) => void; onContact?: (lead: Lead, type: "CALL" | "WHATSAPP") => void; onAddNote: AddNote; dragging: boolean; setDragging: (id: number | null) => void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const overdue = isFollowUpOverdue(lead, now);
  return <li draggable
    onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, String(lead.id)); e.dataTransfer.setData("text/plain", String(lead.id)); e.dataTransfer.effectAllowed = "move"; setDragging(lead.id); }}
    onDragEnd={() => setDragging(null)}
    className={`group rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-indigo-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-900 ${dragging ? "opacity-40" : ""}`}>
    <div className="flex items-start gap-1.5">
      <GripVertical size={14} aria-hidden="true" className="mt-0.5 shrink-0 cursor-grab text-slate-300 group-hover:text-slate-400" />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 rounded">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{lead.institution}</p>
        <p className="mt-0.5 truncate text-xs text-slate-500">{lead.name}</p>
      </button>
      {lead.assignedTo && <span title={lead.assignedTo.name}><Avatar name={lead.assignedTo.name} /></span>}
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">{lead.phone}<CopyPhoneButton phone={lead.phone} bn={bn} size={12} /></span>
      <ContactButtons lead={lead} bn={bn} onContact={onContact} size="sm" />
      <AgeChip date={lead.createdAt} bn={bn} now={now} />
    </div>
    <div className="mt-2"><LeadFlags lead={lead} bn={bn} now={now} /></div>
    <div className="mt-2"><LeadNote lead={lead} bn={bn} now={now} onAddNote={onAddNote} /></div>
    {lead.followUpAt && lead.status !== "CONVERTED" && lead.status !== "LOST" && <p className={`mt-2 inline-flex items-center gap-1 text-[11px] ${overdue ? "font-semibold text-rose-600 dark:text-rose-400" : "text-slate-500"}`}><CalendarClock size={12} />{relativeTime(lead.followUpAt, bn, now)}</p>}
    {/* Keyboard / touch fallback for drag and drop. */}
    <label className="mt-2 block">
      <span className="sr-only">{say("ধাপ পরিবর্তন", "Change stage")}</span>
      <select value={lead.status} onChange={(e) => onMove(e.target.value as LeadStatus)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
        {stageOptions(lead.status).map((s) => <option key={s} value={s}>{say("ধাপ: ", "Stage: ")}{pick(statusLabels[s], bn)}</option>)}
      </select>
    </label>
  </li>;
}

export default function LeadBoard({ board, bn, onOpen, onMove, onContact, onAddNote }: {
  board: LeadBoardData; bn: boolean; onOpen: (lead: Lead) => void; onMove: (lead: Lead, to: LeadStatus) => void; onContact?: (lead: Lead, type: "CALL" | "WHATSAPP") => void; onAddNote: AddNote;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const now = useNow();
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<LeadStatus | null>(null);

  const findLead = (id: number) => {
    for (const s of leadStatuses) { const hit = board.data[s].find((l) => l.id === id); if (hit) return hit; }
    return null;
  };
  const drop = (e: DragEvent, to: LeadStatus) => {
    e.preventDefault(); setOver(null); setDragging(null);
    const id = Number(e.dataTransfer.getData(DRAG_TYPE) || e.dataTransfer.getData("text/plain"));
    const lead = id ? findLead(id) : null;
    if (lead && lead.status !== to) onMove(lead, to);
  };

  // Retired stages (DEMO_SCHEDULED) only get a column while old leads still sit there.
  const columns = leadStatuses.filter((s) => (activeLeadStatuses as readonly LeadStatus[]).includes(s) || (board.counts[s] ?? board.data[s].length) > 0);
  return <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto p-4 pb-6 sm:gap-4 sm:p-5">
    {columns.map((status) => {
      const cards = board.data[status];
      const count = board.counts[status] ?? cards.length;
      return <section key={status} aria-label={pick(statusLabels[status], bn)}
        onDragOver={(e) => { if (dragging !== null) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== status) setOver(status); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
        onDrop={(e) => drop(e, status)}
        className={`flex w-[85vw] max-w-72 shrink-0 snap-start flex-col sm:w-72 rounded-2xl border bg-slate-50 transition dark:bg-slate-800/40 ${over === status ? "border-indigo-400 ring-2 ring-indigo-400/30" : "border-slate-200 dark:border-slate-700"}`}>
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-3 dark:border-slate-700">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${statusAccent[status]}`} />{pick(statusLabels[status], bn)}</h3>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">{formatNumber(count, bn)}</span>
        </header>
        <ul className="flex min-h-[8rem] flex-1 flex-col gap-2.5 overflow-y-auto p-3 lg:max-h-[65vh]">
          {cards.map((lead) => <LeadCard key={lead.id} lead={lead} bn={bn} now={now} dragging={dragging === lead.id} setDragging={setDragging} onOpen={() => onOpen(lead)} onMove={(to) => onMove(lead, to)} onContact={onContact} onAddNote={onAddNote} />)}
          {!cards.length && <li className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400 dark:border-slate-700">{say("এখানে টেনে আনুন", "Drop leads here")}</li>}
        </ul>
        {count > cards.length && <p className="border-t border-slate-200 px-3 py-2 text-center text-[11px] text-slate-500 dark:border-slate-700">{say(`আরও ${formatNumber(count - cards.length, bn)}টি — টেবিল ভিউতে দেখুন`, `${formatNumber(count - cards.length, bn)} more — see table view`)}</p>}
      </section>;
    })}
  </div>;
}
