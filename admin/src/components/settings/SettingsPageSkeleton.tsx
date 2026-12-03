import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { Skeleton, SkeletonAvatar, SkeletonTable, SkeletonText } from "@madrasha/shared-ui/src/components/ui/Skeleton";

/**
 * Loading placeholders for every সেটিংস menu page, each shaped like its own
 * page (same width, header, cards and rows) so nothing jumps when the real
 * content arrives. Used twice per page: as the route's Suspense fallback
 * while the page's code chunk loads (no title yet -> header is skeleton too),
 * and by the page itself while its data loads (real title passed in).
 */
export type SettingsSkeletonVariant =
  | "profile"
  | "branding"
  | "report-design"
  | "app-install"
  | "payment-methods"
  | "users"
  | "roles"
  | "menu-names"
  | "display"
  | "plan"
  | "trash"
  | "about";

const WIDTH: Record<SettingsSkeletonVariant, string> = {
  profile: "max-w-3xl",
  branding: "max-w-6xl",
  "report-design": "max-w-6xl",
  "app-install": "max-w-3xl",
  "payment-methods": "max-w-6xl",
  users: "max-w-6xl",
  roles: "max-w-6xl",
  "menu-names": "max-w-4xl",
  display: "max-w-3xl",
  plan: "max-w-5xl",
  trash: "max-w-6xl",
  about: "max-w-5xl",
};

/** Same frame as SectionCard: title (+ hint) line, then the body. */
function CardShell({ children, hint = true }: { children: ReactNode; hint?: boolean }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-4 space-y-1.5">
        <SkeletonText width="w-40" />
        {hint && <SkeletonText width="w-2/3" className="h-3" />}
      </div>
      {children}
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div className="mb-6 space-y-2.5 border-b border-slate-200/80 pb-5 dark:border-slate-800">
      <Skeleton className="h-7 w-56" />
      <SkeletonText width="w-full max-w-md" className="h-3.5" />
    </div>
  );
}

function FieldRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
          <SkeletonText width="w-24" className="h-3.5" />
          <Skeleton className="h-9 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}

