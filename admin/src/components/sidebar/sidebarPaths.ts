import { DONOR_HUB_ROUTE_PREFIXES } from "../../features/donor-member/donorHubs";
// Shared between Sidebar.tsx (nav links) and Breadcrumbs (page trail) so the
// route-path mapping for a sidebar module/child key only lives in one place.

import type { SidebarItem, SidebarChildItem } from "../../store/sidebarStore";

export const MODULE_PATHS: Record<string, string> = {
  reports: "reports",
  report: "reports",
  website: "settings/website",
  website_settings: "settings/website",
  online_class: "online-classes",
  donor_member: "donor-members",
};

export const FEATURE_PATHS: Record<string, string> = {
  acadamic_report: "academic-report",
  academic_report: "academic-report",
  student_report: "student_report",
  exam_report: "exam_report",
  teacher_report: "teacher_report",
  pending_fee: "pending-fee",
  overdue_fee: "overdue-fee",
  fee_categories: "fee-categories",
};

// Some sidebar entries (moved here from plain action buttons on the ছাত্র
// তালিকা page) live at routes that don't match their menu's own module path
// (e.g. "promotion" sits under তালিমাত but its route is still students/promotion)
// — these need the full path, not module/childKey.
export const ABSOLUTE_CHILD_PATHS: Record<string, string> = {
  fee_management: "fee-management",
  fee_collection: "fee-collection",
  sessions: "students/sessions",
  routine: "routine",
  exam_rooms: "exam-operations/rooms",
  exam_seat_plan: "exam-operations/seat-plan",
  promotion: "students/promotion",
  attendance_mark: "attendance/mark",
  attendance_devices: "attendance/devices",
  attendance_qr_station: "attendance/qr-station",
  attendance_device_mapping: "attendance/device-mapping",
  attendance_device_today: "attendance/device-today",
  attendance_device_cards: "attendance/device-cards",
  attendance_device_settings: "attendance/device-settings",
  attendance_report: "attendance/report",
  attendance_dashboard: "attendance/dashboard",
  attendance_leaves: "attendance/leaves",
  attendance_sessions: "attendance/sessions",
  attendance_payroll: "attendance/payroll",
  attendance_policy: "attendance/policy",
  payroll: "payroll",
  single_send: "communication/single-send",
  bulk_send: "communication/bulk-send",
  history: "communication/history",
  auto_settings: "communication/auto-settings",
};

// Per-module child routes that don't follow "module/childKey" - keyed by
// `${moduleKey}/${childKey}` because a child key like "list" is too generic to
// remap globally. Student URLs are REST-style: list at /students, admission at
// /students/new (the DB sidebar keys stay "list" / "new_admission").
export const MODULE_CHILD_PATHS: Record<string, string> = {
  "students/list": "students",
  "students/new_admission": "students/new",
  // অনলাইন ক্লাস: list = /online-classes (its prefix also covers /online-classes/:id),
  // create = /online-classes/new; recordings/report follow module/childKey.
  "online_class/list": "online-classes",
  "online_class/create": "online-classes/new",
  // দাতা সদস্য: list = /donor-members (prefix covers /donor-members/:memberNo).
  "donor_member/list": "donor-members",
  "donor_member/collect": "donor-members/collect",
  "donor_member/dues_report": "donor-members/reports/dues",
  "donor_member/collection_report": "donor-members/reports/collection",
  "donor_member/types": "donor-members/types",
  "donor_member/collectors": "donor-members/collectors",
  "donor_member/areas": "donor-members/areas",
  "donor_member/receipt_books": "donor-members/receipt-books",
  "donor_member/reminders": "donor-members/reminders",
  "donor_member/my": "donor-members/my",
  "donor_member/collectors_report": "donor-members/reports/collectors",
  "donor_member/receipt_audit": "donor-members/reports/receipt-audit",
  "donor_member/claims": "donor-members/claims",
  "donor_member/portal": "donor-members/portal",
  "donor_member/import": "donor-members/import",
  // Groups (backend DONOR_MEMBER_SIDEBAR_HUBS) - each opens its first allowed page.
  "donor_member/hub_collection": "donor-members/hub/collection",
  "donor_member/hub_field": "donor-members/hub/field",
  "donor_member/hub_reports": "donor-members/hub/reports",
  "donor_member/hub_settings": "donor-members/hub/settings",
  // "সাধারণ সেটিংস" opens the settings hub (its first visible tab) and stays
  // active on every settings tab; "settings/website" is longer, so it still wins there.
  "settings/profile": "settings",
};

