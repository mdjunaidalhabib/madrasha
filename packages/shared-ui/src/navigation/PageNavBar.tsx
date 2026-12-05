import type { ReactNode } from "react";
import Breadcrumbs, { type BreadcrumbItem } from "../components/ui/Breadcrumbs";
import NavigationController from "./NavigationController";

type Props = {
  breadcrumbs: BreadcrumbItem[];
  /** Extra content on the right of the breadcrumbs (e.g. a date chip). */
  trailing?: ReactNode;
  /** Content placed right after the breadcrumbs, on the same line (e.g. a page search). */
  afterBreadcrumbs?: ReactNode;
  className?: string;
};

/**
 * Breadcrumb row of every app shell. Mobile app shells keep Back / Refresh in
 * their top bar; desktop installed apps use the browser's native controls.
 * This row also mounts
 * NavigationController (history trail + unsaved-changes guard) once per shell.
 */
export default function PageNavBar({ breadcrumbs, trailing, afterBreadcrumbs, className = "" }: Props) {
  return (
    <div className={`flex items-center justify-between gap-2 ${className}`}>
      <NavigationController />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 shrink">
          <Breadcrumbs items={breadcrumbs} />
        </div>
        {afterBreadcrumbs}
      </div>
      {trailing}
    </div>
  );
}
