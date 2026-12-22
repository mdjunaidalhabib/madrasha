import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { claimSelect, ClaimRow } from "../donor-portal/donor-portal.repository";
import type { Tx } from "./donor-member.repository";

export type ClaimStatusKey = "PENDING" | "APPROVED" | "REJECTED";

export class DonorMemberClaimsRepository {
  private liveWhere(madrasaId: number, status?: ClaimStatusKey): Prisma.DonorPaymentClaimWhereInput {
    return { madrasaId, ...(status ? { status } : {}), member: { deletedAt: null } };
  }

  async list(madrasaId: number, status: ClaimStatusKey | undefined, skip: number, take: number): Promise<{ rows: ClaimRow[]; total: number }> {
    const where = this.liveWhere(madrasaId, status);
    // Pending: oldest first (work queue). Reviewed: newest first.
    const orderBy: Prisma.DonorPaymentClaimOrderByWithRelationInput[] =
      status === "PENDING" ? [{ createdAt: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "desc" }];
    const [rows, total] = await Promise.all([
      prisma.donorPaymentClaim.findMany({ where, select: claimSelect, orderBy, skip, take }),
      prisma.donorPaymentClaim.count({ where }),
    ]);
    return { rows, total };
  }

  async counts(madrasaId: number): Promise<Record<ClaimStatusKey, number>> {
    const rows = await prisma.donorPaymentClaim.groupBy({
      by: ["status"],
      where: this.liveWhere(madrasaId),
      _count: { _all: true },
    });
    const out: Record<ClaimStatusKey, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const r of rows) out[r.status as ClaimStatusKey] = r._count._all;
    return out;
  }

  pendingCount(madrasaId: number) {
    return prisma.donorPaymentClaim.count({ where: this.liveWhere(madrasaId, "PENDING") });
  }

  find(madrasaId: number, id: number) {
    return prisma.donorPaymentClaim.findFirst({ where: { id, madrasaId }, select: claimSelect });
  }

  /** Conditional PENDING → APPROVED inside the payment transaction (0 = lost a race). */
  async markApproved(tx: Tx, madrasaId: number, id: number, paymentId: number, reviewedById: number | null): Promise<boolean> {
    const updated = await tx.donorPaymentClaim.updateMany({
      where: { id, madrasaId, status: "PENDING" },
      data: { status: "APPROVED", paymentId, reviewedById, reviewedAt: new Date(), rejectReason: null },
    });
    return updated.count === 1;
  }

  async markRejected(madrasaId: number, id: number, reason: string, reviewedById: number | null): Promise<boolean> {
    const updated = await prisma.donorPaymentClaim.updateMany({
      where: { id, madrasaId, status: "PENDING" },
      data: { status: "REJECTED", rejectReason: reason, reviewedById, reviewedAt: new Date() },
    });
    return updated.count === 1;
  }

  userNames(ids: number[]): Promise<Map<number, string>> {
    const unique = [...new Set(ids.filter((id) => id > 0))];
    if (!unique.length) return Promise.resolve(new Map());
    return prisma.user
      .findMany({ where: { id: { in: unique } }, select: { id: true, name: true } })
      .then((rows) => new Map(rows.map((r) => [r.id, r.name ?? ""])));
  }

  findMadrasaForSms(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { name: true, institutionType: true, defaultLanguage: true },
    });
  }
}

export const donorMemberClaimsRepository = new DonorMemberClaimsRepository();
