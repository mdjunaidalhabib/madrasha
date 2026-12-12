/** Create-only catalogue shared by seed, migration tooling and tests.
 * Existing Basic/Standard/Premium keep their IDs, subscription references and
 * edited values. Never delete or reprice a legacy plan during a re-seed. */
const rows = [
  ["Starter", "স্টার্টার", 50, 4000, 2000, "Start small", "ছোট প্রতিষ্ঠানের জন্য", "#047857"],
  ["Basic", "বেসিক", 100, 6000, 3000, "Build your foundation", "ভিত্তি গড়ার জন্য", "#0369A1"],
  ["Standard", "স্ট্যান্ডার্ড", 200, 9000, 4000, "Room to grow", "বেড়ে ওঠার জন্য", "#4338CA"],
  [
    "Plus",
    "প্লাস",
    300,
    10000,
    4000,
    "For growing institutions",
    "বর্ধনশীল প্রতিষ্ঠানের জন্য",
    "#7E22CE",
  ],
  ["Pro", "প্রো", 500, 14000, 5500, "Support your next step", "পরবর্তী ধাপের জন্য", "#A21CAF"],
  ["Large", "লার্জ", 700, 17000, 7000, "Manage at scale", "বড় পরিসরে ব্যবস্থাপনা", "#BE123C"],
  [
    "Premium",
    "প্রিমিয়াম",
    1000,
    22000,
    9000,
    "For large institutions",
    "বড় প্রতিষ্ঠানের জন্য",
    "#B45309",
  ],
  [
    "Enterprise",
    "এন্টারপ্রাইজ",
    1500,
    30000,
    12500,
    "Connect your institution",
    "প্রতিষ্ঠানের সমন্বিত ব্যবস্থাপনা",
    "#0E7490",
  ],
  [
    "Max",
    "ম্যাক্স",
    2000,
    38000,
    16000,
    "Our largest standard plan",
    "সর্বোচ্চ সাধারণ পরিকল্পনা",
    "#334155",
  ],
] as const;

export const PLAN_SEEDS = rows.map(
  ([name, nameBn, studentLimit, price, renewalPrice, tagline, taglineBn, accentColor], index) => ({
    name,
    nameBn,
    studentLimit,
    price,
    renewalPrice,
    tagline,
    taglineBn,
    accentColor,
    userLimit: null,
    durationDays: 365,
    extraStudentPriceFirst: studentLimit <= 200 ? 50 : studentLimit <= 700 ? 35 : 25,
    extraStudentPriceRenewal: studentLimit <= 200 ? 20 : studentLimit <= 700 ? 14 : 10,
    sortOrder: index + 1,
    showOnLanding: 1,
    isFeatured: name === "Plus" ? 1 : 0,
    isActive: 1,
    servicePackage: "FULL" as const,
  }),
);


/** The plan super admin assigns to "শুধু ওয়েবসাইট" (service_package
 * WEBSITE_ONLY) institutions. Kept OUT of PLAN_SEEDS on purpose: those are
 * the 9 student-count tiers that reseed-plans.ts maps by studentLimit. Hidden
 * from the public landing page; servicePackage WEBSITE_ONLY makes it a plan
 * the super-admin create form offers for that package. */
export const WEBSITE_PLAN_SEED = {
  name: "Website Package",
  nameBn: "ওয়েবসাইট প্যাকেজ",
  studentLimit: 0,
  price: 3000,
  renewalPrice: 3000,
  tagline: "Public website only",
  taglineBn: "শুধু পাবলিক ওয়েবসাইট",
  accentColor: "#0891B2",
  userLimit: 3,
  durationDays: 365,
  extraStudentPriceFirst: 0,
  extraStudentPriceRenewal: 0,
  sortOrder: PLAN_SEEDS.length + 1,
  showOnLanding: 0,
  isFeatured: 0,
  isActive: 1,
  servicePackage: "WEBSITE_ONLY" as const,
};

/** Plans come in 50-student steps. */
export const PLAN_STEP = 50;

/** Display groups by student count: 1-500, 501-1000, 1001-1500, 1501-2000
 * (10 plans each). Same rows as migration 20261213120000_plan_groups_by_range. */
export const PLAN_GROUP_SIZE = 500;
export const PLAN_GROUP_SEEDS = [
  ["1-500", "১–৫০০ জন", "Small institutions", "ছোট প্রতিষ্ঠান", "#047857"],
  ["501-1000", "৫০১–১০০০ জন", "Medium institutions", "মাঝারি প্রতিষ্ঠান", "#4338CA"],
  ["1001-1500", "১০০১–১৫০০ জন", "Large institutions", "বড় প্রতিষ্ঠান", "#BE123C"],
  ["1501-2000", "১৫০১–২০০০ জন", "Very large institutions", "অনেক বড় প্রতিষ্ঠান", "#334155"],
].map(([name, nameBn, tagline, taglineBn, accentColor], index) => ({
  name,
  nameBn,
  tagline,
  taglineBn,
  accentColor,
  sortOrder: index + 1,
  servicePackage: "FULL" as const,
}));

/** The range group a FULL plan of this student limit is listed under. */
export function planGroupSeedFor(studentLimit: number) {
  const index = Math.ceil(Math.max(1, studentLimit) / PLAN_GROUP_SIZE) - 1;
  return PLAN_GROUP_SEEDS[Math.min(index, PLAN_GROUP_SEEDS.length - 1)];
}

const bnDigits = (value: number) =>
  String(value).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
const round100 = (value: number) => Math.round(value / 100) * 100;

/** The in-between 50-student plans (150, 250, 350 …), priced linearly between
 * the two neighbouring tiers and rounded to ৳100; everything else comes from
 * the tier above (its group). Same rule as migration
 * 20261213100000_plan_groups_50_steps. `tierName` = the tier it copies from. */
export const STEP_PLAN_SEEDS = PLAN_SEEDS.flatMap((tier, index) => {
  const prev = PLAN_SEEDS[index - 1];
  const fromLimit = prev?.studentLimit ?? 0;
  const fromPrice = prev?.price ?? 0;
  const fromRenewal = prev?.renewalPrice ?? 0;
  const steps = [];
  for (let limit = (Math.floor(fromLimit / PLAN_STEP) + 1) * PLAN_STEP; limit < tier.studentLimit; limit += PLAN_STEP) {
    const frac = (limit - fromLimit) / (tier.studentLimit - fromLimit);
    const price = round100(fromPrice + (tier.price - fromPrice) * frac);
    const { sortOrder: _sortOrder, ...rest } = tier;
    steps.push({
      ...rest,
      name: `${tier.name} ${limit}`,
      nameBn: `${tier.nameBn} ${bnDigits(limit)}`,
      studentLimit: limit,
      price,
      renewalPrice: Math.min(price, round100(fromRenewal + (tier.renewalPrice - fromRenewal) * frac)),
      isFeatured: 0,
      tierName: tier.name,
    });
  }
  return steps;
});
