import { Navigate } from "react-router-dom";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";

export default function TeacherAuthGuard({ children }: { children: JSX.Element }) {
  const token = useTeacherAuthStore((s) => s.token);
  const teacher = useTeacherAuthStore((s) => s.teacher);
  const base = getTenantTeacherBase(useTenantSlug());

  if (!token) return <Navigate to={`${base}/login`} replace />;
  if (teacher?.mustChangePassword) return <Navigate to={`${base}/change-password`} replace />;
  return children;
}