// Child paths that only match exactly - "students" is the list page, but every
// other students/* route (profile, dashboard, admission...) must not light up
// the "শিক্ষার্থী সমূহ" entry via prefix matching.
const EXACT_MATCH_CHILD_PATHS = new Set(["students"]);

// Older routes that open the same page as a sidebar entry living at another
// path (dashboard cards, the admission success modal etc. still link to
// these) - matched as that entry so its menu item/breadcrumb stays active.
const ROUTE_ALIASES: Record<string, string> = {
  "students/admissions/pending": "ihtemam/pending",
  "students/admissions/rejected": "ihtemam/rejected",
  // উপস্থিতি রিপোর্ট hub: the monthly report is part of the one entry.
  "attendance/report": "attendance/dashboard",
  // পাঠানোর ইতিহাস: teacher-portal messages are its second tab.
  "communication/teacher-messages": "communication/history",
  // ডিভাইস উপস্থিতি hub (DeviceAttendanceLayout): one sidebar entry for all five K40 pages.
  "attendance/devices": "attendance/device-today",
  "attendance/device-mapping": "attendance/device-today",
  "attendance/device-cards": "attendance/device-today",
  "attendance/device-settings": "attendance/device-today",
};

// Prefix aliases: a group page and its sub-pages light up the group's entry.
const ROUTE_PREFIX_ALIASES: [string, string][] = DONOR_HUB_ROUTE_PREFIXES;

function prefixAlias(subpath: string): string | undefined {
  let best: [string, string] | undefined;
  for (const pair of ROUTE_PREFIX_ALIASES) {
    const [prefix] = pair;
    if ((subpath === prefix || subpath.startsWith(`${prefix}/`)) && (!best || prefix.length > best[0].length)) best = pair;
  }
  return best?.[1];
}

export function modulePath(key: string) {
  return MODULE_PATHS[key] || key;
}

export function childPath(moduleKey: string, childKey: string) {
  if (ABSOLUTE_CHILD_PATHS[childKey]) return ABSOLUTE_CHILD_PATHS[childKey];
  const moduleChild = MODULE_CHILD_PATHS[`${moduleKey}/${childKey}`];
  if (moduleChild) return moduleChild;
  return `${modulePath(moduleKey)}/${FEATURE_PATHS[childKey] || childKey}`;
}

/**
 * Finds which sidebar module (and, if any, which of its children) the given
 * route subpath (pathname with the admin base already stripped) belongs to.
 *
 * Matching a route to "its" module by checking whether the subpath merely
 * starts with that module's own base path (`modulePath(module.key)`) breaks
 * for every child in ABSOLUTE_CHILD_PATHS above - e.g. "routine" belongs to
 * the তালিমাত module but lives at the top-level "/routine" path, so
 * "/routine".startsWith("talimat") is false even though তালিমাত is exactly
 * the module that should show as active. Checking each child's real,
 * resolved path (via childPath) instead of the module's own prefix is what
 * makes this correct for those remapped children too.
 *
 * When several children match (e.g. "students/admissions" and
 * "students/admissions/pending"), the longest - most specific - path wins, so
 * exactly one sidebar entry is ever active.
 */
export function matchSidebarPath(
  modules: SidebarItem[],
  subpath: string,
): { module: SidebarItem; child: SidebarChildItem | null } | null {
  subpath = ROUTE_ALIASES[subpath] ?? prefixAlias(subpath) ?? subpath;
  let best: { module: SidebarItem; child: SidebarChildItem | null } | null = null;
  let bestLen = -1;

  for (const module of modules) {
    if (module.disabled) continue;

    if (!module.children || module.children.length === 0) {
      const mPath = modulePath(module.key);
      if (subpath === mPath && mPath.length > bestLen) {
        best = { module, child: null };
        bestLen = mPath.length;
      }
      continue;
    }

    for (const child of module.children) {
      if (child.disabled) continue;
      const cPath = childPath(module.key, child.key);
      const matches =
        subpath === cPath || (!EXACT_MATCH_CHILD_PATHS.has(cPath) && subpath.startsWith(`${cPath}/`));
      if (matches && cPath.length > bestLen) {
        best = { module, child };
        bestLen = cPath.length;
      }
    }
  }

  return best;
}
