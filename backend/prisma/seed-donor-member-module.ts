import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/** Targeted seed for the "দাতা সদস্য" (donor_member) module - the same rows
 * seed.ts creates (ModuleDef + 15 ModuleFeatures + 4 permissions, and the
 * settings/website sortOrder shift to 14/15), but upsert-only: unlike the full
 * seed.ts it never runs syncDelete, so nothing else in the DB is touched.
 *
 * Idempotent. Dry run (default): npx ts-node prisma/seed-donor-member-module.ts
 * Apply for real:               npx ts-node prisma/seed-donor-member-module.ts --apply */

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

const MODULE = { keyName: "donor_member", name: "Donor Members", nameBn: "দাতা সদস্য", groupName: "core", sortOrder: 13 };
const SORT_SHIFT: Record<string, number> = { settings: 14, website: 15 };

const FEATURES = [
  { keyName: "list", name: "Member List", nameBn: "সদস্য তালিকা", sortOrder: 1 },
  { keyName: "collect", name: "Collect Donation", nameBn: "চাঁদা গ্রহণ", sortOrder: 2 },
  { keyName: "my", name: "My Collection", nameBn: "আমার আদায়", sortOrder: 3 },
  { keyName: "dues_report", name: "Dues Report", nameBn: "বকেয়া রিপোর্ট", sortOrder: 4 },
  { keyName: "collection_report", name: "Collection Report", nameBn: "আদায় রিপোর্ট", sortOrder: 5 },
  { keyName: "collectors_report", name: "Collectors Report", nameBn: "আদায়কারী রিপোর্ট", sortOrder: 6 },
  { keyName: "receipt_audit", name: "Receipt Audit", nameBn: "রসিদ অডিট", sortOrder: 7 },
  { keyName: "collectors", name: "Collectors", nameBn: "আদায়কারী", sortOrder: 8 },
  { keyName: "areas", name: "Areas", nameBn: "এলাকা", sortOrder: 9 },
  { keyName: "receipt_books", name: "Receipt Books", nameBn: "রসিদ বই", sortOrder: 10 },
  { keyName: "reminders", name: "Reminder SMS", nameBn: "রিমাইন্ডার SMS", sortOrder: 11 },
  { keyName: "types", name: "Member Types", nameBn: "সদস্যের ধরণ", sortOrder: 12 },
  { keyName: "claims", name: "Online Claims", nameBn: "অনলাইন আবেদন", sortOrder: 13 },
  { keyName: "portal", name: "Member Portal", nameBn: "সদস্য পোর্টাল", sortOrder: 14 },
  { keyName: "import", name: "Import Old Donors", nameBn: "পুরনো দাতা আমদানি", sortOrder: 15 },
];

const PERMISSIONS = [
  { keyName: "donor_member.read", name: "দাতা সদস্য ও রিপোর্ট দেখুন" },
  { keyName: "donor_member.manage", name: "দাতা সদস্য, ধরণ, অঙ্গীকার ও মাফ ব্যবস্থাপনা" },
  { keyName: "donor_member.collect", name: "দাতা সদস্যের চাঁদা গ্রহণ" },
  { keyName: "donor_member.own", name: "নিজের সদস্যদের চাঁদা আদায় (আদায়কারী)" },
];

async function main() {
  const existingModule = await prisma.moduleDef.findUnique({ where: { keyName: MODULE.keyName } });
  const shifted = await prisma.moduleDef.findMany({ where: { keyName: { in: Object.keys(SORT_SHIFT) } }, select: { keyName: true, sortOrder: true } });
  const existingPerms = await prisma.permission.findMany({ where: { keyName: { in: PERMISSIONS.map((p) => p.keyName) } }, select: { keyName: true } });
  const existingFeatures = existingModule
    ? await prisma.moduleFeature.findMany({ where: { moduleId: existingModule.id }, select: { keyName: true } })
    : [];

  console.log(`module donor_member: ${existingModule ? `exists (id ${existingModule.id})` : "will be created"}`);
  for (const s of shifted) console.log(`module ${s.keyName}: sortOrder ${s.sortOrder} -> ${SORT_SHIFT[s.keyName!]}`);
  console.log(`features: ${FEATURES.length - existingFeatures.length} new, ${existingFeatures.length} existing`);
  console.log(`permissions: ${PERMISSIONS.length - existingPerms.length} new, ${existingPerms.length} existing`);

  if (!APPLY) {
    console.log("\nDry run only - re-run with --apply to write.");
    return;
  }

  await prisma.$transaction(async (tx) => {
    const mod = await tx.moduleDef.upsert({
      where: { keyName: MODULE.keyName },
      update: { name: MODULE.name, nameBn: MODULE.nameBn, groupName: MODULE.groupName, sortOrder: MODULE.sortOrder },
      create: MODULE,
    });
    for (const [keyName, sortOrder] of Object.entries(SORT_SHIFT)) {
      await tx.moduleDef.updateMany({ where: { keyName }, data: { sortOrder } });
    }
    for (const f of FEATURES) {
      await tx.moduleFeature.upsert({
        where: { moduleId_keyName: { moduleId: mod.id, keyName: f.keyName } },
        update: { name: f.name, nameBn: f.nameBn, sortOrder: f.sortOrder },
        create: { ...f, moduleId: mod.id },
      });
    }
    for (const p of PERMISSIONS) {
      await tx.permission.upsert({ where: { keyName: p.keyName }, update: { name: p.name }, create: p });
    }
  });
  console.log("\n✅ donor_member module, features and permissions are in place.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
