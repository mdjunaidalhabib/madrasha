import { defineBilingualText } from "@madrasha/shared-ui/src/i18n";

/** Service package (FULL software vs WEBSITE_ONLY) — create/edit forms, badge, list filter. */
export const servicePackageText = defineBilingualText({
  bn: {
    sectionTitle: "সার্ভিস প্যাকেজ",
    sectionHint: "প্রতিষ্ঠানটি কোন সেবা কিনছে তা বাছুন। পরে যেকোনো সময় প্যাকেজ বদলানো যাবে।",
    fullTitle: "পূর্ণ সফটওয়্যার",
    fullDesc: "সম্পূর্ণ প্রতিষ্ঠান ব্যবস্থাপনা সফটওয়্যার, সাথে পাবলিক ওয়েবসাইট।",
    fullFeatures: [
      "শিক্ষার্থী, ভর্তি ও হাজিরা",
      "পরীক্ষা, ফলাফল ও রুটিন",
      "ফি, হিসাব ও বেতন",
      "পাবলিক ওয়েবসাইট ও অভিভাবক পোর্টাল",
    ],
    websiteTitle: "শুধু ওয়েবসাইট",
    websiteDesc: "শুধু প্রতিষ্ঠানের পাবলিক ওয়েবসাইট ও তার অ্যাডমিন প্যানেল।",
    websiteFeatures: [
      "নোটিশ, গ্যালারি, ভিডিও ও স্লাইডার",
      "শিক্ষক ও কমিটির তালিকা",
      "ব্র্যান্ডিং, নিজস্ব ডোমেইন ও পেজ",
      "পরে এক ক্লিকে পূর্ণ সফটওয়্যারে আপগ্রেড",
    ],
    selected: "নির্বাচিত",
    current: "বর্তমান",
    includedModules: "অন্তর্ভুক্ত মডিউল",
    websiteModules: "ড্যাশবোর্ড · সেটিং · ওয়েবসাইট",
    websiteSetupNote: "বিভাগ, শ্রেণি, কিতাব ও একাডেমিক মডিউল এই প্যাকেজে লাগবে না, তাই সেগুলো তৈরি হবে না।",
    websitePlanHint: "নাম “ওয়েবসাইট/Website” আছে এমন কোনো প্ল্যান পাওয়া যায়নি — নিচ থেকে উপযুক্ত প্ল্যান বাছুন, অথবা সাবস্ক্রিপশন পেজে একটি ওয়েবসাইট প্ল্যান তৈরি করুন।",
    websitePlanPicked: (name: string) => `ওয়েবসাইট প্ল্যান “${name}” স্বয়ংক্রিয়ভাবে বাছাই করা হয়েছে।`,

    // Badge / filter
    badgeFull: "পূর্ণ",
    badgeWebsite: "ওয়েবসাইট",
    badgeFullTitle: "পূর্ণ সফটওয়্যার + ওয়েবসাইট",
    badgeWebsiteTitle: "শুধু পাবলিক ওয়েবসাইট",
    colPackage: "প্যাকেজ",
    allPackages: "সব প্যাকেজ",
    filterByPackage: "প্যাকেজ অনুযায়ী ফিল্টার",

    // Edit: switching
    upgradeTitle: "পূর্ণ সফটওয়্যারে আপগ্রেড",
    upgradeMessage:
      "এই প্রতিষ্ঠান পূর্ণ সফটওয়্যার পাবে। সংরক্ষণের আগে নিচের “একাডেমিক সেটআপ” অংশে বিভাগ ও মডিউল বেছে নিন — নির্বাচিত বিভাগের শ্রেণি ও কিতাব স্বয়ংক্রিয়ভাবে যুক্ত হবে। ওয়েবসাইটের সব তথ্য যেমন আছে তেমনই থাকবে।",
    upgradeConfirm: "আপগ্রেড করুন",
    downgradeTitle: "শুধু ওয়েবসাইটে পরিবর্তন",
    downgradeMessage:
      "সতর্কতা: এই প্রতিষ্ঠানের শিক্ষার্থী, পরীক্ষা, ফি, হিসাবসহ সব সফটওয়্যার মডিউল বন্ধ হয়ে যাবে — শুধু ড্যাশবোর্ড, সেটিং ও ওয়েবসাইট চালু থাকবে। ডেটা মুছে যাবে না, কিন্তু আবার পূর্ণ প্যাকেজে না ফেরা পর্যন্ত ব্যবহার করা যাবে না।",
    downgradeConfirm: "শুধু ওয়েবসাইট করুন",
    pendingUpgrade: "সংরক্ষণ করলে আপগ্রেড কার্যকর হবে। নিচে বিভাগ ও মডিউল বেছে নিন।",
    pendingDowngrade: "সংরক্ষণ করলে সফটওয়্যার মডিউলগুলো বন্ধ হয়ে যাবে।",
    upgradeNeedsSetup: "আপগ্রেডের জন্য অন্তত একটি বিভাগ ও একটি মডিউল বাছুন।",
    undoChange: "পরিবর্তন বাতিল",
  },
  en: {
    sectionTitle: "Service package",
    sectionHint: "Choose what this institution is buying. The package can be changed at any time later.",
    fullTitle: "Full software",
    fullDesc: "The complete institution management software, plus the public website.",
    fullFeatures: [
      "Students, admission & attendance",
      "Exams, results & routines",
      "Fees, accounts & payroll",
      "Public website & guardian portal",
    ],
    websiteTitle: "Website only",
    websiteDesc: "Only the institution's public website and its admin panel.",
    websiteFeatures: [
      "Notices, gallery, videos & slider",
      "Teacher & committee listings",
      "Branding, custom domain & pages",
      "One-click upgrade to full software later",
    ],
    selected: "Selected",
    current: "Current",
    includedModules: "Included modules",
    websiteModules: "Dashboard · Settings · Website",
    websiteSetupNote: "Divisions, classes, books and academic modules are not needed for this package, so none are created.",
    websitePlanHint: "No plan named “Website” was found — pick a suitable plan below, or create a website plan on the Subscriptions page.",
    websitePlanPicked: (name) => `Website plan “${name}” was selected automatically.`,

    badgeFull: "Full",
    badgeWebsite: "Website",
    badgeFullTitle: "Full software + website",
    badgeWebsiteTitle: "Public website only",
    colPackage: "Package",
    allPackages: "All packages",
    filterByPackage: "Filter by package",

    upgradeTitle: "Upgrade to full software",
    upgradeMessage:
      "This institution will get the full software. Before saving, choose divisions and modules in the “Academic setup” section below — classes and books of the chosen divisions are added automatically. All website content stays as it is.",
    upgradeConfirm: "Upgrade",
    downgradeTitle: "Switch to website only",
    downgradeMessage:
      "Warning: all software modules of this institution — students, exams, fees, accounts and more — will be turned off; only Dashboard, Settings and Website stay on. No data is deleted, but it cannot be used until the institution returns to the full package.",
    downgradeConfirm: "Switch to website only",
    pendingUpgrade: "The upgrade takes effect when you save. Choose divisions and modules below.",
    pendingDowngrade: "Software modules will be turned off when you save.",
    upgradeNeedsSetup: "Choose at least one division and one module to upgrade.",
    undoChange: "Undo change",
  },
});

/** A plan meant for the website-only package (matched by its name). */
export function isWebsitePlan(plan: { name?: string | null; nameBn?: string | null }) {
  const text = `${plan.name ?? ""} ${plan.nameBn ?? ""}`.toLowerCase();
  return text.includes("website") || text.includes("ওয়েবসাইট");
}
