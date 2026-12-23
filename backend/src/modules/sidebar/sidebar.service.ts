import { implicitPermissionKeysForRole, normalizeAppRole } from "../../shared/permissions";
import { Prisma } from "@prisma/client";
import { feeService } from "../fee/fee.service";
import { isWebsiteOnly, WEBSITE_ONLY_MODULES } from "../../shared/subscription/service-package";
import { logActivity } from "../../shared/utils/activity.util";
import { publishSidebarChange } from "./sidebar.events";
import { MenuLabels, sanitizeMenuLabels } from "./sidebar.labels";
import { sidebarRepository, SidebarRepository } from "./sidebar.repository";
import { SidebarChildItem, SidebarModuleItem } from "./sidebar.types";
import {
  SIDEBAR_MUHTAMIM_ROLE,
  SIDEBAR_SUPER_ADMIN_ROLE,
  MODULE_PERMISSION_PREFIXES,
  DONOR_MEMBER_FALLBACK_FEATURES,
  DONOR_MEMBER_SIDEBAR_HUBS,
  DONOR_MEMBER_FEATURE_PERMISSIONS,
} from "./sidebar.constants";

/** Settings-module sidebar children a WEBSITE_ONLY institution keeps. */
const WEBSITE_ONLY_SETTINGS_CHILDREN = ["profile", "website", "branding", "display", "users", "roles", "menu_labels", "activity"];

const isModuleAllowed = (role: string, permissionKeys: string[], moduleKey: string) => {
  if (!role || role === SIDEBAR_MUHTAMIM_ROLE || role === SIDEBAR_SUPER_ADMIN_ROLE) return true;

  const prefixes = MODULE_PERMISSION_PREFIXES[moduleKey];
  if (prefixes === undefined) return true; // unknown module key - fail open, same as before
  if (prefixes.length === 0) return true; // e.g. dashboard - always visible

  return permissionKeys.some((key) => prefixes.some((prefix) => key === prefix || key.startsWith(prefix)));
};

/** Collapses the (already permission-filtered) দাতা সদস্য children into one
 * entry per DONOR_MEMBER_SIDEBAR_HUBS group; children outside every group
 * (e.g. "list") stay as they are. */
export const groupDonorChildren = (children: SidebarChildItem[]): SidebarChildItem[] => {
  const grouped = new Set(DONOR_MEMBER_SIDEBAR_HUBS.flatMap((hub) => hub.members));
  const out = children.filter((child) => !grouped.has(child.key || ""));
  DONOR_MEMBER_SIDEBAR_HUBS.forEach((hub, index) => {
    const members = children.filter((child) => hub.members.includes(child.key || ""));
    if (!members.length) return;
    const count = members.reduce((sum, child) => sum + (child.count ?? 0), 0);
    out.push({
      id: -(7100 + index),
      key: hub.key,
      label: hub.label,
      sort_order: hub.sortOrder,
      disabled: members.every((child) => child.disabled),
      ...(count > 0 ? { count } : {}),
    });
  });
  return out;
};

/** দাতা সদস্য children are filtered per permission (e.g. a pure আদায়কারী sees only "আমার আদায়"). */
export const isDonorFeatureVisible = (role: string, permissionKeys: string[], featureKey: string) => {
  if (!role || role === SIDEBAR_MUHTAMIM_ROLE || role === SIDEBAR_SUPER_ADMIN_ROLE) return true;
  const required = DONOR_MEMBER_FEATURE_PERMISSIONS[featureKey];
  if (!required) return true;
  return required.some((key) => permissionKeys.includes(key));
};

export class SidebarService {
  constructor(private readonly repository: SidebarRepository = sidebarRepository) {}

  private async resolveRoleKey(roleId?: number): Promise<string> {
    if (!roleId) return "";
    const role = await this.repository.findRoleById(roleId);
    return normalizeAppRole(role?.keyName || role?.nameBn || "");
  }

  private async resolvePermissionKeys(roleId?: number): Promise<string[]> {
    if (!roleId) return [];
    const rows = await this.repository.findRolePermissionKeys(roleId);
    return rows.map((r) => r.permission.keyName).filter((k): k is string => Boolean(k));
  }

  /**
   * The sidebar tree with each item's tenant-defined custom name attached
   * (`custom_label`, see sidebar.labels.ts). The built-in label is left as-is
   * so the frontend can still show/restore the default.
   */
  async getSidebarTree(madrasaId: number, roleId?: number): Promise<SidebarModuleItem[]> {
    const [tree, labels] = await Promise.all([
      this.buildSidebarTree(madrasaId, roleId),
      this.getMenuLabels(madrasaId),
    ]);
    if (!Object.keys(labels).length) return tree;
    return tree.map((mod) => ({
      ...mod,
      ...(mod.key && labels[mod.key] ? { custom_label: labels[mod.key] } : {}),
      children: mod.children.map((child) => {
        const custom = mod.key && child.key ? labels[`${mod.key}/${child.key}`] : undefined;
        return custom ? { ...child, custom_label: custom } : child;
      }),
    }));
  }

