import { describe, expect, it, vi } from "vitest";
import { FeeService } from "../fee.service";

const M = 7;
const TODAY = new Date("2027-03-15T10:00:00Z");
const S2026 = { id: 1, name: "2026", divisionIds: [], isActive: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };
const S2027 = { id: 5, name: "2027", divisionIds: [], isActive: false, startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") };

const fee = (id: number, name: string, feeType: string, frequency: string, amount: number, examId: number | null = null) => ({
  id,
  classId: 20,
  name,
  feeType,
  frequency,
  amount,
  examId,
  isActive: true,
  siblingIds: [],
});

const TARGET_FEES = [
  fee(11, "ভর্তি ফি", "ভর্তি ফি", "ONE_TIME", 1000),
  fee(12, "সেশন চার্জ", "সেশন চার্জ", "YEARLY", 300),
  fee(13, "মাসিক বেতন", "বেতন", "MONTHLY", 500),
  fee(14, "প্রথম সাময়িক পরীক্ষার ফি", "পরীক্ষার ফি", "ONE_TIME", 150, 3),
];

function setup({
  targetCount = 4,
  categories = [
    { name: "ভর্তি ফি", isAdmissionType: true, isSessionCharge: false, isActive: true },
    { name: "সেশন চার্জ", isAdmissionType: false, isSessionCharge: true, isActive: true },
  ],
} = {}) {
  const repository = {
    findAdmissionCategoryNames: vi.fn().mockResolvedValue(["ভর্তি ফি"]),
    findSessionChargeCategoryNames: vi.fn().mockResolvedValue(
      categories.filter((c) => c.isSessionCharge && c.isActive).map((c) => c.name),
    ),
    findCategories: vi.fn().mockResolvedValue(categories),
    findSessionForTenant: vi.fn(async (_m: number, id: number) => (id === 5 ? S2027 : id === 1 ? S2026 : null)),
    countStructuresForSession: vi.fn().mockResolvedValue(targetCount),
    findCurrentSessionForBucket: vi.fn().mockResolvedValue(S2026),
    findPreviousSessionWithFees: vi.fn().mockResolvedValue(null),
    findTenantDivisionIds: vi.fn().mockResolvedValue([]),
    findTenantClassesForDivisions: vi.fn().mockResolvedValue([]),
    findActiveStructuresForBilling: vi.fn().mockResolvedValue(TARGET_FEES),
    // What the source session carries over (non-exam rows, with বিভাগ).
    findCopyableStructures: vi.fn().mockResolvedValue(
      TARGET_FEES.filter((f) => f.examId == null).map(({ classId, name, feeType, frequency, amount }) => ({
        classId,
        divisionId: 2,
        name,
        feeType,
        frequency,
        amount,
      })),
    ),
    // Must never be reached - the preview is read-only.
    runTransaction: vi.fn(() => {
      throw new Error("preview must not write");
    }),
    createStructuresOnTx: vi.fn(),
  };
  const service = new FeeService(repository as any);
  const ensure = vi.spyOn(service, "ensureSessionFeeStructures");
  return { repository, service, ensure };
}

const GROUP = { classId: 20, className: "Class 20", sessionId: 5, sessionName: "2027", studentCount: 4 };

describe("FeeService.previewPromotionBilling", () => {
  it("bills one-time + monthly x months so far, drops admission fees, keeps session charge", async () => {
    const { service, repository, ensure } = setup();
    const [g] = await service.previewPromotionBilling(M, [GROUP], TODAY);

    expect(repository.findActiveStructuresForBilling).toHaveBeenCalledWith(M, 20, 5);
    expect(ensure).not.toHaveBeenCalled();
    expect(repository.runTransaction).not.toHaveBeenCalled();
    expect(g).toMatchObject({
      class_id: 20,
      class_name: "Class 20",
      session_id: 5,
      session_name: "2027",
      student_count: 4,
      fees_copied_from: null,
      excluded_admission_fees: ["ভর্তি ফি"],
      months_now: 3, // Jan, Feb, Mar 2027
      session_charge_off: false,
    });
    expect(g.fees.map((f) => f.name)).toEqual(["সেশন চার্জ", "মাসিক বেতন", "প্রথম সাময়িক পরীক্ষার ফি"]);
    expect(g.fees.find((f) => f.name === "সেশন চার্জ")).toMatchObject({ session_charge: true, amount: 300 });
    expect(g.fees.find((f) => f.fee_type === "পরীক্ষার ফি")).toMatchObject({ exam_linked: true });
    // 300 + 150 one-time/yearly + 500 x 3 months
    expect(g.per_student_now).toBe(1950);
    expect(g.total_now).toBe(7800);
  });

  it("bills no monthly months when the session has not started yet", async () => {
    const { service } = setup();
    const [g] = await service.previewPromotionBilling(M, [GROUP], new Date("2026-12-20T00:00:00Z"));
    expect(g.months_now).toBe(0);
    expect(g.per_student_now).toBe(450);
    expect(g.total_now).toBe(1800);
  });

  it("an empty target session shows the source session's copyable (non-exam) fees", async () => {
    const { service, repository, ensure } = setup({ targetCount: 0 });
    const [g] = await service.previewPromotionBilling(M, [GROUP], TODAY);

    expect(repository.findCurrentSessionForBucket).toHaveBeenCalledWith(M, []);
    expect(repository.findCopyableStructures).toHaveBeenCalledWith(M, 1);
    expect(repository.findActiveStructuresForBilling).not.toHaveBeenCalled();
    expect(ensure).not.toHaveBeenCalled();
    expect(repository.createStructuresOnTx).not.toHaveBeenCalled();
    expect(g.fees_copied_from).toBe("2026");
    expect(g.fees.some((f) => f.exam_linked)).toBe(false); // exam-linked fees are not copied
    expect(g.months_now).toBe(3); // months still come from the TARGET session
    expect(g.per_student_now).toBe(300 + 500 * 3);
  });

  it("an empty, already-current target session copies from the previous session with fees", async () => {
    const { service, repository } = setup({ targetCount: 0 });
    repository.findSessionForTenant.mockResolvedValue({ ...S2027, isActive: true });
    repository.findPreviousSessionWithFees.mockResolvedValue({ ...S2026, isActive: false });
    const [g] = await service.previewPromotionBilling(M, [GROUP], TODAY);
    expect(repository.findCurrentSessionForBucket).not.toHaveBeenCalled();
    expect(repository.findPreviousSessionWithFees).toHaveBeenCalledWith(M, [], 5, S2027.startDate);
    expect(g.fees_copied_from).toBe("2026");
  });

  it("an empty target with no source bills nothing", async () => {
    const { service, repository } = setup({ targetCount: 0 });
    repository.findSessionForTenant.mockResolvedValue({ ...S2027, isActive: true });
    const [g] = await service.previewPromotionBilling(M, [GROUP], TODAY);
    expect(repository.findActiveStructuresForBilling).not.toHaveBeenCalled();
    expect(g).toMatchObject({ fees: [], fees_copied_from: null, per_student_now: 0, total_now: 0 });
  });

  it("flags session_charge_off when the only session-charge category is switched off", async () => {
    const { service } = setup({
      categories: [
        { name: "ভর্তি ফি", isAdmissionType: true, isSessionCharge: false, isActive: true },
        { name: "সেশন চার্জ", isAdmissionType: false, isSessionCharge: true, isActive: false },
      ],
    });
    const [g] = await service.previewPromotionBilling(M, [GROUP], TODAY);
    expect(g.session_charge_off).toBe(true);
  });
});
