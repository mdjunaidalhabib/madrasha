import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useDocumentsAccess } from "./documentsAccess";

/** Route guard for /reports/documents - see useDocumentsAccess. */
export default function DocumentsAccessGuard({ children }: { children: ReactNode }) {
  const { allowed } = useDocumentsAccess();
  if (!allowed) return <Navigate to="/unauthorized" replace />;
  return <>{children}</>;
}
