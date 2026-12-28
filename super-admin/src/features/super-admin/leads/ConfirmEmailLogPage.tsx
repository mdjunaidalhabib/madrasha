import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  MailCheck, CheckCircle2, XCircle, MinusCircle, RefreshCw, Search, Send, Settings, ChevronLeft, ChevronRight, Inbox, UserRound,
} from "lucide-react";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import adminApi from "../../../services/adminApi";
import { formatNumber, leadDate } from "./lead.types";

type Status = "sent" | "failed" | "skipped";
type Filter = "all" | Status;
type LogRow = {
  id: number; createdAt: string; status: Status; to: string | null; error: string | null; manual: boolean; actorName: string | null;
  resentAt: string | null; resendCount: number;
  lead: { id: number; name: string; institution: string; email: string | null; phone: string };
};
type LogResponse = { data: LogRow[]; total: number; page: number; pageSize: number; counts: Record<Status, number> };

const FILTERS: Filter[] = ["all", "sent", "failed", "skipped"];
const cardCls = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";
const apiMessage = (err: unknown, fallback: string) =>
  ((err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback).split(" / ")[0];

const STATUS_UI: Record<Status, { bn: string; en: string; icon: typeof CheckCircle2; cls: string; tile: string }> = {
  sent: {
    bn: "পাঠানো হয়েছে", en: "Sent", icon: CheckCircle2,
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
    tile: "text-emerald-600 dark:text-emerald-400",
  },
  failed: {
    bn: "যায়নি", en: "Failed", icon: XCircle,
    cls: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
    tile: "text-rose-600 dark:text-rose-400",
  },
  skipped: {
    bn: "পাঠানো হয়নি", en: "Not sent", icon: MinusCircle,
    cls: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
    tile: "text-amber-600 dark:text-amber-400",
  },
};

/**
 * অটো ইমেইল লগ: every confirmation email sent to demo-form leads — delivered,
 * failed (with the reason) or not sent (switched off) — with a resend button.
 */
export default function ConfirmEmailLogPage() {
  const bn = useLang() === "bn";
  const say = (b: string, e: string) => (bn ? b : e);
  const toast = useToastStore((s) => s.show);
  const [params, setParams] = useSearchParams();

  const statusParam = params.get("status") as Filter | null;
  const status: Filter = statusParam && FILTERS.includes(statusParam) ? statusParam : "all";
  const search = params.get("search") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const [data, setData] = useState<LogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [resending, setResending] = useState<number | null>(null);

  const update = (patch: Record<string, string | null>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
      if (!("page" in patch)) next.delete("page");
      return next;
    }, { replace: true });
  };

  // Debounced search box -> URL.
  useEffect(() => {
    if (draft.trim() === search) return;
    const timer = window.setTimeout(() => update({ search: draft.trim() || null }), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    adminApi
      .get("/super/leads/confirm-email/log", { params: { status, search: search || undefined, page }, signal: controller.signal })
      .then((res) => setData(res.data as LogResponse))
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [status, search, page, reload]);

  const resend = async (row: LogRow) => {
    setResending(row.id);
    try {
      const res = await adminApi.post(`/super/leads/${row.lead.id}/confirm-email/resend`, { logId: row.id });
      const result = res.data?.data as { success: boolean; error?: string };
      toast(result.success ? say("ইমেইল আবার পাঠানো হয়েছে", "Email sent again") : `${say("পাঠানো যায়নি", "Could not send")}: ${result.error ?? ""}`, result.success ? "success" : "error");
      setReload((v) => v + 1);
    } catch (err) {
      toast(apiMessage(err, say("পাঠানো যায়নি", "Could not send")), "error");
    } finally {
      setResending(null);
    }
  };

  const counts = data?.counts ?? { sent: 0, failed: 0, skipped: 0 };
  const all = counts.sent + counts.failed + counts.skipped;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filterLabel = (f: Filter) => (f === "all" ? say("সব", "All") : say(STATUS_UI[f].bn, STATUS_UI[f].en));
  const filterCount = (f: Filter) => (f === "all" ? all : counts[f]);

  return (
    <div className="space-y-5">
      <SaPageHeader
        className="!mb-0"
        icon={MailCheck}
        title={say("অটো ইমেইল লগ", "Auto email log")}
        subtitle={say(
          "ডেমো ফর্ম পূরণকারীদের কাছে স্বয়ংক্রিয় কনফার্মেশন ইমেইল ঠিকমতো গেছে কিনা — না গেলে কারণসহ, আর এখান থেকেই আবার পাঠানো যায়",
          "Whether the automatic confirmation email reached each demo-form lead — with the reason when it didn't, and a resend button",
        )}
        actions={
          <>
            <Link
              to="/settings/lead-email"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Settings size={16} /> {say("ইমেইল সেটিংস", "Email settings")}
            </Link>
            <button
              type="button"
              onClick={() => setReload((v) => v + 1)}
              disabled={loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> {say("রিফ্রেশ", "Refresh")}
            </button>
          </>
        }
      />

      {/* Summary tiles double as filters */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {FILTERS.map((f) => {
          const active = status === f;
          const Icon = f === "all" ? MailCheck : STATUS_UI[f].icon;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => update({ status: f === "all" ? null : f })}
              className={`${cardCls} flex items-center gap-3 p-4 text-left transition hover:border-indigo-300 ${active ? "!border-indigo-500 ring-2 ring-indigo-500/20" : ""}`}
            >
              <Icon size={26} className={f === "all" ? "text-indigo-600 dark:text-indigo-400" : STATUS_UI[f].tile} />
              <span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{filterLabel(f)}</span>
                <span className="block text-2xl font-bold text-slate-900 dark:text-white">{formatNumber(filterCount(f), bn)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className={cardCls}>
        <div className="border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative max-w-md">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label={say("লগ খুঁজুন", "Search log")}
              placeholder={say("নাম, প্রতিষ্ঠান, ইমেইল বা ফোন খুঁজুন…", "Search name, institution, email or phone…")}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        {error ? (
          <div role="alert" className="flex flex-col items-center gap-3 p-10 text-center text-sm text-rose-600">
            <p>{say("লগ লোড করা যায়নি। আবার চেষ্টা করুন।", "Could not load the log. Please try again.")}</p>
            <button type="button" onClick={() => setReload((v) => v + 1)} className="rounded-lg border border-rose-200 px-4 py-2 font-semibold hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950">{say("আবার চেষ্টা", "Retry")}</button>
          </div>
        ) : loading && !data ? (
          <div role="status" aria-label="Loading" className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex animate-pulse items-center gap-6 px-5 py-4">
                <div className="flex-1 space-y-2"><div className="h-3.5 w-48 rounded bg-slate-200 dark:bg-slate-700" /><div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" /></div>
                <div className="h-6 w-24 rounded-full bg-slate-100 dark:bg-slate-800" />
                <div className="hidden h-3 w-28 rounded bg-slate-100 dark:bg-slate-800 md:block" />
              </div>
            ))}
          </div>
        ) : !data || data.data.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-12 text-center text-slate-500">
            <Inbox size={38} className="text-indigo-300" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">{say("কোনো ইমেইলের রেকর্ড নেই", "No email records")}</p>
            <p className="max-w-sm text-sm">
              {search || status !== "all"
                ? say("ফিল্টার বা খোঁজ পরিবর্তন করে দেখুন।", "Try changing the filter or search.")
                : say("ডেমো ফর্ম থেকে নতুন লিড এলে এখানে তার ইমেইলের ফলাফল দেখা যাবে।", "Results appear here when new leads come in from the demo form.")}
            </p>
          </div>
        ) : (
          <>
            <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    {[say("সময়", "Time"), say("লিড", "Lead"), say("ইমেইল ঠিকানা", "Email address"), say("ফলাফল", "Result"), ""].map((h, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap px-5 py-3 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((row) => {
                    const ui = STATUS_UI[row.status];
                    const Icon = ui.icon;
                    return (
                      <tr key={row.id} className="border-t border-slate-100 align-top dark:border-slate-800">
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
                          {leadDate(row.createdAt, bn)}
                          {row.manual && (
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                              <UserRound size={11} className="shrink-0" />
                              <span>
                                {say("আবার পাঠিয়েছেন", "Resent by")} {row.actorName ?? say("টিম", "team")}
                                {row.resentAt && <> · {leadDate(row.resentAt, bn)}</>}
                                {row.resendCount > 1 && <> ({formatNumber(row.resendCount, bn)} {say("বার", "times")})</>}
                              </span>
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <Link to={`/leads?lead=${row.lead.id}`} className="font-semibold text-slate-900 hover:text-indigo-700 hover:underline dark:text-white dark:hover:text-indigo-300">
                            {row.lead.institution}
                          </Link>
                          <p className="mt-1 text-xs text-slate-500">{row.lead.name} · {row.lead.phone}</p>
                        </td>
                        <td className="max-w-[16rem] px-5 py-4">
                          <span className="block truncate text-slate-700 dark:text-slate-300" title={row.to ?? ""}>{row.to ?? "—"}</span>
                        </td>
                        <td className="max-w-[20rem] px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${ui.cls}`}>
                            <Icon size={13} /> {say(ui.bn, ui.en)}
                          </span>
                          {row.error && <p className="mt-1.5 break-words text-xs text-slate-500 dark:text-slate-400">{say("কারণ", "Reason")}: {row.error}</p>}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          {row.status !== "sent" && row.lead.email && (
                            <button
                              type="button"
                              onClick={() => resend(row)}
                              disabled={resending !== null}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                              <Send size={13} className={resending === row.id ? "animate-pulse" : ""} />
                              {resending === row.id ? say("পাঠানো হচ্ছে…", "Sending…") : say("আবার পাঠান", "Resend")}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4 text-xs text-slate-500 dark:border-slate-700">
              <span>{formatNumber(data.total, bn)} {say("টি রেকর্ড", "records")} · {say("পৃষ্ঠা", "Page")} {formatNumber(page, bn)} / {formatNumber(pages, bn)}</span>
              <div className="flex gap-2">
                <button type="button" aria-label={say("আগের পৃষ্ঠা", "Previous page")} disabled={page <= 1 || loading} onClick={() => update({ page: String(page - 1) })} className="rounded-lg border p-2 disabled:opacity-30 dark:border-slate-700"><ChevronLeft size={16} /></button>
                <button type="button" aria-label={say("পরের পৃষ্ঠা", "Next page")} disabled={page >= pages || loading} onClick={() => update({ page: String(page + 1) })} className="rounded-lg border p-2 disabled:opacity-30 dark:border-slate-700"><ChevronRight size={16} /></button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
