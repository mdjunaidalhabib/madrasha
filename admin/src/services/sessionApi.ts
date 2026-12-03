import api from "./api";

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
  create: (payload: { name: string; start_date: string; end_date: string; is_active?: boolean; division_id?: number | null }) =>
    api.post("/sessions", payload),
  update: (id: number, payload: Record<string, unknown>) => api.put(`/sessions/${id}`, payload),
  setCurrent: (id: number) => api.patch(`/sessions/${id}/set-current`, {}),
  setAdmission: (id: number, open: boolean) => api.patch(`/sessions/${id}/admission`, { open }),
  remove: (id: number) => api.delete(`/sessions/${id}`),
  removeUnusedFeeStructures: (id: number) => api.delete(`/sessions/${id}/unused-fee-structures`),
};
