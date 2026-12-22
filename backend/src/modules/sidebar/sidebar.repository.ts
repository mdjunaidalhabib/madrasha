import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { getServicePackage } from "../../shared/subscription/service-package";
import { endOfTodayUTC } from "../../shared/utils/date.util";

export class SidebarRepository {
  findServicePackage(madrasaId: number) {
    return getServicePackage(madrasaId);
  }

  findRoleById(roleId: number) {
    return prisma.role.findUnique({
      where: { id: roleId },
      select: { keyName: true, nameBn: true },
    });
  }

  findRolePermissionKeys(roleId: number) {
    return prisma.rolePermission.findMany({
      where: { roleId },
      select: { permission: { select: { keyName: true } } },
    });
  }

  findActiveMadrasaModules(madrasaId: number) {
    return prisma.madrasaModule.findMany({
      where: { madrasaId, isActive: 1, module: { isActive: 1 } },
      include: {
        module: {
          select: { id: true, keyName: true, nameBn: true, groupName: true, sortOrder: true },
        },
      },
      orderBy: [{ module: { sortOrder: "asc" } }, { module: { id: "asc" } }],
    });
  }

  async findMenuLabels(madrasaId: number) {
    const row = await prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { menuLabels: true } });
    return row?.menuLabels ?? null;
  }

  updateMenuLabels(madrasaId: number, labels: Prisma.InputJsonValue | typeof Prisma.DbNull) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data: { menuLabels: labels }, select: { id: true } });
  }

  findFeaturesByModuleIds(moduleIds: number[]) {
    if (!moduleIds.length) return Promise.resolve([]);
    return prisma.moduleFeature.findMany({
      where: { moduleId: { in: moduleIds } },
      select: { id: true, moduleId: true, keyName: true, nameBn: true, sortOrder: true },
      orderBy: [{ moduleId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    });
  }

  /** Badge count for the ইহতিমাম > পেন্ডিং sidebar item (see dashboard.repository.ts's
   * identical query for the dashboard stat tile - kept separate per module boundaries). */
  countPendingAdmissions(madrasaId: number) {
    return prisma.student.count({
      where: { madrasaId, admissionStatus: "PENDING", deletedAt: null },
    });
  }

  countRejectedAdmissions(madrasaId: number) {
    return prisma.student.count({
      where: { madrasaId, admissionStatus: "REJECTED", deletedAt: null },
    });
  }

  /** Badge count for the হিসাব > ভর্তি ফি পেন্ডিং sidebar item - how many
   * distinct students still owe their admission fee (counting students, not
   * invoices, so one student can't inflate it). Deliberately scoped to
   * admission fees only (`admissionFeeTypes` - see
   * FeeService.getAdmissionCategoryNames), not every due invoice - routine
   * monthly tuition/exam/boarding dues aren't "needs office follow-up" the
   * way an unpaid admission fee is. Only APPROVED students - same reasoning
   * as findPendingInvoices in fee.repository.ts. */
  countPendingFeeStudents(madrasaId: number, admissionFeeTypes: string[]) {
    return prisma.student.count({
      where: {
        madrasaId,
        deletedAt: null,
        admissionStatus: "APPROVED",
        invoices: {
          some: { status: { in: ["UNPAID", "PARTIALLY_PAID"] }, feeStructure: { feeType: { in: admissionFeeTypes } } },
        },
      },
    });
  }

  /** Badge count for the ফি ব্যবস্থাপনা > বকেয়া ফী sidebar item - how many
   * distinct students have at least one overdue invoice (any fee type, due
   * today or earlier), same "overdue" definition as
   * FeeRepository.findOverdueInvoices/dashboard's বকেয়া ফি widget. */
  /** দাতা সদস্য → অনলাইন আবেদন badge: claims still waiting for office verification. */
  countPendingDonorClaims(madrasaId: number) {
    return prisma.donorPaymentClaim.count({ where: { madrasaId, status: "PENDING", member: { deletedAt: null } } });
  }

  countOverdueFeeStudents(madrasaId: number) {
    return prisma.student.count({
      where: {
        madrasaId,
        deletedAt: null,
        admissionStatus: { not: "REJECTED" },
        invoices: {
          some: {
            status: { in: ["UNPAID", "PARTIALLY_PAID"] },
            dueDate: { lte: endOfTodayUTC() },
          },
        },
      },
    });
  }
}

export const sidebarRepository = new SidebarRepository();
