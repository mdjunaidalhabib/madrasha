import { ExternalLink } from "lucide-react";
import { useLang } from "@madrasha/shared-ui/src/i18n";
import { getPublicWebsiteBaseUrl } from "../../services/publicWebsiteUrl";

export default function InstitutionWebsiteLink({
  slug,
  iconOnly = false,
  className,
}: {
  slug: string;
  iconOnly?: boolean;
  /** Replaces the default quiet link look, e.g. to match a toolbar's buttons. */
  className?: string;
}) {
  const lang = useLang();
  const baseUrl = getPublicWebsiteBaseUrl();

  if (!slug) return null;
  const label = lang === "bn" ? "ওয়েবসাইট দেখুন" : "View website";

  return (
    <a
      href={`${baseUrl.replace(/\/+$/, "")}/m/${encodeURIComponent(slug)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={className ?? `inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300 ${iconOnly ? "h-7 w-7" : "px-2 py-1.5"}`}
    >
      {!iconOnly && <span className="truncate">{label}</span>}
      <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
    </a>
  );
}
