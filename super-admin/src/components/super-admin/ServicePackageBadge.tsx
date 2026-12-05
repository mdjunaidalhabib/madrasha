import { Globe2, LayoutGrid } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { normalizeServicePackage, type ServicePackage } from "../../services/superAdminApi";
import { servicePackageText } from "./servicePackage.text";

/** Pill naming an institution's service package: globe "Website" vs grid "Full". */
export default function ServicePackageBadge({
  value,
  className = "",
}: {
  value?: ServicePackage | string | null;
  className?: string;
}) {
  const t = useText(servicePackageText);
  const pkg = normalizeServicePackage(value);
  const website = pkg === "WEBSITE_ONLY";
  const Icon = website ? Globe2 : LayoutGrid;
  return (
    <span
      title={website ? t.badgeWebsiteTitle : t.badgeFullTitle}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
        website
          ? "bg-cyan-50 text-cyan-700 ring-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:ring-cyan-900"
          : "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-900"
      } ${className}`}
    >
      <Icon size={12} aria-hidden="true" />
      {website ? t.badgeWebsite : t.badgeFull}
    </span>
  );
}
