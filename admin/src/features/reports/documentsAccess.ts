import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";

/** Report permissions that open the full documents page (same list as before). */
export const DOCUMENTS_REPORT_PERMISSIONS = ["reports.read", "reports.student", "reports.academic"];

const hasModule = (modules: unknown[] | undefined, key: string) =>
  (modules ?? []).some((m: any) => (typeof m === "string" ? m === key : m?.key === key || m?.key_name === key));

/**
 * Who may open /reports/documents:
 *  - full: reports module + any report permission → every document (as before)
 *  - donorOnly: no report access, but donor_member module + donor_member.read →
 *    only the দাতা সদস্য আইডি কার্ড entry (e.g. an accountant without reports.*).
 */
export function useDocumentsAccess() {
  const modules = useAuthStore((s) => s.modules);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const full =
    hasModule(modules, "reports") && DOCUMENTS_REPORT_PERMISSIONS.some((p) => hasPermission(user, permissions, p));
  const donor = hasModule(modules, "donor_member") && hasPermission(user, permissions, "donor_member.read");
  return { full, donorOnly: !full && donor, allowed: full || donor };
}