function ListRows({ rows = 5, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          {avatar && <SkeletonAvatar size="h-10 w-10" />}
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonText width={i % 2 ? "w-1/3" : "w-2/5"} />
            <SkeletonText width="w-1/2" className="h-3" />
          </div>
          <Skeleton className="h-8 w-20 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

function Toolbar() {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <Skeleton className="h-9 w-full rounded-lg sm:max-w-xs" />
      <Skeleton className="h-9 w-32 rounded-xl" />
    </div>
  );
}

function OptionTiles() {
  return (
    <div className="space-y-2">
      <SkeletonText width="w-16" className="h-3" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-700">
            <Skeleton className="h-4 w-4 rounded" />
            <SkeletonText width="w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Body({ variant }: { variant: SettingsSkeletonVariant }) {
  switch (variant) {
    case "profile":
      return (
        <>
          <CardShell hint={false}>
            <div className="flex items-center gap-4">
              <SkeletonAvatar size="h-20 w-20" />
              <div className="flex-1 space-y-2">
                <SkeletonText width="w-1/3" />
                <Skeleton className="h-8 w-28 rounded-lg" />
              </div>
            </div>
          </CardShell>
          <CardShell>
            <FieldRows rows={4} />
          </CardShell>
          <CardShell>
            <div className="max-w-sm space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded-lg" />
              ))}
            </div>
          </CardShell>
          <CardShell>
            <ListRows rows={3} />
          </CardShell>
        </>
      );
    case "branding":
      return (
        <>
          <CardShell>
            <FieldRows rows={4} />
          </CardShell>
          <CardShell hint={false}>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square w-full rounded-xl" />
              ))}
            </div>
          </CardShell>
          <CardShell hint={false}>
            <Skeleton className="h-40 w-full rounded-xl" />
          </CardShell>
        </>
      );
    case "report-design":
      return (
        <>
          <CardShell>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <FieldRows rows={5} />
              <Skeleton className="h-72 w-full rounded-xl" />
            </div>
          </CardShell>
          <CardShell>
            <FieldRows rows={3} />
          </CardShell>
        </>
      );
    case "app-install":
      return (
        <CardShell>
          <div className="flex items-center gap-4">
            <Skeleton className="h-16 w-16 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <SkeletonText width="w-1/3" />
              <SkeletonText width="w-2/3" className="h-3" />
            </div>
          </div>
          <Skeleton className="mt-5 h-10 w-44 rounded-xl" />
        </CardShell>
      );
    case "payment-methods":
      return (
        <CardShell>
          <ListRows rows={4} />
        </CardShell>
      );
    case "users":
    case "roles":
      return (
        <>
          <Toolbar />
          <CardShell hint={false}>
            <ListRows rows={6} avatar={variant === "users"} />
          </CardShell>
        </>
      );
    case "menu-names":
      return (
        <CardShell hint={false}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-9 flex-1 rounded-lg" />
            <Skeleton className="h-9 w-40 rounded-lg" />
          </div>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 9 }).map((_, i) => (
              <div
                key={i}
                className={`grid grid-cols-1 items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2rem] ${
                  i % 4 === 0 ? "" : "sm:ps-5"
                }`}
              >
                <SkeletonText width={i % 4 === 0 ? "w-2/3" : "w-1/2"} />
                <Skeleton className="h-8 w-full rounded-lg" />
                <Skeleton className="h-8 w-full rounded-lg" />
                <span />
              </div>
            ))}
          </div>
        </CardShell>
      );
    case "display":
      return (
        <>
          {Array.from({ length: 2 }).map((_, i) => (
            <CardShell key={i}>
              <div className="space-y-5">
                <OptionTiles />
                <OptionTiles />
              </div>
            </CardShell>
          ))}
        </>
      );
    case "plan":
      return (
        <>
          <Skeleton className="h-40 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <CardShell key={i} hint={false}>
                <Skeleton className="h-7 w-24" />
              </CardShell>
            ))}
          </div>
          <CardShell>
            <Skeleton className="h-3 w-full rounded-full" />
          </CardShell>
        </>
      );
    case "trash":
      return (
        <>
          <div className="flex gap-4 border-b border-gray-200 pb-2 dark:border-slate-800">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-5 w-20" />
            ))}
          </div>
          <SkeletonTable rows={5} columns={4} />
        </>
      );
    case "about":
      return (
        <>
          <Skeleton className="h-48 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <CardShell key={i}>
                <SkeletonText width="w-3/4" />
              </CardShell>
            ))}
          </div>
        </>
      );
  }
}

export default function SettingsPageSkeleton({
  variant,
  title,
  subtitle,
}: {
  variant: SettingsSkeletonVariant;
  /** Real page title once the page's own code has loaded; omitted = skeleton header. */
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className={`mx-auto w-full ${WIDTH[variant]} space-y-6`} aria-busy="true">
      {title ? <PageHeader title={title} subtitle={subtitle} /> : <HeaderSkeleton />}
      <Body variant={variant} />
    </div>
  );
}

const PATH_VARIANT: Record<string, SettingsSkeletonVariant> = {
  profile: "profile",
  branding: "branding",
  "report-design": "report-design",
  "app-install": "app-install",
  "payment-methods": "payment-methods",
  users: "users",
  roles: "roles",
  "menu-names": "menu-names",
  display: "display",
  plan: "plan",
  trash: "trash",
  about: "about",
};

/** Skeleton for whichever /settings/* page the URL points at. */
export function SettingsRouteSkeleton() {
  const { pathname } = useLocation();
  const key = pathname.replace(/^\/settings\/?/, "").split("/")[0] || "profile";
  return <SettingsPageSkeleton variant={PATH_VARIANT[key] ?? "profile"} />;
}

/** Fallback while SettingsLayout itself loads: the menu column + the page skeleton. */
export function SettingsLayoutSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-24" aria-busy="true">
      <div className="hidden space-y-2 lg:block">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full rounded-md" />
        ))}
      </div>
      <Skeleton className="h-11 w-full rounded-md lg:hidden" />
      <div className="min-w-0 max-w-4xl">
        <SettingsRouteSkeleton />
      </div>
    </div>
  );
}
