import { Prisma } from "@prisma/client";

/**
 * SQL over super-admin activity rows (alias `a` = activity_logs). A
 * SUPER_ADMIN_AUDIT row is one super-admin request; its JSON details hold who,
 * what, which institution and - in source_log_ids - the detailed rows the same
 * request already wrote.
 *
 * Details are only cast to jsonb inside a CASE: other rows hold plain text and
 * SQL does not promise to test `action` first.
 */
const METHOD = Prisma.sql`CASE WHEN a.action = 'SUPER_ADMIN_AUDIT' THEN a.details::jsonb->>'method' END`;

/** What kind of change a row is: login | delete | restrict | create | update. */
export const AUDIT_KIND_SQL = Prisma.sql`CASE
  WHEN ${METHOD} = 'LOGIN' THEN 'login'
  WHEN ${METHOD} = 'DELETE' OR a.action ~* '(DELETED?|REFUNDED|CLEANED)$'
    OR a.entity ~ '/(permanent|clean|cancel-refund|reset)$' THEN 'delete'
  WHEN a.entity ~ '/(suspend|deactivate|reject|freeze)$' THEN 'restrict'
  WHEN a.action ~* '(CREATED?|PURCHASED)$' OR (${METHOD} = 'POST'
    AND a.entity !~ '/(activate|restore|renew|assign-plan|student-limit-exemption|verify|redeploy|test|approve|resend|resend-failed|convert|manual-credit|unfreeze|reopen)$')
    THEN 'create'
  ELSE 'update' END`;

export const AUDIT_KINDS = ["create", "update", "delete", "restrict", "login"] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

/** Which part of the platform a row belongs to. First match wins. */
export const AUDIT_MODULE_SQL = Prisma.sql`CASE
  WHEN a.entity ~ '(domain-subscriptions|domain-setup)' OR a.action = 'SUPER_ADMIN_DOMAIN_UPDATED' THEN 'domains'
  WHEN a.entity ~ '(subscriptions|/renew$|/assign-plan$)' THEN 'subscriptions'
  WHEN a.entity ~ '(^user$|/users|role-permissions)' THEN 'users'
  WHEN a.entity ~ '(message-billing|madrasas/sms)' THEN 'messaging'
  WHEN a.entity ~ '^super/website' THEN 'websites'
  WHEN a.entity ~ '(^madrasa$|/madrasas)' THEN 'institutions'
  WHEN a.entity ~ 'plan' THEN 'plans'
  WHEN a.entity ~ '/leads' THEN 'leads'
  WHEN a.entity ~ '/(admins|auth)' THEN 'admins'
  WHEN a.entity ~ '/(divisions|classes|books|modules|default-fee-structures)' THEN 'catalogue'
  ELSE 'settings' END`;

export const AUDIT_MODULES = [
  "institutions", "subscriptions", "domains", "users", "websites", "messaging",
  "plans", "leads", "catalogue", "settings", "admins",
] as const;
export type AuditModule = (typeof AUDIT_MODULES)[number];
