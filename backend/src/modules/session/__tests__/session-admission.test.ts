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
    closeAdmissionOnTx: vi.fn().mockResolvedValue({ count: 1 }),
    setAdmissionOpenOnTx: vi.fn().mockResolvedValue({}),
  };
  return { repo, tx, service: new SessionService(repo as unknown as SessionRepository) };
};

describe("SessionService.setAdmissionOpen", () => {
  it("opens admissions exclusively within the session's division bucket", async () => {
    const { repo, tx, service } = makeRepo({ id: 3, divisionId: 2, isActive: false });
    await service.setAdmissionOpen(3, MADRASA_ID, true);
    expect(repo.closeAdmissionOnTx).toHaveBeenCalledWith(tx, MADRASA_ID, 2);
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalledWith(tx, 3, true);
  });

  it("closes admissions without touching other sessions", async () => {
    const { repo, tx, service } = makeRepo({ id: 3, divisionId: null, isActive: false, isAdmissionOpen: true });
    await service.setAdmissionOpen(3, MADRASA_ID, false);
    expect(repo.closeAdmissionOnTx).not.toHaveBeenCalled();
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalledWith(tx, 3, false);
  });

  it("carries fees over when opening admission, not when closing it", async () => {
    const { service } = makeRepo({ id: 3, divisionId: null, isActive: false });
    await service.setAdmissionOpen(3, MADRASA_ID, true);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 3);
    vi.mocked(feeService.ensureSessionFeeStructures).mockClear();
    await service.setAdmissionOpen(3, MADRASA_ID, false);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("still opens admission if carrying fees over fails", async () => {
    vi.mocked(feeService.ensureSessionFeeStructures).mockRejectedValueOnce(new Error("db down"));
    const { repo, service } = makeRepo({ id: 3, divisionId: null, isActive: false });
    await expect(service.setAdmissionOpen(3, MADRASA_ID, true)).resolves.toBeUndefined();
    expect(repo.setAdmissionOpenOnTx).toHaveBeenCalled();
  });

  it("refuses to open admissions on the current session", async () => {
    const { repo, service } = makeRepo({ id: 1, divisionId: null, isActive: true });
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
      unsetCurrentOnTx: vi.fn().mockResolvedValue({ count: 1 }),
      setCurrentOnTx: vi.fn().mockResolvedValue({ id: 9, isActive: true }),
    };
    return { repo, service: new SessionService(repo as unknown as SessionRepository) };
  };

  it("carries fees into a session before making it current", async () => {
    const { repo, service } = makeCurrentRepo({ id: 9, divisionId: null, isActive: false });
    await service.setCurrent(9, MADRASA_ID);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 9);
    const carriedAt = vi.mocked(feeService.ensureSessionFeeStructures).mock.invocationCallOrder[0];
    expect(carriedAt).toBeLessThan(repo.setCurrentOnTx.mock.invocationCallOrder[0]);
  });

  it("carries students' earlier-session dues into the new current session (in the background)", async () => {
    const { service } = makeCurrentRepo({ id: 9, divisionId: null, isActive: false });
    await service.setCurrent(9, MADRASA_ID);
    await vi.waitFor(() =>
      expect(carryForwardService.carryForSession).toHaveBeenCalledWith(MADRASA_ID, 9, { source: "SESSION_CHANGE" }),
    );
  });

  it("does not re-copy when the session is already current", async () => {
    const { service } = makeCurrentRepo({ id: 9, divisionId: null, isActive: true });
    await service.setCurrent(9, MADRASA_ID);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });

  it("carries fees into a session created straight as current, but not into a plain new one", async () => {
    const { service } = makeCurrentRepo({ divisionId: null });
    await service.create(MADRASA_ID, { name: "2027", start_date: "2027-01-01", end_date: "2027-12-31", is_active: true } as any);
    expect(feeService.ensureSessionFeeStructures).toHaveBeenCalledWith(MADRASA_ID, 9);

    vi.mocked(feeService.ensureSessionFeeStructures).mockClear();
    await service.create(MADRASA_ID, { name: "2028", start_date: "2028-01-01", end_date: "2028-12-31" } as any);
    expect(feeService.ensureSessionFeeStructures).not.toHaveBeenCalled();
  });
});
