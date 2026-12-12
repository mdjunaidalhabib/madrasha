import type { PrismaClient } from "@prisma/client";
import {
  PLAN_GROUP_SEEDS,
  PLAN_SEEDS,
  planGroupSeedFor,
  STEP_PLAN_SEEDS,
  WEBSITE_PLAN_SEED,
} from "../../src/shared/subscription/plan-defaults";
export { PLAN_SEEDS, WEBSITE_PLAN_SEED } from "../../src/shared/subscription/plan-defaults";

/** Structural interface keeps this helper usable with Prisma and a test store. */
export async function seedPlans(store: {
  upsert(args: {
    where: { name: string };
    create: (typeof PLAN_SEEDS)[number];
    update: Record<string, never>;
  }): Promise<{ id: number }>;
}): Promise<number[]> {
  const ids: number[] = [];
  for (const plan of PLAN_SEEDS) {
    const row = await store.upsert({ where: { name: plan.name }, create: plan, update: {} });
    ids.push(row.id);
  }
  return ids;
}

/** Create-only, like seedPlans: an existing row (and any price the super
 * admin set on the Plans page) is never overwritten by a re-seed. */
export async function seedWebsitePlan(store: {
  upsert(args: {
    where: { name: string };
    create: typeof WEBSITE_PLAN_SEED;
    update: Record<string, never>;
  }): Promise<{ id: number }>;
}): Promise<number> {
  const row = await store.upsert({ where: { name: WEBSITE_PLAN_SEED.name }, create: WEBSITE_PLAN_SEED, update: {} });
  return row.id;
}

/** Create-only range groups (1-500 …) + the in-between 50-student plans.
 * Existing groups, plans and their prices are never changed; a plan only
 * gets a group when it has none. Catalogue order is then renumbered
 * by student count (website plans last), like the migration does. */
export async function seedPlanGroupsAndSteps(prisma: PrismaClient): Promise<void> {
  const groupIds = new Map<string, number>();
  for (const group of PLAN_GROUP_SEEDS) {
    const row = await prisma.planGroup.upsert({ where: { name: group.name }, create: group, update: {} });
    groupIds.set(group.name, row.id);
  }
  for (const { tierName, ...step } of STEP_PLAN_SEEDS) {
    const taken = await prisma.plan.findFirst({
      where: {
        OR: [
          { name: step.name },
          { studentLimit: step.studentLimit, servicePackage: "FULL", deletedAt: null },
        ],
      },
      select: { id: true },
    });
    if (taken) continue;
    const tier = await prisma.plan.findFirst({
      where: { name: tierName },
      select: { regBlocks: { select: { divisionId: true, blockSize: true } } },
    });
    await prisma.plan.create({
      data: {
        ...step,
        groupId: groupIds.get(planGroupSeedFor(step.studentLimit).name),
        regBlocks: tier?.regBlocks.length ? { createMany: { data: tier.regBlocks } } : undefined,
      },
    });
  }
  const ungrouped = await prisma.plan.findMany({
    where: { groupId: null, servicePackage: "FULL", studentLimit: { gt: 0 } },
    select: { id: true, studentLimit: true },
  });
  for (const plan of ungrouped) {
    await prisma.plan.update({
      where: { id: plan.id },
      data: { groupId: groupIds.get(planGroupSeedFor(plan.studentLimit).name) },
    });
  }
  const rows = await prisma.plan.findMany({
    where: { deletedAt: null },
    select: { id: true, sortOrder: true, studentLimit: true, servicePackage: true },
  });
  rows.sort(
    (a, b) =>
      Number(a.servicePackage === "WEBSITE_ONLY") - Number(b.servicePackage === "WEBSITE_ONLY") ||
      a.studentLimit - b.studentLimit ||
      a.sortOrder - b.sortOrder ||
      a.id - b.id,
  );
  for (const [index, row] of rows.entries()) {
    if (row.sortOrder !== index + 1) {
      await prisma.plan.update({ where: { id: row.id }, data: { sortOrder: index + 1 } });
    }
  }
}
