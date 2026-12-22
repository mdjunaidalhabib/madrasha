import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/** One-off backfill for already-provisioned institutions - activates the new
 * "দাতা সদস্য" (donor_member) module (MadrasaModule row) for every FULL
 * package institution that already has "accounts" (হিসাব বিভাগ) active.
 * WEBSITE_ONLY institutions are never touched (their modules are forced to
 * WEBSITE_ONLY_MODULES anyway).
 *
 * The "donor_member" ModuleDef/ModuleFeature/Permission rows themselves are
 * created by seed.ts - run `npx prisma db seed` first. An institution that
 * already has a donor_member row (active OR deliberately deactivated by super
 * admin) is left exactly as it is (skipDuplicates).
 *
 * Existing ACCOUNTANT roles get the donor_member.* permissions from
 * `prisma/backfill-default-role-permissions.ts --apply` (baseline list).
 *
 * Phase 2 (আদায়কারী/এলাকা/রসিদ বই/রিমাইন্ডার) needs no extra backfill here:
 * its menus + the donor_member.own permission come from seed.ts, and the
 * migration 20261222180000_donor_members_phase2 backfills donor_areas.
 * donor_member.own is never given by default - assign it to collector roles.
 *
 * Idempotent: safe to re-run.
 *
 * Dry run (default): npx ts-node prisma/backfill-donor-member-module.ts
 * Apply for real:     npx ts-node prisma/backfill-donor-member-module.ts --apply */

const prisma = new PrismaClient();

const APPLY = process.argv.includes("--apply");

async function main() {
  const donorModule = await prisma.moduleDef.findUnique({ where: { keyName: "donor_member" } });
  if (!donorModule) {
    console.log('"donor_member" module not found - run `npx prisma db seed` first.');
    return;
  }

  const accountsModule = await prisma.moduleDef.findUnique({ where: { keyName: "accounts" } });
  if (!accountsModule) {
    console.log('"accounts" module not found - nothing to backfill against.');
    return;
  }

  const targets = await prisma.madrasaModule.findMany({
    where: {
      moduleId: accountsModule.id,
      isActive: 1,
      madrasa: { servicePackage: "FULL", deletedAt: null },
    },
    select: { madrasaId: true },
  });
  const already = await prisma.madrasaModule.findMany({
    where: { moduleId: donorModule.id, madrasaId: { in: targets.map((m) => m.madrasaId) } },
    select: { madrasaId: true },
  });
  console.log(`FULL institutions with হিসাব বিভাগ active: ${targets.length}`);
  console.log(`Already have a দাতা সদস্য row (left untouched): ${already.length}`);
  console.log(`Would get দাতা সদস্য: ${targets.length - already.length}`);

  if (APPLY) {
    const result = await prisma.madrasaModule.createMany({
      data: targets.map((m) => ({ madrasaId: m.madrasaId, moduleId: donorModule.id, isActive: 1 })),
      skipDuplicates: true,
    });
    console.log(`\n✅ Backfill applied - ${result.count} institution(s) got দাতা সদস্য.`);
  } else {
    console.log("\nDry run only - no rows written. Re-run with --apply to actually write these changes.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
