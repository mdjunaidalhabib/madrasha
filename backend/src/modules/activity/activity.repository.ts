import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { ActivityLogRow } from "./activity.types";

/** A UI module covers every entity family its services log under (older
 * services use singular/uppercase names, e.g. INCOME for আয়). */
const ACTIVITY_MODULE_ALIASES: Record<string, string[]> = {
  users: ["users", "user"],
  accounts: ["accounts", "account", "income", "expense", "fund_settings", "category_settings"],
  // হিসাব বিভাগের আলাদা লগ পেজ (/accounts/activity) - accounts + পেরোল.
  accounts_section: ["accounts", "account", "income", "expense", "fund_settings", "category_settings", "payroll"],
  "document-templates": ["document-templates", "documenttemplate"],
  invoices: ["invoices", "fee-carry-forward"],
  "fee-structures": ["fee-structures", "fee-billing-rules"],
  grades: ["general-grades", "madrasa-grades", "fail-mark"],
  settings: ["settings", "sidebar"],
  attendance: ["attendance", "attendance-analytics", "attendance-qr"],
};

/** A UI action filter covers the service-specific verbs that mean the same
 * kind of change (ফলাফল প্রকাশ/প্রসেস = আপডেট, টেমপ্লেট তৈরি = যোগ, ...). */
const ACTIVITY_ACTION_GROUPS: Record<string, string[]> = {
  CREATE: [
    "CREATE",
    "DOCUMENT_TEMPLATE.CREATE",
    "DOCUMENT_TEMPLATE.CLONE",
    "MADRASA_CREATED",
    "SUPER_ADMIN_USER_CREATED",
    "SUPER_ADMIN_SUBSCRIPTION_PURCHASED",
  ],
  UPDATE: [
    "UPDATE",
    "PUBLISH",
    "UNPUBLISH",
    "PROCESS",
    "RECALCULATE",
    "SUBMIT",
    "VERIFY",
    "REJECT",
    "APPLY",
    "REOPEN",
    "DOCUMENT_TEMPLATE.UPDATE",
    "DOCUMENT_TEMPLATE.PUBLISH",
    "DOCUMENT_TEMPLATE.VERSION_RESTORE",
    "DOCUMENT_TEMPLATE.SET_SYSTEM_DEFAULT",
    "DOCUMENT_TEMPLATE.SET_TENANT_DEFAULT",
    "DOCUMENT_TEMPLATE.AUTO_MIGRATED",
    "SUPER_ADMIN_MADRASA_UPDATED",
    "SUPER_ADMIN_DOMAIN_UPDATED",
    "SUPER_ADMIN_USER_CREDENTIALS_RESET",
    "SUPER_ADMIN_USER_ROLE_STATUS_UPDATED",
  ],
  DELETE: [
    "DELETE",
    "DOCUMENT_TEMPLATE.DELETE",
    "SUPER_ADMIN_USER_DELETED",
    "SUPER_ADMIN_MADRASA_DATA_CLEANED",
    "SUPER_ADMIN_SUBSCRIPTION_REFUNDED",
  ],
  LOGIN_FAILED: ["LOGIN_FAILED", "ACCOUNT_LOCKED"],
  LOGOUT: ["LOGOUT", "LOGOUT_DEVICE", "LOGOUT_OTHERS", "LOGOUT_ALL"],
};

/**
 * Support-team rows an institution sees in its own panel: only what affects it
 * (its subscription, payments, domain, users, data, or a changed detail).
 * Everything else the support team does - payment corrections, internal
 * edits, any action not listed here - shows only in the super-admin panel.
 */
