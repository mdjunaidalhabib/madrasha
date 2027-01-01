import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../students/student.repository", () => ({
  studentRepository: { findByIdForTenant: vi.fn() },
}));

import { FeeService, countBillableMonthsNow } from "../fee.service";
import { studentRepository } from "../../students/student.repository";

const M = 3;
const SESSION = { id: 9, name: "2027", startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") };

describe("countBillableMonthsNow", () => {
  it("returns 0 when the session hasn't started yet (advance admission)", () => {
    expect(countBillableMonthsNow(SESSION, new Date("2026-11-20"), new Date("2026-12-12T10:00:00Z"))).toBe(0);
  });

  it("counts from the admission month when admitted mid-session", () => {
    // admitted 2027-04-15, today 2027-06-02 -> Apr, May, Jun
    expect(countBillableMonthsNow(SESSION, new Date("2027-04-15"), new Date("2027-06-02T08:00:00Z"))).toBe(3);
  });

  it("counts from session start when admitted before it, up to today", () => {
    expect(countBillableMonthsNow(SESSION, new Date("2026-12-01"), new Date("2027-03-05T08:00:00Z"))).toBe(3);
  });

  it("stops at the session end once the session is over", () => {
    expect(countBillableMonthsNow(SESSION, new Date("2027-01-10"), new Date("2028-02-01T08:00:00Z"))).toBe(12);
  });

  it("returns 0 when admitted after the session ended", () => {
    expect(countBillableMonthsNow(SESSION, new Date("2028-01-05"), new Date("2028-02-01T08:00:00Z"))).toBe(0);
  });
});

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

const FEES = [
  fee(11, "ভর্তি ফি", "ভর্তি ফি", "ONE_TIME", 1000),
  fee(13, "মাসিক বেতন", "বেতন", "MONTHLY", 500),
  fee(14, "পরীক্ষার ফি", "পরীক্ষার ফি", "ONE_TIME", 150, 3),
];

const STUDENTS: Record<number, any> = {
  1: { id: 1, classId: 20, sessionId: 9, academicYear: "2027", admissionDate: new Date("2027-04-15") },
  2: { id: 2, classId: 20, sessionId: 9, academicYear: "2027", admissionDate: new Date("2027-06-01") },
};

const DISCOUNTS: Record<number, any[]> = {
  1: [{ feeStructureId: 11, waivedAmount: 400, reason: "এতিম" }],
  2: [{ feeStructureId: 13, waivedAmount: 600, reason: "পূর্ণ ছাড়" }], // > amount -> net 0
};

function setup() {
  const repository = {
    findSessionForTenant: vi.fn(async () => SESSION),
    findActiveStructuresForBilling: vi.fn(async () => FEES),
    findDiscountsForStudent: vi.fn(async (_m: number, studentId: number) => DISCOUNTS[studentId] ?? []),
    findAdmissionCategoryNames: vi.fn(async () => ["ভর্তি ফি"]),
    runTransaction: vi.fn(() => {
      throw new Error("preview must not write");
    }),
  };
  const service = new FeeService(repository as any);
  vi.spyOn(service, "ensureSessionFeeStructures").mockResolvedValue(undefined as any);
  // applyBillingRules is private; pass structures straight through here.
  vi.spyOn(service as any, "applyBillingRules").mockImplementation(async (...args: any[]) => args[3]);
  return { repository, service };
}

const TODAY = new Date("2027-06-10T08:00:00Z");

beforeEach(() => {
  vi.mocked(studentRepository.findByIdForTenant).mockReset();
  vi.mocked(studentRepository.findByIdForTenant).mockImplementation(async (id: number) => STUDENTS[id] ?? null);
});

describe("FeeService.previewStudentFees (billing-now fields)", () => {
  it("flags admission-type rows and counts invoices approval would create today", async () => {
    const { service } = setup();
    const rows = await service.previewStudentFees(M, 1, TODAY);
    expect(rows.map((r) => [r.feeStructureId, r.admissionType, r.billedNowCount])).toEqual([
      [11, true, 1],
      [13, false, 3], // Apr, May, Jun
      [14, false, 1], // exam-linked bills once like a one-time fee
    ]);
    expect(rows[0]).toMatchObject({ amount: 1000, waivedAmount: 400, reason: "এতিম", examLinked: false });
    expect(rows[2].examLinked).toBe(true);
  });

  it("uses today when the student has no admission date", async () => {
    const { service } = setup();
    vi.mocked(studentRepository.findByIdForTenant).mockResolvedValueOnce({ ...STUDENTS[1], admissionDate: null });
    const rows = await service.previewStudentFees(M, 1, TODAY);
    expect(rows.find((r) => r.feeStructureId === 13)?.billedNowCount).toBe(1);
  });

  it("bills nothing when the session can't be found (approval would create none)", async () => {
    const { service, repository } = setup();
    repository.findSessionForTenant.mockResolvedValueOnce(null as any);
    const rows = await service.previewStudentFees(M, 1, TODAY);
    expect(rows.every((r) => r.billedNowCount === 0)).toBe(true);
  });
});

describe("FeeService.admissionFormFees", () => {
  it("keeps the ভর্তি ফরম fee apart from the ভর্তি ফি, net of discounts", async () => {
    const { service, repository } = setup();
    Object.assign(repository, {
      findAdmissionFormCategoryNames: vi.fn(async () => ["ভর্তি ফরম"]),
      findSessionChargeCategoryNames: vi.fn(async () => ["সেশন চার্জ"]),
    });
    repository.findAdmissionCategoryNames.mockResolvedValue(["ভর্তি ফরম", "ভর্তি ফি"]);
    repository.findActiveStructuresForBilling.mockResolvedValue([fee(10, "ভর্তি ফরম", "ভর্তি ফরম", "ONE_TIME", 100), ...FEES]);
    expect(await service.admissionFormFees(M, 1)).toEqual({
      admission_form: 100,
      admission: 600,
      monthly: [{ name: "বেতন", amount: 500 }],
    });

    repository.findActiveStructuresForBilling.mockResolvedValue(FEES);
    expect(await service.admissionFormFees(M, 1)).toMatchObject({ admission_form: null, admission: 600 });
  });
});

describe("FeeService.previewStudentFeesSummary", () => {
  it("sums net amounts: one-time once, monthly x months; skips unknown ids; dedupes", async () => {
    const { service } = setup();
    const data = await service.previewStudentFeesSummary(M, [1, 2, 2, 999, -4, 1.5, "x"], TODAY);
    // student 1: (1000-400)*1 + 500*3 + 150*1 = 2250 ; monthly 500
    // student 2: 1000*1 + 0*1 (Jun, fully waived) + 150*1 = 1150 ; monthly 0
    expect(data).toEqual({ students: 2, now_total: 3400, monthly_total: 500, missing_fees: [] });
  });

  it("rounds to 2 decimals", async () => {
    const { service, repository } = setup();
    repository.findActiveStructuresForBilling.mockResolvedValue([fee(20, "মাসিক", "বেতন", "MONTHLY", 100.125)] as any);
    repository.findDiscountsForStudent.mockResolvedValue([]);
    const data = await service.previewStudentFeesSummary(M, [1], TODAY);
    expect(data).toEqual({ students: 1, now_total: 300.38, monthly_total: 100.13, missing_fees: [] });
  });

  it("returns zeros for an empty selection", async () => {
    const { service } = setup();
    expect(await service.previewStudentFeesSummary(M, [], TODAY)).toEqual({ students: 0, now_total: 0, monthly_total: 0, missing_fees: [] });
  });

  it("rejects more than 500 ids", async () => {
    const { service } = setup();
    const ids = Array.from({ length: 501 }, (_, i) => i + 1);
    await expect(service.previewStudentFeesSummary(M, ids, TODAY)).rejects.toThrow(/500/);
  });

  it("propagates non-NotFound errors", async () => {
    const { service, repository } = setup();
    repository.findDiscountsForStudent.mockRejectedValueOnce(new Error("db down"));
    await expect(service.previewStudentFeesSummary(M, [1], TODAY)).rejects.toThrow("db down");
  });
});

describe("FeeService.admissionFeeStatus", () => {
  const CATS = [
    { name: "ভর্তি ফরম", isAdmissionType: true, isSessionCharge: false, systemKey: "ADMISSION_FORM", isActive: true },
    { name: "নতুন ভর্তি ফি", isAdmissionType: true, isSessionCharge: false, systemKey: "ADMISSION_FEE", isActive: true },
    { name: "পুরাতন ভর্তি ফি", isAdmissionType: false, isSessionCharge: true, systemKey: "SESSION_CHARGE", isActive: true },
  ];
  const build = (opts: { kind: string | null; rows: Array<[string, number]>; billed?: Array<[string, number]>; cats?: any[] }) => {
    const { service, repository } = setup();
    Object.assign(repository, {
      findAdmissionRelatedCategories: vi.fn(async () => opts.cats ?? CATS),
      findContinuingKind: vi.fn(async () => opts.kind),
      findBilledAmountsByFeeType: vi.fn(async () => new Map(opts.billed ?? [])),
      findActiveStructuresForBilling: vi.fn(async () => opts.rows.map(([feeType, amount], i) => ({ ...fee(i + 1, feeType, feeType, "ONE_TIME", amount) }))),
    });
    return service;
  };
  const codes = (data: any) => data.fees.map((f: any) => [f.status, f.warn]);

  it("warns when a পুনঃভর্তি student's সেশন চার্জ isn't set", async () => {
    const service = build({ kind: "readmitted", rows: [["ভর্তি ফরম", 100], ["নতুন ভর্তি ফি", 700]], billed: [["ভর্তি ফরম", 100]] });
    const data = await service.admissionFeeStatus(M, 1);
    expect(data.student_kind).toBe("READMITTED");
    expect(codes(data)).toEqual([["BILLED", false], ["NOT_APPLICABLE", false], ["NOT_SET", true]]);
    const summary = await service.previewStudentFeesSummary(M, [1, 2], TODAY);
    expect(summary.missing_fees).toEqual([{ fee_name: "পুরাতন ভর্তি ফি", class_name: null, students: 2 }]);
  });

  it("new and promoted students pay only their own fee", async () => {
    const rows: Array<[string, number]> = [["ভর্তি ফরম", 100], ["নতুন ভর্তি ফি", 700], ["পুরাতন ভর্তি ফি", 300]];
    expect(codes(await build({ kind: null, rows }).admissionFeeStatus(M, 1))).toEqual([["SET", false], ["SET", false], ["NOT_APPLICABLE", false]]);
    expect(codes(await build({ kind: "promoted", rows }).admissionFeeStatus(M, 1))).toEqual([["NOT_APPLICABLE", false], ["NOT_APPLICABLE", false], ["SET", false]]);
  });

  it("doesn't warn for ৳0, a switched-off ধরণ or a missing form fee", async () => {
    expect(codes(await build({ kind: null, rows: [["নতুন ভর্তি ফি", 0]] }).admissionFeeStatus(M, 1))).toEqual([["NOT_SET", false], ["EXEMPT", false], ["NOT_APPLICABLE", false]]);
    const cats = CATS.map((c) => (c.isSessionCharge ? { ...c, isActive: false } : c));
    expect(codes(await build({ kind: "promoted", rows: [], cats }).admissionFeeStatus(M, 1))[2]).toEqual(["OFF", false]);
  });
});
