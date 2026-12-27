import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen, Building2, ChevronDown, CreditCard, Globe, Globe2, LogIn, MessageSquare, Package,
  Settings2, ShieldCheck, Target, Users, type LucideIcon,
} from "lucide-react";
import {
  activityBreakdown, activityLines, activityTitle, bnNumber, KIND_LABELS, MODULE_LABELS,
  type PlatformActivity, type PlatformKind,
} from "./platformActivity";

const MODULE_ICON: Record<string, LucideIcon> = {
  institutions: Building2, subscriptions: CreditCard, domains: Globe2, users: Users, websites: Globe,
  messaging: MessageSquare, plans: Package, leads: Target, catalogue: BookOpen, settings: Settings2, admins: ShieldCheck,
};
const KIND_TONE: Record<PlatformKind, { icon: string; chip: string }> = {
  create: { icon: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" },
  update: { icon: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300", chip: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300" },
  delete: { icon: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300", chip: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300" },
  restrict: { icon: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300", chip: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" },
  login: { icon: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300", chip: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};
const PREVIEW_LINES = 3;

const formatter = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("bn-BD", { timeZone: "Asia/Dhaka", ...options });
const TIME = formatter({ hour: "numeric", minute: "2-digit" });
const FULL = formatter({ dateStyle: "full", timeStyle: "medium" });
const DAY = formatter({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dayKey = (value: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(value));

function dayLabel(key: string, sample: string): string {
  if (key === dayKey(Date.now())) return "আজ";
  if (key === dayKey(Date.now() - 86_400_000)) return "গতকাল";
  return DAY.format(new Date(sample));
}

/** "label: old → new" with the old value struck through; other lines as they are. */
function Line({ text }: { text: string }) {
  const arrow = text.indexOf(" → ");
  const colon = arrow > -1 ? text.lastIndexOf(": ", arrow) : text.indexOf(": ");
  const label = colon > -1 ? text.slice(0, colon + 1) : "";
  const value = colon > -1 ? text.slice(colon + 2) : text;
  const [from, to] = arrow > -1 ? value.split(" → ") : [];
  return (
    <>
      {label && <span className="text-slate-500 dark:text-slate-400">{label} </span>}
      {to !== undefined ? <Change from={from} to={to} /> : <span>{value}</span>}
    </>
  );
}

function Change({ from, to }: { from: string; to: string }) {
  return (
    <>
      <span className="text-rose-600 line-through decoration-rose-300 dark:text-rose-400">{from}</span>
      <span className="mx-1 text-slate-400">→</span>
      <span className="font-medium text-emerald-700 dark:text-emerald-400">{to}</span>
    </>
  );
}

const heading = "mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400";
const box = "rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900";

function Expanded({ row }: { row: PlatformActivity }) {
  const { changes, facts, events, device, ip } = activityBreakdown(row);
  const meta = [
    ["সময়", FULL.format(new Date(row.created_at))],
    ["ডিভাইস", device],
    ["আইপি", ip],
    ["রেকর্ড আইডি", row.entity_id != null ? bnNumber(row.entity_id) : ""],
    ["লগ নম্বর", bnNumber(row.id)],
  ].filter(([, value]) => value);
  return (
    <div className="mt-3 space-y-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50 sm:p-4">
      {changes.length > 0 && (
        <section>
          <h4 className={heading}>যা পরিবর্তন হয়েছে</h4>
          <div className={`${box} overflow-x-auto`}>
            <table className="w-full min-w-[420px]">
              <thead className="text-xs text-slate-500 dark:text-slate-400">
                <tr>{["তথ্য", "আগে", "এখন"].map((label) => <th key={label} className="px-3 py-2 text-start font-medium">{label}</th>)}</tr>
              </thead>
              <tbody>
                {changes.map((change) => (
                  <tr key={change.label} className="border-t border-slate-100 align-top dark:border-slate-800">
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{change.label}</td>
                    <td className="whitespace-pre-wrap break-words px-3 py-2 text-rose-600 dark:text-rose-400">{change.from}</td>
                    <td className="whitespace-pre-wrap break-words px-3 py-2 font-medium text-emerald-700 dark:text-emerald-400">{change.to}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {events.map((event, i) => (
        <section key={i}>
          <h4 className={heading}>{event.title || "বিবরণ"}</h4>
          <ul className={`${box} space-y-1 px-3 py-2 text-slate-700 dark:text-slate-200`}>
            {event.lines.map((line, j) => <li key={j} className="break-words"><Line text={line} /></li>)}
          </ul>
        </section>
      ))}
      {facts.length > 0 && (
        <section>
          <h4 className={heading}>অন্যান্য তথ্য</h4>
          <dl className={`${box} grid gap-x-6 px-3 py-1 sm:grid-cols-2`}>
            {facts.map((fact) => (
              <div key={fact.label} className="min-w-0 py-1.5">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{fact.label}</dt>
                <dd className="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        {meta.map(([label, value]) => (
          <div key={label} className="flex gap-1"><dt>{label}:</dt><dd className="font-medium text-slate-700 dark:text-slate-200">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function Item({ row, hideInstitution }: { row: PlatformActivity; hideInstitution: boolean }) {
  const [open, setOpen] = useState(false);
  const kind = row.kind ?? "update";
  const Icon = kind === "login" ? LogIn : MODULE_ICON[row.module ?? ""] ?? Settings2;
  const lines = activityLines(row);
  const hidden = lines.length - PREVIEW_LINES;
  return (
    <li className="flex gap-3 px-4 py-3.5 sm:px-5">
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${KIND_TONE[kind].icon}`} aria-hidden="true">
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 break-words text-sm leading-6 text-slate-700 dark:text-slate-200">
            <span className="font-semibold text-slate-900 dark:text-white">{row.user_name || "সুপার অ্যাডমিন (নাম সংরক্ষিত নেই)"}</span>{" "}
            {activityTitle(row)}
          </p>
          <time dateTime={row.created_at} className="shrink-0 whitespace-nowrap text-xs leading-6 text-slate-500 dark:text-slate-400">
            {TIME.format(new Date(row.created_at))}
          </time>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-md px-1.5 py-0.5 font-medium ${KIND_TONE[kind].chip}`}>{KIND_LABELS[kind]}</span>
          {row.module && MODULE_LABELS[row.module] && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{MODULE_LABELS[row.module]}</span>
          )}
          {!hideInstitution && row.madrasa_name && (
            row.madrasa_id ? (
              <Link to={`/madrasas/${row.madrasa_id}`} className="inline-flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 font-medium text-teal-700 hover:underline dark:text-teal-300">
                <Building2 size={12} className="shrink-0" aria-hidden="true" />{row.madrasa_name}
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-1 font-medium text-slate-600 dark:text-slate-300">
                <Building2 size={12} className="shrink-0" aria-hidden="true" />{row.madrasa_name}
              </span>
            )
          )}
        </div>
        {!open && lines.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-[13px] text-slate-700 dark:text-slate-300">
            {lines.slice(0, PREVIEW_LINES).map((line, i) => <li key={i} className="line-clamp-2 break-words"><Line text={line} /></li>)}
          </ul>
        )}
        {open && <Expanded row={row} />}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="mt-1.5 inline-flex items-center gap-1 rounded text-xs font-semibold text-indigo-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300"
        >
          {open ? "কম দেখুন" : hidden > 0 ? `বিস্তারিত দেখুন (আরও ${bnNumber(hidden)}টি)` : "বিস্তারিত দেখুন"}
          <ChevronDown size={13} className={`transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

/** Platform log rows under a heading per (Bangladesh) day. */
export default function PlatformActivityList({ rows, hideInstitution = false }: { rows: PlatformActivity[]; hideInstitution?: boolean }) {
  const days: { key: string; rows: PlatformActivity[] }[] = [];
  for (const row of rows) {
    const key = dayKey(row.created_at);
    const last = days[days.length - 1];
    if (last?.key === key) last.rows.push(row);
    else days.push({ key, rows: [row] });
  }
  return (
    <div>
      {days.map((day) => (
        <section key={day.key}>
          <h3 className="border-y border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 first:border-t-0 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300 sm:px-5">
            {dayLabel(day.key, day.rows[0].created_at)}
          </h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {day.rows.map((row) => <Item key={row.id} row={row} hideInstitution={hideInstitution} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
