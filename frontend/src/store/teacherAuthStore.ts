import { create } from "zustand";
import { persist } from "zustand/middleware";

export type TeacherUser = {
  id: number;
  name: string | null;
  phone: string;
  photo?: string | null;
  designation?: string | null;
  /** Classes I am class teacher of (from /me; drives the শ্রেণির হাজিরা menu). */
  classTeacherOf?: Array<{ classId: number; className: string; divisionName?: string | null }>;
  mustChangePassword: boolean;
};

export type TeacherAuthPayload = {
  token: string;
  teacher: TeacherUser;
};

type TeacherAuthState = {
  token: string | null;
  teacher: TeacherUser | null;
  setAuth: (data: TeacherAuthPayload) => void;
  updateTeacher: (patch: Partial<TeacherUser>) => void;
  markPasswordChanged: () => void;
  logout: () => void;
};

// Separate from the admin and guardian stores on purpose - a teacher-side 401
// must never clear/redirect another session that lives in the same browser.
export const useTeacherAuthStore = create<TeacherAuthState>()(
  persist(
    (set) => ({
      token: null,
      teacher: null,
      setAuth: (data) => set({ token: data.token, teacher: data.teacher }),
      updateTeacher: (patch) =>
        set((state) => ({ teacher: state.teacher ? { ...state.teacher, ...patch } : state.teacher })),
      markPasswordChanged: () =>
        set((state) => ({
          teacher: state.teacher ? { ...state.teacher, mustChangePassword: false } : state.teacher,
        })),
      logout: () => set({ token: null, teacher: null }),
    }),
    {
      name: "teacher-auth-storage",
      partialize: (state) => ({ token: state.token, teacher: state.teacher }),
    },
  ),
);
