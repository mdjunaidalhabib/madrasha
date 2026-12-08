import { useEffect, useState } from "react";
import { useAuthStore } from "../../../store/authStore";
import { hasPermission } from "../../../utils/permissions";
import type { ClassState } from "../onlineClass.types";

/** Ticking clock (ms) - drives countdown chips and the live strip. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function useOnlineClassPerms() {
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  return {
    canManage: hasPermission(user, permissions, "online_class.manage"),
    canAttendance: hasPermission(user, permissions, "online_class.attendance"),
  };
}

/** Timeline dot colours per state (list page "today" agenda). */
export function stateDotClass(state: ClassState): string {
  return {
    LIVE: "bg-emerald-500 ring-emerald-100 dark:ring-emerald-950",
    SOON: "bg-amber-500 ring-amber-100 dark:ring-amber-950",
    SCHEDULED: "bg-white ring-slate-200 border-2 border-teal-500 dark:bg-slate-900 dark:ring-slate-800",
    ENDED: "bg-slate-300 ring-slate-100 dark:bg-slate-600 dark:ring-slate-800",
    CANCELLED: "bg-rose-400 ring-rose-100 dark:ring-rose-950",
  }[state];
}

