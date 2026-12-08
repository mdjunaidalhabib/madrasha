import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/** One-off backfill for already-provisioned institutions - activates the new
 * "অনলাইন ক্লাস" (online_class) module (MadrasaModule row) for every FULL
 * package institution that already has "students" active. WEBSITE_ONLY
 * institutions are never touched (their modules are forced to
 * WEBSITE_ONLY_MODULES anyway).
 *
 * The "online_class" ModuleDef/ModuleFeature rows themselves are created by
 * seed.ts - run `npx prisma db seed` first. An institution that already has
 * an online_class row (active OR deliberately deactivated by super admin) is
 * left exactly as it is (skipDuplicates).
 *
 * Idempotent: safe to re-run.
 *
 * Dry run (default): npx ts-node prisma/backfill-online-class-module.ts
 * Apply for real:     npx ts-node prisma/backfill-online-class-module.ts --apply */

const prisma = new PrismaClient();

const APPLY = process.argv.includes("--apply");

async function main() {
  const onlineClassModule = await prisma.moduleDef.findUnique({ where: { keyName: "online_class" } });
  if (!onlineClassModule) {
    console.log('"online_class" module not found - run `npx prisma db seed` first.');
    return;
  }

  const studentsModule = await prisma.moduleDef.findUnique({ where: { keyName: "students" } });
  if (!studentsModule) {
    console.log('"students" module not found - nothing to backfill against.');
    return;
  }

  const targets = await prisma.madrasaModule.findMany({
    where: {
      moduleId: studentsModule.id,
      isActive: 1,
      madrasa: { servicePackage: "FULL", deletedAt: null },
    },
    select: { madrasaId: true },
  });
  console.log(`FULL institutions with শিক্ষার্থী active: ${targets.length}`);

  if (APPLY) {
    const result = await prisma.madrasaModule.createMany({
      data: targets.map((m) => ({ madrasaId: m.madrasaId, moduleId: onlineClassModule.id, isActive: 1 })),
      skipDuplicates: true,
    });
    console.log(`\n✅ Backfill applied - ${result.count} institution(s) got অনলাইন ক্লাস.`);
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
