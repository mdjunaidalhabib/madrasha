import { useId, useState } from "react";
import { Plus, StickyNote } from "lucide-react";
import { type Lead, activityLabels, leadDate, pick, relativeTime } from "./lead.types";
import { field } from "./LeadModal";

export type AddNote = (lead: Lead, body: string) => Promise<unknown>;

/** Latest note on the lead card / row, with an inline "add note" box, so neither needs the drawer. */
export default function LeadNote({ lead, bn, now, onAddNote }: { lead: Lead; bn: boolean; now: number; onAddNote: AddNote }) {
  const say = (b: string, e: string) => bn ? b : e;
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const note = lead.lastNote ?? null;
  // Older leads only have the pre-timeline free text.
  const text = note?.body || lead.notes;

  async function save() {
    const value = body.trim();
    if (!value || saving) return;
    setSaving(true); setFailed(false);
    try { await onAddNote(lead, value); setBody(""); setOpen(false); setExpanded(false); }
    catch { setFailed(true); /* the draft stays for another try */ }
    finally { setSaving(false); }
  }

  const addBtn = <button type="button" onClick={() => setOpen(true)} aria-label={say("নোট যোগ করুন", "Add note")} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50 dark:bg-slate-900 dark:text-indigo-300 dark:ring-indigo-900 dark:hover:bg-slate-800"><Plus size={13} aria-hidden="true" />{text ? say("নোট", "Note") : say("নোট যোগ", "Add note")}</button>;

  return <div onClick={(e) => e.stopPropagation()} className={`cursor-auto rounded-xl px-2.5 py-2 text-left ${text ? "bg-amber-50 ring-1 ring-inset ring-amber-200/70 dark:bg-amber-950/30 dark:ring-amber-900/60" : "bg-slate-50 dark:bg-slate-800/50"}`}>
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        {text && <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} title={expanded ? undefined : say("পুরো নোট দেখুন", "Show the full note")} className="block w-full text-left">
          <span className={`whitespace-pre-wrap break-words text-sm leading-6 text-slate-800 dark:text-slate-100 ${expanded ? "block" : "line-clamp-2"}`}>{text}</span>
        </button>}
        <span className="flex min-w-0 items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400" title={note ? leadDate(note.createdAt, bn) : undefined}>
          <StickyNote size={12} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{note ? [note.type === "NOTE" ? null : pick(activityLabels[note.type], bn), relativeTime(note.createdAt, bn, now), note.actor?.name].filter(Boolean).join(" · ") : text ? say("পুরনো নোট", "Earlier note") : say("কোনো নোট নেই", "No notes yet")}</span>
        </span>
      </div>
      {!open && addBtn}
    </div>
    {open && <div className="mt-2">
      <label htmlFor={inputId} className="sr-only">{say("নতুন নোট", "New note")}</label>
      {/* text-base on phones stops iOS from zooming in; the drag guard keeps text selectable inside draggable board cards. */}
      <textarea id={inputId} autoFocus rows={3} maxLength={5000} value={body} disabled={saving} draggable onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } else if (e.key === "Escape" && !saving) setOpen(false); }}
        placeholder={say("কী কথা হলো, পরে কী করবেন…", "What was discussed, what's next…")} className={`${field} !text-base sm:!text-sm`} />
      {failed && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{say("নোট সেভ হয়নি। আবার চেষ্টা করুন।", "Could not save the note. Please try again.")}</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" disabled={saving} onClick={() => { setOpen(false); setFailed(false); }} className="rounded-lg border border-slate-200 bg-white py-2 text-sm font-semibold text-slate-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">{say("বাতিল", "Cancel")}</button>
        <button type="button" disabled={saving || !body.trim()} onClick={() => void save()} className="rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? say("সেভ হচ্ছে…", "Saving…") : say("সেভ করুন", "Save")}</button>
      </div>
    </div>}
  </div>;
}