const SUPPORT_ACTIONS_FOR_INSTITUTION = [
  "SUPER_ADMIN_SUBSCRIPTION_PURCHASED",
  "SUPER_ADMIN_SUBSCRIPTION_REFUNDED",
  "SUPER_ADMIN_DOMAIN_UPDATED",
  "SUPER_ADMIN_MADRASA_UPDATED",
  "SUPER_ADMIN_MADRASA_DATA_CLEANED",
  "SUPER_ADMIN_USER_CREATED",
  "SUPER_ADMIN_USER_DELETED",
  "SUPER_ADMIN_USER_CREDENTIALS_RESET",
  "SUPER_ADMIN_USER_ROLE_STATUS_UPDATED",
];
const VISIBLE_TO_INSTITUTION_SQL = Prisma.sql`(
  (a.action <> 'MADRASA_CREATED' AND NOT STARTS_WITH(a.action, 'SUPER_ADMIN_'))
  OR (a.action IN (${Prisma.join(SUPPORT_ACTIONS_FOR_INSTITUTION)})
    AND POSITION('"editedPaymentId"' IN COALESCE(a.details, '')) = 0
    AND NOT (a.action = 'SUPER_ADMIN_MADRASA_UPDATED' AND COALESCE(a.details, '{}') = '{}')))`;

export class ActivityRepository {
  /**
   * activity_logs.user_id has no FK constraint in the DB schema (a log
   * should survive even if the user is later deleted), so this join isn't
   * modeled as a Prisma relation - $queryRaw keeps it exact. LEFT JOIN (not
   * INNER) because some rows are system-triggered with a null user_id and
   * must still show up, not disappear from the list.
   */
  async findByMadrasa(params: {
    madrasaId: number;
    from: Date;
    to: Date;
    page: number;
    limit: number;
    entity?: string;
    action?: string;
    search?: string;
  }): Promise<{ rows: ActivityLogRow[]; total: number }> {
    const { madrasaId, from, to, page, limit, entity, action, search } = params;
    const offset = (page - 1) * limit;
    const entityNames = entity
      ? (ACTIVITY_MODULE_ALIASES[entity] ?? [entity.toLowerCase()])
      : [];
    const entityFilter = entityNames.length
      ? Prisma.sql`AND LOWER(SPLIT_PART(a.entity, '/', 1)) IN (${Prisma.join(entityNames)})`
      : Prisma.empty;
    const actionNames = action
      ? (ACTIVITY_ACTION_GROUPS[action.toUpperCase()] ?? [action.toUpperCase()])
      : [];
    const actionFilter = actionNames.length
      ? Prisma.sql`AND UPPER(a.action) IN (${Prisma.join(actionNames)})`
      : Prisma.empty;
    // POSITION treats user input literally, including SQL LIKE wildcard characters.
    const searchFilter = search
      ? Prisma.sql`AND (
      POSITION(LOWER(${search}) IN LOWER(COALESCE(a.details, ''))) > 0 OR
      POSITION(LOWER(${search}) IN LOWER(COALESCE(u.name, ''))) > 0 OR
      POSITION(LOWER(${search}) IN LOWER(a.entity)) > 0 OR
      POSITION(LOWER(${search}) IN LOWER(a.action)) > 0
    )`
      : Prisma.empty;

    const scope = Prisma.sql`a.madrasa_id = ${madrasaId} AND ${VISIBLE_TO_INSTITUTION_SQL}`;

    const [rows, totalRows] = await Promise.all([
      prisma.$queryRaw<ActivityLogRow[]>`
        SELECT a.*, u.name, u.photo_url, r.name_bn AS role_name
        FROM activity_logs a
        LEFT JOIN users u ON u.id = a.user_id
        LEFT JOIN roles r ON r.id = u.role_id
        WHERE ${scope} AND a.created_at >= ${from} AND a.created_at <= ${to} ${entityFilter} ${actionFilter} ${searchFilter}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count
        FROM activity_logs a
        LEFT JOIN users u ON u.id = a.user_id
        WHERE ${scope} AND a.created_at >= ${from} AND a.created_at <= ${to} ${entityFilter} ${actionFilter} ${searchFilter}
      `,
    ]);

    return { rows, total: Number(totalRows[0]?.count ?? 0) };
  }

  findUserNames(madrasaId: number, ids: number[]) {
    return prisma.user.findMany({
      where: { madrasaId, id: { in: ids } },
      select: { id: true, name: true },
    });
  }

  purgeOlderThan(cutoff: Date) {
    return prisma.activityLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  }
}

export const activityRepository = new ActivityRepository();
