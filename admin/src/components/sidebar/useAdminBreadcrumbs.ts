import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useSidebarStore } from "../../store/sidebarStore";
import { matchSidebarPath } from "./sidebarPaths";
import type { BreadcrumbItem } from "@madrasha/shared-ui/src/components/ui/Breadcrumbs";
import { useText, useLang } from "@madrasha/shared-ui/src/i18n";
import { sidebarText, sidebarModuleLabel, sidebarChildLabel, pickCustomLabel } from "./sidebar.text";

type CrumbKey = Exclude<keyof typeof sidebarText.bn, "modules" | "children" | "childFallback">;

// Routes that don't have their own sidebar entry (dynamic profile pages,
// the document designer, dashboard before the sidebar API has responded
// yet, unauthorized) get hand-picked crumb(s) here instead. Most need just
// one extra crumb after "হোম"; the settings/* pages below need two (since
// only "সাধারণ সেটিংস" (-> settings/profile) and "ওয়েবসাইট সেটিংস" have real
// sidebar entries to match against - see sidebar.service.ts) to keep the
// same "হোম > সেটিংস > X" trail they had back when every settings page was
// its own sidebar accordion child.
const FALLBACK_LABELS: { test: RegExp; labels: CrumbKey[] }[] = [
  { test: /^students\/[^/]+\/edit$/, labels: ["studentProfile", "edit"] },
  // /students/:id and /students/:id/:tab (profile tabs)
  { test: /^students\/photos$/, labels: ["student", "photoUpload"] },
  { test: /^students\/names$/, labels: ["student", "namesThreeLang"] },
  { test: /^students\/(?!admissions\/|photos$|names$)[^/]+(\/[^/]+)?$/, labels: ["studentProfile"] },
  { test: /^teacher_staff\/teacher\/[^/]+$/, labels: ["teacherProfile"] },
  { test: /^teacher_staff\/staff\/[^/]+$/, labels: ["staffProfile"] },
  { test: /^unauthorized$/, labels: ["unauthorized"] },
  { test: /^settings\/branding$/, labels: ["settings", "branding"] },
  { test: /^settings\/report-design$/, labels: ["settings", "reportDesign"] },
  { test: /^settings\/payment-methods$/, labels: ["settings", "paymentMethods"] },
  { test: /^settings\/users$/, labels: ["settings", "staffManagement"] },
  { test: /^settings\/roles$/, labels: ["settings", "rolesPermissions"] },
  { test: /^settings\/plan$/, labels: ["settings", "plan"] },
  { test: /^settings\/app-install$/, labels: ["settings", "appInstaller"] },
  { test: /^settings\/menu-names$/, labels: ["settings", "menuNames"] },
  { test: /^settings\/display$/, labels: ["settings", "displayLanguage"] },
  { test: /^settings\/trash$/, labels: ["settings", "trash"] },
  { test: /^settings\/about$/, labels: ["settings", "about"] },
  { test: /^tutorials$/, labels: ["tutorials"] },
  // অনলাইন ক্লাস - only used until the sidebar API lists the module.
  { test: /^online-classes$/, labels: ["onlineClasses"] },
  { test: /^online-classes\/new$/, labels: ["onlineClasses", "onlineClassNew"] },
  { test: /^online-classes\/recordings$/, labels: ["onlineClasses", "onlineClassRecordings"] },
  { test: /^online-classes\/report$/, labels: ["onlineClasses", "onlineClassReport"] },
  { test: /^online-classes\/\d+\/edit$/, labels: ["onlineClasses", "edit"] },
  { test: /^online-classes\/\d+$/, labels: ["onlineClasses", "onlineClassDetail"] },
  // দাতা সদস্য - only used until the sidebar API lists the module.
  { test: /^donor-members$/, labels: ["donorMembers"] },
  { test: /^donor-members\/new$/, labels: ["donorMembers", "donorMemberNew"] },
  { test: /^donor-members\/collect$/, labels: ["donorMembers", "donorMemberCollect"] },
  { test: /^donor-members\/reports\/dues$/, labels: ["donorMembers", "donorMemberDuesReport"] },
  { test: /^donor-members\/reports\/collection$/, labels: ["donorMembers", "donorMemberCollectionReport"] },
  { test: /^donor-members\/types$/, labels: ["donorMembers", "donorMemberTypes"] },
  { test: /^donor-members\/areas$/, labels: ["donorMembers", "donorAreas"] },
  { test: /^donor-members\/collectors$/, labels: ["donorMembers", "donorCollectors"] },
  { test: /^donor-members\/collectors\/\d+$/, labels: ["donorMembers", "donorCollectors", "donorCollectorDetail"] },
  { test: /^donor-members\/receipt-books$/, labels: ["donorMembers", "donorReceiptBooks"] },
  { test: /^donor-members\/receipt-books\/\d+$/, labels: ["donorMembers", "donorReceiptBooks", "donorReceiptBookDetail"] },
  { test: /^donor-members\/reminders$/, labels: ["donorMembers", "donorReminders"] },
  { test: /^donor-members\/my$/, labels: ["donorMembers", "donorMyCollection"] },
  { test: /^donor-members\/reports\/collectors$/, labels: ["donorMembers", "donorCollectorsReport"] },
  { test: /^donor-members\/reports\/receipt-audit$/, labels: ["donorMembers", "donorReceiptAudit"] },
  { test: /^donor-members\/claims$/, labels: ["donorMembers", "donorClaims"] },
  { test: /^donor-members\/portal$/, labels: ["donorMembers", "donorPortal"] },
  { test: /^donor-members\/import$/, labels: ["donorMembers", "donorImport"] },
  { test: /^donor-members\/\d+\/edit$/, labels: ["donorMembers", "edit"] },
  { test: /^donor-members\/\d+$/, labels: ["donorMembers", "donorMemberDetail"] },
];

/**
 * Derives "হোম > মডিউল > পেজ" for the current admin-panel route from the
 * same sidebar tree data Sidebar.tsx renders links from, so every page
 * covered by the sidebar gets a correct breadcrumb for free - no per-page
 * wiring needed. Routes with no sidebar entry fall back to FALLBACK_LABELS.
 */
export function useAdminBreadcrumbs(): BreadcrumbItem[] {
  const items = useSidebarStore((s) => s.items);
  const location = useLocation();
  const t = useText(sidebarText);
  const lang = useLang();

  return useMemo(() => {
    const prefix = "/";
    if (!location.pathname.startsWith(prefix)) return [];

    const subpath = location.pathname.slice(prefix.length).replace(/\/+$/, "");
    const home: BreadcrumbItem = { label: t.home, to: "/dashboard" };
    if (!subpath || subpath === "dashboard") return [home, { label: t.dashboard }];

    const match = matchSidebarPath(items, subpath);
    if (match) {
      return match.child
        ? [
            home,
            { label: sidebarModuleLabel(t, match.module.key, match.module.label, pickCustomLabel(match.module.custom_label, lang)) },
            { label: sidebarChildLabel(t, match.module.key, match.child.key, match.child.label, pickCustomLabel(match.child.custom_label, lang)) },
          ]
        : [home, { label: sidebarModuleLabel(t, match.module.key, match.module.label, pickCustomLabel(match.module.custom_label, lang)) }];
    }

    for (const rule of FALLBACK_LABELS) {
      if (rule.test.test(subpath)) return [home, ...rule.labels.map((key) => ({ label: t[key] }))];
    }

    return [home];
  }, [items, location.pathname, t, lang]);
}
