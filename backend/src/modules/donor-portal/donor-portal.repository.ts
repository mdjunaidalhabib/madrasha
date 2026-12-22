import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { activityContext } from "../../shared/utils/activityContext";
import { DONOR_PORTAL_ACTIVITY } from "./donor-portal.constants";

/** A member reachable from a portal phone (phone OR altPhone). */
export interface PhoneMemberRow {
  id: number;
  memberNo: number;
  status: string;
  phone: string | null;
  altPhone: string | null;
}

export const claimSelect = Prisma.validator<Prisma.DonorPaymentClaimSelect>()({
  id: true,
  memberId: true,
  amount: true,
  method: true,
  senderNumber: true,
  trxId: true,
  paidOn: true,
  note: true,
  status: true,
  reviewedById: true,
  reviewedAt: true,
  rejectReason: true,
  paymentId: true,
  submittedPhone: true,
  createdAt: true,
  member: { select: { id: true, memberNo: true, name: true, phone: true, altPhone: true, smsOptIn: true, deletedAt: true, status: true } },
  payment: { select: { id: true, receiptNo: true, deletedAt: true } },
});
export type ClaimRow = Prisma.DonorPaymentClaimGetPayload<{ select: typeof claimSelect }>;

export class DonorPortalRepository {
  /* ================= availability / settings ================= */

  /** FULL package + donor_member module row active (no RBAC/sidebar gate on the portal side). */
  async isModuleAvailable(madrasaId: number): Promise<boolean> {
    const row = await prisma.madrasaModule.findFirst({
      where: {
        madrasaId,
        isActive: 1,
        module: { keyName: "donor_member" },
        madrasa: { servicePackage: "FULL", deletedAt: null },
      },
      select: { madrasaId: true },
    });
    return !!row;
  }

  findSetting(madrasaId: number) {
    return prisma.donorPortalSetting.findUnique({ where: { madrasaId } });
  }

  upsertSetting(madrasaId: number, data: { enabled: boolean; allowOnlineClaim: boolean; payInstructions: string | null }) {
    return prisma.donorPortalSetting.upsert({ where: { madrasaId }, create: { madrasaId, ...data }, update: data });
  }

  findMadrasaPublic(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: {
        name: true,
        slug: true,
        customDomain: true,
        reportLogo: true,
        websiteSettings: { select: { logoUrl: true } },
        websiteDonations: { select: { allowed: true, config: true } },
      },
    });
  }

  /* ================= members by phone ================= */

  /** Live members whose phone or altPhone ends with the same 10 digits
   * (stored phones are free text - "+880 1711-...", "01711 ..."). The caller
   * re-checks with normalizeBdMobile. */
  async membersByPhone(madrasaId: number, phone: string): Promise<PhoneMemberRow[]> {
    const tail = phone.slice(-10);
    const rows = await prisma.$queryRaw<{ id: number; member_no: number; status: string; phone: string | null; alt_phone: string | null }[]>`
      SELECT id, member_no, status::text AS status, phone, alt_phone
      FROM donor_members
      WHERE madrasa_id = ${madrasaId}
        AND deleted_at IS NULL
        AND (
          right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${tail}
          OR right(regexp_replace(coalesce(alt_phone, ''), '\\D', '', 'g'), 10) = ${tail}
        )
      ORDER BY member_no ASC`;
    return rows.map((r) => ({ id: r.id, memberNo: r.member_no, status: r.status, phone: r.phone, altPhone: r.alt_phone }));
  }

  findMemberContactByNo(madrasaId: number, memberNo: number) {
    return prisma.donorMember.findFirst({
      where: { madrasaId, memberNo, deletedAt: null },
      select: { id: true, memberNo: true, name: true, phone: true, altPhone: true, status: true },
    });
  }

  findPaymentMemberId(madrasaId: number, paymentId: number) {
    return prisma.donorPayment.findFirst({
      where: { id: paymentId, madrasaId, deletedAt: null, member: { deletedAt: null } },
      select: { memberId: true },
    });
  }

  /* ================= accounts ================= */

  findAccountByPhone(madrasaId: number, phone: string) {
    return prisma.donorPortalAccount.findUnique({ where: { madrasaId_phone: { madrasaId, phone } } });
  }

  findAccountById(id: number, madrasaId: number) {
    return prisma.donorPortalAccount.findFirst({ where: { id, madrasaId } });
  }

  /** Lazy creation on the first login attempt (idempotent under a race). */
  async createAccount(madrasaId: number, phone: string, passwordHash: string) {
    try {
      return await prisma.donorPortalAccount.create({ data: { madrasaId, phone, passwordHash, mustChangePassword: true } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const existing = await this.findAccountByPhone(madrasaId, phone);
        if (existing) return existing;
      }
      throw err;
    }
  }

  recordFailedLogin(id: number, attempts: number, lockedUntil: Date | null) {
    return prisma.donorPortalAccount.update({ where: { id }, data: { failedLoginAttempts: attempts, lockedUntil } });
  }

  recordSuccessfulLogin(id: number) {
    return prisma.donorPortalAccount.update({
      where: { id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
  }

  updatePassword(id: number, passwordHash: string) {
    return prisma.donorPortalAccount.update({ where: { id }, data: { passwordHash, mustChangePassword: false } });
  }

  /** Admin reset back to the default password (creates the row if missing) + activity row, one transaction. */
  async resetPassword(madrasaId: number, phone: string, passwordHash: string, actorId: number | null, details: { memberId: number; text: string }) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.donorPortalAccount.upsert({
        where: { madrasaId_phone: { madrasaId, phone } },
        create: { madrasaId, phone, passwordHash, mustChangePassword: true, passwordResetAt: now, passwordResetById: actorId },
        update: {
          passwordHash,
          mustChangePassword: true,
          isActive: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordResetAt: now,
          passwordResetById: actorId,
        },
      });
      await tx.activityLog.create({
        data: {
          madrasaId,
          userId: actorId,
          action: "UPDATE",
          entity: DONOR_PORTAL_ACTIVITY.PORTAL_RESET,
          entityId: details.memberId,
          details: details.text,
        },
      });
    });
    activityContext.getStore()?.logged.push({ madrasaId, userId: actorId, entity: DONOR_PORTAL_ACTIVITY.PORTAL_RESET });
  }

  /* ================= claims ================= */

  countPendingClaims(madrasaId: number, memberId: number) {
    return prisma.donorPaymentClaim.count({ where: { madrasaId, memberId, status: "PENDING" } });
  }

  findClaimByTrx(madrasaId: number, method: string, trxId: string) {
    return prisma.donorPaymentClaim.findFirst({ where: { madrasaId, method, trxId }, select: { id: true } });
  }

  createClaim(data: Prisma.DonorPaymentClaimUncheckedCreateInput) {
    return prisma.donorPaymentClaim.create({ data, select: claimSelect });
  }

  listClaimsForMembers(madrasaId: number, memberIds: number[]) {
    if (!memberIds.length) return Promise.resolve([] as ClaimRow[]);
    return prisma.donorPaymentClaim.findMany({
      where: { madrasaId, memberId: { in: memberIds } },
      select: claimSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
    });
  }
}

export const donorPortalRepository = new DonorPortalRepository();