  async getMenuLabels(madrasaId: number): Promise<MenuLabels> {
    return sanitizeMenuLabels(await this.repository.findMenuLabels(madrasaId));
  }

  /** Replaces the whole custom-name map; `{}` resets every menu to default. */
  async updateMenuLabels(madrasaId: number, userId: number | null, input: unknown): Promise<MenuLabels> {
    const before = await this.getMenuLabels(madrasaId);
    const labels = sanitizeMenuLabels(input);
    await this.repository.updateMenuLabels(
      madrasaId,
      Object.keys(labels).length ? (labels as Prisma.InputJsonValue) : Prisma.DbNull,
    );

    const changes: string[] = [];
    for (const key of new Set([...Object.keys(before), ...Object.keys(labels)])) {
      const a = before[key] || {};
      const b = labels[key] || {};
      for (const lang of ["bn", "en"] as const) {
        if ((a[lang] || "") === (b[lang] || "")) continue;
        changes.push(`${key} (${lang}): ${a[lang] || "ডিফল্ট"} → ${b[lang] || "ডিফল্ট"}`);
      }
    }
    if (changes.length) {
      await logActivity({
        madrasa_id: madrasaId,
        user_id: userId,
        action: "UPDATE",
        entity: "settings/menu-labels",
        details: `মেনুর নাম আপডেট করা হয়েছে\n${changes.join("\n")}`,
      });
    }

    publishSidebarChange(madrasaId);
    return labels;
  }

