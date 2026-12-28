import { NavLink, Outlet } from "react-router-dom";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { prefetchAdminRoute } from "../../app/routePrefetch";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { notificationsText } from "./notifications.text";

/** Same gate as the teacher-messages route in router.tsx (any one is enough). */
const TEACHER_MESSAGES_PERMISSIONS = ["notifications.read", "notifications.send"];

/**
 * "পাঠানোর ইতিহাস": one sidebar entry, two tabs - the office's own SMS/email
 * log and the messages teachers sent to guardians from their portal. A
 * pathless layout route, so both page URLs stay the same. The width lives here
 * (same as the other SMS pages), so both tabs always match.
 */
export default function NotificationHistoryLayout() {
  const t = useText(notificationsText);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canSeeTeacherMessages = TEACHER_MESSAGES_PERMISSIONS.some((p) => hasPermission(user, permissions, p));

  const tabs = [
    { path: "communication/history", label: t.tabAllSends },
    ...(canSeeTeacherMessages ? [{ path: "communication/teacher-messages", label: t.tabTeacherMessages }] : []),
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 sm:p-4 md:p-6">
      <div className="mx-auto max-w-3xl">
        {tabs.length > 1 && (
          <nav aria-label={t.sendHistory} className="mb-4 flex gap-x-1 border-b border-slate-200 dark:border-slate-700">
            {tabs.map((tab) => (
              <NavLink
                key={tab.path}
                to={`/${tab.path}`}
                onMouseEnter={() => prefetchAdminRoute(tab.path)}
                onFocus={() => prefetchAdminRoute(tab.path)}
                className={({ isActive }) =>
                  `border-b-2 px-3 py-2.5 text-center max-sm:flex-1 sm:whitespace-nowrap sm:px-4 text-sm font-medium transition ${
                    isActive
                      ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300"
                      : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
        )}
        <Outlet />
      </div>
    </div>
  );
}
