import { beforeEach, describe, expect, it, vi } from "vitest";
import { PromotionService } from "../promotion.service";
import { feeService } from "../../fee/fee.service";

// No DB: the fee service is fully mocked.
vi.mock("../../fee/fee.service", () => ({
  feeService: {
    ensureSessionFeeStructures: vi.fn(),
    backfillInvoicesForAllStudents: vi.fn(),
    sumStudentInvoicesInSessions: vi.fn(),
    previewPromotionBilling: vi.fn(),
  },
}));

const fees = feeService as unknown as Record<string, ReturnType<typeof vi.fn>>;
const service = new PromotionService({} as any) as any;

beforeEach(() => {
  vi.clearAllMocks();
  fees.ensureSessionFeeStructures.mockResolvedValue({ copied: 3, invoicesCreated: 2 });
  fees.backfillInvoicesForAllStudents.mockResolvedValue({ totalStudents: 5, studentsProcessed: 5, invoicesCreated: 4, failed: 0 });
  // before billing ৳1,000 already existed, after ৳3,500 → ৳2,500 created
  fees.sumStudentInvoicesInSessions.mockResolvedValueOnce(1000).mockResolvedValueOnce(3500);
  fees.previewPromotionBilling.mockImplementation(async (_m: number, groups: unknown[]) => groups);
});

describe("PromotionService billing result (billPromotedStudents)", () => {
  it("returns zeros + ok when nothing was moved", async () => {
    await expect(service.billPromotedStudents(1, [], [])).resolves.toEqual({
      ok: true,
      fees_copied: 0,
      invoices_created: 0,
      amount: 0,
      failed_students: 0,
    });
    expect(fees.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("sums copied fees, invoices (ensure + backfill) and the created amount", async () => {
    const scopes = [
      { classId: 20, sessionId: 5 },
      { classId: 10, sessionId: 5 },
    ];
    const result = await service.billPromotedStudents(1, scopes, [1, 2]);
    expect(fees.ensureSessionFeeStructures).toHaveBeenCalledTimes(1);
    expect(fees.sumStudentInvoicesInSessions).toHaveBeenCalledTimes(2);
    expect(fees.sumStudentInvoicesInSessions).toHaveBeenCalledWith(1, [1, 2], [5]);
    expect(result).toEqual({ ok: true, fees_copied: 3, invoices_created: 2 + 4 + 4, amount: 2500, failed_students: 0 });
  });

  it("is not ok when some students failed to bill", async () => {
    fees.backfillInvoicesForAllStudents.mockResolvedValue({ totalStudents: 5, studentsProcessed: 3, invoicesCreated: 1, failed: 2 });
    const result = await service.billPromotedStudents(1, [{ classId: 20, sessionId: 5 }], [1]);
    expect(result).toMatchObject({ ok: false, failed_students: 2 });
  });

  it("is not ok (but never throws) when billing errors", async () => {
    fees.ensureSessionFeeStructures.mockRejectedValue(new Error("boom"));
    const result = await service.billPromotedStudents(1, [{ classId: 20, sessionId: 5 }], [1]);
    expect(result).toMatchObject({ ok: false, fees_copied: 0, invoices_created: 0 });
  });
});

describe("PromotionService billing preview grouping", () => {
  const plan = (id: number, status: string, classId: number) => ({
    student_id: id,
    status,
    class_id: classId,
    class_name: `Class ${classId}`,
    session_id: classId === 20 ? 5 : 6,
    academic_year: "2027",
  });

  it("groups non-transferred plans by class + session", async () => {
    const billing = await service.previewBilling(1, [
      plan(1, "PROMOTED", 20),
      plan(2, "PROMOTED", 20),
      plan(3, "RETAINED", 10),
      plan(4, "TRANSFERRED", 20),
    ]);
    expect(billing).toEqual([
      { classId: 20, className: "Class 20", sessionId: 5, sessionName: "2027", studentCount: 2 },
      { classId: 10, className: "Class 10", sessionId: 6, sessionName: "2027", studentCount: 1 },
    ]);
  });

  it("returns null (never throws) when the fee preview fails", async () => {
    fees.previewPromotionBilling.mockRejectedValue(new Error("boom"));
    await expect(service.previewBilling(1, [plan(1, "PROMOTED", 20)])).resolves.toBeNull();
  });
});
