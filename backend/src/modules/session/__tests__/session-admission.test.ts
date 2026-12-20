import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionService } from "../session.service";
import type { SessionRepository } from "../session.repository";
import { feeService } from "../../fee/fee.service";
import { carryForwardService } from "../../fee/carry-forward.service";

// Opening admission carries the current session's fees over (see
// FeeService.ensureSessionFeeStructures) - mocked so no DB is touched.
vi.mock("../../fee/fee.service", () => ({
  feeService: { ensureSessionFeeStructures: vi.fn().mockResolvedValue({ copied: 0, invoicesCreated: 0 }) },
}));
// সেশন পরিবর্তনে আগের সেশনের বকেয়া carry forward - mocked, no DB.
vi.mock("../../fee/carry-forward.service", () => ({
  carryForwardService: { carryForSession: vi.fn().mockResolvedValue({ students: 0, studentsCarried: 0, invoices: 0, amount: 0, failed: 0 }) },
}));
beforeEach(() => {
  vi.mocked(feeService.ensureSessionFeeStructures).mockClear();
  vi.mocked(carryForwardService.carryForSession).mockClear();
});

const MADRASA_ID = 7;

const makeRepo = (session: Record<string, unknown> | null) => {
  const tx = {};
  const repo = {
    findSessionForTenant: vi.fn().mockResolvedValue(session),
    runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    findOverlappingOnTx: vi.fn().mockResolvedValue([]),
    findDivisionNames: vi.fn().mockResolvedValue(new Map()),
    clearStateOnTx: vi.fn().mockResolvedValue({ count: 0 }),
    setAdmissionOpenOnTx: vi.fn().mockResolvedValue({}),
  };
  return { repo, tx, service: new SessionService(repo as unknown as SessionRepository) };
};

