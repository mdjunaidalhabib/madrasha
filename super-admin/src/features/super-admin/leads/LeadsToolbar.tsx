import { useEffect, useState } from "react";
import { Search, Flame, CalendarClock, X, LayoutList, Columns3, SlidersHorizontal, ChevronDown } from "lucide-react";
import { type LeadStatus, type PersonRef, districtOptions, leadSources, leadStatuses, pick, sourceLabels, stageOptions, statusLabels } from "./lead.types";
import { type LeadDateRange, type LeadFilters, type LeadSort, dateRanges, resolveDateRange } from "./useLeads";
import { dhakaToday } from "./analytics/analytics.types";
import { field } from "./LeadModal";

const rangeLabels: Record<Exclude<LeadDateRange, "">, [string, string]> = {
  today: ["আজ", "Today"],
  yesterday: ["গতকাল", "Yesterday"],
  "7": ["গত ৭ দিন", "Last 7 days"],
  "30": ["গত ৩০ দিন", "Last 30 days"],
  month: ["এই মাস", "This month"],
  lastMonth: ["গত মাস", "Last month"],
  custom: ["নির্দিষ্ট তারিখ…", "Custom dates…"],
};

const toggle = (on: boolean) => `inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"}`;

export function ViewToggle({ view, onChange, bn }: { view: LeadFilters["view"]; onChange: (v: LeadFilters["view"]) => void; bn: boolean }) {
  const btn = (on: boolean) => `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${on ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:text-slate-400"}`;
  return <div role="group" aria-label={bn ? "দেখার ধরন" : "View"} className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
    <button type="button" aria-pressed={view === "table"} onClick={() => onChange("table")} className={btn(view === "table")}><LayoutList size={14} />{bn ? "টেবিল" : "Table"}</button>
    <button type="button" aria-pressed={view === "board"} onClick={() => onChange("board")} className={btn(view === "board")}><Columns3 size={14} />{bn ? "পাইপলাইন" : "Pipeline"}</button>
  </div>;
}

