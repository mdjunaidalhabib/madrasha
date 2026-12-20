export const FEE_FREQUENCIES = ["ONE_TIME", "MONTHLY", "YEARLY"] as const;
export const PAYMENT_METHODS = ["CASH", "BKASH", "NAGAD", "BANK", "ONLINE"] as const;
export const PAYMENT_METHOD_TYPES = ["CASH", "BKASH", "NAGAD", "BANK", "OTHER"] as const;

/** Default OTHER category name - used whenever a fee structure's fee_type
 * is omitted (see FeeService.createStructure). Kept as its own constant
 * since it also has to match the "OTHER" row FEE_CATEGORY_DEFAULTS seeds. */
export const DEFAULT_FEE_CATEGORY_NAME = "অন্যান্য";

/** The পরীক্ষার ফি category name - kept as its own constant since it's
 * matched by name (not id, same decoupled-string pattern as every
 * FeeStructure.feeType) when linking a newly-seeded exam-fee structure to
 * its Exam at madrasa-creation time (see superadmin.service.ts). */
export const EXAM_FEE_CATEGORY_NAME = "পরীক্ষার ফি";

/** Starter ফি ধরণ picklist, lazily seeded into a tenant's own FeeCategory
 * rows the first time anything needs one and none exist yet - see
 * FeeRepository.seedDefaultCategories/FeeService.getCategories, same "seed
 * once, then let the admin freely edit" pattern as account.constants.ts's
 * DEFAULT_INCOME_FUNDS/DEFAULT_EXPENSE_GROUPS. `isAdmissionType` replaces
 * the old hardcoded FeeType.ADMISSION enum value - see FeeCategory in
 * fee.prisma. */
/** Stable identity of a system ফি ধরণ (FeeCategory.systemKey) - the name is
 * the tenant's own label and may be renamed; this key never changes. */
export const FEE_SYSTEM_KEYS = ["ADMISSION_FORM", "ADMISSION_FEE", "SESSION_CHARGE", "EXAM_FEE"] as const;
export type FeeSystemKey = (typeof FEE_SYSTEM_KEYS)[number];

export const FEE_CATEGORY_DEFAULTS: Array<{
  name: string;
  isAdmissionType: boolean;
  isSessionCharge?: boolean;
  systemKey?: FeeSystemKey;
}> = [
  { name: "ভর্তি ফরম", isAdmissionType: true, systemKey: "ADMISSION_FORM" },
  { name: "ভর্তি ফি", isAdmissionType: true, systemKey: "ADMISSION_FEE" },
  { name: "সেশন চার্জ", isAdmissionType: false, isSessionCharge: true, systemKey: "SESSION_CHARGE" },
  { name: "মাসিক বেতন", isAdmissionType: false },
  { name: "বোর্ডিং ফি", isAdmissionType: false },
  { name: EXAM_FEE_CATEGORY_NAME, isAdmissionType: false, systemKey: "EXAM_FEE" },
  { name: DEFAULT_FEE_CATEGORY_NAME, isAdmissionType: false },
];

/** Default names that differ per institution type. A madrasa calls them
 * নতুন / পুরাতন ভর্তি ফি; other types keep the generic names above. */
const DEFAULT_NAME_OVERRIDES: Partial<Record<string, Partial<Record<FeeSystemKey, string>>>> = {
  MADRASA: { ADMISSION_FEE: "নতুন ভর্তি ফি", SESSION_CHARGE: "পুরাতন ভর্তি ফি" },
};

/** The starter ফি ধরণ list for one institution type. */
export const feeCategoryDefaultsFor = (institutionType?: string | null) =>
  FEE_CATEGORY_DEFAULTS.map((c) => {
    const override = c.systemKey ? DEFAULT_NAME_OVERRIDES[institutionType ?? ""]?.[c.systemKey] : undefined;
    return override ? { ...c, name: override } : c;
  });

/** Super-admin fee templates (DefaultFeeStructure.feeType) use the generic
 * names; this maps such a name to its system key. */
export const systemKeyOfGenericName = (name: string): FeeSystemKey | undefined =>
  FEE_CATEGORY_DEFAULTS.find((c) => c.systemKey && c.name === name)?.systemKey;
