import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import type { BreadcrumbItem } from "@madrasha/shared-ui/src/components/ui/Breadcrumbs";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { shellText } from "./shell.text";
import { resolveRoute } from "./navConfig";

export function useSuperAdminBreadcrumbs(): BreadcrumbItem[] {
  const location = useLocation();
  const t = useText(shellText);

  return useMemo(() => {
    const HOME: BreadcrumbItem = { label: t.home, to: "/dashboard" };
    const path = location.pathname.replace(/\/+$/, "");
    if (path === "/dashboard" || path === "" || path === "/") {
      return [HOME, { label: t.nav.dashboard }];
    }

    const { item, extra } = resolveRoute(path);
    if (extra) {
      return [
        HOME,
        ...(item ? [{ label: t.nav[item.label], to: item.to }] : []),
        { label: t[extra.label] },
      ];
    }
    if (item && item.to === path) return [HOME, { label: t.nav[item.label] }];
    if (item) return [HOME, { label: t.nav[item.label], to: item.to }];
    return [HOME];
  }, [location.pathname, t]);
}
