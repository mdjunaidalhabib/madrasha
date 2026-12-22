export const SIDEBAR_MUHTAMIM_ROLE = "MUHTAMIM";
export const SIDEBAR_SUPER_ADMIN_ROLE = "SUPER_ADMIN";

/**
 * Which permission-key prefixes unlock a given sidebar module for a
 * non-MUHTAMIM/non-SUPER_ADMIN role. A module is visible/enabled the moment
 * the user's granted permission keys contain at least one key that equals or
 * starts with one of its prefixes. An empty array means "always visible,
 * regardless of permissions" (e.g. the dashboard).
 *
 * This replaces the old hardcoded 4-role table, which only ever restricted
 * TALIMAT/ACCOUNTANT and let every custom role fall through to "see
 * everything" — the real fix is driving this off the user's actual granted
 * permissions (same RolePermission rows the backend route guards check),
 * so any custom role is correctly restricted too.
 */
export const MODULE_PERMISSION_PREFIXES: Record<string, string[]> = {
  dashboard: [],
  ihtemam: ["students.approve_admission", "fee.", "activity."],
  teacher_staff: ["teachers.", "staff."],
  reports: ["reports."],
  talimat: [
    "talimat.",
    "teachers.",
    "exam.",
    "result.",
    "routine.",
    "document_templates.",
    "students.session",
    "students.promote",
  ],
  accounts: ["accounts.", "payroll."],
  students: ["students."],
  fee: ["fee."],
  attendance: ["attendance.", "attendance_device."],
  communication: ["notifications.", "billing."],
  library: ["library."],
  online_class: ["online_class."],
  donor_member: ["donor_member."],
  settings: ["settings.", "roles.manage", "users.", "website.manage"],
  website: ["website.manage"],
};

/**
 * দাতা সদস্য sidebar children → any-of permission keys that show them to a
 * non-MUHTAMIM/non-SUPER_ADMIN role (the module itself is unlocked by any
 * "donor_member." key above). "my" (আমার আদায়) is the আদায়কারী page, shown
 * with donor_member.own. Unknown keys stay visible.
 */
export const DONOR_MEMBER_FEATURE_PERMISSIONS: Record<string, string[]> = {
  list: ["donor_member.read"],
  collect: ["donor_member.collect"],
  my: ["donor_member.own"],
  dues_report: ["donor_member.read"],
  collection_report: ["donor_member.read"],
  collectors_report: ["donor_member.read"],
  receipt_audit: ["donor_member.read"],
  collectors: ["donor_member.manage"],
  areas: ["donor_member.manage"],
  receipt_books: ["donor_member.manage"],
  reminders: ["donor_member.manage"],
  types: ["donor_member.manage"],
  // Phase 3: অনলাইন আবেদন is an office job (never own-only), পোর্টাল + আমদানি are settings.
  claims: ["donor_member.collect"],
  portal: ["donor_member.manage"],
  import: ["donor_member.manage"],
};

/** Phase 2 দাতা সদস্য menus surfaced before the seed adds their ModuleFeature rows. */
/**
 * দাতা সদস্য sidebar groups (owner's request: "settings-style" grouping). After
 * the per-permission filter the module shows ONE entry per group; the group's
 * pages sit behind an inner menu in admin (features/donor-member/donorHubs.ts -
 * keep both lists in sync). "list" stays its own entry. A group appears when
 * the role can see at least one of its pages; its badge = sum of the pages'.
 */
export const DONOR_MEMBER_SIDEBAR_HUBS: { key: string; label: string; sortOrder: number; members: string[] }[] = [
  { key: "hub_collection", label: "চাঁদা আদায়", sortOrder: 2, members: ["collect", "claims", "my"] },
  { key: "hub_field", label: "আদায়কারী ও রসিদ বই", sortOrder: 3, members: ["collectors", "receipt_books"] },
  { key: "hub_reports", label: "রিপোর্ট", sortOrder: 4, members: ["dues_report", "collection_report", "collectors_report", "receipt_audit"] },
  { key: "hub_settings", label: "সেটিংস", sortOrder: 5, members: ["types", "areas", "reminders", "portal", "import"] },
];

export const DONOR_MEMBER_FALLBACK_FEATURES: { key: string; label: string; sortOrder: number }[] = [
  { key: "my", label: "আমার আদায়", sortOrder: 3 },
  { key: "collectors_report", label: "আদায়কারী রিপোর্ট", sortOrder: 6 },
  { key: "receipt_audit", label: "রসিদ অডিট", sortOrder: 7 },
  { key: "collectors", label: "আদায়কারী", sortOrder: 8 },
  { key: "areas", label: "এলাকা", sortOrder: 9 },
  { key: "receipt_books", label: "রসিদ বই", sortOrder: 10 },
  { key: "reminders", label: "রিমাইন্ডার SMS", sortOrder: 11 },
  // Phase 3
  { key: "claims", label: "অনলাইন আবেদন", sortOrder: 13 },
  { key: "portal", label: "সদস্য পোর্টাল", sortOrder: 14 },
  { key: "import", label: "পুরনো দাতা আমদানি", sortOrder: 15 },
];
