import { afterEach, describe, expect, it, vi } from "vitest";
import { FeeService } from "../fee.service";

afterEach(() => vi.restoreAllMocks());

const MADRASA_ID = 7;
const CURRENT = { id: 1, name: "2026", divisionId: null, isActive: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };
const UPCOMING = { id: 5, name: "2027", divisionId: null, isActive: false, startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") };

function setup({
  target = UPCOMING as Record<string, unknown> | null,
  source = CURRENT as Record<string, unknown> | null,
  existingCount = 0,
  previous = null as Record<string, unknown> | null,
  copyable = [
    { classId: 58, name: "ভর্তি ফি", amount: 1000, frequency: "ONE_TIME", feeType: "ভর্তি ফি" },
    { classId: null, name: "মাসিক বেতন", amount: 500, frequency: "MONTHLY", feeType: "মাসিক বেতন" },
  ],
} = {}) {
  const tx = {};
  const repository = {
    findSessionForTenant: vi.fn().mockResolvedValue(target),
    findCurrentSessionForBucket: vi.fn().mockResolvedValue(source),
    findPreviousSessionWithFees: vi.fn().mockResolvedValue(previous),
    runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    lockSessionStructureCopyOnTx: vi.fn().mockResolvedValue(1),
    countStructuresForSessionOnTx: vi.fn().mockResolvedValue(existingCount),
    findCopyableStructuresOnTx: vi.fn().mockResolvedValue(copyable),
    createStructuresOnTx: vi.fn((_tx: unknown, rows: unknown[]) => Promise.resolve({ count: rows.length })),
  };
  const service = new FeeService(repository as any);
  const backfill = vi
    .spyOn(service, "backfillInvoicesForAllStudents")
    .mockResolvedValue({ totalStudents: 1, studentsProcessed: 1, invoicesCreated: 2, failed: 0 });
  return { repository, service, backfill, tx };
}

describe("FeeService.ensureSessionFeeStructures", () => {
  it("copies the current session's fees into an empty upcoming session and bills its approved students", async () => {
    const { repository, service, backfill, tx } = setup();
    await expect(service.ensureSessionFeeStructures(MADRASA_ID, 5)).resolves.toEqual({ copied: 2, invoicesCreated: 2 });

    expect(repository.lockSessionStructureCopyOnTx).toHaveBeenCalledWith(tx, MADRASA_ID, 5);
    expect(repository.findCopyableStructuresOnTx).toHaveBeenCalledWith(tx, MADRASA_ID, 1);
    const rows = repository.createStructuresOnTx.mock.calls[0][1] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ madrasaId: MADRASA_ID, classId: 58, sessionId: 5, academicYear: "2027", isActive: true });
    expect(rows[1]).toMatchObject({ classId: null, frequency: "MONTHLY", sessionId: 5 });
    expect(backfill).toHaveBeenCalledWith(MADRASA_ID, undefined, 5);
  });

  it("leaves a session that already has any fee structure alone", async () => {
    const { repository, service, backfill } = setup({ existingCount: 3 });
    await expect(service.ensureSessionFeeStructures(MADRASA_ID, 5)).resolves.toEqual({ copied: 0, invoicesCreated: 0 });
    expect(repository.createStructuresOnTx).not.toHaveBeenCalled();
    expect(backfill).not.toHaveBeenCalled();
  });

  it("a session that is already current (switched / created as current) copies from the latest earlier session with fees", async () => {
    const OLD = { ...CURRENT, id: 1, isActive: false };
    const { repository, service, backfill } = setup({ target: { ...UPCOMING, isActive: true }, previous: OLD });
    await expect(service.ensureSessionFeeStructures(MADRASA_ID, 5)).resolves.toEqual({ copied: 2, invoicesCreated: 2 });
    expect(repository.findCurrentSessionForBucket).not.toHaveBeenCalled();
    expect(repository.findPreviousSessionWithFees).toHaveBeenCalledWith(MADRASA_ID, null, 5, UPCOMING.startDate);
    expect(repository.findCopyableStructuresOnTx).toHaveBeenCalledWith(expect.anything(), MADRASA_ID, 1);
    expect(backfill).toHaveBeenCalledWith(MADRASA_ID, undefined, 5);
  });

  it("does nothing for a current session with no earlier session to copy from", async () => {
    const { repository, service } = setup({ target: CURRENT, previous: null });
    await expect(service.ensureSessionFeeStructures(MADRASA_ID, 1)).resolves.toEqual({ copied: 0, invoicesCreated: 0 });
    expect(repository.runTransaction).not.toHaveBeenCalled();
  });

  it("does nothing without a current session or anything to copy", async () => {
    const noSource = setup({ source: null });
    await noSource.service.ensureSessionFeeStructures(MADRASA_ID, 5);
    expect(noSource.repository.runTransaction).not.toHaveBeenCalled();

    const nothing = setup({ copyable: [] });
    await expect(nothing.service.ensureSessionFeeStructures(MADRASA_ID, 5)).resolves.toEqual({ copied: 0, invoicesCreated: 0 });
    expect(nothing.repository.createStructuresOnTx).not.toHaveBeenCalled();
    expect(nothing.backfill).not.toHaveBeenCalled();
  });

  it("looks up the current session in the upcoming session's own বিভাগ bucket", async () => {
    const { repository, service } = setup({ target: { ...UPCOMING, divisionId: 4 } });
    await service.ensureSessionFeeStructures(MADRASA_ID, 5);
    expect(repository.findCurrentSessionForBucket).toHaveBeenCalledWith(MADRASA_ID, 4);
  });
});

