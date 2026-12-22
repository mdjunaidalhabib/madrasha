import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import type { Tx } from "./donor-member.repository";

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const areaSelect = Prisma.validator<Prisma.DonorAreaSelect>()({
  id: true,
  name: true,
  defaultCollectorId: true,
  sortOrder: true,
  isActive: true,
  defaultCollector: { select: { id: true, name: true } },
});
export type AreaRow = Prisma.DonorAreaGetPayload<{ select: typeof areaSelect }>;

const collectorSelect = Prisma.validator<Prisma.DonorCollectorSelect>()({
  id: true,
  name: true,
  phone: true,
  userId: true,
  isActive: true,
  note: true,
  createdAt: true,
  user: { select: { id: true, name: true } },
});
export type CollectorRow = Prisma.DonorCollectorGetPayload<{ select: typeof collectorSelect }>;

const bookSelect = Prisma.validator<Prisma.DonorReceiptBookSelect>()({
  id: true,
  bookNo: true,
  startNo: true,
  endNo: true,
  collectorId: true,
  issuedOn: true,
  status: true,
  note: true,
  createdAt: true,
  collector: { select: { id: true, name: true } },
});
export type BookRow = Prisma.DonorReceiptBookGetPayload<{ select: typeof bookSelect }>;

const pendingPaymentSelect = Prisma.validator<Prisma.DonorPaymentSelect>()({
  id: true,
  receiptNo: true,
  bookReceiptNo: true,
  amount: true,
  paidOn: true,
  method: true,
  book: { select: { id: true, bookNo: true } },
  member: { select: { memberNo: true, name: true } },
});
export type PendingPaymentRow = Prisma.DonorPaymentGetPayload<{ select: typeof pendingPaymentSelect }>;

const handoverSelect = Prisma.validator<Prisma.DonorHandoverSelect>()({
  id: true,
  handoverNo: true,
  collectorId: true,
  amount: true,
  handedOn: true,
  receivedById: true,
  note: true,
  createdAt: true,
  deletedAt: true,
  collector: { select: { id: true, name: true, phone: true } },
  _count: { select: { payments: true } },
});
export type HandoverRow = Prisma.DonorHandoverGetPayload<{ select: typeof handoverSelect }>;

const logSelect = Prisma.validator<Prisma.DonorReminderLogSelect>()({
  id: true,
  month: true,
  channel: true,
  kind: true,
  status: true,
  error: true,
  createdById: true,
  createdAt: true,
  member: { select: { memberNo: true, name: true, phone: true } },
});
export type ReminderLogRow = Prisma.DonorReminderLogGetPayload<{ select: typeof logSelect }>;

const liveCash = (madrasaId: number): Prisma.DonorPaymentWhereInput => ({
  madrasaId,
  deletedAt: null,
  isCash: true,
  handoverId: null,
});

const sumOf = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);

