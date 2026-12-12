import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";

export const publicPlanSelect = {
  id: true,
  name: true,
  nameBn: true,
  tagline: true,
  taglineBn: true,
  studentLimit: true,
  durationDays: true,
  price: true,
  renewalPrice: true,
  extraStudentPriceFirst: true,
  extraStudentPriceRenewal: true,
  isFeatured: true,
  accentColor: true,
  servicePackage: true,
  sortOrder: true,
  groupId: true,
} satisfies Prisma.PlanSelect;

export const publicPlanGroupSelect = {
  id: true,
  name: true,
  nameBn: true,
  tagline: true,
  taglineBn: true,
  accentColor: true,
  sortOrder: true,
  servicePackage: true,
} satisfies Prisma.PlanGroupSelect;

export class PublicPlansRepository {
  findGroups() {
    return prisma.planGroup.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: publicPlanGroupSelect,
    });
  }

  findVisible() {
    return prisma.plan.findMany({
      where: { isActive: 1, deletedAt: null, showOnLanding: 1 },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: publicPlanSelect,
    });
  }
}
