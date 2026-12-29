/**
 * "অটো ইমেইল লগ" (Super Admin → Leads): every confirmation email the system
 * sent / failed / skipped, read from the leads' timeline rows that
 * lead.confirm.ts writes (meta.auto = "confirm_email"). No table of its own.
 *
 * Status: meta.success true = sent, false = failed; meta.status "skipped" =
 * not sent (switched off / no demo link). Older rows have only success.
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { phoneSearchDigits } from "../../shared/utils/person-search.util";
import { CONFIRM_LOG_KEY, type ConfirmLogStatus } from "./lead.confirm";

export const CONFIRM_LOG_PAGE_SIZE = 25;

export const confirmLogQuerySchema = z.object({
  status: z.enum(["all", "sent", "failed", "skipped"]).default("all"),
  search: z.string().trim().max(100).optional().transform((v) => v || undefined),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export type ConfirmLogQuery = z.output<typeof confirmLogQuerySchema>;

const isConfirm: Prisma.PlatformLeadActivityWhereInput = { meta: { path: ["auto"], equals: CONFIRM_LOG_KEY } };
const STATUS_WHERE: Record<ConfirmLogStatus, Prisma.PlatformLeadActivityWhereInput> = {
  sent: { meta: { path: ["success"], equals: true } },
  failed: { meta: { path: ["success"], equals: false } },
  // Skipped rows only exist since meta.status was added, so status alone is exact.
  skipped: { meta: { path: ["status"], equals: "skipped" } },
};

type Meta = { success?: unknown; status?: unknown; to?: unknown; error?: unknown; manual?: unknown; resentAt?: unknown; resendCount?: unknown };

export function statusOf(meta: Meta | null): ConfirmLogStatus {
  if (meta?.status === "sent" || meta?.status === "failed" || meta?.status === "skipped") return meta.status;
  return meta?.success === true ? "sent" : meta?.success === false ? "failed" : "skipped";
}

/** Older rows kept the error only in the body text: "... (email): error". */
export function errorOf(meta: Meta | null, body: string | null): string | null {
  if (typeof meta?.error === "string" && meta.error) return meta.error;
  if (statusOf(meta) === "sent" || !body) return null;
  const match = body.match(/\):\s*(.+)$/s);
  return match ? match[1].trim() : null;
}

export async function listConfirmLog(query: ConfirmLogQuery) {
  const phone = phoneSearchDigits(query.search);
  const leadFilter: Prisma.PlatformLeadActivityWhereInput | null = query.search
    ? {
        lead: {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { institution: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            ...(phone ? [{ phone: { contains: phone } }] : []),
          ],
        },
      }
    : null;
  const base: Prisma.PlatformLeadActivityWhereInput = { AND: [isConfirm, ...(leadFilter ? [leadFilter] : [])] };
  const where: Prisma.PlatformLeadActivityWhereInput =
    query.status === "all" ? base : { AND: [base, STATUS_WHERE[query.status]] };

  const [rows, total, sent, failed, skipped] = await Promise.all([
    prisma.platformLeadActivity.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * CONFIRM_LOG_PAGE_SIZE,
      take: CONFIRM_LOG_PAGE_SIZE,
      select: {
        id: true, body: true, meta: true, createdAt: true,
        actor: { select: { name: true } },
        lead: { select: { id: true, name: true, institution: true, email: true, phone: true } },
      },
    }),
    prisma.platformLeadActivity.count({ where }),
    prisma.platformLeadActivity.count({ where: { AND: [base, STATUS_WHERE.sent] } }),
    prisma.platformLeadActivity.count({ where: { AND: [base, STATUS_WHERE.failed] } }),
    prisma.platformLeadActivity.count({ where: { AND: [base, STATUS_WHERE.skipped] } }),
  ]);

  return {
    data: rows.map((row) => {
      const meta = (row.meta && typeof row.meta === "object" && !Array.isArray(row.meta) ? row.meta : null) as Meta | null;
      return {
        id: row.id,
        createdAt: row.createdAt,
        status: statusOf(meta),
        to: typeof meta?.to === "string" ? meta.to : row.lead.email,
        error: errorOf(meta, row.body),
        manual: meta?.manual === true,
        /** Set when "আবার পাঠান" updated this row: last attempt time + how many. */
        resentAt: typeof meta?.resentAt === "string" ? meta.resentAt : null,
        resendCount: typeof meta?.resendCount === "number" ? meta.resendCount : 0,
        actorName: row.actor?.name ?? null,
        lead: row.lead,
      };
    }),
    total,
    page: query.page,
    pageSize: CONFIRM_LOG_PAGE_SIZE,
    counts: { sent, failed, skipped },
  };
}
