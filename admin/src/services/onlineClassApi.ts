import api, { cachedGet } from "./api";
import type {
  AttendanceResponse,
  CreateBody,
  CreateResponse,
  FormOptions,
  MarkableStatus,
  MaterialDTO,
  MaterialKind,
  OnlineClassDetail,
  OnlineClassDTO,
  OnlineClassListResponse,
  OnlineClassStats,
  OnlineClassTab,
  PreviewResponse,
  RecordingsResponse,
  ReportResponse,
  UpdateBody,
} from "../features/online-class/onlineClass.types";

/** অনলাইন ক্লাস admin API (`/api/online-classes`) - see .design-scratch/online-class/API.md. */

const BASE = "/online-classes";

/** The API wraps payloads as `{ success, message, data }`; tolerate a bare body too. */
function unwrap<T>(body: unknown): T {
  const outer = body as { data?: unknown } | null;
  return (outer && typeof outer === "object" && "data" in outer ? outer.data : body) as T;
}

export type ListParams = {
  tab: OnlineClassTab;
  class_id?: number;
  teacher_id?: number;
  q?: string;
  page?: number;
  limit?: number;
  /** Topbar session scope: "active" | "all" | session id (backend default: all). */
  session?: string;
};

const FORM_OPTIONS_TTL_MS = 60_000;

export const onlineClassApi = {
  formOptions: async (): Promise<FormOptions> => {
    const res = await cachedGet(`${BASE}/form-options`, undefined, FORM_OPTIONS_TTL_MS);
    const data = unwrap<FormOptions>(res.data);
    return { classes: data?.classes ?? [], teachers: data?.teachers ?? [] };
  },

  /** `silent` = background auto-refresh: no error toast. */
  stats: async (silent = false, session?: string): Promise<OnlineClassStats> => {
    const res = await api.get(`${BASE}/stats`, { silent, params: session ? { session } : undefined });
    return unwrap<OnlineClassStats>(res.data);
  },

  list: async (params: ListParams, silent = false): Promise<OnlineClassListResponse> => {
    const res = await api.get(BASE, { params, silent });
    const data = unwrap<Partial<OnlineClassListResponse>>(res.data);
    return {
      items: Array.isArray(data?.items) ? data.items : [],
      counts: { today: 0, upcoming: 0, past: 0, cancelled: 0, ...(data?.counts ?? {}) },
      total: Number(data?.total ?? 0),
      page: Number(data?.page ?? params.page ?? 1),
      limit: Number(data?.limit ?? params.limit ?? 20),
    };
  },

  preview: async (body: CreateBody, signal?: AbortSignal): Promise<PreviewResponse> => {
    const res = await api.post(`${BASE}/preview`, body, { silent: true, signal });
    const data = unwrap<Partial<PreviewResponse>>(res.data);
    return {
      count: Number(data?.count ?? 0),
      dates: Array.isArray(data?.dates) ? data.dates : [],
      conflicts: Array.isArray(data?.conflicts) ? data.conflicts : [],
    };
  },

  create: async (body: CreateBody): Promise<CreateResponse> => {
    const res = await api.post(BASE, body);
    return unwrap<CreateResponse>(res.data);
  },

  get: async (id: number): Promise<OnlineClassDetail> => {
    const res = await api.get(`${BASE}/${id}`);
    const data = unwrap<OnlineClassDetail>(res.data);
    return { ...data, materials: Array.isArray(data?.materials) ? data.materials : [] };
  },

  update: async (id: number, body: UpdateBody): Promise<OnlineClassDTO> => {
    const res = await api.patch(`${BASE}/${id}`, body);
    return unwrap<OnlineClassDTO>(res.data);
  },

  cancel: async (id: number, body: { apply_to_series?: boolean; notify?: boolean }): Promise<{ cancelled: number }> => {
    const res = await api.post(`${BASE}/${id}/cancel`, body);
    return unwrap<{ cancelled: number }>(res.data);
  },

  restore: async (id: number): Promise<OnlineClassDTO> => {
    const res = await api.post(`${BASE}/${id}/restore`, {});
    return unwrap<OnlineClassDTO>(res.data);
  },

  /** apply_to_series travels as a query param; returns `{ deleted }`. */
  remove: async (id: number, opts: { apply_to_series?: boolean } = {}): Promise<{ deleted: number }> => {
    const res = await api.delete(`${BASE}/${id}`, { params: opts.apply_to_series ? { apply_to_series: true } : undefined });
    return unwrap<{ deleted: number }>(res.data);
  },

  attendance: async (id: number, silent = false): Promise<AttendanceResponse> => {
    const res = await api.get(`${BASE}/${id}/attendance`, { silent });
    const data = unwrap<Partial<AttendanceResponse>>(res.data);
    return {
      summary: { total: 0, present: 0, late: 0, absent: 0, pending: 0, ...(data?.summary ?? {}) },
      rows: Array.isArray(data?.rows) ? data.rows : [],
    };
  },

  saveAttendance: async (
    id: number,
    rows: { student_id: number; status: MarkableStatus }[],
  ): Promise<AttendanceResponse> => {
    const res = await api.put(`${BASE}/${id}/attendance`, { rows });
    const data = unwrap<Partial<AttendanceResponse>>(res.data);
    return {
      summary: { total: 0, present: 0, late: 0, absent: 0, pending: 0, ...(data?.summary ?? {}) },
      rows: Array.isArray(data?.rows) ? data.rows : [],
    };
  },

  notifyAbsent: async (id: number): Promise<{ sent: number; skipped: number }> => {
    const res = await api.post(`${BASE}/${id}/notify-absent`, {}, { skipSmsToast: true });
    return unwrap<{ sent: number; skipped: number }>(res.data);
  },

  saveRecording: async (id: number, recording_url: string | null): Promise<OnlineClassDTO> => {
    const res = await api.patch(`${BASE}/${id}/recording`, { recording_url });
    return unwrap<OnlineClassDTO>(res.data);
  },

  addMaterial: async (
    id: number,
    body: { kind: MaterialKind; title: string; url?: string; body?: string; file_size?: number },
  ): Promise<MaterialDTO> => {
    const res = await api.post(`${BASE}/${id}/materials`, body);
    return unwrap<MaterialDTO>(res.data);
  },

  removeMaterial: async (id: number, materialId: number) => {
    await api.delete(`${BASE}/${id}/materials/${materialId}`);
  },

  recordings: async (params: { class_id?: number; q?: string; page?: number; session?: string }): Promise<RecordingsResponse> => {
    const res = await api.get(`${BASE}/recordings`, { params });
    const data = unwrap<Partial<RecordingsResponse>>(res.data);
    return {
      items: (Array.isArray(data?.items) ? data.items : []).map((item) => ({
        ...item,
        materials: Array.isArray(item.materials) ? item.materials : [],
      })),
      total: Number(data?.total ?? 0),
    };
  },

  report: async (params: { from: string; to: string; class_id?: number; session?: string }): Promise<ReportResponse> => {
    const res = await api.get(`${BASE}/report`, { params });
    const data = unwrap<Partial<ReportResponse>>(res.data);
    return {
      by_class: Array.isArray(data?.by_class) ? data.by_class : [],
      by_teacher: Array.isArray(data?.by_teacher) ? data.by_teacher : [],
      by_student: Array.isArray(data?.by_student) ? data.by_student : undefined,
    };
  },
};
