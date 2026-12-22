import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { PaymentSumRow, splitPaymentTotals } from "./donor-member.rules";

export type Tx = Prisma.TransactionClient;

const typeSelect = Prisma.validator<Prisma.DonorMemberTypeSelect>()({
  id: true,
  name: true,
  frequency: true,
  defaultAmount: true,
  fundName: true,
  categoryName: true,
  sortOrder: true,
  isActive: true,
});
export type TypeRow = Prisma.DonorMemberTypeGetPayload<{ select: typeof typeSelect }>;

const pledgeSelect = Prisma.validator<Prisma.DonorPledgeSelect>()({
  id: true,
  amount: true,
  frequency: true,
  startMonth: true,
  endMonth: true,
  createdAt: true,
});
export type PledgeRow = Prisma.DonorPledgeGetPayload<{ select: typeof pledgeSelect }>;

/** Everything the due computation + member DTO need, in one query. */
export const memberInclude = Prisma.validator<Prisma.DonorMemberInclude>()({
  type: { select: typeSelect },
  pledges: { select: pledgeSelect, orderBy: [{ startMonth: "asc" }, { id: "asc" }] },
  waivers: { select: { id: true, periodStart: true, reason: true }, orderBy: { periodStart: "asc" } },
  areaRef: { select: { id: true, name: true } },
  collector: { select: { id: true, name: true } },
});
export type MemberRow = Prisma.DonorMemberGetPayload<{ include: typeof memberInclude }>;

const paymentSelect = Prisma.validator<Prisma.DonorPaymentSelect>()({
  id: true,
  memberId: true,
  amount: true,
  paidOn: true,
  method: true,
  receiptNo: true,
  accountId: true,
  note: true,
  collectedById: true,
  collectorId: true,
  bookId: true,
  bookReceiptNo: true,
  handoverId: true,
  isCash: true,
  source: true,
  isLegacy: true,
  deletedAt: true,
  createdAt: true,
  account: { select: { fund: true, category: true } },
  collector: { select: { id: true, name: true } },
  book: { select: { id: true, bookNo: true } },
});
export type PaymentRow = Prisma.DonorPaymentGetPayload<{ select: typeof paymentSelect }>;

/** Collection report filters: areaId = the member's area, collectorId = who received the money. */
export interface PaymentRangeFilter {
  areaId?: number;
  collectorId?: number;
}

const paymentRangeWhere = (madrasaId: number, from: Date, to: Date, filter: PaymentRangeFilter): Prisma.DonorPaymentWhereInput => ({
  madrasaId,
  deletedAt: null,
  paidOn: { gte: from, lte: to },
  ...(filter.collectorId ? { collectorId: filter.collectorId } : {}),
  member: { deletedAt: null, ...(filter.areaId ? { areaId: filter.areaId } : {}) },
});

export interface PaymentAggregate {
  memberId: number;
  /** Allocatable (non-legacy) live payments - what the due picture uses. */
  total: number;
  /** Live পুরনো (IMPORT) payments - history only, never allocated. */
  legacyTotal: number;
  /** Latest paidOn of any live payment (legacy included). */
  lastPaidOn: Date | null;
}

export class DonorMemberRepository {
  runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /* ================= types ================= */

