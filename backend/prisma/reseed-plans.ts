import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { strict as assert } from "node:assert";
import { PLAN_SEEDS, WEBSITE_PLAN_SEED } from "../src/shared/subscription/plan-defaults";

/** The website-only plan is not a student tier: it is never remapped to one.
 * It is parked and re-created right after the 9 tiers (ID 10) with its own
 * current values, and its subscriptions follow it. */
const WEBSITE_PLAN_ID = PLAN_SEEDS.length + 1;

/** Deliberate catalogue reset, unlike the create-only regular seed.
 * npx ts-node prisma/reseed-plans.ts            # read-only preview
 * npx ts-node prisma/reseed-plans.ts --apply    # backup + atomic reset
 * Replaces all plan prices/metadata with defaults and assigns IDs 1..9.
 * Preserves subscriptions, dates, amounts, payments, tenant limits and modules.
 * Keep the backend stopped during execution; restart to clear cached plan IDs.
 */
async function main() {
  const args = process.argv.slice(2);
  if (
    args.some((arg) => !["--apply", "--dry-run"].includes(arg)) ||
    (args.includes("--apply") && args.includes("--dry-run"))
  ) {
    throw new Error("Use --dry-run (default) or --apply.");
  }
  const apply = args.includes("--apply");
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(
      async (tx) => {
        if (apply) {
          await tx.$executeRawUnsafe(
            "LOCK TABLE plans, madrasa_subscriptions, plan_division_reg_blocks, subscription_payments IN ACCESS EXCLUSIVE MODE",
          );
        }
        const [allPlans, subscriptions, blocks, payments] = await Promise.all([
          tx.plan.findMany({ orderBy: { id: "asc" } }),
          tx.madrasaSubscription.findMany({ orderBy: { id: "asc" } }),
          tx.planDivisionRegBlock.findMany({ orderBy: [{ planId: "asc" }, { divisionId: "asc" }] }),
          tx.subscriptionPayment.findMany({ orderBy: { id: "asc" } }),
        ]);
        // Website plans are identified by their service package (the name is
        // only a fallback for a row that predates the column).
        const websitePlans = allPlans.filter((p) => p.servicePackage === "WEBSITE_ONLY" || p.name === WEBSITE_PLAN_SEED.name);
        if (websitePlans.length > 1) {
          throw new Error("More than one website plan: manual mapping required.");
        }
        const websitePlan = websitePlans[0] ?? null;
        const plans = allPlans.filter((p) => p !== websitePlan);
        // This reset knows only the 9 tiers: the 50-student step plans (and
        // their subscriptions) would be folded into the nearest tier.
        if (plans.some((p) => !PLAN_SEEDS.some((seed) => seed.studentLimit === p.studentLimit))) {
          throw new Error("50-student step plans exist: this 9-tier reset would merge them. Aborting before writes.");
        }
        // Negative IDs temporarily park old rows. Both known foreign keys cascade
        // ON UPDATE; verify before changing any IDs, rather than assuming schema.
        const references = await tx.$queryRaw<{ table_name: string; update_action: string }[]>`
        SELECT conrelid::regclass::text AS table_name, confupdtype::text AS update_action
        FROM pg_constraint WHERE contype = 'f' AND confrelid = 'plans'::regclass`;
        if (
          references.length !== 2 ||
          references.some(
            (r) =>
              !["madrasa_subscriptions", "plan_division_reg_blocks"].includes(r.table_name) ||
              r.update_action !== "c",
          )
        ) {
          throw new Error("Unexpected plan foreign keys: aborting before writes.");
        }
        if (websitePlan && websitePlan.id <= 0) {
          throw new Error("Unsupported website plan ID: manual mapping required.");
        }
        if (
          plans.some(
            (p) =>
              p.id <= 0 ||
              p.name.startsWith("__reseed_old_") ||
              p.studentLimit < 0 ||
              p.studentLimit > 2000,
          )
        ) {
          throw new Error("Unsupported plan ID or Custom limit: manual mapping required.");
        }
        const mapping = new Map<number, number>();
        for (const old of plans) {
          const seed = [...PLAN_SEEDS].sort(
            (a, b) =>
              Math.abs(a.studentLimit - old.studentLimit) -
                Math.abs(b.studentLimit - old.studentLimit) || b.studentLimit - a.studentLimit,
          )[0];
          const newId = PLAN_SEEDS.indexOf(seed) + 1;
          mapping.set(old.id, newId);
          console.log(
            JSON.stringify({ oldId: old.id, oldName: old.name, newId, newName: seed.name }),
          );
        }
        if (websitePlan) {
          mapping.set(websitePlan.id, WEBSITE_PLAN_ID);
          console.log(JSON.stringify({ oldId: websitePlan.id, oldName: websitePlan.name, newId: WEBSITE_PLAN_ID, kept: true }));
        }
        const newBlocks: { planId: number; divisionId: number; blockSize: number }[] = [];
        for (const [index, seed] of PLAN_SEEDS.entries()) {
          // Preserve the tier's configured registration blocks where available;
          // otherwise copy the nearest existing tier's preset, not tenant data.
          const source = plans
            .filter((p) => blocks.some((b) => b.planId === p.id))
            .sort(
              (a, b) =>
                Math.abs(a.studentLimit - seed.studentLimit) -
                  Math.abs(b.studentLimit - seed.studentLimit) ||
                Number(b.name === seed.name) - Number(a.name === seed.name) ||
                b.studentLimit - a.studentLimit,
            )[0];
          for (const block of blocks.filter((b) => b.planId === source?.id)) {
            newBlocks.push({
              planId: index + 1,
              divisionId: block.divisionId,
              blockSize: block.blockSize,
            });
          }
        }
        console.log(
          JSON.stringify({
            mode: apply ? "APPLY" : "DRY RUN",
            replaceWith: PLAN_SEEDS.map((p, i) => ({ id: i + 1, ...p })),
            subscriptionsPreserved: subscriptions.length,
            paymentsPreserved: payments.length,
            registrationBlocks: newBlocks,
          }),
        );
        if (!apply) return;

        const backupDir = resolve(__dirname, "../../.cache");
        mkdirSync(backupDir, { recursive: true });
        const backupPath = resolve(backupDir, `plan-reseed-backup-${Date.now()}.json`);
        writeFileSync(
          backupPath,
          JSON.stringify(
            {
              createdAt: new Date(),
              plans: allPlans,
              subscriptions,
              blocks,
              payments,
              mapping: [...mapping],
            },
            null,
            2,
          ),
          { flag: "wx", mode: 0o600 },
        );
        console.log(`Backup: ${backupPath}`);

        await tx.$executeRawUnsafe("UPDATE plans SET id = -id, name = '__reseed_old_' || id::text");
        for (const [index, seed] of PLAN_SEEDS.entries()) {
          await tx.plan.create({ data: { id: index + 1, ...seed } });
        }
        if (websitePlan) {
          // Same row, new ID: keeps whatever the super admin set (price etc.).
          const { id: _oldId, ...kept } = websitePlan;
          await tx.plan.create({ data: { ...kept, id: WEBSITE_PLAN_ID } });
        }
        for (const [oldId, newId] of mapping) {
          // Raw SQL changes only the FK; historical updatedAt also stays intact.
          await tx.$executeRaw`UPDATE madrasa_subscriptions SET plan_id = ${newId} WHERE plan_id = ${-oldId}`;
        }
        assert.equal(await tx.madrasaSubscription.count({ where: { planId: { lt: 0 } } }), 0);
        if (newBlocks.length) await tx.planDivisionRegBlock.createMany({ data: newBlocks });
        await tx.plan.deleteMany({ where: { id: { lt: 0 } } });

        const after = await tx.madrasaSubscription.findMany({ orderBy: { id: "asc" } });
        assert.deepEqual(
          JSON.parse(JSON.stringify(after)),
          JSON.parse(
            JSON.stringify(subscriptions.map((s) => ({ ...s, planId: mapping.get(s.planId)! }))),
          ),
        );
        assert.deepEqual(
          JSON.parse(
            JSON.stringify(await tx.subscriptionPayment.findMany({ orderBy: { id: "asc" } })),
          ),
          JSON.parse(JSON.stringify(payments)),
        );
        assert.equal(await tx.plan.count(), PLAN_SEEDS.length + (websitePlan ? 1 : 0));
        // ALTER SEQUENCE is transactional; unlike setval it rolls back on failure.
        const nextId = websitePlan ? WEBSITE_PLAN_ID + 1 : PLAN_SEEDS.length + 1;
        await tx.$executeRawUnsafe(
          `DO $$ BEGIN EXECUTE format('ALTER SEQUENCE %s RESTART WITH ${nextId}', pg_get_serial_sequence('plans', 'id')); END $$`,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120_000 },
    );
    console.log(
      apply
        ? "Committed: 9 default plans, IDs 1..9; subscriptions and payments verified unchanged except plan references."
        : "Dry run: no writes.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
