import { PLAN_SEEDS, seedPlanGroupsAndSteps, seedPlans, seedWebsitePlan } from "./data/plans.seed";
import "dotenv/config";
import { InstitutionType, PrismaClient } from "@prisma/client";
import { logger } from "../src/shared/logger/logger";

import {
  NON_MADRASA_BOOKS,
  NON_MADRASA_CLASSES,
  NON_MADRASA_DIVISIONS,
  NON_MADRASA_FEE_TIERS,
  NON_MADRASA_REG_BLOCKS,
  RETIRED_CATALOGUE_BOOKS,
  RETIRED_CATALOGUE_CLASSES,
} from "./seed-institutions";

const prisma = new PrismaClient();

const defaultExams = [
  { keyName: "monthly", name: "মাসিক পরীক্ষা", sortOrder: 1 },
  { keyName: "first_term", name: "প্রথম সাময়িক পরীক্ষা", sortOrder: 2 },
  { keyName: "second_term", name: "দ্বিতীয় সাময়িক পরীক্ষা", sortOrder: 3 },
  { keyName: "annual", name: "বার্ষিক পরীক্ষা", sortOrder: 4 },
];

// Passing bands only. A fail grade (F / রাসিব) is NOT a band: failed students
// automatically get DEFAULT_*_GRADE_FALLBACK (result-panel.constants.ts).
const defaultGeneralGrades = [
  { keyName: "a_plus", name: "A+", minMark: 80, maxMark: 100, point: 5, sortOrder: 1 },
  { keyName: "a", name: "A", minMark: 70, maxMark: 79, point: 4, sortOrder: 2 },
  { keyName: "a_minus", name: "A-", minMark: 60, maxMark: 69, point: 3.5, sortOrder: 3 },
  { keyName: "b", name: "B", minMark: 50, maxMark: 59, point: 3, sortOrder: 4 },
  { keyName: "c", name: "C", minMark: 40, maxMark: 49, point: 2, sortOrder: 5 },
  { keyName: "d", name: "D", minMark: 33, maxMark: 39, point: 1, sortOrder: 6 },
];

const defaultMadrasaGrades = [
  { keyName: "mumtaz", name: "মুমতায", minMark: 80, maxMark: 100, sortOrder: 1 },
  {
    keyName: "jayyid_jiddan",
    name: "জাঃ জিদ্দান",
    minMark: 65,
    maxMark: 79,
    sortOrder: 2,
  },
  { keyName: "jayyid", name: "জায়্যিদ", minMark: 50, maxMark: 64, sortOrder: 3 },
  { keyName: "maqbul", name: "মাকবুল", minMark: 33, maxMark: 49, sortOrder: 4 },
];

const defaultSettings = [{ name: "fail_mark", value: "33" }];

async function syncDelete(
  label: string,
  existing: { id: number }[],
  keepIds: number[],
  del: (id: number) => Promise<unknown>,
) {
  const keep = new Set(keepIds);
  for (const row of existing) {
    if (keep.has(row.id)) continue;
    try {
      await del(row.id);
      logger.info(`Removed ${label} (id=${row.id}) - no longer in seed.ts`);
    } catch {
      logger.warn(
        `Skipped removing ${label} (id=${row.id}) - still referenced by existing data ` +
          `(e.g. students/teachers/results). Remove that data first if you really want it gone.`,
      );
    }
  }
}

/** Division/Class/Book now also have a Super Admin CRUD UI (add/edit/
 * delete the global catalog directly), so seed.ts can no longer safely
 * upsert-and-sync them - re-running seed would silently revert admin edits
 * (upsert's `update` clause) or delete/deactivate admin-added rows
 * (syncDelete / the old isActive:false sweep). Instead this only ensures
 * the baseline list exists on the very first run; anything that already
 * exists - whether seeded or created through the UI - is left untouched
 * on every later run. */
async function createIfMissing<T extends { id: number }>(
  label: string,
  find: () => Promise<T | null>,
  create: () => Promise<T>,
): Promise<T> {
  const existing = await find();
  if (existing) return existing;
  const created = await create();
  logger.info(`Seeded ${label}`);
  return created;
}