export default function LeadsToolbar({ filters, update, reset, assignees, bn }: {
  filters: LeadFilters; update: (c: Record<string, string | boolean | null>) => void; reset: () => void; assignees: PersonRef[]; bn: boolean;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const [draft, setDraft] = useState(filters.search);
  useEffect(() => setDraft(filters.search), [filters.search]);
  // Debounced live search; Enter submits immediately.
  useEffect(() => {
    if (draft.trim() === filters.search) return;
    const t = window.setTimeout(() => update({ search: draft.trim() }), 400);
    return () => window.clearTimeout(t);
  }, [draft]);

  const board = filters.view === "board";
  const active = !!(filters.search || filters.assigned || filters.source || filters.district || filters.hot || filters.range || (!board && (filters.status || filters.due || filters.sort !== "newest")));
  // Dropdown filters in use (phone: they fold behind the "ফিল্টার" button).
  const selectCount = [filters.assigned, filters.source, filters.district, filters.range, !board && filters.status, !board && filters.sort !== "newest"].filter(Boolean).length;
  const [open, setOpen] = useState(false);

  return <div className="space-y-3 p-4 sm:p-5">
    <div className="flex flex-col gap-3 lg:flex-row">
      <form role="search" onSubmit={(e) => { e.preventDefault(); update({ search: draft.trim() }); }} className="relative min-w-0 flex-1">
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" aria-label={say("লিড খুঁজুন", "Search leads")} placeholder={say("নাম, নম্বর, প্রতিষ্ঠান বা ক্যাম্পেইন খুঁজুন…", "Search name, phone, institution or campaign…")} value={draft} onChange={(e) => setDraft(e.target.value)} className={`${field} pl-9`} />
      </form>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={open} aria-controls="lead-filter-selects" onClick={() => setOpen((v) => !v)} className={`${toggle(open || selectCount > 0)} md:hidden`}>
          <SlidersHorizontal size={15} />{say("ফিল্টার", "Filters")}
          {selectCount > 0 && <span className="rounded-full bg-indigo-600 px-1.5 text-[11px] leading-5 text-white">{selectCount.toLocaleString(bn ? "bn-BD" : "en-GB")}</span>}
          <ChevronDown size={15} className={`transition ${open ? "rotate-180" : ""}`} />
        </button>
        <button type="button" aria-pressed={filters.hot} onClick={() => update({ hot: !filters.hot })} className={toggle(filters.hot)}><Flame size={15} className={filters.hot ? "text-orange-500" : ""} />{say("হট লিড", "Hot")}</button>
        {!board && <button type="button" aria-pressed={filters.due} onClick={() => update({ due: !filters.due, status: null })} className={toggle(filters.due)}><CalendarClock size={15} />{say("ফলোআপ বাকি", "Follow-up due")}</button>}
        {active && <button type="button" onClick={reset} className="inline-flex items-center gap-1 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 hover:text-rose-600"><X size={15} />{say("ফিল্টার মুছুন", "Clear")}</button>}
      </div>
    </div>
    <div id="lead-filter-selects" className={`${open ? "grid" : "hidden"} grid-cols-2 gap-2 md:grid md:grid-cols-3 ${board ? "xl:grid-cols-4" : "xl:grid-cols-6"}`}>
      <select aria-label={say("তারিখ ফিল্টার", "Filter by date")} value={filters.range} onChange={(e) => {
        const range = e.target.value as LeadDateRange;
        // Custom starts from the days already on screen.
        update({ range, ...(range === "custom" ? resolveDateRange(filters) : { from: null, to: null }) });
      }} className={field}>
        <option value="">{say("সব তারিখ", "All dates")}</option>
        {dateRanges.map((r) => <option key={r} value={r}>{pick(rangeLabels[r], bn)}</option>)}
      </select>
      {!board && <select aria-label={say("ধাপ ফিল্টার", "Filter by stage")} value={filters.status} onChange={(e) => update({ status: e.target.value, due: null })} className={field}>
        <option value="">{say("সব ধাপ", "All stages")}</option>
        {stageOptions((leadStatuses as readonly string[]).includes(filters.status) ? filters.status as LeadStatus : "NEW").map((s) => <option key={s} value={s}>{pick(statusLabels[s], bn)}</option>)}
      </select>}
      <select aria-label={say("দায়িত্বপ্রাপ্ত ফিল্টার", "Filter by owner")} value={filters.assigned} onChange={(e) => update({ assigned: e.target.value })} className={field}>
        <option value="">{say("সবাই", "Everyone")}</option>
        <option value="me">{say("আমার লিড", "My leads")}</option>
        <option value="none">{say("দায়িত্বহীন", "Unassigned")}</option>
        {assignees.length > 0 && <optgroup label={say("টিম সদস্য", "Team")}>{assignees.map((a) => <option key={a.id} value={String(a.id)}>{a.name}</option>)}</optgroup>}
      </select>
      <select aria-label={say("উৎস ফিল্টার", "Filter by source")} value={filters.source} onChange={(e) => update({ source: e.target.value })} className={field}>
        <option value="">{say("সব উৎস", "All sources")}</option>
        {leadSources.map((s) => <option key={s} value={s}>{pick(sourceLabels[s], bn)}</option>)}
      </select>
      <select aria-label={say("জেলা ফিল্টার", "Filter by district")} value={filters.district} onChange={(e) => update({ district: e.target.value })} className={field}>
        <option value="">{say("সব জেলা", "All districts")}</option>
        {districtOptions.map((d) => <option key={d.id} value={d.bn_name}>{bn ? d.bn_name : d.name}</option>)}
      </select>
      {!board && <select aria-label={say("সাজানো", "Sort")} value={filters.sort} onChange={(e) => update({ sort: e.target.value as LeadSort })} className={field}>
        <option value="newest">{say("নতুন আগে", "Newest first")}</option>
        <option value="followup">{say("ফলোআপের সময় অনুযায়ী", "Next follow-up")}</option>
        <option value="lastEnquiry">{say("সাম্প্রতিক অনুরোধ", "Latest enquiry")}</option>
      </select>}
    </div>
    {filters.range === "custom" && <div className={`${open ? "grid" : "hidden"} grid-cols-2 gap-2 md:flex`}>
      <label className="min-w-0 text-xs font-medium text-slate-500 md:w-48 dark:text-slate-400">{say("শুরুর তারিখ", "From")}
        <input type="date" value={filters.from} max={filters.to || dhakaToday()} onChange={(e) => update({ from: e.target.value })} className={`${field} mt-1 dark:[color-scheme:dark]`} />
      </label>
      <label className="min-w-0 text-xs font-medium text-slate-500 md:w-48 dark:text-slate-400">{say("শেষ তারিখ", "To")}
        <input type="date" value={filters.to} min={filters.from || undefined} max={dhakaToday()} onChange={(e) => update({ to: e.target.value })} className={`${field} mt-1 dark:[color-scheme:dark]`} />
      </label>
    </div>}
  </div>;
}
