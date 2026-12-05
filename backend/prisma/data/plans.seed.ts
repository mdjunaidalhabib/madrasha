import { PLAN_SEEDS, WEBSITE_PLAN_SEED } from "../../src/shared/subscription/plan-defaults";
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
