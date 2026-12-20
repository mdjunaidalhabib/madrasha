import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionService } from "../session.service";
import type { SessionRepository } from "../session.repository";

type Usage = { hasData: boolean; firstDue: Date | null; lastDue: Date | null };

const makeService = (opts: { isActive?: boolean; name?: string; usage?: Usage } = {}) => {
  const repo = {
    findSessionForTenant: vi.fn().mockResolvedValue({
      id: 1,
      name: opts.name ?? "সেশন ২০২৬",
      isActive: opts.isActive ?? false,
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-12-31"),
      divisionIds: [],
    }),
    findUsageForEdit: vi.fn().mockResolvedValue(opts.usage ?? { hasData: false, firstDue: null, lastDue: null }),
    findNameClash: vi.fn().mockResolvedValue(null),
    findDateOverlapping: vi.fn().mockResolvedValue([]),
    runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn({})),
    // Kept as `updateSession` so the assertions below read as before.
    updateSession: vi.fn().mockResolvedValue({ count: 1 }),
    updateSessionOnTx: vi.fn(),
  };
  repo.updateSessionOnTx.mockImplementation((_tx: unknown, ...args: unknown[]) => repo.updateSession(...args));
  return { repo, service: new SessionService(repo as unknown as SessionRepository) };
};

// An edit that sends only one date must still be checked against the stored
// other date - end before start would silently stop monthly billing.
describe("SessionService.update date validation", () => {
  it("rejects an end date before the stored start date", async () => {
    const { repo, service } = makeService();
    await expect(service.update(1, 7, { end_date: "2025-12-01" } as never)).rejects.toThrow();
    expect(repo.updateSession).not.toHaveBeenCalled();
  });

  it("rejects a start date after the stored end date", async () => {
    const { repo, service } = makeService();
    await expect(service.update(1, 7, { start_date: "2027-02-01" } as never)).rejects.toThrow();
    expect(repo.updateSession).not.toHaveBeenCalled();
  });

  it("accepts a single valid date", async () => {
    const { repo, service } = makeService();
    await service.update(1, 7, { end_date: "2027-01-15" } as never);
    expect(repo.updateSession).toHaveBeenCalled();
  });

  it("does not check usage when nothing meaningful changes", async () => {
    const { repo, service } = makeService();
    await service.update(1, 7, { name: "2026" } as never);
    expect(repo.findUsageForEdit).not.toHaveBeenCalled();
    expect(repo.updateSession).toHaveBeenCalled();
  });
});

// সেশন ২০২৬-কে এডিট করে ২০২৭ বানানো আটকানো হয় যদি তাতে আগে থেকেই তথ্য থাকে।
describe("SessionService.update history guard", () => {
  const withData: Usage = { hasData: true, firstDue: new Date("2026-01-01"), lastDue: new Date("2026-11-01") };
  const to2027 = { name: "সেশন ২০২৭", start_date: "2027-01-01", end_date: "2027-12-31" };

  afterEach(() => vi.useRealTimers());

  it("lets a fresh session with no data be turned into 2027", async () => {
    const { repo, service } = makeService();
    await service.update(1, 7, to2027 as never);
    expect(repo.updateSession).toHaveBeenCalled();
  });

  it("blocks renaming the year of a session that has data", async () => {
    const { repo, service } = makeService({ usage: withData });
    await expect(service.update(1, 7, { name: "সেশন 2027" } as never)).rejects.toThrow(/নতুন সেশন/);
    expect(repo.updateSession).not.toHaveBeenCalled();
  });

  it("blocks re-dating the current session past today", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
    const { repo, service } = makeService({ isActive: true, usage: { ...withData, firstDue: null, lastDue: null } });
    await expect(service.update(1, 7, { start_date: "2027-01-01", end_date: "2027-12-31" } as never)).rejects.toThrow();
    expect(repo.updateSession).not.toHaveBeenCalled();
  });

  it("blocks dates that leave existing invoices outside the session", async () => {
    const { repo, service } = makeService({ usage: withData });
    await expect(service.update(1, 7, { start_date: "2026-03-01" } as never)).rejects.toThrow(/ইনভয়েস/);
    expect(repo.updateSession).not.toHaveBeenCalled();
  });

  it("allows safe edits on a session with data (extend end, spelling fix)", async () => {
    const { repo, service } = makeService({ usage: withData });
    await service.update(1, 7, { name: "সেশন 2026 (জানু-ডিসে)", end_date: "2027-01-31" } as never);
    expect(repo.updateSession).toHaveBeenCalled();
  });
});
