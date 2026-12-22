import { useEffect, useState } from "react";
import { Flame, Repeat2, AlertTriangle, Clock } from "lucide-react";
import { type Lead, type LeadStatus, formatNumber, isUncontactedOverdue, relativeTime, statusColors, statusLabels, pick } from "./lead.types";

/** Re-render every minute so "x মিনিট আগে" chips and SLA flags stay fresh. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), intervalMs); return () => window.clearInterval(t); }, [intervalMs]);
  return now;
}

const chip = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold";

export function StageBadge({ status, bn }: { status: LeadStatus; bn: boolean }) {
  return <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${statusColors[status]}`}>{pick(statusLabels[status], bn)}</span>;
}

export function HotBadge({ bn }: { bn: boolean }) {
  return <span className={`${chip} bg-orange-50 text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950 dark:text-orange-300 dark:ring-orange-900`} title={bn ? "উচ্চ সম্ভাবনাময় লিড" : "High-potential lead"}><Flame size={12} aria-hidden="true" />{bn ? "হট" : "Hot"}</span>;
}

export function EnquiryChip({ count, bn }: { count: number; bn: boolean }) {
  if (count <= 1) return null;
  return <span className={`${chip} bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300`} title={bn ? "একাধিকবার ডেমো অনুরোধ করেছেন" : "Requested more than once"}><Repeat2 size={12} aria-hidden="true" />×{formatNumber(count, bn)} {bn ? "অনুরোধ" : "requests"}</span>;
}

export function AgeChip({ date, bn, now }: { date: string; bn: boolean; now: number }) {
  return <span className={`${chip} bg-slate-100 font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400`}><Clock size={11} aria-hidden="true" />{relativeTime(date, bn, now)}</span>;
}

export function UncontactedChip({ lead, bn, now }: { lead: Lead; bn: boolean; now: number }) {
  if (!isUncontactedOverdue(lead, now)) return null;
  return <span className={`${chip} bg-rose-600 text-white`} title={bn ? "১৫ মিনিটের বেশি সময় ধরে যোগাযোগ করা হয়নি" : "Not contacted for more than 15 minutes"}><AlertTriangle size={11} aria-hidden="true" />{bn ? "যোগাযোগ বাকি" : "Not contacted"}</span>;
}

/** Hot + enquiry + SLA chips in one row. */
/** inline: chips join the parent flex row instead of forming their own row. */
export function LeadFlags({ lead, bn, now, inline = false }: { lead: Lead; bn: boolean; now: number; inline?: boolean }) {
  if (!lead.hot && lead.enquiryCount <= 1 && !isUncontactedOverdue(lead, now)) return null;
  return <span className={inline ? "contents" : "flex flex-wrap items-center gap-1.5"}>
    {lead.hot && <HotBadge bn={bn} />}
    <EnquiryChip count={lead.enquiryCount} bn={bn} />
    <UncontactedChip lead={lead} bn={bn} now={now} />
  </span>;
}

export function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 ${size === "sm" ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs"}`}>{initials || "?"}</span>;
}
