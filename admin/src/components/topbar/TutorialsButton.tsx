import { Link, useLocation } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { prefetchAdminRoute } from "../../app/routePrefetch";
import { shellText } from "./shell.text";

/** Topbar / mobile-drawer shortcut to the টিউটোরিয়াল ভিডিও page. */
export default function TutorialsButton({ className = "", onNavigate }: { className?: string; onNavigate?: () => void }) {
  const t = useText(shellText);
  const active = useLocation().pathname.replace(/\/+$/, "") === "/tutorials";

  return (
    <Link
      to="/tutorials"
      onClick={onNavigate}
      onMouseEnter={() => prefetchAdminRoute("/tutorials")}
      onFocus={() => prefetchAdminRoute("/tutorials")}
      aria-label={t.tutorials}
      title={t.tutorials}
      aria-current={active ? "page" : undefined}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 ${
        active ? "!border-teal-500 !bg-teal-600 !text-white" : ""
      } ${className}`}
    >
      <GraduationCap size={17} />
    </Link>
  );
}