  private async buildSidebarTree(madrasaId: number, roleId?: number): Promise<SidebarModuleItem[]> {
    // None of these four depend on each other's results, so they're resolved
    // as one round trip instead of three sequential ones (role/perm, then
    // madrasaModules, then admissionFeeTypes one after another) - each extra
    // round trip to the DB directly added to how long the sidebar took to
    // appear after login.
    const [roleKey, grantedPermissionKeys, madrasaModules, admissionFeeTypes, servicePackage] = await Promise.all([
      this.resolveRoleKey(roleId),
      this.resolvePermissionKeys(roleId),
      this.repository.findActiveMadrasaModules(madrasaId),
      feeService.getAdmissionCategoryNames(madrasaId),
      this.repository.findServicePackage(madrasaId),
    ]);
    const websiteOnly = isWebsiteOnly(servicePackage);

    // তালিমাত implicitly holds every exam-department permission (see
    // roleImpliesPermission), so its modules must show even when no
    // RolePermission row backs them.
    const permissionKeys = [...grantedPermissionKeys, ...implicitPermissionKeysForRole(roleKey)];

    // The old standalone `admission` module duplicated the "নতুন ভর্তি"
    // child inside ছাত্র বিভাগ and pointed to a non-existent top-level route.
    // Filter it here so existing databases stop showing it immediately, even
    // before the seed is run again.
    // "activity" (অ্যাক্টিভিটি লগ) used to be its own top-level module and is
    // now a child of ইহতিমাম - filter any already-active DB row here so
    // existing installations stop showing it as a separate sidebar entry
    // immediately, even before the seed is run again (same reasoning as the
    // "admission" filter above).
    let modules = madrasaModules
      .map((mm) => mm.module)
      .filter((module) => module.keyName !== "admission" && module.keyName !== "activity" && module.keyName !== "donations");

    // "attendance" (উপস্থিতি - manual bulk-mark + biometric devices) used to
    // be children ("attendance_mark", "kiosk_devices") of the ছাত্র
    // বিভাগ/শিক্ষার্থী module and is now its own top-level module. Same reasoning/fallback as "communication" below -
    // surfaces it immediately for any tenant that already had students
    // active, even before the real MadrasaModule backfill/re-seed reaches it.
    if (
      !modules.some((module) => module.keyName === "attendance") &&
      modules.some((module) => module.keyName === "students")
    ) {
      modules.push({
        id: -9002,
        keyName: "attendance",
        nameBn: "উপস্থিতি",
        groupName: "core",
        sortOrder: 6.5,
      });
    }

    // "fee" (ফি ব্যবস্থাপনা) used to hold "ফি গ্রহণ" as a child of ছাত্র বিভাগ/
    // শিক্ষার্থী and "ভর্তি ফি পেন্ডিং" as a child of হিসাব বিভাগ, and is now
    // its own top-level module. Same reasoning/fallback as "attendance"/
    // "communication" below - surfaces it immediately for any tenant that
    // already had students active, even before the real MadrasaModule
    // backfill/re-seed reaches it.
    if (
      !modules.some((module) => module.keyName === "fee") &&
      modules.some((module) => module.keyName === "students")
    ) {
      modules.push({
        id: -9004,
        keyName: "fee",
        nameBn: "ফি ব্যবস্থাপনা",
        groupName: "core",
        sortOrder: 5.5,
      });
    }

    // "communication" (SMS/ইমেইল) used to be a child ("notifications") of the
    // ছাত্র বিভাগ/শিক্ষার্থী module and is now its own top-level module. Tenants
    // whose MadrasaModule rows were seeded before this split won't have an
    // active row for it yet, so surface it here (same reasoning as every other
    // fallback in this file) for any tenant that already had students active -
    // i.e. already had access to sending notifications before this change.
    if (
      !modules.some((module) => module.keyName === "communication") &&
      modules.some((module) => module.keyName === "students")
    ) {
      modules.push({
        id: -9001,
        keyName: "communication",
        nameBn: "SMS/ইমেইল",
        groupName: "core",
        sortOrder: 9.5,
      });
    }

    // "teacher_staff" (শিক্ষক স্টাফ) used to be two children
    // ("teacher_admission", "all_teacher") of ইহতিমাম and is now its own
    // top-level module, alongside the new স্টাফ admission/list pair. Same
    // reasoning as "attendance"/"communication" above - surfaces it
    // immediately for any tenant that already had ইহতিমাম active, even
    // before the real MadrasaModule row reaches it.
    if (
      !modules.some((module) => module.keyName === "teacher_staff") &&
      modules.some((module) => module.keyName === "ihtemam")
    ) {
      modules.push({
        id: -9003,
        keyName: "teacher_staff",
        nameBn: "শিক্ষক ও স্টাফ",
        groupName: "core",
        sortOrder: 8.5,
      });
    }

    // `website` now lives inside the Settings hub (সেটিংস > ওয়েবসাইট সেটিংস)
    // instead of its own top-level sidebar entry. Only fold it in when the
    // tenant actually has the `settings` module, so a tenant without it
    // (which shouldn't normally happen, but keeps this change non-breaking)
    // still gets a way to reach their website settings.
    // WEBSITE_ONLY package: only dashboard/settings/website ever show - this
    // also drops every students/ihtemam-driven fallback module pushed above.
    if (websiteOnly) {
      modules = modules.filter((module) =>
        (WEBSITE_ONLY_MODULES as readonly string[]).includes(module.keyName || ""),
      );
    }

    const hasSettingsModule = modules.some((module) => module.keyName === "settings");
    if (hasSettingsModule) {
      modules = modules.filter((module) => module.keyName !== "website");
    }

    const moduleIds = modules.map((m) => m.id);
    const [
      features,
      pendingAdmissionsCount,
      rejectedAdmissionsCount,
      pendingFeeStudentsCount,
      overdueFeeStudentsCount,
      pendingDonorClaimsCount,
    ] = await Promise.all([
      this.repository.findFeaturesByModuleIds(moduleIds),
      this.repository.countPendingAdmissions(madrasaId),
      this.repository.countRejectedAdmissions(madrasaId),
      this.repository.countPendingFeeStudents(madrasaId, admissionFeeTypes),
      this.repository.countOverdueFeeStudents(madrasaId),
      // Only tenants with the দাতা সদস্য module pay for this query.
      modules.some((m) => m.keyName === "donor_member")
        ? this.repository.countPendingDonorClaims(madrasaId).catch(() => 0)
        : Promise.resolve(0),
    ]);

    return modules.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)).map((mod) => {
      const disabled = !isModuleAllowed(roleKey, permissionKeys, mod.keyName || "");
      const children: SidebarChildItem[] = features
        .filter((f) => f.moduleId === mod.id)
        // Hide the removed page in installations with an existing seeded row.
        .filter((f) => !(mod.keyName === "talimat" && f.keyName === "exam_attendance"))
        // "ব্যালেন্স" was a tenant-facing gateway status check; balance/SMTP
        // status is now Super Admin-only (platform settings), so hide the
        // old seeded row for tenants who already have it in the DB.
        .filter((f) => !(mod.keyName === "communication" && f.keyName === "balance"))
        .map((f) => ({
          id: f.id,
          key: f.keyName,
          label: f.nameBn,
          sort_order: f.sortOrder,
          disabled,
        }));

      // Keep the newly introduced exam report visible in existing installations
      // even before the database seed is run again. Once seeded, the real row
      // is used and this fallback is skipped.
      if (mod.keyName === "reports" && !children.some((child) => child.key === "exam_report")) {
        children.push({
          id: -1003,
          key: "exam_report",
          label: "পরীক্ষা রিপোর্ট",
          sort_order: 2.5,
          disabled,
        });
      }

      // Same reasoning as exam_report above - surfaces the pending-admission
      // review page under ইহতিমাম in installations seeded before this
      // feature existed.
      if (mod.keyName === "ihtemam" && !children.some((child) => child.key === "pending")) {
        children.push({
          id: -1004,
          key: "pending",
          label: "পেন্ডিং ভর্তি অনুমোদন",
          sort_order: 3,
          disabled,
        });
      }

      // Rejected admissions had no page at all until now (see
      // student.service.ts listRejectedAdmissions) - surfaces right next to
      // পেন্ডিং, same fallback reasoning.
      if (mod.keyName === "ihtemam" && !children.some((child) => child.key === "rejected")) {
        children.push({
          id: -1008,
          key: "rejected",
          label: "বাতিল হওয়া আবেদন",
          sort_order: 3.5,
          disabled,
        });
      }

      // Badge the item with how many admissions are actually waiting, and
      // relabel it to "পেন্ডিং ভর্তি অনুমোদন" even for installs whose DB row
      // still has the old "পেন্ডিং" label from before students/pending_admission
      // was folded back into this one.
      if (mod.keyName === "ihtemam") {
        // "teacher_admission"/"all_teacher" moved out to the new
        // teacher_staff module - filter any already-seeded DB rows here so
        // existing installations stop showing them under ইহতিমাম
        // immediately, even before the real ModuleFeature move reaches them.
        for (const movedKey of ["teacher_admission", "all_teacher"]) {
          const idx = children.findIndex((child) => child.key === movedKey);
          if (idx !== -1) children.splice(idx, 1);
        }

        const pendingChild = children.find((child) => child.key === "pending");
        if (pendingChild) {
          pendingChild.label = "পেন্ডিং ভর্তি অনুমোদন";
          if (pendingAdmissionsCount > 0) pendingChild.count = pendingAdmissionsCount;
        }

        const rejectedChild = children.find((child) => child.key === "rejected");
        if (rejectedChild && rejectedAdmissionsCount > 0) {
          rejectedChild.count = rejectedAdmissionsCount;
        }

        // "ফি সেটাপ" moved here from ছাত্র বিভাগ/শিক্ষার্থী - surfaces it
        // immediately in installations seeded before the move (same reasoning
        // as exam_report/pending above).
        if (!children.some((child) => child.key === "fee_management")) {
          children.push({
            id: -1005,
            key: "fee_management",
            label: "ফি সেটাপ",
            sort_order: 4,
            disabled,
          });
        }

        // "ফি ধরণ সেটিংস" - the FeeCategory picklist ফি সেটাপ's ফি ধরণ dropdown
        // is now sourced from (see FeeCategory in fee.prisma) - surfaces it
        // right next to ফি সেটাপ, same fallback reasoning as every entry in
        // this block.
        if (!children.some((child) => child.key === "fee_categories")) {
          children.push({
            id: -1007,
            key: "fee_categories",
            label: "ফি ধরণ সেটিংস",
            sort_order: 4.5,
            disabled,
          });
        }

        // "অ্যাক্টিভিটি লগ" moved here from its own top-level module - surfaces
        // it immediately in installations seeded before the move (same
        // reasoning as fee_management above).
        if (!children.some((child) => child.key === "activity")) {
          children.push({
            id: -1006,
            key: "activity",
            label: "অ্যাক্টিভিটি লগ",
            sort_order: 5,
            disabled,
          });
        }

        // Pin the menu order regardless of the seeded sortOrder values -
        // already-seeded DB rows carry activity=3, which would otherwise wedge
        // it between পেন্ডিং and the fallback entries above. ফি ধরণ সেটিংস
        // follows ফি সেটাপ directly, and অ্যাক্টিভিটি লগ always sits last.
        const ihtemamOrder = ["pending", "rejected", "fee_management", "fee_categories"];
        for (const child of children) {
          const idx = child.key ? ihtemamOrder.indexOf(child.key) : -1;
          if (idx !== -1) child.sort_order = idx + 1;
          else if (child.key === "activity") child.sort_order = 1000;
        }
      }

      // Same reasoning as ihtemam/attendance above - surfaces the moved
      // teacher_admission/all_teacher pair plus the new স্টাফ
      // admission/list pair under শিক্ষক স্টাফ in installations seeded
      // before this module split existed.
      if (mod.keyName === "teacher_staff") {
        const fallbackTeacherStaffChildren: { key: string; label: string; sortOrder: number }[] = [
          // Module-specific dashboard (active teacher/staff counts,
          // gender/designation breakdowns, joining trend) - pinned first,
          // same pattern as the শিক্ষার্থী/হিসাব/ফি/তালিমাত dashboard
          // fallbacks elsewhere in this file.
          { key: "dashboard", label: "ড্যাশবোর্ড", sortOrder: -1 },
          { key: "teacher_admission", label: "নতুন শিক্ষক", sortOrder: 1 },
          { key: "all_teacher", label: "শিক্ষকসমূহ", sortOrder: 2 },
          { key: "staff_admission", label: "নতুন স্টাফ", sortOrder: 3 },
          { key: "all_staff", label: "স্টাফসমূহ", sortOrder: 4 },
          // শিক্ষক পোর্টাল switches (অনলাইন ক্লাস / অভিভাবককে বার্তা / SMS limit).
          { key: "portal_settings", label: "শিক্ষক পোর্টাল সেটিংস", sortOrder: 5 },
        ];
        for (const fallback of fallbackTeacherStaffChildren) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(8000 + fallback.sortOrder),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }
      }

      // Same reasoning as exam_report/pending above - surfaces ক্লাস/পরীক্ষার
      // রুটিন ও শিক্ষার্থী প্রমোশন under তালিমাত in installations seeded before
      // they moved here from ছাত্র বিভাগ.
      if (mod.keyName === "talimat") {
        // "class_panel", "exam_panel" and "documents" used to be direct
        // তালিমাত children, and "sessions" used to live here too. They're now
        // sub-pages reached through the single "সেটিং" hub below - filter any
        // already-seeded DB rows here so existing installations stop showing
        // them as separate entries immediately, even before the seed is run
        // again (same reasoning as the moved-key filters under "students"
        // below). "events" (ইভেন্ট / কার্যক্রম) is removed entirely - same
        // reasoning, existing installations already have this ModuleFeature
        // row seeded in the DB, so it must be filtered here too, not just
        // dropped from seed.ts (which only affects future seed runs).
        for (const movedKey of ["class_panel", "exam_panel", "documents", "sessions", "events"]) {
          const idx = children.findIndex((child) => child.key === movedKey);
          if (idx !== -1) children.splice(idx, 1);
        }

        const fallbackTalimatChildren: { key: string; label: string; sortOrder: number }[] = [
          { key: "question-papers", label: "প্রশ্নপত্র তৈরি", sortOrder: 9 },
          // শিক্ষক পোর্টাল থেকে জমা হওয়া প্রশ্নপত্র যাচাই (QuestionPaperSubmissionsPage).
          { key: "question-paper-submissions", label: "প্রশ্নপত্র জমা", sortOrder: 11 },
          // Module-specific dashboard (pass/fail, average, grade
          // distribution, class entry status) - pinned first, same pattern
          // as the শিক্ষার্থী/হিসাব/ফি dashboard fallbacks elsewhere in this file.
          { key: "dashboard", label: "ড্যাশবোর্ড", sortOrder: -1 },
          { key: "routine", label: "ক্লাস/পরীক্ষার রুটিন", sortOrder: 6 },
          // Exam Operations: Room/Hall, Seat Plan - routes
          // live under exam-operations/* (see ABSOLUTE_CHILD_PATHS).
          { key: "exam_rooms", label: "পরীক্ষার রুম/হল", sortOrder: 7 },
          { key: "exam_seat_plan", label: "সিট প্ল্যান", sortOrder: 8 },
          { key: "promotion", label: "শিক্ষার্থী প্রমোশন", sortOrder: 10 },
          { key: "settings", label: "সেটিং", sortOrder: 12 },
        ];
        for (const fallback of fallbackTalimatChildren) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(3000 + fallback.sortOrder),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }
      }

      // These used to be plain action buttons on the ছাত্র তালিকা page instead
      // of sidebar entries. Same reasoning as exam_report/pending above -
      // surface them immediately in installations seeded before this change.
      if (mod.keyName === "students") {
        // "ছাত্র বিভাগ" renamed to "শিক্ষার্থী" - relabel already-seeded DB
        // rows immediately, same reasoning as every other fallback here.
        mod.nameBn = "শিক্ষার্থী";

        // "হিসাব বিবরণী" duplicated "ফি গ্রহণ" (student invoice/payment/waive
        // view) and was removed. Filter any already-seeded DB row here so
        // existing installations stop showing it immediately, even before
        // the seed is run again.
        const statementIndex = children.findIndex((child) => child.key === "statement");
        if (statementIndex !== -1) children.splice(statementIndex, 1);

        // "sessions" (সেশন সেটাপ), "fee_management" (ফি সেটাপ), "fee_collection"
        // (ফি গ্রহণ, now its own "fee" module - see that block below),
        // "notifications" (SMS/ইমেইল), "attendance_mark" and "kiosk_devices"
        // (উপস্থিতি, now its own module - see the "attendance" block below)
        // moved out of this module entirely - filter any already-seeded DB
        // rows here so existing installations stop showing them immediately,
        // even before the seed is run again.
        for (const movedKey of [
          "sessions",
          "fee_management",
          "fee_collection",
          "notifications",
          "attendance_mark",
          "kiosk_devices",
        ]) {
          const idx = children.findIndex((child) => child.key === movedKey);
          if (idx !== -1) children.splice(idx, 1);
        }

        // The "list" (student list) child was renamed from "ছাত্রসমূহ" to
        // "শিক্ষার্থী সমূহ" - relabel the already-seeded row immediately.
        const listChild = children.find((child) => child.key === "list");
        if (listChild) listChild.label = "শিক্ষার্থী সমূহ";

        // Surfaces the new শিক্ষার্থী ড্যাশবোর্ড (module-specific dashboard)
        // under শিক্ষার্থী in installations seeded before this feature
        // existed. Same reasoning/pattern as the accounts dashboard fallback
        // below - pinned first (sortOrder -1) so it always leads the menu.
        if (!children.some((child) => child.key === "dashboard")) {
          children.push({
            id: -1006,
            key: "dashboard",
            label: "ড্যাশবোর্ড",
            sort_order: -1,
            disabled,
          });
        }

        // ছবি আপলোড - dedicated photo manager (students/photos). Same
        // fallback reasoning: surfaces before the seed is run again.
        if (!children.some((child) => child.key === "photos")) {
          children.push({
            id: -1009,
            key: "photos",
            label: "ছবি আপলোড",
            sort_order: 3,
            disabled,
          });
        }

        // নাম (৩ ভাষা) - বাংলা/আরবি/English name grid (students/names).
        if (!children.some((child) => child.key === "names")) {
          children.push({
            id: -1010,
            key: "names",
            label: "নাম (৩ ভাষা)",
            sort_order: 4,
            disabled,
          });
        }
      }

      // Everything attendance-related (manual bulk-mark + biometric devices)
      // - see the moved-key filter
      // under "students" above. Same fallback reasoning as every other
      // block in this file: surfaces these immediately even for a tenant
      // whose "attendance" module row (real or synthesized above) has no
      // feature rows of its own yet.
      if (mod.keyName === "attendance") {
        // The kiosk feature was removed - filter its already-seeded DB row so
        // existing installations stop showing it immediately.
        // Hidden from the menu (2026-12-14, owner's decision) - pages, routes
        // and data stay, so bringing one back = delete its key here and
        // restore its fallback row below. "kiosk_devices" was removed for good.
        const HIDDEN_ATTENDANCE_KEYS = [
          "kiosk_devices",
          "attendance_sessions", // সেশন উপস্থিতি
          "attendance_leaves", // ছুটির আবেদন
          "attendance_payroll", // উপস্থিতি ও বেতন
          // ডিভাইস উপস্থিতি is ONE entry ("attendance_device_today"); these
          // four K40 pages open from its inner menu (admin DeviceAttendanceLayout).
          "attendance_devices",
          "attendance_device_mapping",
          "attendance_device_cards",
          "attendance_device_settings",
          // মাসিক রিপোর্ট opens from the উপস্থিতি রিপোর্ট hub (key attendance_dashboard).
          "attendance_report",
        ];
        for (let i = children.length - 1; i >= 0; i--) {
          if (HIDDEN_ATTENDANCE_KEYS.includes(children[i].key ?? "")) children.splice(i, 1);
        }
        // ম্যানুয়াল / QR / ডিভাইস উপস্থিতি - one entry each, opening a hub with
        // its own inner menu (admin AttendanceHubLayout); relabel seeded rows.
        const HUB_LABELS: Record<string, string> = {
          attendance_dashboard: "উপস্থিতি রিপোর্ট", // hub: দৈনিক অবস্থা + মাসিক রিপোর্ট
          attendance_mark: "ম্যানুয়াল উপস্থিতি",
          attendance_qr_station: "QR উপস্থিতি",
          attendance_device_today: "ডিভাইস উপস্থিতি",
          attendance_policy: "উপস্থিতি সেটিংস", // was "উপস্থিতি নীতি"
        };
        for (const child of children) {
          if (child.key && HUB_LABELS[child.key]) child.label = HUB_LABELS[child.key];
        }

        const fallbackAttendanceChildren: { key: string; label: string; sortOrder: number }[] = [
          { key: "attendance_dashboard", label: "উপস্থিতি রিপোর্ট", sortOrder: 0 },
          { key: "attendance_mark", label: "ম্যানুয়াল উপস্থিতি", sortOrder: 2 },
          { key: "attendance_qr_station", label: "QR উপস্থিতি", sortOrder: 4.5 },
          { key: "attendance_device_today", label: "ডিভাইস উপস্থিতি", sortOrder: 6 },
          { key: "attendance_policy", label: "উপস্থিতি সেটিংস", sortOrder: 10 },
        ];
        for (const [index, fallback] of fallbackAttendanceChildren.entries()) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(7000 + index),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }
      }

      // "ফি ব্যবস্থাপনা" - holds "ফি গ্রহণ" (moved from শিক্ষার্থী, stays purely
      // search-by-student) and "ভর্তি ফি পেন্ডিং" (moved from হিসাব বিভাগ -
      // separate from এহতেমাম > পেন্ডিং ভর্তি অনুমোদন, that's the approval
      // queue; this is just the unpaid admission-fee follow-up list). "ফি
      // সেটাপ" deliberately stays under ইহতিমাম. Same fallback reasoning as
      // every other block in this file: surfaces these immediately even for
      // a tenant whose "fee" module row (real or synthesized above) has no
      // feature rows of its own yet. Badged with how many students still owe.
      if (mod.keyName === "fee") {
        const fallbackFeeChildren: { key: string; label: string; sortOrder: number }[] = [
          // Module-specific dashboard (invoiced/collected/due totals, status
          // breakdown, collection trend) - pinned first, same pattern as the
          // শিক্ষার্থী/হিসাব dashboard fallbacks elsewhere in this file.
          { key: "dashboard", label: "ড্যাশবোর্ড", sortOrder: -1 },
          { key: "fee_collection", label: "ফি গ্রহণ", sortOrder: 1 },
          { key: "pending_fee", label: "ভর্তি ফি পেন্ডিং", sortOrder: 2 },
          // "বকেয়া ফী" - every student with any overdue invoice (not just
          // admission fees), grouped per student. Separate from pending_fee
          // above (admission fees only, a "needs office follow-up" queue).
          { key: "overdue_fee", label: "বকেয়া ফী", sortOrder: 3 },
        ];
        for (const fallback of fallbackFeeChildren) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(9500 + fallback.sortOrder),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }

        const pendingFeeChild = children.find((child) => child.key === "pending_fee");
        if (pendingFeeChild && pendingFeeStudentsCount > 0) {
          pendingFeeChild.count = pendingFeeStudentsCount;
        }

        const overdueFeeChild = children.find((child) => child.key === "overdue_fee");
        if (overdueFeeChild && overdueFeeStudentsCount > 0) {
          overdueFeeChild.count = overdueFeeStudentsCount;
        }
      }

      // Surfaces the new হিসাব ড্যাশবোর্ড (accounting-only dashboard) under
      // হিসাব in installations seeded before this feature existed.
      if (mod.keyName === "accounts" && !children.some((child) => child.key === "dashboard")) {
        children.push({
          id: -5006,
          key: "dashboard",
          label: "হিসাব ড্যাশবোর্ড",
          sort_order: 0,
          disabled,
        });
      }

      // Same reasoning as talimat/students above - surfaces শিক্ষক বেতন (পেরোল)
      // under হিসাব in installations seeded before this feature existed.
      if (mod.keyName === "accounts" && !children.some((child) => child.key === "payroll")) {
        children.push({
          id: -5004,
          key: "payroll",
          label: "শিক্ষক বেতন (পেরোল)",
          sort_order: 4,
          disabled,
        });
      }

      // Same reasoning as payroll above - surfaces সকল লেনদেন (the income/expense
      // list with edit & delete) under হিসাব in installations seeded before
      // this feature existed.
      if (mod.keyName === "accounts" && !children.some((child) => child.key === "transactions")) {
        children.push({
          id: -5005,
          key: "transactions",
          label: "সকল লেনদেন",
          sort_order: 5,
          disabled,
        });
      }

      // Surfaces the new ফান্ড ও খাত সেটিংস (income fund / expense group +
      // category CRUD) under হিসাব in installations seeded before this
      // feature existed.
      if (mod.keyName === "accounts" && !children.some((child) => child.key === "funds")) {
        children.push({
          id: -5007,
          key: "funds",
          label: "ফান্ড ও খাত সেটিংস",
          sort_order: 6,
          disabled,
        });
      }

      // হিসাব বিভাগের নিজস্ব অ্যাক্টিভিটি লগ (/accounts/activity) - শুধু হিসাব ও পেরোলের লগ।
      if (mod.keyName === "accounts" && !children.some((child) => child.key === "activity")) {
        children.push({
          id: -5008,
          key: "activity",
          label: "হিসাবের অ্যাক্টিভিটি লগ",
          sort_order: 7,
          disabled,
        });
      }

      // Same reasoning as the module-level fallback above - a tenant whose
      // "communication" module row was only just synthesized (id -9001)
      // obviously has no real feature rows for it yet either.
      if (mod.keyName === "communication") {
        const fallbackCommunicationChildren: { key: string; label: string; sortOrder: number }[] =
          [
            // Module-specific dashboard (sent/failed/pending counts per
            // channel, sending trend) - pinned first, same pattern as the
            // শিক্ষার্থী/হিসাব/ফি/তালিমাত/শিক্ষক dashboard fallbacks elsewhere
            // in this file.
            { key: "dashboard", label: "ড্যাশবোর্ড", sortOrder: -1 },
            { key: "single_send", label: "একক পাঠান", sortOrder: 1 },
            { key: "bulk_send", label: "বাল্ক পাঠান", sortOrder: 2 },
            { key: "history", label: "পাঠানোর ইতিহাস", sortOrder: 3 },
            { key: "auto_settings", label: "অটো নোটিফিকেশন", sortOrder: 4 },
            // শিক্ষক পোর্টাল থেকে অভিভাবকদের পাঠানো বার্তা (moderation).
            { key: "teacher_messages", label: "শিক্ষকের বার্তা", sortOrder: 5 },
          ];
        for (const fallback of fallbackCommunicationChildren) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(6000 + fallback.sortOrder),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }
      }

      // "library" has no dashboard fallback seeded yet - surfaces the new
      // module-specific dashboard (book/copy totals, borrow-status
      // breakdown, overdue count, unsettled fines, circulation trend)
      // immediately, pinned first, same pattern as every other dashboard
      // fallback in this file.
      if (mod.keyName === "library" && !children.some((child) => child.key === "dashboard")) {
        children.push({
          id: -5200,
          key: "dashboard",
          label: "ড্যাশবোর্ড",
          sort_order: -1,
          disabled,
        });
      }

      // "settings" only needs 2 sidebar entries now instead of one per
      // sub-page: "ওয়েবসাইট সেটিংস" opens the website builder directly, and
      // "সাধারণ সেটিংস" opens the settings hub (its own in-page tab menu -
      // see SettingsLayout.tsx on the frontend - gives access to
      // profile/branding/payment-methods/users/roles/plan/trash from there,
      // no separate sidebar entry needed for each).
      if (mod.keyName === "settings") {
        const fallbackSettingsChildren: { key: string; label: string; sortOrder: number }[] = [
          { key: "profile", label: "সাধারণ সেটিংস", sortOrder: 0 },
          { key: "website", label: "ওয়েবসাইট সেটিংস", sortOrder: 1 },
        ];
        for (const fallback of fallbackSettingsChildren) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({
              id: -(4000 + fallback.sortOrder),
              key: fallback.key,
              label: fallback.label,
              sort_order: fallback.sortOrder,
              disabled,
            });
          }
        }
      }

      if (mod.keyName === "donor_member") {
        // Phase 2 menus before the seed adds their rows - same fallback
        // reasoning as every other module above.
        for (const fallback of DONOR_MEMBER_FALLBACK_FEATURES) {
          if (!children.some((child) => child.key === fallback.key)) {
            children.push({ id: -(7000 + fallback.sortOrder), key: fallback.key, label: fallback.label, sort_order: fallback.sortOrder, disabled });
          }
        }
        for (let i = children.length - 1; i >= 0; i--) {
          if (!isDonorFeatureVisible(roleKey, permissionKeys, children[i].key || "")) children.splice(i, 1);
        }
        const claimsChild = children.find((child) => child.key === "claims");
        if (claimsChild && pendingDonorClaimsCount > 0) claimsChild.count = pendingDonorClaimsCount;
        const grouped = groupDonorChildren(children);
        children.splice(0, children.length, ...grouped);
      }

      // WEBSITE_ONLY: the settings entry keeps only website-relevant pages
      // (general settings hub - branding/display/users/roles/menu names/
      // activity live in its tabs - and the website builder).
      const visibleChildren =
        websiteOnly && mod.keyName === "settings"
          ? children.filter((child) => WEBSITE_ONLY_SETTINGS_CHILDREN.includes(child.key || ""))
          : children;
      visibleChildren.sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));

      return {
        id: mod.id,
        key: mod.keyName,
        label: mod.nameBn,
        group: mod.groupName,
        sort_order: mod.sortOrder,
        disabled,
        children: visibleChildren,
      };
    });
  }
}

export const sidebarService = new SidebarService();