describe("advance admission billing (আগামী সেশনে ভর্তি)", () => {
  const structures = [
    { id: 11, name: "ভর্তি ফি", amount: 1000, frequency: "ONE_TIME", feeType: "ভর্তি" },
    { id: 12, name: "মাসিক বেতন", amount: 500, frequency: "MONTHLY", feeType: "বেতন" },
    { id: 13, name: "সেশন চার্জ", amount: 300, frequency: "YEARLY", feeType: "সেশন চার্জ" },
  ];
  const billFor = async (
    session: typeof UPCOMING,
    admissionDate: Date,
    today: Date,
    carried = false,
    rules: Record<string, unknown> | null = null,
  ) => {
    vi.useFakeTimers();
    vi.setSystemTime(today);
    try {
      const repository = {
        findSessionForTenant: vi.fn().mockResolvedValue(session),
        findActiveStructuresForBilling: vi.fn().mockResolvedValue(structures),
        findDiscountsForStudent: vi.fn().mockResolvedValue([]),
        findAdmissionCategoryNames: vi.fn().mockResolvedValue(["ভর্তি"]),
        findSessionChargeCategoryNames: vi.fn().mockResolvedValue(["সেশন চার্জ"]),
        findBillingRules: vi.fn().mockResolvedValue(rules),
        wasCarriedIntoSession: vi.fn().mockResolvedValue(carried),
        runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn({})),
        generateInvoicesOnTx: vi.fn((_tx: unknown, rows: unknown[]) => Promise.resolve(rows.length)),
      };
      await new FeeService(repository as any).autoGenerateInvoicesForStudent(MADRASA_ID, 168, 58, session.id, admissionDate);
      return repository.generateInvoicesOnTx.mock.calls[0]?.[1] as Array<{ title: string; dueDate: Date; month: string | null }> | undefined;
    } finally {
      vi.useRealTimers();
    }
  };

  it("bills the admission fee now (due today) and no monthly fee before the session starts", async () => {
    const today = new Date("2026-12-03T06:00:00Z");
    const rows = await billFor(UPCOMING, new Date("2026-12-03"), today);
    expect(rows!.map((r) => r.title)).toEqual(["ভর্তি ফি", "সেশন চার্জ"]);
    expect(rows![0].dueDate.getTime()).toBe(today.getTime());
  });

  it("keeps the old due date for an admission inside a running session", async () => {
    const admitted = new Date("2026-03-15");
    const rows = await billFor(CURRENT, admitted, new Date("2026-04-20T06:00:00Z"));
    const oneTime = rows!.find((r) => r.month === null)!;
    expect(oneTime.dueDate.getTime()).toBe(admitted.getTime());
    expect(rows!.filter((r) => r.month !== null).map((r) => r.month)).toEqual(["2026-03", "2026-04"]);
  });

  it("never bills the admission fee to a student promoted into the session", async () => {
    const rows = await billFor(CURRENT, new Date("2025-02-01"), new Date("2026-02-20T06:00:00Z"), true);
    expect(rows!.map((r) => r.title)).not.toContain("ভর্তি ফি");
    expect(rows!.filter((r) => r.month !== null).map((r) => r.month)).toEqual(["2026-01", "2026-02"]);
  });

  it("bills সেশন চার্জ to promoted and new students alike while the switch is on", async () => {
    const promoted = await billFor(CURRENT, new Date("2025-02-01"), new Date("2026-02-20T06:00:00Z"), true);
    const admitted = await billFor(CURRENT, new Date("2026-02-01"), new Date("2026-02-20T06:00:00Z"), false);
    expect(promoted!.map((r) => r.title)).toContain("সেশন চার্জ");
    expect(admitted!.map((r) => r.title)).toContain("সেশন চার্জ");
  });

  it("bills সেশন চার্জ to nobody while the switch is off", async () => {
    const rows = await billFor(CURRENT, new Date("2026-02-01"), new Date("2026-02-20T06:00:00Z"), false, {
      sessionCharge: false,
    });
    expect(rows!.map((r) => r.title)).toEqual(["ভর্তি ফি", "মাসিক বেতন"]);
  });

  it("bills the admission fee to promoted students when প্রমোশনে ভর্তি ফি is switched on", async () => {
    const rows = await billFor(CURRENT, new Date("2025-02-01"), new Date("2026-02-20T06:00:00Z"), true, {
      promotionAdmissionFee: true,
    });
    expect(rows!.map((r) => r.title)).toContain("ভর্তি ফি");
  });

  it("still bills the admission fee to a student admitted into the session", async () => {
    const rows = await billFor(CURRENT, new Date("2026-02-01"), new Date("2026-02-20T06:00:00Z"), false);
    expect(rows!.map((r) => r.title)).toContain("ভর্তি ফি");
  });
});
