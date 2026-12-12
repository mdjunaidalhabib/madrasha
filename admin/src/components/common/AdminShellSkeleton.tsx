import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useUIStore } from "../../store/uiStore";
import DashboardSkeleton from "../../features/dashboard/DashboardSkeleton";

// ড্যাশবোর্ডে বুট শেলের ভেতরেও ড্যাশবোর্ডের skeleton - পরে Suspense/ডেটা
// লোডেও ঠিক এটাই থাকে। Router-এর বাইরেও রেন্ডার হয়, তাই window.location।
function isDashboardPath() {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path === "" || path.endsWith("/dashboard");
}

/*
 * One loading picture for the whole admin boot: the domain lookup, the plan
 * check, the sidebar request and the first page chunk all show this same
 * layout, so a reload goes skeleton -> real panel in one step instead of
 * text -> white spinner -> skeleton -> white spinner -> menu.
 * No text on purpose: the UI font (font-display: block) may still be loading.
 */

/** Menu rows, also used by Sidebar while /sidebar is in flight. */
export function SidebarNavSkeleton({ collapsed = false, rows = 9 }: { collapsed?: boolean; rows?: number }) {
  const widths = ["w-3/4", "w-2/3", "w-4/5", "w-1/2", "w-3/4", "w-3/5", "w-2/3", "w-4/5", "w-1/2"];
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex min-h-10 items-center gap-2.5 px-3 py-1.5">
          <Skeleton className="h-[18px] w-[18px] shrink-0 rounded-md" />
          {!collapsed && <Skeleton className={`h-4 ${widths[i % widths.length]}`} />}
        </div>
      ))}
    </div>
  );
}

/** Generic page body: also the Suspense fallback while a page chunk downloads. */
export function PageContentSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4" role="status" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="mt-3 h-7 w-2/3" />
          </div>
        ))}
      </div>
      <div className="flex-1 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <Skeleton className="h-5 w-48" />
        <div className="mt-5 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className={`h-4 ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AdminShellSkeleton() {
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  return (
    <div className="admin-panel flex h-screen overflow-hidden bg-slate-50 supports-[height:100dvh]:h-dvh dark:bg-slate-950">
      <aside
        className={`admin-sidebar hidden h-full shrink-0 flex-col border-e bg-white dark:bg-slate-900 md:flex ${collapsed ? "w-16" : "w-64"}`}
      >
        <div className="admin-shell-header flex shrink-0 items-center gap-2 border-b border-t-2 border-teal-200 border-t-teal-600 bg-white p-3 dark:border-teal-900 dark:border-t-teal-400 dark:bg-slate-900">
          <Skeleton className={`${collapsed ? "h-10 w-10" : "h-12 w-12"} shrink-0 rounded-full`} />
          {!collapsed && <Skeleton className="h-6 flex-1" />}
        </div>
        <div className="app-sidebar-nav min-h-0 flex-1 overflow-hidden">
          <SidebarNavSkeleton collapsed={collapsed} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="admin-shell-header flex h-24 w-full shrink-0 items-center gap-3 border-teal-200 border-t-teal-600 bg-white px-3 dark:border-teal-900 dark:border-t-teal-400 dark:bg-slate-900 md:border-b md:border-t-2 md:ps-24 md:pe-6">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full md:hidden" />
          <Skeleton className="h-7 w-1/2 max-w-md" />
          <div className="ms-auto hidden items-center gap-2 md:flex">
            <Skeleton className="h-9 w-28 rounded-full" />
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </div>
        <main className="flex flex-1 flex-col overflow-hidden px-4 pb-4 pt-2 md:px-6 md:pb-6 md:pt-4">
          <div className="mb-4 flex items-center justify-between">
            <Skeleton className="h-5 w-56" />
            <Skeleton className="hidden h-8 w-52 rounded-full md:block" />
          </div>
          {isDashboardPath() ? <DashboardSkeleton /> : <PageContentSkeleton />}
        </main>
      </div>
    </div>
  );
}
