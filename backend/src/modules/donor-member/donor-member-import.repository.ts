import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import type { Tx } from "./donor-member.repository";

const accountSelect = Prisma.validator<Prisma.AccountSelect>()({
  id: true,
  entryDate: true,
  createdAt: true,
  amount: true,
  fund: true,
  category: true,
  receiptNo: true,
  description: true,
  paymentMethod: true,
  donorName: true,
  mobile: true,
  address: true,
});
export type ImportAccountRow = Prisma.AccountGetPayload<{ select: typeof accountSelect }>;

export interface CandidateFilter {
  from?: Date;
  to?: Date;
  fund?: string;
}

/** Live INCOME rows with a donor name that no DonorPayment (live or trashed) points at. */
const candidateWhere = (madrasaId: number, filter: CandidateFilter = {}): Prisma.AccountWhereInput => ({
  madrasaId,
  deletedAt: null,
  type: "income",
  donorName: { not: null },
  NOT: { donorName: "" },
  donorPayment: { is: null },
  ...(filter.from || filter.to ? { entryDate: { ...(filter.from ? { gte: filter.from } : {}), ...(filter.to ? { lte: filter.to } : {}) } } : {}),
  ...(filter.fund ? { fund: filter.fund } : {}),
});

export class DonorMemberImportRepository {
  runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    // Big imports create many rows - allow more than the 5s default.
    return prisma.$transaction(fn, { timeout: 60_000, maxWait: 10_000 });
  }

  findCandidateAccounts(madrasaId: number, filter: CandidateFilter) {
    return prisma.account.findMany({
      where: candidateWhere(madrasaId, filter),
      select: accountSelect,
      orderBy: [{ entryDate: "asc" }, { id: "asc" }],
    });
  }

  /** Live members for matching (phone / altPhone / name). */
  findMembersForMatch(madrasaId: number) {
    return prisma.donorMember.findMany({
      where: { madrasaId, deletedAt: null },
      select: { id: true, memberNo: true, name: true, phone: true, altPhone: true },
    });
  }

  /** The requested rows that are live INCOME entries of this madrasa (linked or not). */
  findIncomeAccounts(tx: Tx, madrasaId: number, ids: number[]) {
    return tx.account.findMany({
      where: { id: { in: ids }, madrasaId, deletedAt: null, type: "income" },
      select: { ...accountSelect, donorPayment: { select: { id: true } } },
    });
  }

  findMemberByNo(tx: Tx, madrasaId: number, memberNo: number) {
    return tx.donorMember.findFirst({
      where: { madrasaId, memberNo, deletedAt: null },
      select: { id: true, memberNo: true, name: true },
    });
  }

  async maxMemberNo(tx: Tx, madrasaId: number): Promise<number | null> {
    const agg = await tx.donorMember.aggregate({ where: { madrasaId }, _max: { memberNo: true } });
    return agg._max.memberNo;
  }

  findType(tx: Tx, madrasaId: number, id: number) {
    return tx.donorMemberType.findFirst({ where: { id, madrasaId }, select: { id: true, name: true, frequency: true } });
  }

  findArea(tx: Tx, madrasaId: number, id: number) {
    return tx.donorArea.findFirst({ where: { id, madrasaId }, select: { id: true, name: true, defaultCollectorId: true } });
  }

  findCollector(tx: Tx, madrasaId: number, id: number) {
    return tx.donorCollector.findFirst({ where: { id, madrasaId }, select: { id: true, name: true } });
  }

  createMember(tx: Tx, data: Prisma.DonorMemberUncheckedCreateInput) {
    return tx.donorMember.create({ data, select: { id: true, memberNo: true, name: true } });
  }

  createPledge(tx: Tx, data: Prisma.DonorPledgeUncheckedCreateInput) {
    return tx.donorPledge.create({ data, select: { id: true } });
  }

  createPayments(tx: Tx, data: Prisma.DonorPaymentCreateManyInput[]) {
    return tx.donorPayment.createMany({ data });
  }
}

export const donorMemberImportRepository = new DonorMemberImportRepository();
