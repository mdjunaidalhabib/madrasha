import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedWebsitePlan, WEBSITE_PLAN_SEED } from "./data/plans.seed";

/** Standalone: creates only the "ওয়েবসাইট প্যাকেজ" plan (also part of the
 * main seed.ts). Create-only - an existing row is left untouched.
 * npx ts-node --transpile-only prisma/seed-website-plan.ts */
async function main() {
  const prisma = new PrismaClient();
  try {
    const id = await seedWebsitePlan(prisma.plan);
    console.log(`Website plan ready: #${id} ${WEBSITE_PLAN_SEED.name}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