  async listTypes(madrasaId: number) {
    const [types, counts] = await Promise.all([
      prisma.donorMemberType.findMany({
        where: { madrasaId },
        select: typeSelect,
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      }),
      prisma.donorMember.groupBy({
        by: ["typeId"],
        where: { madrasaId, deletedAt: null, typeId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const countByType = new Map(counts.map((c) => [c.typeId, c._count._all]));
    return types.map((type) => ({ ...type, memberCount: countByType.get(type.id) ?? 0 }));
  }

  findType(madrasaId: number, id: number) {
    return prisma.donorMemberType.findFirst({ where: { id, madrasaId }, select: typeSelect });
  }

  findTypeByName(madrasaId: number, name: string) {
    return prisma.donorMemberType.findFirst({
      where: { madrasaId, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
  }

  async maxTypeSortOrder(madrasaId: number): Promise<number | null> {
    const agg = await prisma.donorMemberType.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return agg._max.sortOrder;
  }

  createType(data: Prisma.DonorMemberTypeUncheckedCreateInput) {
    return prisma.donorMemberType.create({ data, select: typeSelect });
  }

  updateType(id: number, data: Prisma.DonorMemberTypeUncheckedUpdateInput) {
    return prisma.donorMemberType.update({ where: { id }, data, select: typeSelect });
  }

  deleteType(id: number) {
    return prisma.donorMemberType.delete({ where: { id } });
  }

  /** Members (trash included - SetNull would silently untype them) using a type. */
  countMembersOfType(madrasaId: number, typeId: number) {
    return prisma.donorMember.count({ where: { madrasaId, typeId } });
  }

  async reorderTypes(madrasaId: number, ids: number[]) {
    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.donorMemberType.updateMany({ where: { id, madrasaId }, data: { sortOrder: index + 1 } }),
      ),
    );
  }

  /* ================= members ================= */

  async maxMemberNo(madrasaId: number, db: Tx = prisma): Promise<number | null> {
    // Trashed members keep their number (unique per madrasa), so they count.
    const agg = await db.donorMember.aggregate({ where: { madrasaId }, _max: { memberNo: true } });
    return agg._max.memberNo;
  }

  memberNoTaken(madrasaId: number, memberNo: number, exceptId?: number) {
    return prisma.donorMember.findFirst({
      where: { madrasaId, memberNo, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, deletedAt: true },
    });
  }

  findMemberByNo(madrasaId: number, memberNo: number) {
    return prisma.donorMember.findFirst({
      where: { madrasaId, memberNo, deletedAt: null },
      include: memberInclude,
    });
  }

  findMemberById(madrasaId: number, id: number) {
    return prisma.donorMember.findFirst({ where: { id, madrasaId }, include: memberInclude });
  }

  /** Every live member of the madrasa (due computation needs them all). */
  findAllMembers(madrasaId: number, where: Prisma.DonorMemberWhereInput = {}) {
    return prisma.donorMember.findMany({
      where: { madrasaId, deletedAt: null, ...where },
      include: memberInclude,
      orderBy: { memberNo: "asc" },
    });
  }

  async distinctAreas(madrasaId: number): Promise<string[]> {
    const rows = await prisma.donorMember.findMany({
      where: { madrasaId, deletedAt: null, area: { not: null } },
      distinct: ["area"],
      select: { area: true },
      orderBy: { area: "asc" },
    });
    return rows.map((r) => (r.area || "").trim()).filter(Boolean);
  }

  createMember(tx: Tx, data: Prisma.DonorMemberUncheckedCreateInput) {
    return tx.donorMember.create({ data, select: { id: true, memberNo: true } });
  }

  updateMember(tx: Tx, id: number, data: Prisma.DonorMemberUncheckedUpdateInput) {
    return tx.donorMember.update({ where: { id }, data, select: { id: true, memberNo: true } });
  }

  softDeleteMember(madrasaId: number, id: number) {
    return prisma.donorMember.updateMany({ where: { id, madrasaId, deletedAt: null }, data: { deletedAt: new Date() } });
  }

  /* ================= pledges / waivers ================= */

  createPledge(tx: Tx, data: Prisma.DonorPledgeUncheckedCreateInput) {
    return tx.donorPledge.create({ data, select: { id: true } });
  }

  updatePledge(tx: Tx, id: number, data: Prisma.DonorPledgeUncheckedUpdateInput) {
    return tx.donorPledge.update({ where: { id }, data, select: { id: true } });
  }

  createWaiver(data: Prisma.DonorWaiverUncheckedCreateInput) {
    return prisma.donorWaiver.create({ data, select: { id: true, periodStart: true, reason: true } });
  }

  findWaiver(madrasaId: number, id: number) {
    return prisma.donorWaiver.findFirst({
      where: { id, madrasaId, member: { deletedAt: null } },
      select: { id: true, periodStart: true, reason: true, member: { select: { memberNo: true, name: true } } },
    });
  }

  deleteWaiver(id: number) {
    return prisma.donorWaiver.delete({ where: { id } });
  }

  /* ================= payments ================= */

  /** Sum (allocatable vs legacy) + last date of live payments per member. */
  async paymentAggregates(madrasaId: number, memberIds?: number[]): Promise<Map<number, PaymentAggregate>> {
    const rows = await prisma.donorPayment.groupBy({
      by: ["memberId", "isLegacy"],
      where: { madrasaId, deletedAt: null, ...(memberIds ? { memberId: { in: memberIds } } : {}) },
      _sum: { amount: true },
      _max: { paidOn: true },
    });
    const byMember = new Map<number, { sums: PaymentSumRow[]; lastPaidOn: Date | null }>();
    for (const r of rows) {
      const entry = byMember.get(r.memberId) ?? { sums: [], lastPaidOn: null };
      entry.sums.push({ isLegacy: r.isLegacy, amount: Number(r._sum.amount ?? 0) });
      const last = r._max.paidOn ?? null;
      if (last && (!entry.lastPaidOn || last > entry.lastPaidOn)) entry.lastPaidOn = last;
      byMember.set(r.memberId, entry);
    }
    return new Map(
      [...byMember].map(([memberId, entry]) => [memberId, { memberId, ...splitPaymentTotals(entry.sums), lastPaidOn: entry.lastPaidOn }]),
    );
  }

  listMemberPayments(madrasaId: number, memberId: number) {
    return prisma.donorPayment.findMany({
      where: { madrasaId, memberId, deletedAt: null },
      select: paymentSelect,
      orderBy: [{ paidOn: "desc" }, { id: "desc" }],
    });
  }

  findPayment(madrasaId: number, id: number) {
    return prisma.donorPayment.findFirst({
      where: { id, madrasaId, deletedAt: null, member: { deletedAt: null } },
      select: { ...paymentSelect, member: { include: memberInclude } },
    });
  }

  /** Sum of live allocatable (non-legacy) payments of a member created before (createdAt, id) of `payment`. */
  async sumPaymentsBefore(madrasaId: number, memberId: number, payment: { id: number; createdAt: Date }): Promise<number> {
    const agg = await prisma.donorPayment.aggregate({
      where: {
        madrasaId,
        memberId,
        deletedAt: null,
        isLegacy: false,
        OR: [{ createdAt: { lt: payment.createdAt } }, { createdAt: payment.createdAt, id: { lt: payment.id } }],
      },
      _sum: { amount: true },
    });
    return Number(agg._sum.amount ?? 0);
  }

  async maxReceiptNo(tx: Tx, madrasaId: number): Promise<number> {
    const rows = await tx.$queryRaw<{ max: bigint | number | null }[]>`
      SELECT MAX(CASE WHEN receipt_no ~ '^[0-9]{1,15}$' THEN receipt_no::bigint END) AS max
      FROM donor_payments WHERE madrasa_id = ${madrasaId}
    `;
    return Number(rows[0]?.max ?? 0);
  }

  createAccount(tx: Tx, data: Prisma.AccountUncheckedCreateInput) {
    return tx.account.create({ data, select: { id: true } });
  }

  createPayment(tx: Tx, data: Prisma.DonorPaymentUncheckedCreateInput) {
    return tx.donorPayment.create({ data, select: paymentSelect });
  }

  async softDeletePayment(madrasaId: number, id: number, accountId: number | null) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.donorPayment.updateMany({ where: { id, madrasaId, deletedAt: null }, data: { deletedAt: now } });
      if (accountId) {
        await tx.account.updateMany({ where: { id: accountId, madrasaId, deletedAt: null }, data: { deletedAt: now } });
      }
    });
  }

  /**
   * Unlink a পুরনো (IMPORT) payment: hard-delete the DonorPayment row only.
   * Its Account row was not created by us - it stays untouched and becomes
   * editable in accounts again.
   */
  async unlinkLegacyPayment(madrasaId: number, id: number): Promise<number> {
    const res = await prisma.donorPayment.deleteMany({ where: { id, madrasaId, isLegacy: true } });
    return res.count;
  }

  /** Live payments in [from, to] with what the collection report groups by. */
  findPaymentsInRange(madrasaId: number, from: Date, to: Date, take: number, filter: PaymentRangeFilter = {}) {
    return prisma.donorPayment.findMany({
      where: paymentRangeWhere(madrasaId, from, to, filter),
      select: {
        id: true,
        amount: true,
        paidOn: true,
        method: true,
        receiptNo: true,
        bookReceiptNo: true,
        collectorId: true,
        source: true,
        isLegacy: true,
        collector: { select: { id: true, name: true } },
        member: { select: { memberNo: true, name: true, area: true, areaId: true, typeId: true, type: { select: { name: true } } } },
      },
      orderBy: [{ paidOn: "asc" }, { id: "asc" }],
      take,
    });
  }

  async sumPaymentsInRange(madrasaId: number, from: Date, to: Date, filter: PaymentRangeFilter = {}): Promise<number> {
    const agg = await prisma.donorPayment.aggregate({
      where: paymentRangeWhere(madrasaId, from, to, filter),
      _sum: { amount: true },
    });
    return Number(agg._sum.amount ?? 0);
  }

  countMembersCreatedSince(madrasaId: number, since: Date) {
    return prisma.donorMember.count({ where: { madrasaId, deletedAt: null, createdAt: { gte: since } } });
  }

  /* ================= misc ================= */

  async userNames(ids: number[]): Promise<Map<number, string>> {
    const unique = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
    if (!unique.length) return new Map();
    const rows = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  findMadrasaForSms(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { name: true, institutionType: true, defaultLanguage: true },
    });
  }
}

export const donorMemberRepository = new DonorMemberRepository();
