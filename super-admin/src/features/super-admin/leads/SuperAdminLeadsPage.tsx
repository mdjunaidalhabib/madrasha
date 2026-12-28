import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw, UserPlus, Download, BarChart3, ArrowUpRight, BellRing } from "lucide-react";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import LeadSummary from "./LeadSummary";
import LeadsToolbar, { ViewToggle } from "./LeadsToolbar";
import LeadTable, { EmptyState, ErrorState, TableSkeleton } from "./LeadTable";
import LeadBoard, { BoardSkeleton } from "./LeadBoard";
import LeadDrawer from "./LeadDrawer";
import AddLeadModal from "./AddLeadModal";
import { type Lead, type LeadBoardData, type LeadStatus, leadStatuses } from "./lead.types";
import { downloadLeadsCsv, logActivity, useAssignees, useLeadBoard, useLeadFilters, useLeadList, useMyAdminId } from "./useLeads";
import { useStageFlow } from "./useStageFlow";

export default function SuperAdminLeadsPage() {
  const bn = useLang() === "bn";
  const say = (b: string, e: string) => bn ? b : e;
  const { filters, update, reset } = useLeadFilters();
  const [params, setParams] = useSearchParams();
  const [refresh, setRefresh] = useState(0);
  const bump = useCallback(() => setRefresh((v) => v + 1), []);
  const board = filters.view === "board";
  const list = useLeadList(filters, refresh, !board);
  const pipeline = useLeadBoard(filters, refresh, board);
  const assignees = useAssignees();
  const myId = useMyAdminId();
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);
  // `?lead=<id>` deep-links straight into the drawer.
  const openId = Number(params.get("lead")) || null;
  const openLead = useCallback((lead: Lead | number) => {
    if (typeof lead !== "number") setSelected(lead);
    else setSelected(null);
    const id = typeof lead === "number" ? lead : lead.id;
    setParams((prev) => { const next = new URLSearchParams(prev); next.set("lead", String(id)); return next; });
  }, [setParams]);
  const closeLead = useCallback(() => {
    setSelected(null);
    setParams((prev) => { const next = new URLSearchParams(prev); next.delete("lead"); return next; });
  }, [setParams]);

  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(""), 4000); return () => window.clearTimeout(t); }, [notice]);

  // Optimistic board moves with rollback.
  const snapshot = useRef<LeadBoardData | null>(null);
  const move = (b: LeadBoardData, lead: Lead, to: LeadStatus): LeadBoardData => {
    const data = { ...b.data }, counts = { ...b.counts };
    for (const s of leadStatuses) {
      if (data[s].some((l) => l.id === lead.id)) { data[s] = data[s].filter((l) => l.id !== lead.id); counts[s] = Math.max(0, (counts[s] ?? 1) - 1); }
    }
    data[to] = [{ ...lead, status: to }, ...data[to]];
    counts[to] = (counts[to] ?? 0) + 1;
    return { data, counts };
  };
  const boardFlow = useStageFlow(bn, {
    onOptimistic: (lead, to) => pipeline.setBoard((b) => { snapshot.current = b; return move(b, lead, to); }),
    onRollback: () => { if (snapshot.current) pipeline.setBoard(snapshot.current); snapshot.current = null; },
    onSaved: () => { snapshot.current = null; bump(); },
  });
  // Table: change stage in the row itself (optimistic, rolled back on failure).
  const listFlow = useStageFlow(bn, {
    onOptimistic: (lead, to) => list.patchRow(lead.id, { status: to }),
    onRollback: (lead) => { list.patchRow(lead.id, { status: lead.status }); setNotice(say("ধাপ পরিবর্তন হয়নি। আবার চেষ্টা করুন।", "Could not change the stage.")); },
    onSaved: (updated) => { list.patchRow(updated.id, updated); bump(); },
  });
  // Call / WhatsApp from the table: log it so the timeline and "contacted" stay right.
  const logContact = useCallback((lead: Lead, type: "CALL" | "WHATSAPP") => {
    if (lead.status === "NEW") list.patchRow(lead.id, { status: "CONTACTED" });
    logActivity(lead.id, type).then(bump).catch(() => { /* toast shown by adminApi */ });
  }, [list.patchRow, bump]);

  // Note written on the card itself: show it at once, then refresh. Rejects on failure so the card keeps the draft.
  const addNote = useCallback(async (lead: Lead, body: string) => {
    const lastNote = await logActivity(lead.id, "NOTE", body);
    list.patchRow(lead.id, { lastNote });
    pipeline.setBoard((b) => ({ ...b, data: { ...b.data, [lead.status]: b.data[lead.status].map((l) => l.id === lead.id ? { ...l, lastNote } : l) } }));
    bump();
  }, [list.patchRow, pipeline.setBoard, bump]);

  async function exportCsv() {
    setExporting(true);
    try { await downloadLeadsCsv(filters); } catch { /* toast shown by adminApi */ } finally { setExporting(false); }
  }

  const filtered = !!(filters.search || filters.status || filters.due || filters.assigned || filters.source || filters.district || filters.hot || filters.range);
  const headerBtn = "inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50";

  // Overlays sit outside the space-y wrapper: its margin-top would push fixed drawers down.
  const iconBtn = "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800";
  return <><div className="space-y-4 sm:space-y-7">
    {/* Phone: one compact row instead of the big banner, so leads show sooner. */}
    <div className="flex items-center gap-2 sm:hidden">
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-slate-900 dark:text-white">{say("লিড", "Leads")}</h1>
      <Link to="/leads/analytics" aria-label={say("বিশ্লেষণ", "Analytics")} title={say("বিশ্লেষণ", "Analytics")} className={iconBtn}><BarChart3 size={17} /></Link>
      <button type="button" disabled={exporting} onClick={() => void exportCsv()} aria-label={say("CSV এক্সপোর্ট", "Export CSV")} title={say("CSV এক্সপোর্ট", "Export CSV")} className={iconBtn}><Download size={17} /></button>
      <Link to="/settings#lead-alerts" aria-label={say("সতর্কতা সেটিংস", "Alert settings")} title={say("সতর্কতা সেটিংস", "Alert settings")} className={iconBtn}><BellRing size={17} /></Link>
      <button type="button" onClick={() => setAdding(true)} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700"><UserPlus size={16} />{say("নতুন", "Add")}</button>
    </div>
    <div className="relative hidden overflow-hidden rounded-3xl bg-[#151c39] p-8 text-white sm:block">
      <div aria-hidden="true" className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[40px] border-indigo-400/10" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-300">GROWTH WORKSPACE</p>
          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{say("প্রতিটি আগ্রহ, একটি সম্ভাবনা।", "Turn interest into opportunity.")}</h1>
          <p className="mt-3 hidden max-w-xl text-sm leading-7 text-slate-300 sm:block">{say("ডেমো অনুরোধ থেকে নতুন গ্রাহক—প্রতিটি লিডের যোগাযোগ, পরবর্তী পদক্ষেপ ও ক্যাম্পেইন এক জায়গায়।", "From first enquiry to a new customer. Keep conversations, next steps and campaign details together.")}</p>
          <Link to="/leads?status=NEW&sort=newest" className="mt-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-indigo-100 hover:bg-white/15">{say("নতুন লিডে নজর দিন", "Start with new enquiries")}<ArrowUpRight size={15} /></Link>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button type="button" onClick={() => setAdding(true)} className={`${headerBtn} bg-white text-indigo-700 hover:bg-indigo-50`}><UserPlus size={15} />{say("নতুন লিড যোগ", "Add lead")}</button>
          <button type="button" disabled={exporting} onClick={() => void exportCsv()} className={`${headerBtn} bg-white/10 text-white hover:bg-white/15`}><Download size={15} />{exporting ? say("ডাউনলোড হচ্ছে…", "Downloading…") : say("CSV এক্সপোর্ট", "Export CSV")}</button>
          <Link to="/leads/analytics" className={`${headerBtn} bg-white/10 text-white hover:bg-white/15`}><BarChart3 size={15} />{say("বিশ্লেষণ", "Analytics")}</Link>
          <Link to="/settings#lead-alerts" className={`${headerBtn} bg-white/10 text-white hover:bg-white/15`}><BellRing size={15} />{say("সতর্কতা সেটিংস", "Alert settings")}</Link>
        </div>
      </div>
    </div>

    <LeadSummary refresh={refresh} />
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}

    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5 dark:border-slate-700">
        <div><h2 className="font-bold text-slate-900 dark:text-white">{board ? say("বিক্রয় পাইপলাইন", "Sales pipeline") : say("লিড ইনবক্স", "Lead inbox")}</h2><p className="mt-1 hidden text-xs text-slate-500 sm:block">{board ? say("কার্ড টেনে এক ধাপ থেকে অন্য ধাপে নিন।", "Drag cards between stages.") : say("যোগাযোগ করুন। ফলোআপ রাখুন। এগিয়ে যান।", "Connect. Follow up. Move forward.")}</p></div>
        <div className="flex items-center gap-2">
          <ViewToggle view={filters.view} onChange={(v) => update({ view: v })} bn={bn} />
          <button type="button" onClick={bump} aria-label={say("রিফ্রেশ", "Refresh")} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><RefreshCw size={14} className={(board ? pipeline.loading : list.loading) ? "animate-spin" : ""} /><span className="hidden sm:inline">{say("রিফ্রেশ", "Refresh")}</span></button>
        </div>
      </div>
      <LeadsToolbar filters={filters} update={update} reset={reset} assignees={assignees.data} bn={bn} />
      <div className="border-t border-slate-100 dark:border-slate-800">
        {board
          ? pipeline.error ? <ErrorState bn={bn} onRetry={pipeline.reload} /> : pipeline.loading && !leadStatuses.some((s) => pipeline.board.data[s].length) ? <BoardSkeleton /> : <LeadBoard board={pipeline.board} bn={bn} onOpen={openLead} onMove={boardFlow.request} onContact={logContact} onAddNote={addNote} />
          : list.error ? <ErrorState bn={bn} onRetry={list.reload} /> : list.loading && !list.rows.length ? <TableSkeleton /> : !list.rows.length ? <EmptyState bn={bn} filtered={filtered} onAdd={() => setAdding(true)} /> : <LeadTable rows={list.rows} total={list.total} page={filters.page} loading={list.loading} bn={bn} onOpen={openLead} onPage={(p) => update({ page: String(p) })} onStage={listFlow.request} onContact={logContact} onAddNote={addNote} />}
      </div>
    </div>
  </div>

    {boardFlow.dialog}
    {listFlow.dialog}
    {openId && <LeadDrawer key={openId} leadId={openId} initial={selected?.id === openId ? selected : null} bn={bn} assignees={assignees.data} myId={myId} onClose={closeLead} onChanged={bump} />}
    {adding && <AddLeadModal bn={bn} assignees={assignees.data} myId={myId} onClose={() => setAdding(false)}
      onCreated={(lead) => { setAdding(false); setNotice(say("নতুন লিড যোগ হয়েছে।", "Lead added.")); bump(); openLead(lead); }}
      onOpenExisting={(id) => { setAdding(false); openLead(id); }} />}
  </>;
}