async function main() {
  /* ============== NEW-MADRASA DEFAULT TEMPLATES ==============
     These are platform-level templates only. prisma seed does NOT create a
     madrasa. Active rows are copied when Super Admin creates a madrasa, so
     changing these values and re-running seed affects future madrasas only. */
  const defaultExamIds: number[] = [];
  for (const exam of defaultExams) {
    const row = await prisma.defaultExam.upsert({
      where: { keyName: exam.keyName },
      update: { name: exam.name, sortOrder: exam.sortOrder, isActive: true },
      create: { ...exam, isActive: true },
    });
    defaultExamIds.push(row.id);
  }
  await syncDelete(
    "default exam template",
    await prisma.defaultExam.findMany({ select: { id: true } }),
    defaultExamIds,
    (id) => prisma.defaultExam.delete({ where: { id } }),
  );

  const defaultGeneralGradeIds: number[] = [];
  for (const grade of defaultGeneralGrades) {
    const row = await prisma.defaultGeneralGrade.upsert({
      where: { keyName: grade.keyName },
      update: {
        name: grade.name,
        minMark: grade.minMark,
        maxMark: grade.maxMark,
        point: grade.point,
        sortOrder: grade.sortOrder,
        isActive: true,
      },
      create: { ...grade, isActive: true },
    });
    defaultGeneralGradeIds.push(row.id);
  }
  await syncDelete(
    "default general grade template",
    await prisma.defaultGeneralGrade.findMany({ select: { id: true } }),
    defaultGeneralGradeIds,
    (id) => prisma.defaultGeneralGrade.delete({ where: { id } }),
  );

  const defaultMadrasaGradeIds: number[] = [];
  for (const grade of defaultMadrasaGrades) {
    const row = await prisma.defaultMadrasaGrade.upsert({
      where: { keyName: grade.keyName },
      update: {
        name: grade.name,
        minMark: grade.minMark,
        maxMark: grade.maxMark,
        sortOrder: grade.sortOrder,
        isActive: true,
      },
      create: { ...grade, isActive: true },
    });
    defaultMadrasaGradeIds.push(row.id);
  }
  await syncDelete(
    "default madrasa grade template",
    await prisma.defaultMadrasaGrade.findMany({ select: { id: true } }),
    defaultMadrasaGradeIds,
    (id) => prisma.defaultMadrasaGrade.delete({ where: { id } }),
  );

  const defaultSettingIds: number[] = [];
  for (const setting of defaultSettings) {
    const row = await prisma.defaultSetting.upsert({
      where: { name: setting.name },
      update: { value: setting.value, isActive: true },
      create: { ...setting, isActive: true },
    });
    defaultSettingIds.push(row.id);
  }
  await syncDelete(
    "default setting template",
    await prisma.defaultSetting.findMany({ select: { id: true } }),
    defaultSettingIds,
    (id) => prisma.defaultSetting.delete({ where: { id } }),
  );

  /* ============== IMPORTANT LINKS ==============
     Super Admin has a CRUD UI for these (ড্যাশবোর্ডের গুরুত্বপূর্ণ লিংক), so -
     like the catalog - only insert what's missing (matched by URL); never
     overwrite or delete what an admin edited/added. */
  const importantLinks = [
    { label: "বেফাকুল মাদারিসিল আরাবিয়া বাংলাদেশ", subLabel: "বেফাক", url: "https://befaqbd.org" },
    {
      label: "আল-হাইআতুল উলয়া লিল-জামিআতিল কওমিয়া বাংলাদেশ",
      subLabel: "হাইআ",
      url: "https://alhaiatululya.com",
    },
  ];
  for (const [index, link] of importantLinks.entries()) {
    await createIfMissing(
      `important link "${link.subLabel}"`,
      () => prisma.importantLink.findFirst({ where: { url: link.url } }),
      () =>
        prisma.importantLink.create({ data: { ...link, sortOrder: index + 1, isActive: true } }),
    );
  }

  /* ============== PLANS ============== */
  const plans = PLAN_SEEDS;
  const planIds = await seedPlans(prisma.plan);
  // "শুধু ওয়েবসাইট" প্যাকেজের প্ল্যান - কোনো রেজিস্ট্রেশন ব্লক লাগে না।
  await seedWebsitePlan(prisma.plan);
  // Do not syncDelete plans: legacy and custom plans may have subscriptions.

  /* ============== DIVISIONS ============== */
  const divisions: {
    keyName: string;
    name: string;
    nameBn: string;
    institutionType?: InstitutionType;
  }[] = [
    { keyName: "nurani", name: "Nurani", nameBn: "নূরানী" },
    { keyName: "nazera_hifz", name: "Nazera/Hifz", nameBn: "নাযেরা/হিফজ" },
    { keyName: "kitab", name: "Kitab", nameBn: "কিতাব" },
    { keyName: "takhassus", name: "Takhassus", nameBn: "তাখাসসুস" },
    // School / college / kindergarten catalogues (Division.institutionType) -
    // super admin only offers a new tenant the divisions of its own type.
    // SSC/HSC groups are their own divisions because each group has its own
    // subject list (and can own its own grade scale / fail mark).
    ...NON_MADRASA_DIVISIONS,
  ];
  const divisionIds: Record<string, number> = {};
  for (const d of divisions) {
    const row = await createIfMissing(
      `division: ${d.nameBn}`,
      () => prisma.division.findUnique({ where: { keyName: d.keyName } }),
      () => prisma.division.create({ data: d }),
    );
    divisionIds[d.keyName] = row.id;
  }

  /* ============== PLAN REGISTRATION-BLOCK SIZES ==============
     Per-বিভাগ block size each class gets automatically (see
     assignMissingRegistrationBlocksOnTx). Create-only - a size the super
     admin edited on the Plans page is never overwritten by a re-seed. */
  const planRegBlockSizes: Record<string, Record<string, number>> = {
    Basic: { nurani: 50, nazera_hifz: 50, kitab: 50, takhassus: 50 },
    Standard: { nurani: 50, nazera_hifz: 50, kitab: 50, takhassus: 50 },
    Premium: { nurani: 50, nazera_hifz: 50, kitab: 50, takhassus: 50 },
  };
  for (let index = 0; index < plans.length; index++) {
    // New tiers reuse the nearest existing registration-block preset.
    const preset =
      plans[index].studentLimit <= 100
        ? "Basic"
        : plans[index].studentLimit <= 700
          ? "Standard"
          : "Premium";
    const sizes = {
      ...(planRegBlockSizes[plans[index].name] ?? planRegBlockSizes[preset]),
      ...(NON_MADRASA_REG_BLOCKS[plans[index].name] ?? NON_MADRASA_REG_BLOCKS[preset]),
    };
    const data = Object.entries(sizes)
      .filter(([key]) => divisionIds[key])
      .map(([key, blockSize]) => ({
        planId: planIds[index],
        divisionId: divisionIds[key],
        blockSize,
      }));
    if (data.length) await prisma.planDivisionRegBlock.createMany({ data, skipDuplicates: true });
  }
  // প্ল্যান গ্রুপ (Starter … Max) + প্রতি ৫০ জনে মাঝের প্ল্যান (create-only,
  // রেজি. ব্লক উপরের টিয়ার থেকে কপি - তাই ব্লক সিডের পরে)।
  await seedPlanGroupsAndSteps(prisma);

  /* ============== CLASSES ============== */
  const classesByDivision: Record<string, { name: string; nameBn: string }[]> = {
    nurani: [
      { name: "Child", nameBn: "শিশু" },
      { name: "First", nameBn: "প্রথম" },
      { name: "Second", nameBn: "দ্বিতীয়" },
      { name: "Third", nameBn: "তৃতীয়" },
    ],
    nazera_hifz: [
      { name: "Nazera", nameBn: "নাযেরা" },
      { name: "Hifz", nameBn: "হিফজ" },
    ],
    kitab: [
      { name: "Urdu", nameBn: "উর্দু" },
      { name: "Taisir", nameBn: "তাইসির" },
      { name: "Khususi", nameBn: "খুসুসী" },
      { name: "Mizan", nameBn: "মিজান" },
      { name: "Nahbemir", nameBn: "নাহবেমীর" },
      { name: "Hedayatun Nahw", nameBn: "হেদায়াতুন নাহু" },
      { name: "Kafiya", nameBn: "কাফিয়া" },
      { name: "Sharhe Jami", nameBn: "শরহে জামী" },
      { name: "Sharhe Bekaya", nameBn: "শরহে বেকায়া" },
      { name: "Jalalain", nameBn: "জালালাইন" },
      { name: "Mishkat", nameBn: "মিশকাত" },
      { name: "Dawra", nameBn: "দাওরা" },
    ],
    takhassus: [
      { name: "Ifta", nameBn: "ইফতা" },
      { name: "Adab", nameBn: "আদব" },
      { name: "Hadith", nameBn: "হাদিস" },
      { name: "Tafsir", nameBn: "তাফসির" },
    ],
    ...NON_MADRASA_CLASSES,
  };

  const classIds: Record<string, number> = {}; // key: "division/className"
  let classSortOrder = 0;
  for (const [divisionKey, classes] of Object.entries(classesByDivision)) {
    const divisionId = divisionIds[divisionKey];
    if (!divisionId) continue; // division was removed above / not found
    for (const c of classes) {
      classSortOrder += 1;
      const row = await createIfMissing(
        `class: ${c.nameBn}`,
        () => prisma.class.findUnique({ where: { divisionId_name: { divisionId, name: c.name } } }),
        () =>
          prisma.class.create({
            data: { ...c, divisionId, isActive: true, sortOrder: classSortOrder },
          }),
      );
      classIds[`${divisionKey}/${c.name}`] = row.id;
    }
  }

  // Classes dropped from the baseline: switch the catalogue template off
  // (never delete - tenants' snapshot copies point back at it).
  for (const key of RETIRED_CATALOGUE_CLASSES) {
    const [divisionKey, className] = key.split("/");
    const divisionId = divisionIds[divisionKey];
    if (!divisionId) continue;
    const retired = await prisma.class.updateMany({
      where: { divisionId, name: className, ownerMadrasaId: null, isActive: true },
      data: { isActive: false },
    });
    if (retired.count) logger.info(`Retired catalogue class: ${key}`);
  }

  /* ============== BOOKS ============== */
  const booksByClass: Record<string, { name: string; nameBn: string }[]> = {
    "nurani/Child": [
      { name: "Arabic Education", nameBn: "আরবি শিক্ষা" },
      { name: "Kalima and Hadith", nameBn: "কালিমা ও হাদীস" },
      { name: "Masaalah and General Knowledge", nameBn: "মাসআলাহ ও সাধারণ জ্ঞান" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English", nameBn: "ইংরেজী" },
      { name: "Gonit", nameBn: "গণিত" },
    ],
    "nurani/First": [
      { name: "Arabic Writing", nameBn: "আরবি লেখা" },
      { name: "Quran and Tajweed (Oral)", nameBn: "কোরআন ও তাজবীদ (মৌখিক)" },
      { name: "Hadith Sharif and Kalima", nameBn: "হাদিস শরীফ ও কালিমা" },
      { name: "Masaalah and Adiyaye Salah (Oral)", nameBn: "মাসআলাহ ও আদিয়ায়ে সালাহ (মৌখিক)" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English", nameBn: "ইংরেজী" },
      { name: "Gonit", nameBn: "গণিত" },
    ],
    "nurani/Second": [
      { name: "Arabic Writing", nameBn: "আরবি লেখা" },
      { name: "Quran and Tajweed (Oral)", nameBn: "কোরআন ও তাজবীদ (মৌখিক)" },
      { name: "Hadith Sharif and Dua", nameBn: "হাদিস শরীফ ও দোয়া" },
      { name: "Masaalah and Adiyaye Salah (Oral)", nameBn: "মাসআলাহ ও আদিয়ায়ে সালাহ (মৌখিক)" },
      { name: "Kalima and Asmaul Husna", nameBn: "কালিমা ও আসমাউল হুসনা" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English", nameBn: "ইংরেজী" },
      { name: "Gonit", nameBn: "গণিত" },
    ],
    "nurani/Third": [
      { name: "Arabic Writing", nameBn: "আরবি লেখা" },
      { name: "Quran and Tajweed (Oral)", nameBn: "কোরআন ও তাজবীদ (মৌখিক)" },
      { name: "Hadith Sharif, Dua, Masaalah and Khutbah", nameBn: "হাদিস শরীফ, দোয়া, মাসআলাহ ও খুৎবা" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English", nameBn: "ইংরেজী" },
      { name: "Gonit", nameBn: "গণিত" },
    ],
    "nazera_hifz/Nazera": [
      { name: "Nazera", nameBn: "নাযেরা" },
      { name: "Tajweed", nameBn: "তাজবীদ" },
      { name: "Masael", nameBn: "মাসায়েল" },
    ],
    "nazera_hifz/Hifz": [
      { name: "Hifz", nameBn: "হিফজ" },
      { name: "Tajweed", nameBn: "তাজবীদ" },
      { name: "Masael", nameBn: "মাসায়েল" },
    ],
    "kitab/Urdu": [
      { name: "Urdu", nameBn: "উর্দু" },
      { name: "Arabi", nameBn: "আরবি" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English", nameBn: "ইংরেজি" },
      { name: "Gonit", nameBn: "গণিত" },
      { name: "Poheli Talimul Islam", nameBn: "পহেলি তালিমুল ইসলাম" },
      { name: "Talimul Islam 1,2,3", nameBn: "তালিমুল ইসলাম ১,২,৩" },
      { name: "Beheshti Zewar", nameBn: "বেহেশতি যিওর" },
      { name: "Gulzare Sunnat", nameBn: "গুলজারে সুন্নত" },
      { name: "Rahe Najat", nameBn: "রাহে নাজাত" },
      { name: "Mojizate Rasul", nameBn: "মুজিযাতে রাসূল" },
    ],
    "kitab/Taisir": [
      { name: "Talimul Islam 4", nameBn: "তালিমুল ইসলাম ৪" },
      { name: "Urdu Tesri", nameBn: "উর্দু তেসরী" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English & Grammar", nameBn: "ইংরেজি ও গ্রামার" },
      { name: "Gonit", nameBn: "গণিত" },
      { name: "Itihas O Bhugol", nameBn: "ইতিহাস ও ভূগোল" },
    ],
    "kitab/Khususi": [
      { name: "Talimul Islam 1-4", nameBn: "তালিমুল ইসলাম ১-৪" },
      { name: "Urdu Qaida", nameBn: "উর্দু কায়েদা" },
      { name: "Urdu Tesri", nameBn: "উর্দু তেসরী" },
      { name: "Eso Arabi Shikhi 1", nameBn: "এসো আরবি শিখি ১" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English & Grammar", nameBn: "ইংরেজি ও গ্রামার" },
      { name: "Gonit", nameBn: "গণিত" },
      { name: "Itihas O Bhugol", nameBn: "ইতিহাস ও ভূগোল" },
    ],
    "kitab/Mizan": [
      { name: "Mizanus Sarf", nameBn: "মীযানুস সারফ" },
      { name: "Eso Arabi Shikhi 2", nameBn: "এসো আরবি শিখি ২" },
      { name: "Bakuratul Adab", nameBn: "বাকুরাতুল আদব" },
      { name: "Beheshti Gawhar", nameBn: "বেহেশতী গাওহার" },
      { name: "Tarikhul Islam", nameBn: "তারীখুল ইসলাম" },
      { name: "Bangla", nameBn: "বাংলা" },
      { name: "English & Grammar", nameBn: "ইংরেজি ও গ্রামার" },
    ],
    "kitab/Nahbemir": [
      { name: "Nahbemir", nameBn: "নাহবেমীর" },
      { name: "Sharhe Miate Amil", nameBn: "শরহে মিআতে আমিল" },
      { name: "Ilmus Sarf 3 & 4", nameBn: "ইলমুস সারফ ৩ ও ৪" },
      { name: "Rawzatul Adab", nameBn: "রওজাতুল আদব" },
      { name: "Gulistan", nameBn: "গুলিস্তাঁ" },
      { name: "Sirate Khatamul Ambia", nameBn: "সীরাতে খাতামুল আম্বিয়া" },
      { name: "Al-Fiqhul Muyassar", nameBn: "আল-ফিকহুল মুয়াসসার" },
    ],
    "kitab/Hedayatun Nahw": [
      { name: "Hedayatun Nahw", nameBn: "হেদায়াতুন নাহু" },
      { name: "Ilmus Sigah", nameBn: "ইলমুস সীগাহ" },
      { name: "Nurul Iyzah", nameBn: "নূরুল ঈযাহ" },
      { name: "Mukhtasarul Quduri", nameBn: "মুখতাসারুল কুদুরী" },
      { name: "Taisirul Mantiq", nameBn: "তাইসীরুল মানতিক" },
      { name: "Mirqat", nameBn: "মিরকাত" },
      { name: "Tarjamatul Quran", nameBn: "তরজমাতুল কুরআন" },
      { name: "At-Tariq Ilal Insha 1", nameBn: "আত-তরীক ইলাল ইনশা ১" },
      { name: "Al-Qiraatur Rashida 1 & 2", nameBn: "আল-কিরাআতুর রাশেদা ১ ও ২" },
    ],
    "kitab/Kafiya": [
      { name: "Kafiya", nameBn: "কাফিয়া" },
      { name: "Durusul Balagah", nameBn: "দুরূসুল বালাগাহ" },
      { name: "At-Tariq Ilal Insha 2", nameBn: "আত-তরীক ইলাল ইনশা ২" },
      { name: "Tarjamatul Quran", nameBn: "তরজমাতুল কুরআন" },
    ],
    "kitab/Sharhe Jami": [
      { name: "Sharhe Jami", nameBn: "শরহে জামী" },
      { name: "Sharhut Tahzib", nameBn: "শরহুত তাহযীব" },
      { name: "Tarjamatul Quran", nameBn: "তরজমাতুল কুরআন" },
    ],
    "kitab/Sharhe Bekaya": [
      { name: "Sharhe Bekaya", nameBn: "শরহে বেকায়া" },
      { name: "Mukhtasarul Maani", nameBn: "মুখতাসারুল মাআনী" },
      { name: "Nurul Anwar 1", nameBn: "নূরুল আনওয়ার ১" },
      { name: "Maqamatul Hariri", nameBn: "মাকামাতুল হারীরী" },
      { name: "At-Tariq Ilal Insha 3", nameBn: "আত-তরীক ইলাল ইনশা ৩" },
      { name: "Tarjamatul Quran", nameBn: "তরজমাতুল কুরআন" },
      { name: "Sirajee", nameBn: "সিরাজী" },
    ],
    "kitab/Jalalain": [
      { name: "Tafsire Jalalain", nameBn: "তাফসিরে জালালাইন" },
      { name: "Hedaya 1", nameBn: "হেদায়া ১" },
      { name: "Hedaya 2", nameBn: "হেদায়া ২" },
      { name: "Nurul Anwar 2", nameBn: "নূরুল আনওয়ার ২" },
      { name: "Al-Fawzul Kabir", nameBn: "আল-ফাউযুল কাবীর" },
      { name: "Aqidatut Tahawi", nameBn: "আকীদাতুত তাহাবী" },
    ],
    "kitab/Mishkat": [
      { name: "Mishkatul Masabih", nameBn: "মিশকাতুল মাসাবীহ" },
      { name: "Hedaya 3", nameBn: "হেদায়া ৩" },
      { name: "Hedaya 4", nameBn: "হেদায়া ৪" },
      { name: "Sharhe Nukhbatul Fikar", nameBn: "শরহে নুখবাতুল ফিকার" },
      { name: "Tafsire Baizavi", nameBn: "তাফসীরে বায়যাবী" },
      { name: "Sharhul Aqaid An-Nasafiyyah", nameBn: "শরহুল আকাঈদ আন-নাসাফিয়্যাহ" },
      { name: "Tarikhe Deoband", nameBn: "তারীখে দেওবন্দ" },
    ],
    "kitab/Dawra": [
      { name: "Sahih Bukhari", nameBn: "সহীহ বুখারী" },
      { name: "Sahih Muslim", nameBn: "সহীহ মুসলিম" },
      { name: "Sunan Abu Dawood", nameBn: "সুনানে আবু দাউদ" },
      { name: "Jame Tirmizi", nameBn: "জামে তিরমিযী" },
      { name: "Sunan Nasai", nameBn: "সুনানে নাসায়ী" },
      { name: "Sunan Ibn Majah", nameBn: "সুনানে ইবনে মাজাহ" },
      { name: "Muwatta Imam Malik", nameBn: "মুআত্তা ইমাম মালিক" },
      { name: "Sharhe Maanil Asar", nameBn: "শরহে মাআনিল আসার" },
      { name: "Aqidah", nameBn: "আকীদাহ" },
      { name: "Tafsir", nameBn: "তাফসির" },
    ],
    "takhassus/Ifta": [
      { name: "Advanced Fiqh", nameBn: "উচ্চতর ফিকহ" },
      { name: "Usulul Fiqh", nameBn: "উসূলুল ফিকহ" },
      { name: "Fatwa Practice", nameBn: "ফতোয়া অনুশীলন" },
      { name: "Research", nameBn: "গবেষণা" },
    ],
    "takhassus/Adab": [
      { name: "Arabic Literature", nameBn: "আরবি সাহিত্য" },
      { name: "Balagat", nameBn: "বালাগাত" },
      { name: "Nahw", nameBn: "নাহু" },
      { name: "Sarf", nameBn: "সারফ" },
    ],
    "takhassus/Hadith": [
      { name: "Usulul Hadith", nameBn: "উসূলুল হাদিস" },
      { name: "Ilalul Hadith", nameBn: "ইলালুল হাদিস" },
      { name: "Rijal", nameBn: "রিজাল" },
      { name: "Takhrij", nameBn: "তাখরিজ" },
    ],
    "takhassus/Tafsir": [
      { name: "Ulumul Quran", nameBn: "উলূমুল কুরআন" },
      { name: "Usulut Tafsir", nameBn: "উসূলুত তাফসির" },
      { name: "Tafsir Research", nameBn: "তাফসির গবেষণা" },
      { name: "Arabic Language", nameBn: "আরবি ভাষা" },
    ],
    ...NON_MADRASA_BOOKS,
  };

  const bookIds: Record<string, number> = {}; // key: "division/className/bookName"
  for (const [classKey, books] of Object.entries(booksByClass)) {
    const classId = classIds[classKey];
    if (!classId) continue; // class was removed above / not found
    for (const b of books) {
      const row = await createIfMissing(
        `book: ${b.nameBn}`,
        () => prisma.book.findUnique({ where: { classId_name: { classId, name: b.name } } }),
        () => prisma.book.create({ data: { ...b, classId } }),
      );
      bookIds[`${classKey}/${b.name}`] = row.id;
    }
  }

  // Books dropped from the baseline: delete the catalogue row only while
  // nothing points at it (Book deletes cascade into links and marks).
  for (const key of RETIRED_CATALOGUE_BOOKS) {
    const [divisionKey, className, bookName] = key.split("/");
    const classId = classIds[`${divisionKey}/${className}`];
    if (!classId) continue;
    const retired = await prisma.book.deleteMany({
      where: {
        classId,
        name: bookName,
        ownerMadrasaId: null,
        madrasaBooks: { none: {} },
        teacherAssignments: { none: {} },
        marks: { none: {} },
        markSubmissions: { none: {} },
        markComponentConfigs: { none: {} },
      },
    });
    if (retired.count) logger.info(`Retired catalogue book: ${key}`);
  }

  /* ============== MODULES ============== */
  const modules = [
    {
      keyName: "dashboard",
      name: "Dashboard",
      nameBn: "ড্যাশবোর্ড",
      groupName: "core",
      sortOrder: 1,
    },
    { keyName: "ihtemam", name: "ihtemam", nameBn: "ইহতিমাম", groupName: "core", sortOrder: 2 },
    {
      keyName: "reports",
      name: "Reports",
      nameBn: "রিপোর্ট সমূহ",
      groupName: "core",
      sortOrder: 3,
    },
    {
      keyName: "talimat",
      name: "Talimat",
      nameBn: "তালিমাত",
      groupName: "education",
      sortOrder: 4,
    },
    {
      keyName: "accounts",
      name: "Accounts",
      nameBn: "হিসাব বিভাগ",
      groupName: "core",
      sortOrder: 5,
    },
    {
      keyName: "fee",
      name: "Fee Management",
      nameBn: "ফি ব্যবস্থাপনা",
      groupName: "core",
      sortOrder: 6,
    },
    {
      keyName: "attendance",
      name: "Attendance",
      nameBn: "উপস্থিতি",
      groupName: "core",
      sortOrder: 7,
    },
    {
      keyName: "students",
      name: "Students",
      nameBn: "শিক্ষার্থী",
      groupName: "core",
      sortOrder: 8,
    },
    {
      keyName: "teacher_staff",
      name: "Teacher Staff",
      nameBn: "শিক্ষক ও স্টাফ",
      groupName: "core",
      sortOrder: 9,
    },
    {
      keyName: "communication",
      name: "Communication",
      nameBn: "SMS/ইমেইল",
      groupName: "core",
      sortOrder: 10,
    },
    {
      keyName: "library",
      name: "Library",
      nameBn: "লাইব্রেরি",
      groupName: "core",
      sortOrder: 11,
    },
    // অনলাইন ক্লাস (Google Meet/Zoom link-based live classes) - FULL package
    // only; WEBSITE_ONLY never shows it (WEBSITE_ONLY_MODULES allowlist).
    {
      keyName: "online_class",
      name: "Online Classes",
      nameBn: "অনলাইন ক্লাস",
      groupName: "education",
      sortOrder: 12,
    },
    // দাতা সদস্য (regular donors: pledges, dues, collections) - FULL package
    // only; WEBSITE_ONLY never shows it (WEBSITE_ONLY_MODULES allowlist).
    {
      keyName: "donor_member",
      name: "Donor Members",
      nameBn: "দাতা সদস্য",
      groupName: "core",
      sortOrder: 13,
    },
    { keyName: "settings", name: "Settings", nameBn: "সেটিং", groupName: "core", sortOrder: 14 },
    {
      keyName: "website",
      name: "Website Settings",
      nameBn: "ওয়েবসাইট সেটিংস",
      groupName: "core",
      sortOrder: 15,
    },
  ];
  const moduleIds: Record<string, number> = {};
  for (const m of modules) {
    const row = await prisma.moduleDef.upsert({
      where: { keyName: m.keyName },
      update: { name: m.name, nameBn: m.nameBn, groupName: m.groupName, sortOrder: m.sortOrder },
      create: m,
    });
    moduleIds[m.keyName] = row.id;
  }
  await syncDelete(
    "module",
    await prisma.moduleDef.findMany({ select: { id: true } }),
    Object.values(moduleIds),
    (id) => prisma.moduleDef.delete({ where: { id } }),
  );

  /* ============== MODULE FEATURES ============== */
  const featuresByModule: Record<
    string,
    { keyName: string; name: string; nameBn: string; sortOrder: number }[]
  > = {
    ihtemam: [
      {
        keyName: "pending",
        name: "Pending Admission",
        nameBn: "পেন্ডিং ভর্তি অনুমোদন",
        sortOrder: 1,
      },
      {
        keyName: "rejected",
        name: "Rejected Admissions",
        nameBn: "বাতিল হওয়া আবেদন",
        sortOrder: 2,
      },
      {
        keyName: "fee_management",
        name: "Fee Setup",
        nameBn: "ফি সেটাপ",
        sortOrder: 3,
      },
      {
        keyName: "fee_categories",
        name: "Fee Categories",
        nameBn: "ফি ধরণ সেটিংস",
        sortOrder: 4,
      },
      // Always last in ইহতিমাম.
      {
        keyName: "activity",
        name: "Activity Log",
        nameBn: "অ্যাক্টিভিটি লগ",
        sortOrder: 99,
      },
    ],
    // "teacher_admission"/"all_teacher" moved here from ইহতিমাম, joined by
    // the new স্টাফ (non-academic staff) admission/list pair.
    teacher_staff: [
      {
        keyName: "teacher_admission",
        name: "Teacher Admission",
        nameBn: "নতুন শিক্ষক",
        sortOrder: 1,
      },
      { keyName: "all_teacher", name: "All Teachers", nameBn: "শিক্ষকসমূহ", sortOrder: 2 },
      {
        keyName: "staff_admission",
        name: "Staff Admission",
        nameBn: "নতুন স্টাফ",
        sortOrder: 3,
      },
      { keyName: "all_staff", name: "All Staff", nameBn: "স্টাফসমূহ", sortOrder: 4 },
    ],
    reports: [
      {
        keyName: "academic_report",
        name: "Academic Report",
        nameBn: "একাডেমিক রিপোর্ট",
        sortOrder: 1,
      },
      { keyName: "student_report", name: "Student Report", nameBn: "ছাত্র রিপোর্ট", sortOrder: 2 },
      { keyName: "teacher_report", name: "Teacher Report", nameBn: "শিক্ষক রিপোর্ট", sortOrder: 3 },
      { keyName: "exam_report", name: "Exam Report", nameBn: "পরীক্ষা রিপোর্ট", sortOrder: 4 },
      { keyName: "documents", name: "Documents", nameBn: "ডকুমেন্ট সমূহ", sortOrder: 5 },
    ],
    talimat: [
      {
        keyName: "teacher_assignment",
        name: "Teacher Assignment",
        nameBn: "কিতাব বন্টন",
        sortOrder: 2,
      },
      { keyName: "results", name: "Results", nameBn: "রেজাল্ট", sortOrder: 4 },
      { keyName: "routine", name: "Routine", nameBn: "ক্লাস/পরীক্ষার রুটিন", sortOrder: 5 },
      { keyName: "exam_rooms", name: "Exam Rooms", nameBn: "পরীক্ষার রুম/হল", sortOrder: 6 },
      { keyName: "exam_seat_plan", name: "Seat Plan", nameBn: "সিট প্ল্যান", sortOrder: 7 },
      { keyName: "promotion", name: "Promotion", nameBn: "শিক্ষার্থী প্রমোশন", sortOrder: 9 },
      { keyName: "settings", name: "Settings", nameBn: "সেটিং", sortOrder: 10 },
    ],
    accounts: [
      { keyName: "dashboard", name: "Dashboard", nameBn: "হিসাব ড্যাশবোর্ড", sortOrder: 0 },
      { keyName: "income", name: "Income", nameBn: "আয়/রশিদ জমা", sortOrder: 1 },
      { keyName: "expense", name: "Expense", nameBn: "ব্যয়/ভাউচার তৈরী", sortOrder: 2 },
      { keyName: "report", name: "Report", nameBn: "আয় ব্যয় রিপোর্ট", sortOrder: 3 },
      { keyName: "payroll", name: "Payroll", nameBn: "শিক্ষক বেতন (পেরোল)", sortOrder: 4 },
      { keyName: "transactions", name: "Transactions", nameBn: "সকল লেনদেন", sortOrder: 5 },
      { keyName: "funds", name: "Funds & Categories", nameBn: "ফান্ড ও খাত সেটিংস", sortOrder: 6 },
      { keyName: "activity", name: "Accounts Activity Log", nameBn: "হিসাবের অ্যাক্টিভিটি লগ", sortOrder: 7 },
    ],
    students: [
      { keyName: "new_admission", name: "New Admission", nameBn: "নতুন ভর্তি", sortOrder: 1 },
      { keyName: "list", name: "list", nameBn: "শিক্ষার্থী সমূহ", sortOrder: 2 },
      { keyName: "photos", name: "Photo Upload", nameBn: "ছবি আপলোড", sortOrder: 3 },
      { keyName: "names", name: "Names (3 languages)", nameBn: "নাম (৩ ভাষা)", sortOrder: 4 },
    ],
    // "ফি গ্রহণ" (search-by-student invoice/payment/waive) and "ভর্তি ফি
    // পেন্ডিং" (the admission-fee follow-up queue, moved here from হিসাব
    // বিভাগ) live in their own module instead of being split across
    // শিক্ষার্থী and হিসাব বিভাগ. "ফি সেটাপ" (fee_management) deliberately
    // stays under ইহতিমাম - only the two student-facing collection screens
    // moved.
    fee: [
      { keyName: "fee_collection", name: "Fee Collection", nameBn: "ফি গ্রহণ", sortOrder: 1 },
      {
        keyName: "pending_fee",
        name: "Pending Admission Fee",
        nameBn: "ভর্তি ফি পেন্ডিং",
        sortOrder: 2,
      },
      {
        keyName: "overdue_fee",
        name: "Overdue Fee",
        nameBn: "বকেয়া ফী",
        sortOrder: 3,
      },
    ],
    // Everything attendance-related (manual bulk-mark + biometric devices) lives in its own module instead
    // of being a students sub-feature, so it gets its own top-level sidebar
    // entry.
    attendance: [
      {
        keyName: "attendance_report",
        name: "Attendance Report",
        nameBn: "উপস্থিতি রিপোর্ট",
        sortOrder: 1,
      },
      {
        keyName: "attendance_mark",
        name: "Attendance",
        nameBn: "উপস্থিতি নিন",
        sortOrder: 2,
      },
      {
        keyName: "attendance_devices",
        name: "Attendance Devices",
        nameBn: "উপস্থিতি ডিভাইস",
        sortOrder: 4,
      },
      {
        keyName: "attendance_device_mapping",
        name: "K40 User Mapping",
        nameBn: "K40 ইউজার ম্যাপিং",
        sortOrder: 5,
      },
      {
        keyName: "attendance_device_today",
        name: "Today's Device Attendance",
        nameBn: "আজকের উপস্থিতি (ডিভাইস)",
        sortOrder: 6,
      },
      {
        keyName: "attendance_device_cards",
        name: "Card Enrollment",
        nameBn: "কার্ড এনরোলমেন্ট",
        sortOrder: 7,
      },
      {
        keyName: "attendance_device_settings",
        name: "Device Settings",
        nameBn: "ডিভাইস সেটিংস",
        sortOrder: 8,
      },
      { keyName: "attendance_dashboard", name: "Dashboard", nameBn: "ড্যাশবোর্ড", sortOrder: 0 },
      {
        keyName: "attendance_sessions",
        name: "Session Attendance",
        nameBn: "সেশন উপস্থিতি",
        sortOrder: 3,
      },
      { keyName: "attendance_leaves", name: "Leave Requests", nameBn: "ছুটির আবেদন", sortOrder: 3 },
      {
        keyName: "attendance_payroll",
        name: "Attendance & Payroll",
        nameBn: "উপস্থিতি ও বেতন",
        sortOrder: 9,
      },
      {
        keyName: "attendance_policy",
        name: "Attendance Settings",
        nameBn: "উপস্থিতি সেটিংস",
        sortOrder: 10,
      },
    ],
    communication: [
      { keyName: "single_send", name: "Single Send", nameBn: "একক পাঠান", sortOrder: 1 },
      { keyName: "bulk_send", name: "Bulk Send", nameBn: "বাল্ক পাঠান", sortOrder: 2 },
      { keyName: "history", name: "Send History", nameBn: "পাঠানোর ইতিহাস", sortOrder: 3 },
      {
        keyName: "auto_settings",
        name: "Auto Notifications",
        nameBn: "অটো নোটিফিকেশন",
        sortOrder: 4,
      },
      { keyName: "billing", name: "SMS/Email Billing", nameBn: "SMS/ইমেইল বিলিং", sortOrder: 6 },
    ],
    library: [
      { keyName: "catalog", name: "Book Catalog", nameBn: "বই তালিকা", sortOrder: 1 },
      { keyName: "circulation", name: "Issue & Return", nameBn: "ইস্যু ও ফেরত", sortOrder: 2 },
      {
        keyName: "overdue",
        name: "Overdue & Fines",
        nameBn: "মেয়াদোত্তীর্ণ ও জরিমানা",
        sortOrder: 3,
      },
      { keyName: "settings", name: "Library Settings", nameBn: "লাইব্রেরি সেটিংস", sortOrder: 4 },
    ],
    online_class: [
      { keyName: "list", name: "Class List", nameBn: "ক্লাস তালিকা", sortOrder: 1 },
      { keyName: "create", name: "New Class", nameBn: "নতুন ক্লাস", sortOrder: 2 },
      { keyName: "recordings", name: "Recordings & Materials", nameBn: "রেকর্ডিং ও উপকরণ", sortOrder: 3 },
      { keyName: "report", name: "Report", nameBn: "রিপোর্ট", sortOrder: 4 },
    ],
    // Admin paths (sidebarPaths.ts): list → /donor-members, collect →
    // /donor-members/collect, my → /donor-members/my, dues_report →
    // /donor-members/reports/dues, collection_report →
    // /donor-members/reports/collection, collectors_report →
    // /donor-members/reports/collectors, receipt_audit →
    // /donor-members/reports/receipt-audit, collectors →
    // /donor-members/collectors, areas → /donor-members/areas,
    // receipt_books → /donor-members/receipt-books, reminders →
    // /donor-members/reminders, types → /donor-members/types.
    // Which child a role sees is filtered by permission in
    // sidebar.service.ts (DONOR_MEMBER_FEATURE_PERMISSIONS).
    donor_member: [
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
      // Phase 3: claims → /donor-members/claims (collect), portal →
      // /donor-members/portal (manage), import → /donor-members/import (manage).
      { keyName: "claims", name: "Online Claims", nameBn: "অনলাইন আবেদন", sortOrder: 13 },
      { keyName: "portal", name: "Member Portal", nameBn: "সদস্য পোর্টাল", sortOrder: 14 },
      { keyName: "import", name: "Import Old Donors", nameBn: "পুরনো দাতা আমদানি", sortOrder: 15 },
    ],
  };

  const featureIds: number[] = [];
  for (const [moduleKey, features] of Object.entries(featuresByModule)) {
    const moduleId = moduleIds[moduleKey];
    if (!moduleId) continue; // module was removed above / not found
    for (const f of features) {
      const row = await prisma.moduleFeature.upsert({
        where: { moduleId_keyName: { moduleId, keyName: f.keyName } },
        update: { name: f.name, nameBn: f.nameBn, sortOrder: f.sortOrder },
        create: { ...f, moduleId },
      });
      featureIds.push(row.id);
    }
  }
  await syncDelete(
    "module feature",
    await prisma.moduleFeature.findMany({ select: { id: true } }),
    featureIds,
    (id) => prisma.moduleFeature.delete({ where: { id } }),
  );

  /* ============== PERMISSIONS ============== */
  // Expanded during the Phase 3 "Role & Permission Enhancement" review -
  // the original list only covered students/users/accounts even though
  // many more modules exist now. Naming convention: "<module>.<action>".
  const permissions = [
    { keyName: "students.read", name: "শিক্ষার্থী দেখুন" },
    { keyName: "students.create", name: "শিক্ষার্থী যোগ করুন" },
    { keyName: "students.update", name: "শিক্ষার্থীর তথ্য সম্পাদনা" },
    { keyName: "students.delete", name: "শিক্ষার্থী মুছুন" },
    { keyName: "students.expel", name: "শিক্ষার্থী বহিষ্কার" },
    { keyName: "students.approve_admission", name: "ভর্তি অনুমোদন/বাতিল" },
    { keyName: "students.promote", name: "শিক্ষার্থী প্রমোশন" },
    { keyName: "students.session_read", name: "সেশন দেখুন" },
    { keyName: "students.session_manage", name: "সেশন ব্যবস্থাপনা" },
    { keyName: "students.transfer_session", name: "শিক্ষার্থীর সেশন স্থানান্তর" },

    { keyName: "teachers.read", name: "শিক্ষক দেখুন" },
    { keyName: "teachers.create", name: "শিক্ষক যোগ করুন" },
    { keyName: "teachers.update", name: "শিক্ষকের তথ্য সম্পাদনা" },
    { keyName: "teachers.delete", name: "শিক্ষক মুছুন" },

    { keyName: "staff.read", name: "স্টাফ দেখুন" },
    { keyName: "staff.create", name: "স্টাফ যোগ করুন" },
    { keyName: "staff.update", name: "স্টাফের তথ্য সম্পাদনা" },
    { keyName: "staff.delete", name: "স্টাফ মুছুন" },

    { keyName: "attendance.read", name: "উপস্থিতি দেখুন" },
    { keyName: "attendance.mark", name: "উপস্থিতি নিন" },
    { keyName: "attendance.edit", name: "পুরনো/বিদ্যমান উপস্থিতি সংশোধন" },
    { keyName: "attendance.policy", name: "উপস্থিতি নীতি ও সেটিংস" },
    { keyName: "attendance.leave", name: "ছুটির আবেদন ব্যবস্থাপনা" },
    { keyName: "attendance.session", name: "সেশন (আবাসিক) উপস্থিতি ব্যবস্থাপনা" },
    { keyName: "attendance_device.manage", name: "বায়োমেট্রিক ডিভাইস ব্যবস্থাপনা" },
    { keyName: "attendance_device.view", name: "বায়োমেট্রিক ডিভাইস ও উপস্থিতি দেখুন" },

    { keyName: "routine.read", name: "রুটিন দেখুন" },
    { keyName: "routine.manage", name: "রুটিন ব্যবস্থাপনা" },

    { keyName: "exam.read", name: "পরীক্ষা দেখুন" },
    { keyName: "exam.manage", name: "পরীক্ষা ব্যবস্থাপনা" },

    // Exam Operations: Schedule, Room, Invigilator, Seat, Exam Attendance -
    // a finer-grained namespace layered alongside exam.read/exam.manage
    // (which stay for base Exam/ExamRoutine CRUD).
    { keyName: "exam.schedule.read", name: "পরীক্ষার সময়সূচি দেখুন" },
    { keyName: "exam.schedule.manage", name: "পরীক্ষার সময়সূচি ব্যবস্থাপনা" },
    { keyName: "exam.room.read", name: "পরীক্ষার রুম দেখুন" },
    { keyName: "exam.room.manage", name: "পরীক্ষার রুম ব্যবস্থাপনা" },
    { keyName: "exam.invigilator.read", name: "পরীক্ষার পরিদর্শক তালিকা দেখুন" },
    { keyName: "exam.invigilator.manage", name: "পরীক্ষার পরিদর্শক ব্যবস্থাপনা" },
    { keyName: "exam.seat.read", name: "পরীক্ষার সিট প্ল্যান দেখুন" },
    { keyName: "exam.seat.manage", name: "পরীক্ষার সিট প্ল্যান ব্যবস্থাপনা" },
    { keyName: "exam.attendance.read", name: "পরীক্ষার হাজিরা দেখুন" },
    { keyName: "exam.attendance.manage", name: "পরীক্ষার হাজিরা ব্যবস্থাপনা" },

    { keyName: "result.read", name: "ফলাফল দেখুন" },
    { keyName: "result.manage", name: "ফলাফল ব্যবস্থাপনা" },

    // Marks/Result workflow (submission -> verification -> processing ->
    // publish, plus corrections)
    // - added alongside the pre-existing result.read/result.manage above.
    // Every endpoint gated on these also accepts the legacy result.manage
    // as a fallback (see result-workflow/result-correction/mark-component
    // .routes.ts), so a madrasa that customized roles before this shipped
    // doesn't lose access.
    { keyName: "marks.read", name: "নম্বর দেখুন" },
    { keyName: "marks.manage", name: "নম্বর ব্যবস্থাপনা" },
    { keyName: "marks.submit", name: "নম্বর জমাদান" },
    { keyName: "marks.verify", name: "নম্বর যাচাই" },
    { keyName: "result.process", name: "ফলাফল প্রসেসিং" },
    { keyName: "result.verify", name: "ফলাফল যাচাই" },
    { keyName: "result.approve", name: "ফলাফল অনুমোদন" },
    { keyName: "result.publish", name: "ফলাফল প্রকাশ" },
    { keyName: "result.correct", name: "ফলাফল সংশোধন" },

    { keyName: "fee.read", name: "ফি/ইনভয়েস দেখুন" },
    { keyName: "fee.manage", name: "ফি কাঠামো ও ইনভয়েস ব্যবস্থাপনা" },
    { keyName: "fee.collect_payment", name: "ফি পরিশোধ গ্রহণ" },

    { keyName: "payroll.read", name: "বেতন তথ্য দেখুন" },
    { keyName: "payroll.manage", name: "বেতন ব্যবস্থাপনা" },

    { keyName: "accounts.read", name: "হিসাব দেখুন" },
    { keyName: "accounts.create", name: "হিসাব যোগ করুন" },
    { keyName: "accounts.update", name: "হিসাব সম্পাদনা" },
    { keyName: "accounts.delete", name: "হিসাব মুছুন" },

    { keyName: "users.read", name: "ইউজার দেখুন" },
    { keyName: "users.create", name: "ইউজার যোগ করুন" },
    { keyName: "users.update", name: "ইউজার সম্পাদনা" },
    { keyName: "users.delete", name: "ইউজার মুছুন" },
    { keyName: "roles.manage", name: "রোল ও পারমিশন ব্যবস্থাপনা" },

    { keyName: "talimat.manage", name: "তালিমাত ব্যবস্থাপনা" },
    { keyName: "reports.read", name: "রিপোর্ট দেখুন" },
    { keyName: "reports.academic", name: "একাডেমিক রিপোর্ট দেখুন" },
    { keyName: "reports.exam", name: "পরীক্ষার রিপোর্ট দেখুন" },
    { keyName: "reports.student", name: "শিক্ষার্থী রিপোর্ট দেখুন" },
    { keyName: "reports.teacher", name: "শিক্ষক রিপোর্ট দেখুন" },
    { keyName: "reports.attendance", name: "উপস্থিতি রিপোর্ট দেখুন" },
    { keyName: "activity.read", name: "অ্যাক্টিভিটি লগ দেখুন" },
    { keyName: "settings.manage", name: "সেটিং ব্যবস্থাপনা" },
    { keyName: "document_templates.read", name: "ডকুমেন্ট টেমপ্লেট দেখুন" },
    { keyName: "document_templates.manage", name: "ডকুমেন্ট টেমপ্লেট ব্যবস্থাপনা" },
    { keyName: "website.manage", name: "পাবলিক ওয়েবসাইট ব্যবস্থাপনা" },
    { keyName: "notifications.read", name: "নোটিফিকেশন ইতিহাস দেখুন" },
    { keyName: "notifications.send", name: "SMS/ইমেইল নোটিফিকেশন পাঠান" },
    { keyName: "notifications.settings", name: "অটো নোটিফিকেশন সেটিং ব্যবস্থাপনা" },
    { keyName: "billing.view", name: "SMS/ইমেইল বিলিং ও ব্যালেন্স দেখুন" },
    { keyName: "billing.purchase", name: "SMS/ইমেইল প্যাকেজ কেনা/রিচার্জ" },

    { keyName: "library.read", name: "লাইব্রেরি দেখুন" },
    { keyName: "library.manage", name: "লাইব্রেরি ক্যাটালগ ও সেটিং ব্যবস্থাপনা" },
    { keyName: "library.issue", name: "বই ইস্যু/ফেরত" },

    { keyName: "online_class.read", name: "অনলাইন ক্লাস দেখুন" },
    { keyName: "online_class.manage", name: "অনলাইন ক্লাস তৈরি ও ব্যবস্থাপনা" },
    { keyName: "online_class.attendance", name: "অনলাইন ক্লাসের হাজিরা" },

    { keyName: "donor_member.read", name: "দাতা সদস্য ও রিপোর্ট দেখুন" },
    { keyName: "donor_member.manage", name: "দাতা সদস্য, ধরণ, অঙ্গীকার ও মাফ ব্যবস্থাপনা" },
    { keyName: "donor_member.collect", name: "দাতা সদস্যের চাঁদা গ্রহণ" },
    // আদায়কারী role: only the members assigned to the collector linked to
    // this user (list/collect/receipt) - assign manually to collector roles.
    { keyName: "donor_member.own", name: "নিজের সদস্যদের চাঁদা আদায় (আদায়কারী)" },
  ];
  const permissionIds: number[] = [];
  for (const p of permissions) {
    const row = await prisma.permission.upsert({
      where: { keyName: p.keyName },
      update: { name: p.name },
      create: p,
    });
    permissionIds.push(row.id);
  }
  await syncDelete(
    "permission",
    await prisma.permission.findMany({ select: { id: true } }),
    permissionIds,
    (id) => prisma.permission.delete({ where: { id } }),
  );

  /* ============== DEFAULT FEE STRUCTURE TEMPLATES ==============
     Platform-level only (like the exam/grade/setting templates above) -
     active rows are copied into a new madrasa's own fee_structures at
     creation time. One admission fee + one monthly tuition per class
     (demo amounts, roughly scaled by division tier) so a freshly created
     madrasa already has a realistic per-class fee list instead of an
     empty one; Super Admin can freely edit/delete/add more through the
     new Fee Templates UI. Uses the same create-if-missing semantics as
     Division/Class/Book above, keyed on keyName - never touches rows
     edited/added through that UI. */
  const feeTierByDivision: Record<
    string,
    { admission: number; form: number; tuition: number; exam: number; boarding: number }
  > = {
    nurani: { admission: 1500, form: 100, tuition: 200, exam: 150, boarding: 500 },
    nazera_hifz: { admission: 2000, form: 100, tuition: 300, exam: 200, boarding: 600 },
    kitab: { admission: 2500, form: 100, tuition: 400, exam: 300, boarding: 800 },
    takhassus: { admission: 2500, form: 100, tuition: 600, exam: 400, boarding: 1000 },
    ...NON_MADRASA_FEE_TIERS,
  };
  for (const [classKey, classId] of Object.entries(classIds)) {
    const [divisionKey] = classKey.split("/");
    const tier = feeTierByDivision[divisionKey];
    if (!tier) continue;

    const safeKey = classKey.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    // feeType values match the FeeCategory names FEE_CATEGORY_DEFAULTS seeds
    // for every tenant (see fee.constants.ts) - see FeeCategory in
    // fee.prisma for why this is a free-text label, not an enum, now.
    const feeSpecs: {
      keyName: string;
      name: string;
      amount: number;
      frequency: "ONE_TIME" | "MONTHLY" | "YEARLY";
      feeType: string;
    }[] = [
      {
        keyName: `form_${safeKey}`,
        name: "ভর্তি ফরম",
        amount: tier.form,
        frequency: "ONE_TIME",
        feeType: "ভর্তি ফরম",
      },
      {
        keyName: `admission_${safeKey}`,
        name: "ভর্তি ফি",
        amount: tier.admission,
        frequency: "ONE_TIME",
        feeType: "ভর্তি ফি",
      },
      {
        keyName: `tuition_${safeKey}`,
        name: "মাসিক বেতন",
        amount: tier.tuition,
        frequency: "MONTHLY",
        feeType: "মাসিক বেতন",
      },
      {
        keyName: `boarding_${safeKey}`,
        name: "বোর্ডিং ফি",
        amount: tier.boarding,
        frequency: "MONTHLY",
        feeType: "বোর্ডিং ফি",
      },
      {
        keyName: `exam_${safeKey}`,
        name: "পরীক্ষার ফি",
        amount: tier.exam,
        frequency: "YEARLY",
        feeType: "পরীক্ষার ফি",
      },
    ];

    // A tier amount of 0 (e.g. no boarding at a day school) means "no such fee".
    for (const f of feeSpecs.filter((spec) => spec.amount > 0)) {
      await createIfMissing(
        `default fee structure: ${f.name} (${classKey})`,
        () => prisma.defaultFeeStructure.findUnique({ where: { keyName: f.keyName } }),
        () =>
          prisma.defaultFeeStructure.create({
            data: {
              keyName: f.keyName,
              classId,
              name: f.name,
              amount: f.amount,
              frequency: f.frequency,
              feeType: f.feeType,
            },
          }),
      );
    }
  }

  logger.info("Seed complete (catalog and new-madrasa templates synced with seed.ts).");
}

main()
  .catch((e) => {
    logger.error("Database seed failed", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