describe("SessionService.setAdmissionOpen", () => {
  it("opens admissions exclusively within the session's বিভাগ", async () => {
    const { repo, tx, service } = makeRepo({ id: 3, divisionIds: [2, 4], isActive: false });
    repo.findOverlappingOnTx.mockResolvedValue([{ id: 5, name: "old", divisions: [{ divisionId: 2 }] }]);
    await service.setAdmissionOpen(3, MADRASA_ID, true);
    expect(repo.findOverlappingOnTx).toHaveBeenCalledWith(tx, MADRASA_ID, [2, 4], "isAdmissionOpen", 3);
    expect(repo.clearStateOnTx).toHaveBeenCalledWith(tx, [5], "isAdmissionOpen");
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalledWith(tx, 3, true);
  });

  it("closes admissions without touching other sessions", async () => {
    const { repo, tx, service } = makeRepo({ id: 3, divisionIds: [], isActive: false, isAdmissionOpen: true });
    await service.setAdmissionOpen(3, MADRASA_ID, false);
    expect(repo.findOverlappingOnTx).not.toHaveBeenCalled();
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalledWith(tx, 3, false);
  });

  it("carries fees over when opening admission, not when closing it", async () => {
    const { service } = makeRepo({ id: 3, divisionIds: [], isActive: false });
    await service.setAdmissionOpen(3, MADRASA_ID, true);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 3);
    vi.mocked(feeService.ensureSessionFeeStructures).mockClear();
    await service.setAdmissionOpen(3, MADRASA_ID, false);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("still opens admission if carrying fees over fails", async () => {
    vi.mocked(feeService.ensureSessionFeeStructures).mockRejectedValueOnce(new Error("db down"));
    const { repo, service } = makeRepo({ id: 3, divisionIds: [], isActive: false });
    await expect(service.setAdmissionOpen(3, MADRASA_ID, true)).resolves.toBeUndefined();
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalled();
  });

  it("refuses to open admissions on the current session", async () => {
    const { repo, service } = makeRepo({ id: 1, divisionIds: [], isActive: true });
    await expect(service.setAdmissionOpen(1, MADRASA_ID, true)).rejects.toThrow();
    expect(repo.runTransaction).not.toHaveBeenCalled();
  });

  it("404s for a session outside the tenant", async () => {
    const { service } = makeRepo(null);
    await expect(service.setAdmissionOpen(99, MADRASA_ID, true)).rejects.toThrow();
  });
});

describe("new session starts with the previous session's fees", () => {
  const makeCurrentRepo = (session: Record<string, unknown>) => {
    const tx = { session: { create: vi.fn().mockResolvedValue({ id: 9, ...session }) } };
    const repo = {
      findSessionForTenant: vi.fn().mockResolvedValue(session),
      runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
      findTenantDivisionIds: vi.fn(async (_m: number, ids: number[]) => ids),
      findNameClash: vi.fn().mockResolvedValue(null),
      findDateOverlapping: vi.fn().mockResolvedValue([]),
      replaceDivisionsOnTx: vi.fn().mockResolvedValue(null),
      findOverlappingOnTx: vi.fn().mockResolvedValue([]),
      findDivisionNames: vi.fn(async () => new Map([[1, "নূরানী"], [2, "নাজেরা"], [3, "হিফজ"]])),
      clearStateOnTx: vi.fn().mockResolvedValue({ count: 0 }),
      setCurrentOnTx: vi.fn().mockResolvedValue({ id: 9, isActive: true }),
    };
    return { repo, tx, service: new SessionService(repo as unknown as SessionRepository) };
  };

  it("carries fees into a session before making it current", async () => {
    const { repo, service } = makeCurrentRepo({ id: 9, divisionIds: [], isActive: false });
    await service.setCurrent(9, MADRASA_ID);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 9);
    const carriedAt = vi.mocked(feeService.ensureSessionFeeStructures).mock.invocationCallOrder[0];
    expect(carriedAt).toBeLessThan(repo.setCurrentOnTx.mock.invocationCallOrder[0]);
  });

  it("carries students' earlier-session dues into the new current session (in the background)", async () => {
    const { service } = makeCurrentRepo({ id: 9, divisionIds: [], isActive: false });
    await service.setCurrent(9, MADRASA_ID);
    await vi.waitFor(() =>
      expect(carryForwardService.carryForSession).toHaveBeenCalledWith(MADRASA_ID, 9, { source: "SESSION_CHANGE" }),
    );
  });

  it("does not re-copy when the session is already current", async () => {
    const { service } = makeCurrentRepo({ id: 9, divisionIds: [], isActive: true });
    await service.setCurrent(9, MADRASA_ID);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("carries fees into a session created straight as current, but not into a plain new one", async () => {
    const { service } = makeCurrentRepo({ divisionIds: [] });
    await service.create(MADRASA_ID, { name: "2027", start_date: "2027-01-01", end_date: "2027-12-31", is_active: true } as any);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 9);

    vi.mocked(feeService.ensureSessionFeeStructures).mockClear();
    await service.create(MADRASA_ID, { name: "2028", start_date: "2028-01-01", end_date: "2028-12-31" } as any);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });
});

const YEAR = { startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };

describe("one session for several বিভাগ", () => {
  const makeRepo = (session: Record<string, unknown>) => {
    const tx = { session: { create: vi.fn().mockResolvedValue({ id: 9, ...session }) } };
    const repo = {
      findSessionForTenant: vi.fn().mockResolvedValue(session),
      runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
      findTenantDivisionIds: vi.fn(async (_m: number, ids: number[]) => ids.filter((id) => id !== 99)),
      findNameClash: vi.fn().mockResolvedValue(null),
      findDateOverlapping: vi.fn().mockResolvedValue([]),
      replaceDivisionsOnTx: vi.fn().mockResolvedValue(null),
      findOverlappingOnTx: vi.fn().mockResolvedValue([]),
      findDivisionNames: vi.fn(async () => new Map([[1, "নূরানী"], [2, "নাজেরা"], [3, "হিফজ"]])),
      clearStateOnTx: vi.fn().mockResolvedValue({ count: 0 }),
      setCurrentOnTx: vi.fn().mockResolvedValue({ id: 9, isActive: true }),
      countStudentsOutsideDivisions: vi.fn().mockResolvedValue([]),

      findUsageForEdit: vi.fn().mockResolvedValue({ hasData: false }),
      updateSessionOnTx: vi.fn().mockResolvedValue({ count: 1 }),
    };
    return { repo, tx, service: new SessionService(repo as unknown as SessionRepository) };
  };

  it("creates a session covering several বিভাগ", async () => {
    const { repo, tx, service } = makeRepo({ id: 9, divisionIds: [1, 2] });
    await service.create(MADRASA_ID, { name: "2027", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [2, 1, 2] });
    expect(repo.replaceDivisionsOnTx).toHaveBeenCalledWith(tx, 9, [1, 2]);
  });

  it("rejects a বিভাগ the madrasa doesn't have", async () => {
    const { service } = makeRepo({ id: 9 });
    await expect(
      service.create(MADRASA_ID, { name: "2027", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [1, 99] }),
    ).rejects.toThrow();
  });

  it("refuses a name already used by an overlapping session", async () => {
    const { repo, service } = makeRepo({ id: 9 });
    repo.findNameClash.mockResolvedValue({ id: 4 });
    await expect(
      service.create(MADRASA_ID, { name: "2027", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [1] }),
    ).rejects.toThrow(/2027/);
  });

  it("allows a বিভাগ not used by any same-time session", async () => {
    const { repo, tx, service } = makeRepo({ id: 9, divisionIds: [3] });
    repo.findDateOverlapping.mockResolvedValue([{ id: 5, name: "২০২৭", divisions: [{ divisionId: 1 }, { divisionId: 2 }] }]);
    await service.create(MADRASA_ID, { name: "১৪৪৮", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [3] });
    expect(repo.replaceDivisionsOnTx).toHaveBeenCalledWith(tx, 9, [3]);
  });

  it("refuses a বিভাগ already in another same-time session", async () => {
    const { repo, service } = makeRepo({ id: 9 });
    repo.findDateOverlapping.mockResolvedValue([{ id: 5, name: "২০২৭", divisions: [{ divisionId: 1 }] }]);
    await expect(
      service.create(MADRASA_ID, { name: "১৪৪৮", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [1, 3] }),
    ).rejects.toThrow(/নূরানী.*২০২৭/);
  });

  it("refuses সকল বিভাগ while another same-time session exists", async () => {
    const { repo, service } = makeRepo({ id: 9 });
    repo.findDateOverlapping.mockResolvedValue([{ id: 5, name: "২০২৭", divisions: [{ divisionId: 1 }] }]);
    await expect(
      service.create(MADRASA_ID, { name: "১৪৪৮", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [] }),
    ).rejects.toThrow(/সকল বিভাগ/);
  });

  it("refuses any বিভাগ while a same-time সকল বিভাগ session exists", async () => {
    const { repo, service } = makeRepo({ id: 9 });
    repo.findDateOverlapping.mockResolvedValue([{ id: 5, name: "২০২৭", divisions: [] }]);
    await expect(
      service.create(MADRASA_ID, { name: "১৪৪৮", start_date: "2027-01-01", end_date: "2027-12-31", division_ids: [3] }),
    ).rejects.toThrow(/২০২৭/);
  });

  it("replaces a current session it fully covers", async () => {
    const { repo, tx, service } = makeRepo({ id: 9, name: "১৪৪৮", divisionIds: [2, 3], isActive: false });
    repo.findOverlappingOnTx.mockResolvedValue([{ id: 5, name: "১৪৪৭", divisions: [{ divisionId: 3 }] }]);
    await service.setCurrent(9, MADRASA_ID);
    expect(repo.clearStateOnTx).toHaveBeenCalledWith(tx, [5], "isActive");
    expect(repo.setCurrentOnTx).toHaveBeenCalledWith(tx, 9);
  });

  it("refuses to half-replace a current session that also covers other বিভাগ - before copying fees", async () => {
    const { repo, service } = makeRepo({ id: 9, name: "১৪৪৮", divisionIds: [2, 3], isActive: false });
    repo.findOverlappingOnTx.mockResolvedValue([{ id: 5, name: "২০২৬", divisions: [{ divisionId: 1 }, { divisionId: 2 }] }]);
    await expect(service.setCurrent(9, MADRASA_ID)).rejects.toThrow(/নূরানী/);
    expect(repo.setCurrentOnTx).not.toHaveBeenCalled();
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("won't drop a বিভাগ whose students are still in the session", async () => {
    const { repo, service } = makeRepo({ id: 9, name: "2026", divisionIds: [1, 2], isActive: true, ...YEAR });
    repo.countStudentsOutsideDivisions.mockResolvedValue([{ divisionId: 2, _count: { _all: 12 } }]);
    await expect(service.update(9, MADRASA_ID, { division_ids: [1] })).rejects.toThrow(/নাজেরা \(12 জন\)/);
    expect(repo.replaceDivisionsOnTx).not.toHaveBeenCalled();
  });

  it("a current session that gains a বিভাগ takes over that বিভাগ's current role", async () => {
    const { repo, tx, service } = makeRepo({ id: 9, name: "2026", divisionIds: [1], isActive: true, ...YEAR });
    await service.update(9, MADRASA_ID, { division_ids: [1, 2] });
    expect(repo.replaceDivisionsOnTx).toHaveBeenCalledWith(tx, 9, [1, 2]);
    expect(repo.findOverlappingOnTx).toHaveBeenCalledWith(tx, MADRASA_ID, [1, 2], "isActive", 9);
  });
});
