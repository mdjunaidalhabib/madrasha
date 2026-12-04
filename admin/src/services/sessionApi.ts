import api from "./api";
import type { AxiosRequestConfig } from "axios";

/** Pages that show their own error message pass `{ silent: true }` so the
 * generic interceptor toast doesn't show the same error a second time. */
type Cfg = AxiosRequestConfig;

export interface Session {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  /** Upcoming session that new admissions go into while the current one runs. */
  isAdmissionOpen?: boolean;
  divisionId: number | null;
  /** Set only when the end date has passed and enrolled students are still
   *  in this session (their monthly billing has stopped until promoted). */
  studentsLeftAfterEnd?: number;
  division?: { id: number; name: string | null; nameBn: string | null } | null;
}

export const sessionApi = {
  list: (params?: { activeOnly?: boolean; forAdmission?: boolean; divisionId?: number | null }) =>
    api.get("/sessions", {
      params: {
        ...(params?.activeOnly ? { active_only: "true" } : {}),
        ...(params?.forAdmission ? { for_admission: "true" } : {}),
        ...(params?.divisionId != null ? { division_id: params.divisionId } : {}),
      },
    }),
  create: (payload: { name: string; start_date: string; end_date: string; is_active?: boolean; division_id?: number | null }, cfg?: Cfg) =>
    api.post("/sessions", payload, cfg),
  update: (id: number, payload: Record<string, unknown>, cfg?: Cfg) => api.put(`/sessions/${id}`, payload, cfg),
  setCurrent: (id: number, cfg?: Cfg) => api.patch(`/sessions/${id}/set-current`, {}, cfg),
  setAdmission: (id: number, open: boolean, cfg?: Cfg) => api.patch(`/sessions/${id}/admission`, { open }, cfg),
  remove: (id: number, cfg?: Cfg) => api.delete(`/sessions/${id}`, cfg),
  removeUnusedFeeStructures: (id: number, cfg?: Cfg) => api.delete(`/sessions/${id}/unused-fee-structures`, cfg),
};
