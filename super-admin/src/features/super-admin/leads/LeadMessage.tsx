import { Quote, Package, Users, Wallet, RefreshCw, MessageSquareText } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatNumber } from "./lead.types";

/**
 * The public demo form appends the chosen plan to the visitor's message as
 * fixed English lines ("Demo plan: …", "Student limit: …"). Stored leads keep
 * that text, so it is parsed here and shown as a translated plan summary; the
 * rest of the text is the visitor's own words.
 */
type PlanInfo = { plan?: string; custom?: boolean; students?: string; firstYear?: string; renewal?: string };

const PATTERNS: [RegExp, (m: RegExpMatchArray, info: PlanInfo) => void][] = [
  [/^Demo plan:\s*Custom\b.*$/i, (_m, i) => { i.custom = true; }],
  [/^Demo plan:\s*(.+?)(?:\s*\(#\d+\))?\s*$/i, (m, i) => { i.plan = m[1]; }],
  [/^Student limit:\s*(.+)$/i, (m, i) => { i.students = m[1].trim(); }],
  [/^First-year quote \(BDT\):\s*(.+)$/i, (m, i) => { i.firstYear = m[1].trim(); }],
  [/^Annual renewal quote \(BDT\):\s*(.+)$/i, (m, i) => { i.renewal = m[1].trim(); }],
];

export function parseLeadMessage(message: string) {
  const info: PlanInfo = {};
  const note: string[] = [];
  for (const line of message.split(/\r?\n/)) {
    const trimmed = line.trim();
    const hit = PATTERNS.find(([re]) => re.test(trimmed));
    if (hit) hit[1](trimmed.match(hit[0])!, info);
    else note.push(line);
  }
  return { info, note: note.join("\n").trim(), hasPlan: Object.keys(info).length > 0 };
}

function Tile({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string; tone: string }) {
  return <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
    <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400"><Icon size={13} aria-hidden="true" className={tone} />{label}</p>
    <p className="mt-1 truncate text-base font-bold tabular-nums text-slate-900 dark:text-white" title={value}>{value}</p>
  </div>;
}

export default function LeadMessage({ message, bn }: { message: string; bn: boolean }) {
  const say = (b: string, e: string) => bn ? b : e;
  const { info, note, hasPlan } = parseLeadMessage(message);
  const num = (v?: string) => v && /^\d+$/.test(v) ? formatNumber(Number(v), bn) : v;
  const money = (v?: string) => !v || /^negotiated$/i.test(v) ? say("আলোচনা সাপেক্ষে", "Negotiable") : /^\d+$/.test(v) ? `৳ ${formatNumber(Number(v), bn)}` : v;

  return <section aria-label={say("ভিজিটরের বার্তা", "Visitor's message")} className="overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-indigo-50/40 dark:border-slate-700 dark:from-slate-800/60 dark:to-indigo-950/30">
    <header className="flex items-center gap-2 border-b border-slate-200/70 px-4 py-3 dark:border-slate-700">
      <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white"><MessageSquareText size={15} /></span>
      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{say("ভিজিটরের বার্তা", "Visitor's message")}</h3>
      {hasPlan && <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">{say("ডেমো ফর্ম", "Demo form")}</span>}
    </header>

    <div className="space-y-3 p-4">
      {hasPlan && <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">{say("পছন্দের প্ল্যান", "Plan of interest")}</p>
        {info.custom
          ? <div className="rounded-xl border border-dashed border-indigo-300 bg-white p-3 text-sm font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300">{say("কাস্টম প্ল্যান — দাম আলোচনা সাপেক্ষে", "Custom plan — price to be discussed")}</div>
          : <div className="grid grid-cols-2 gap-2">
            {info.plan && <Tile icon={Package} label={say("প্ল্যান", "Plan")} value={info.plan} tone="text-indigo-500" />}
            {info.students && <Tile icon={Users} label={say("শিক্ষার্থী সীমা", "Student limit")} value={`${num(info.students)} ${say("জন", "")}`.trim()} tone="text-sky-500" />}
            {info.firstYear && <Tile icon={Wallet} label={say("প্রথম বছরের মূল্য", "First-year price")} value={money(info.firstYear)} tone="text-emerald-500" />}
            {info.renewal && <Tile icon={RefreshCw} label={say("বার্ষিক নবায়ন", "Yearly renewal")} value={money(info.renewal)} tone="text-amber-500" />}
          </div>}
      </div>}

      {note && <figure className="relative rounded-xl border-l-4 border-indigo-400 bg-white py-3 pl-10 pr-4 dark:bg-slate-900">
        <Quote size={18} aria-hidden="true" className="absolute left-3 top-3 text-indigo-300 dark:text-indigo-700" />
        {hasPlan && <figcaption className="mb-1 text-[11px] font-semibold text-slate-500">{say("ভিজিটর লিখেছেন", "In their words")}</figcaption>}
        <blockquote className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{note}</blockquote>
      </figure>}
    </div>
  </section>;
}
