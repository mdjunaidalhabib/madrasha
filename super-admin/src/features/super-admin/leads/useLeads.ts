import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import adminApi from "../../../services/adminApi";
import { useAdminAuthStore } from "../../../store/adminAuthStore";
import {
  type Activity, type Lead, type LeadBoardData, type LeadDetail, type LeadLostReason, type LeadStatus,
  type LoggableActivityType, type PersonRef, currentAdminId, leadStatuses,
} from "./lead.types";

export const PAGE_SIZE = 20;
export type LeadSort = "newest" | "followup" | "lastEnquiry";
export type LeadView = "table" | "board";

export type LeadFilters = {
  search: string; status: string; due: boolean; page: number; assigned: string;
  source: string; district: string; hot: boolean; sort: LeadSort; view: LeadView;
};

/** All filters live in the URL so links/back button/refresh keep the view. */
export function useLeadFilters() {
  const [params, setParams] = useSearchParams();
  const filters: LeadFilters = useMemo(() => {
    const sort = params.get("sort");
    return {
      search: params.get("search") || "",
      status: params.get("status") || "",
      due: params.get("due") === "true",
      page: Math.max(1, Number(params.get("page")) || 1),
      assigned: params.get("assigned") || "",
      source: params.get("source") || "",
      district: params.get("district") || "",
      hot: params.get("hot") === "true",
      sort: sort === "followup" || sort === "lastEnquiry" ? sort : "newest",
      view: params.get("view") === "board" ? "board" : "table",
    };
  }, [params]);

  const update = useCallback((changes: Record<string, string | boolean | number | null | undefined>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, raw] of Object.entries(changes)) {
        const value = raw === true ? "true" : raw === false || raw == null ? "" : String(raw);
        // Defaults are left out of the URL so it stays short and shareable.
        if (!value || (key === "sort" && value === "newest") || (key === "view" && value === "table") || (key === "page" && value === "1")) next.delete(key);
        else next.set(key, value);
      }
      if (!("page" in changes)) next.delete("page");
      return next;
    });
  }, [setParams]);

  const reset = useCallback(() => setParams((prev) => {
    const next = new URLSearchParams();
    const view = prev.get("view");
    if (view) next.set("view", view);
    return next;
  }), [setParams]);

  return { filters, update, reset };
}

/** Query params shared by list / board / CSV export. */
export function filterParams(f: LeadFilters, mode: "list" | "board" | "export") {
  const p: Record<string, string | number | boolean> = {};
  if (f.search) p.search = f.search;
  if (f.assigned) p.assigned = f.assigned;
  if (f.source) p.source = f.source;
  if (f.district) p.district = f.district;
  if (f.hot) p.hot = true;
  if (mode !== "board") {
    if (f.status) p.status = f.status;
    if (f.due) p.due = true;
    if (f.sort !== "newest") p.sort = f.sort;
  }
  if (mode === "list") { p.page = f.page; p.pageSize = PAGE_SIZE; }
  return p;
}

type Loadable<T> = { data: T; loading: boolean; error: boolean; reload: () => void };

export function useLeadList(filters: LeadFilters, refresh: number, enabled: boolean) {
  const [state, setState] = useState<{ rows: Lead[]; total: number }>({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify(filterParams(filters, "list"));
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true); setError(false);
    adminApi.get("/super/leads", { params: JSON.parse(key), signal: controller.signal })
      .then((res) => setState({ rows: res.data.data ?? [], total: res.data.total ?? 0 }))
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key, refresh, retry, enabled]);
  /** Optimistic in-place row edit (stage change from the table). */
  const patchRow = useCallback((id: number, change: Partial<Lead>) =>
    setState((s) => ({ ...s, rows: s.rows.map((r) => r.id === id ? { ...r, ...change } : r) })), []);
  return { ...state, loading, error, patchRow, reload: () => setRetry((v) => v + 1) };
}

const emptyBoard = (): LeadBoardData => ({
  data: Object.fromEntries(leadStatuses.map((s) => [s, []])) as unknown as Record<LeadStatus, Lead[]>,
  counts: Object.fromEntries(leadStatuses.map((s) => [s, 0])) as Record<LeadStatus, number>,
});

export function useLeadBoard(filters: LeadFilters, refresh: number, enabled: boolean) {
  const [board, setBoard] = useState<LeadBoardData>(emptyBoard);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify(filterParams(filters, "board"));
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true); setError(false);
    adminApi.get("/super/leads/board", { params: JSON.parse(key), signal: controller.signal })
      .then((res) => {
        const base = emptyBoard();
        setBoard({ data: { ...base.data, ...(res.data.data ?? {}) }, counts: { ...base.counts, ...(res.data.counts ?? {}) } });
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key, refresh, retry, enabled]);
  return { board, setBoard, loading, error, reload: () => setRetry((v) => v + 1) };
}

export function useAssignees(): Loadable<PersonRef[]> {
  const [data, setData] = useState<PersonRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(false);
    adminApi.get("/super/leads/assignees", { signal: controller.signal })
      .then((res) => setData(res.data.data ?? []))
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);
  return { data, loading, error, reload: () => setRetry((v) => v + 1) };
}

export function useLeadDetail(id: number | null, refresh: number) {
  const [data, setData] = useState<LeadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true); setError(false);
    adminApi.get(`/super/leads/${id}`, { signal: controller.signal })
      .then((res) => setData(res.data.data))
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, refresh, retry]);
  return { data, setData, loading, error, reload: () => setRetry((v) => v + 1) };
}

export function useMyAdminId() {
  const storeId = useAdminAuthStore((s) => s.admin?.id);
  const token = useAdminAuthStore((s) => s.token);
  return useMemo(() => currentAdminId(storeId, token), [storeId, token]);
}

// ---------------- mutations ----------------
export type LeadPatch = { status?: LeadStatus; lostReason?: LeadLostReason; lostNote?: string | null; followUpAt?: string | null; assignedToId?: number | null };

export const patchLead = (id: number, body: LeadPatch) =>
  adminApi.patch(`/super/leads/${id}`, body).then((res) => res.data.data as Lead);

export const logActivity = (id: number, type: LoggableActivityType, body?: string) =>
  adminApi.post(`/super/leads/${id}/activities`, body ? { type, body } : { type }).then((res) => res.data.data as Activity);

export async function downloadLeadsCsv(filters: LeadFilters) {
  const res = await adminApi.get("/super/leads/export.csv", { params: filterParams(filters, "export"), responseType: "blob" });
  const disposition = String(res.headers?.["content-disposition"] || "");
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const name = match ? decodeURIComponent(match[1]) : `leads-${today}.csv`;
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