export class DonorMemberOpsRepository {
  runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn);
  }

  /* ================= areas ================= */

  async listAreas(madrasaId: number) {
    const [areas, counts] = await Promise.all([
      prisma.donorArea.findMany({ where: { madrasaId }, select: areaSelect, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
      prisma.donorMember.groupBy({
        by: ["areaId"],
        where: { madrasaId, deletedAt: null, areaId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const byArea = new Map(counts.map((c) => [c.areaId, c._count._all]));
    return areas.map((a) => ({ ...a, memberCount: byArea.get(a.id) ?? 0 }));
  }

  findArea(madrasaId: number, id: number) {
    return prisma.donorArea.findFirst({ where: { id, madrasaId }, select: areaSelect });
  }

  findAreaByName(madrasaId: number, name: string) {
    return prisma.donorArea.findFirst({
      where: { madrasaId, name: { equals: name, mode: "insensitive" } },
      select: areaSelect,
    });
  }

  async maxAreaSortOrder(madrasaId: number): Promise<number> {
    const agg = await prisma.donorArea.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return agg._max.sortOrder ?? 0;
  }

  createArea(data: Prisma.DonorAreaUncheckedCreateInput) {
    return prisma.donorArea.create({ data, select: areaSelect });
  }

  /** Find-or-create by name (case-insensitive); a lost unique race re-reads the winner. */
  async ensureArea(madrasaId: number, name: string): Promise<{ row: AreaRow; created: boolean }> {
    const existing = await this.findAreaByName(madrasaId, name);
    if (existing) return { row: existing, created: false };
    try {
      const row = await this.createArea({ madrasaId, name, sortOrder: (await this.maxAreaSortOrder(madrasaId)) + 1 });
      return { row, created: true };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = await this.findAreaByName(madrasaId, name);
      if (!winner) throw err;
      return { row: winner, created: false };
    }
  }

  /** Update + keep the denormalized member `area` text in step, in one transaction. */
  async updateArea(madrasaId: number, id: number, data: Prisma.DonorAreaUncheckedUpdateInput, rename: string | null) {
    return prisma.$transaction(async (tx) => {
      const row = await tx.donorArea.update({ where: { id }, data, select: areaSelect });
      const renamed = rename ? await tx.donorMember.updateMany({ where: { madrasaId, areaId: id }, data: { area: rename } }) : { count: 0 };
      return { row, renamedMembers: renamed.count };
    });
  }

  deleteArea(id: number) {
    return prisma.donorArea.delete({ where: { id } });
  }

  /** Members (trash included - SetNull would silently drop their area) in an area. */
  countMembersOfArea(madrasaId: number, areaId: number) {
    return prisma.donorMember.count({ where: { madrasaId, areaId } });
  }

  async reorderAreas(madrasaId: number, ids: number[]) {
    await prisma.$transaction(
      ids.map((id, index) => prisma.donorArea.updateMany({ where: { id, madrasaId }, data: { sortOrder: index + 1 } })),
    );
  }

  assignAreaCollector(madrasaId: number, areaId: number, collectorId: number | null, onlyUnassigned: boolean) {
    return prisma.donorMember.updateMany({
      where: { madrasaId, areaId, deletedAt: null, ...(onlyUnassigned ? { collectorId: null } : {}) },
      data: { collectorId },
    });
  }

  /* ================= collectors ================= */

  async listCollectors(madrasaId: number) {
    const [rows, members, cash] = await Promise.all([
      prisma.donorCollector.findMany({ where: { madrasaId }, select: collectorSelect, orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }] }),
      prisma.donorMember.groupBy({
        by: ["collectorId"],
        where: { madrasaId, deletedAt: null, collectorId: { not: null } },
        _count: { _all: true },
      }),
      prisma.donorPayment.groupBy({
        by: ["collectorId"],
        where: { ...liveCash(madrasaId), collectorId: { not: null } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);
    const memberCount = new Map(members.map((m) => [m.collectorId, m._count._all]));
    const cashBy = new Map(cash.map((c) => [c.collectorId, { amount: sumOf(c._sum.amount), count: c._count._all }]));
    return rows.map((r) => ({
      ...r,
      memberCount: memberCount.get(r.id) ?? 0,
      cashInHand: cashBy.get(r.id)?.amount ?? 0,
      pendingCount: cashBy.get(r.id)?.count ?? 0,
    }));
  }

  findCollector(madrasaId: number, id: number) {
    return prisma.donorCollector.findFirst({ where: { id, madrasaId }, select: collectorSelect });
  }

  findCollectorByUser(madrasaId: number, userId: number) {
    return prisma.donorCollector.findFirst({ where: { madrasaId, userId }, select: collectorSelect });
  }

  createCollector(data: Prisma.DonorCollectorUncheckedCreateInput) {
    return prisma.donorCollector.create({ data, select: collectorSelect });
  }

  updateCollector(id: number, data: Prisma.DonorCollectorUncheckedUpdateInput) {
    return prisma.donorCollector.update({ where: { id }, data, select: collectorSelect });
  }

  deleteCollector(id: number) {
    return prisma.donorCollector.delete({ where: { id } });
  }

  /** Every payment ever received by the collector (trash included - it is history). */
  countPaymentsOfCollector(madrasaId: number, collectorId: number) {
    return prisma.donorPayment.count({ where: { madrasaId, collectorId } });
  }

  async collectorCash(madrasaId: number, collectorId: number): Promise<{ amount: number; count: number }> {
    const agg = await prisma.donorPayment.aggregate({
      where: { ...liveCash(madrasaId), collectorId },
      _sum: { amount: true },
      _count: { _all: true },
    });
    return { amount: sumOf(agg._sum.amount), count: agg._count._all };
  }

  countMembersOfCollector(madrasaId: number, collectorId: number) {
    return prisma.donorMember.count({ where: { madrasaId, collectorId, deletedAt: null } });
  }

  async sumCollectedOn(madrasaId: number, collectorId: number, day: Date): Promise<number> {
    const agg = await prisma.donorPayment.aggregate({
      where: { madrasaId, collectorId, deletedAt: null, paidOn: day },
      _sum: { amount: true },
    });
    return sumOf(agg._sum.amount);
  }

  /** Active tenant users with the collector they are already linked to (if any). */
  listLinkableUsers(madrasaId: number) {
    return prisma.user.findMany({
      where: { madrasaId, OR: [{ isActive: 1 }, { isActive: null }] },
      select: { id: true, name: true, mobile: true, donorCollectors: { where: { madrasaId }, select: { id: true, name: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }

  findUser(madrasaId: number, userId: number) {
    return prisma.user.findFirst({ where: { id: userId, madrasaId }, select: { id: true, name: true } });
  }

  findMembersByNos(madrasaId: number, memberNos: number[]) {
    return prisma.donorMember.findMany({
      where: { madrasaId, deletedAt: null, memberNo: { in: memberNos } },
      select: { id: true, memberNo: true, name: true, collectorId: true, collector: { select: { name: true } } },
      orderBy: { memberNo: "asc" },
    });
  }

  setMembersCollector(madrasaId: number, memberIds: number[], collectorId: number | null) {
    return prisma.donorMember.updateMany({ where: { madrasaId, id: { in: memberIds }, deletedAt: null }, data: { collectorId } });
  }

  /* ================= handovers ================= */

  findPendingPayments(madrasaId: number, collectorId: number) {
    return prisma.donorPayment.findMany({
      where: { ...liveCash(madrasaId), collectorId },
      select: pendingPaymentSelect,
      orderBy: [{ paidOn: "asc" }, { id: "asc" }],
    });
  }

  findPaymentsForHandover(tx: Tx, madrasaId: number, ids: number[]) {
    return tx.donorPayment.findMany({
      where: { madrasaId, id: { in: ids } },
      select: { id: true, collectorId: true, isCash: true, handoverId: true, deletedAt: true, amount: true },
    });
  }

  async maxHandoverNo(tx: Tx, madrasaId: number): Promise<number> {
    const agg = await tx.donorHandover.aggregate({ where: { madrasaId }, _max: { handoverNo: true } });
    return agg._max.handoverNo ?? 0;
  }

  createHandover(tx: Tx, data: Prisma.DonorHandoverUncheckedCreateInput) {
    return tx.donorHandover.create({ data, select: { id: true, handoverNo: true } });
  }

  /** Conditional claim: only rows still un-handed live cash of this collector are marked. */
  markPaymentsHanded(tx: Tx, madrasaId: number, collectorId: number, ids: number[], handoverId: number) {
    return tx.donorPayment.updateMany({
      where: { madrasaId, collectorId, id: { in: ids }, isCash: true, handoverId: null, deletedAt: null },
      data: { handoverId },
    });
  }

  listHandovers(madrasaId: number, collectorId: number) {
    return prisma.donorHandover.findMany({
      where: { madrasaId, collectorId, deletedAt: null },
      select: handoverSelect,
      orderBy: [{ handedOn: "desc" }, { id: "desc" }],
    });
  }

  findHandover(madrasaId: number, id: number) {
    return prisma.donorHandover.findFirst({ where: { id, madrasaId, deletedAt: null }, select: handoverSelect });
  }

  findHandoverPayments(madrasaId: number, handoverId: number) {
    return prisma.donorPayment.findMany({
      where: { madrasaId, handoverId },
      select: pendingPaymentSelect,
      orderBy: [{ paidOn: "asc" }, { id: "asc" }],
    });
  }

  /** Soft delete + un-mark its payments, atomically. Returns how many payments were released (null = already gone). */
  async softDeleteHandover(madrasaId: number, id: number): Promise<number | null> {
    return prisma.$transaction(async (tx) => {
      const gone = await tx.donorHandover.updateMany({ where: { id, madrasaId, deletedAt: null }, data: { deletedAt: new Date() } });
      if (gone.count !== 1) return null;
      const released = await tx.donorPayment.updateMany({ where: { madrasaId, handoverId: id }, data: { handoverId: null } });
      return released.count;
    });
  }

  /** Handed-over totals per collector by handedOn in [from, to]. */
  async handedOverByCollector(madrasaId: number, from: Date, to: Date): Promise<Map<number, number>> {
    const rows = await prisma.donorHandover.groupBy({
      by: ["collectorId"],
      where: { madrasaId, deletedAt: null, handedOn: { gte: from, lte: to } },
      _sum: { amount: true },
    });
    return new Map(rows.map((r) => [r.collectorId, sumOf(r._sum.amount)]));
  }

  /** Collected (live payments, paidOn in [from, to]) per collector; key null = no collector. */
  async collectedByCollector(madrasaId: number, from: Date, to: Date): Promise<Map<number | null, { amount: number; count: number }>> {
    const rows = await prisma.donorPayment.groupBy({
      by: ["collectorId"],
      // Imported (legacy) donations were never collected by anyone - keep them
      // out of the আদায়কারী report, or they'd inflate the "no collector" row.
      where: { madrasaId, deletedAt: null, isLegacy: false, paidOn: { gte: from, lte: to } },
      _sum: { amount: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.collectorId, { amount: sumOf(r._sum.amount), count: r._count._all }]));
  }

  /* ================= receipt books ================= */

  listBooks(madrasaId: number, where: Prisma.DonorReceiptBookWhereInput = {}) {
    return prisma.donorReceiptBook.findMany({
      where: { madrasaId, ...where },
      select: bookSelect,
      orderBy: [{ status: "asc" }, { startNo: "asc" }, { id: "asc" }],
    });
  }

  findBook(madrasaId: number, id: number, db: Tx = prisma) {
    return db.donorReceiptBook.findFirst({ where: { id, madrasaId }, select: bookSelect });
  }

  findBookByNo(madrasaId: number, bookNo: string) {
    return prisma.donorReceiptBook.findFirst({
      where: { madrasaId, bookNo: { equals: bookNo, mode: "insensitive" } },
      select: { id: true },
    });
  }

  /** Ranges for the overlap/leaf resolution checks. */
  bookRanges(madrasaId: number) {
    return prisma.donorReceiptBook.findMany({
      where: { madrasaId },
      select: { id: true, bookNo: true, startNo: true, endNo: true, status: true, collectorId: true },
    });
  }

  createBook(data: Prisma.DonorReceiptBookUncheckedCreateInput) {
    return prisma.donorReceiptBook.create({ data, select: bookSelect });
  }

  updateBook(id: number, data: Prisma.DonorReceiptBookUncheckedUpdateInput) {
    return prisma.donorReceiptBook.update({ where: { id }, data, select: bookSelect });
  }

  deleteBook(id: number) {
    return prisma.donorReceiptBook.delete({ where: { id } });
  }

  countLivePaymentsOfBook(madrasaId: number, bookId: number) {
    return prisma.donorPayment.count({ where: { madrasaId, bookId, deletedAt: null } });
  }

  /** Leaf numbers of live payments + voids, per book. */
  async leafUsage(madrasaId: number, bookIds: number[]) {
    if (!bookIds.length) return { payments: new Map<number, number[]>(), voids: new Map<number, number[]>() };
    const [pays, voids] = await Promise.all([
      prisma.donorPayment.findMany({
        where: { madrasaId, bookId: { in: bookIds }, deletedAt: null, bookReceiptNo: { not: null } },
        select: { bookId: true, bookReceiptNo: true },
      }),
      prisma.donorReceiptVoid.findMany({ where: { madrasaId, bookId: { in: bookIds } }, select: { bookId: true, leafNo: true } }),
    ]);
    const payments = new Map<number, number[]>();
    for (const p of pays) payments.set(p.bookId as number, [...(payments.get(p.bookId as number) ?? []), p.bookReceiptNo as number]);
    const voidMap = new Map<number, number[]>();
    for (const v of voids) voidMap.set(v.bookId, [...(voidMap.get(v.bookId) ?? []), v.leafNo]);
    return { payments, voids: voidMap };
  }

  /** Is the leaf taken (live payment or void)? Used inside the collect transaction. */
  async leafTaken(madrasaId: number, bookId: number, leafNo: number, db: Tx = prisma): Promise<"USED" | "VOID" | null> {
    const [voided, used] = await Promise.all([
      db.donorReceiptVoid.findFirst({ where: { bookId, leafNo, madrasaId }, select: { id: true } }),
      db.donorPayment.findFirst({ where: { madrasaId, bookId, bookReceiptNo: leafNo, deletedAt: null }, select: { id: true } }),
    ]);
    return voided ? "VOID" : used ? "USED" : null;
  }

  bookLeafPayments(madrasaId: number, bookId: number) {
    return prisma.donorPayment.findMany({
      where: { madrasaId, bookId, deletedAt: null, bookReceiptNo: { not: null } },
      select: { id: true, receiptNo: true, bookReceiptNo: true, amount: true, paidOn: true, member: { select: { memberNo: true, name: true } } },
      orderBy: [{ bookReceiptNo: "asc" }, { id: "asc" }],
    });
  }

  bookVoids(madrasaId: number, bookId: number) {
    return prisma.donorReceiptVoid.findMany({
      where: { madrasaId, bookId },
      select: { id: true, leafNo: true, reason: true, createdById: true, createdAt: true },
      orderBy: { leafNo: "asc" },
    });
  }

  createVoid(data: Prisma.DonorReceiptVoidUncheckedCreateInput) {
    return prisma.donorReceiptVoid.create({ data, select: { id: true, leafNo: true, reason: true } });
  }

  findVoid(madrasaId: number, id: number) {
    return prisma.donorReceiptVoid.findFirst({
      where: { id, madrasaId },
      select: { id: true, leafNo: true, reason: true, bookId: true, book: { select: { bookNo: true } } },
    });
  }

  deleteVoid(id: number) {
    return prisma.donorReceiptVoid.delete({ where: { id } });
  }

  /* ================= reminders ================= */

  findReminderSetting(madrasaId: number) {
    return prisma.donorReminderSetting.findUnique({ where: { madrasaId } });
  }

  upsertReminderSetting(madrasaId: number, data: { autoEnabled: boolean; dayOfMonth: number; minDueMonths: number; template: string | null }) {
    return prisma.donorReminderSetting.upsert({ where: { madrasaId }, create: { madrasaId, ...data }, update: data });
  }

  /** AUTO claim: the unique (member, month, kind) insert wins exactly once across instances. */
  async claimAutoReminder(madrasaId: number, memberId: number, month: Date): Promise<number | null> {
    try {
      const row = await prisma.donorReminderLog.create({
        data: { madrasaId, memberId, month, kind: "AUTO", status: "SKIPPED", error: "pending" },
        select: { id: true },
      });
      return row.id;
    } catch (err) {
      if (isUniqueViolation(err)) return null;
      throw err;
    }
  }

  finishReminderLog(id: number, status: string, error: string | null) {
    return prisma.donorReminderLog.update({ where: { id }, data: { status, error: error?.slice(0, 255) ?? null } });
  }

  /** MANUAL: one row per member per month, the latest attempt wins. */
  upsertManualReminder(madrasaId: number, memberId: number, month: Date, status: string, error: string | null, userId: number | null) {
    const data = { status, error: error?.slice(0, 255) ?? null, createdById: userId, createdAt: new Date() };
    return prisma.donorReminderLog.upsert({
      where: { memberId_month_kind: { memberId, month, kind: "MANUAL" } },
      create: { madrasaId, memberId, month, kind: "MANUAL", channel: "SMS", ...data },
      update: data,
    });
  }

  listReminderLogs(madrasaId: number, where: Prisma.DonorReminderLogWhereInput, take: number) {
    return prisma.donorReminderLog.findMany({
      where: { madrasaId, ...where },
      select: logSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
    });
  }

  /** Madrasas the auto job may act for: auto on, FULL package, live, module active. */
  findAutoReminderSettings() {
    return prisma.donorReminderSetting.findMany({
      where: {
        autoEnabled: true,
        madrasa: {
          servicePackage: "FULL",
          deletedAt: null,
          OR: [{ isActive: 1 }, { isActive: null }],
          madrasaModules: { some: { isActive: 1, module: { keyName: "donor_member" } } },
        },
      },
      select: { madrasaId: true, autoEnabled: true, dayOfMonth: true, minDueMonths: true, template: true },
    });
  }

  async autoRemindedMemberIds(madrasaId: number, month: Date): Promise<Set<number>> {
    const rows = await prisma.donorReminderLog.findMany({ where: { madrasaId, month, kind: "AUTO" }, select: { memberId: true } });
    return new Set(rows.map((r) => r.memberId));
  }
}

export const donorMemberOpsRepository = new DonorMemberOpsRepository();
