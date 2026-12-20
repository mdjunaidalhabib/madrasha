import { type LucideIcon, Sparkles, StickyNote, PhoneCall, MessageCircle, MessageSquareText, Users, MonitorPlay, ArrowRightLeft, UserCheck, CalendarClock, Repeat2, BadgeCheck, History } from "lucide-react";
import {
  type Activity, type ActivityType, type LeadStatus, activityColors, activityLabels, leadDate,
  leadStatuses, lostReasonLabels, pick, relativeTime, statusLabels,
} from "./lead.types";

const icons: Record<ActivityType, LucideIcon> = {
  CREATED: Sparkles, NOTE: StickyNote, CALL: PhoneCall, WHATSAPP: MessageCircle, SMS: MessageSquareText, MEETING: Users,
  DEMO: MonitorPlay, STATUS_CHANGE: ArrowRightLeft, ASSIGNED: UserCheck, FOLLOW_UP_SET: CalendarClock, RE_ENQUIRY: Repeat2, CONVERTED: BadgeCheck,
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const stage = (v: unknown, bn: boolean) => (leadStatuses as readonly string[]).includes(String(v)) ? pick(statusLabels[v as LeadStatus], bn) : String(v ?? "—");

/** Turns system activities (meta-only) into a readable sentence. */
function describe(a: Activity, bn: boolean): string | null {
  const m = a.meta ?? {};
  switch (a.type) {
    case "STATUS_CHANGE": {
      const reason = str(m.lostReason) && (lostReasonLabels as Record<string, [string, string]>)[String(m.lostReason)];
      const base = bn ? `ধাপ "${stage(m.from, bn)}" থেকে "${stage(m.to, bn)}" করা হয়েছে` : `Stage moved from "${stage(m.from, bn)}" to "${stage(m.to, bn)}"`;
      const why = reason ? (bn ? ` — কারণ: ${reason[0]}` : ` — reason: ${reason[1]}`) : "";
      const auto = m.auto ? (bn ? " (স্বয়ংক্রিয়)" : " (automatic)") : "";
      return base + why + auto;
    }
    case "ASSIGNED": {
      const to = str(m.toName);
      if (!m.to) return bn ? "দায়িত্ব সরিয়ে নেওয়া হয়েছে" : "Owner removed";
      return bn ? `দায়িত্ব দেওয়া হয়েছে ${to ?? "একজন সদস্যকে"}` : `Assigned to ${to ?? "a team member"}`;
    }
    case "FOLLOW_UP_SET": {
      const to = str(m.to);
      if (!to) return bn ? "ফলোআপ সময় মুছে ফেলা হয়েছে" : "Follow-up cleared";
      return bn ? `পরবর্তী ফলোআপ: ${leadDate(to, bn)}` : `Next follow-up: ${leadDate(to, bn)}`;
    }
    case "CONVERTED": {
      const name = str(m.madrasaName);
      return name ? (bn ? `গ্রাহক হয়েছেন — প্রতিষ্ঠান "${name}" যুক্ত হয়েছে` : `Converted — linked to "${name}"`) : (bn ? "গ্রাহক হিসেবে চিহ্নিত" : "Marked as converted");
    }
    case "CREATED": return bn ? "লিড তৈরি হয়েছে" : "Lead created";
    case "RE_ENQUIRY": return bn ? "আবার ডেমো অনুরোধ পাঠিয়েছেন" : "Sent another demo request";
    default: return null;
  }
}

export function TimelineSkeleton() {
  return <ul role="status" aria-label="Loading" className="space-y-4">{[0, 1, 2].map((i) => <li key={i} className="flex animate-pulse gap-3"><div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-700" /><div className="flex-1 space-y-2"><div className="h-3 w-40 rounded bg-slate-200 dark:bg-slate-700" /><div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800" /></div></li>)}</ul>;
}

export default function LeadTimeline({ activities, legacyNotes, bn, now }: { activities: Activity[]; legacyNotes: string | null; bn: boolean; now: number }) {
  const say = (b: string, e: string) => bn ? b : e;
  const sorted = [...activities].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  if (!sorted.length && !legacyNotes) return <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500 dark:border-slate-700">{say("এখনও কোনো কার্যক্রম নেই। প্রথম কল বা নোট লিখে শুরু করুন।", "No activity yet. Log your first call or note.")}</p>;
  return <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-4 before:top-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
    {sorted.map((a) => {
      const Icon = icons[a.type] ?? StickyNote;
      const sentence = describe(a, bn);
      const lostNote = a.type === "STATUS_CHANGE" ? str(a.meta?.lostNote) : null;
      return <li key={a.id} className="relative flex gap-3">
        <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${activityColors[a.type] ?? activityColors.NOTE}`}><Icon size={15} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{pick(activityLabels[a.type] ?? ["কার্যক্রম", "Activity"], bn)}<span className="ml-2 text-xs font-normal text-slate-500">{a.actor?.name ?? say("সিস্টেম", "System")}</span></p>
            <time dateTime={a.createdAt} title={leadDate(a.createdAt, bn)} className="text-[11px] text-slate-400">{relativeTime(a.createdAt, bn, now)} · {leadDate(a.createdAt, bn)}</time>
          </div>
          {sentence && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{sentence}</p>}
          {lostNote && <p className="mt-1 text-xs text-slate-500">{lostNote}</p>}
          {a.body && <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{a.body}</p>}
        </div>
      </li>;
    })}
    {legacyNotes && <li className="relative flex gap-3">
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-4 ring-white dark:bg-slate-800 dark:ring-slate-900"><History size={15} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/30">
        <p className="text-xs font-bold text-amber-800 dark:text-amber-300">{say("পুরনো নোট", "Earlier notes")}</p>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-300">{legacyNotes}</p>
      </div>
    </li>}
  </ol>;
}

