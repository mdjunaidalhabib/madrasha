import { describe, expect, it, vi } from "vitest";
import { SessionService } from "../session.service";
import type { SessionRepository } from "../session.repository";

// An edit that sends only one date must still be checked against the stored
// other date - end before start would silently stop monthly billing.
const makeService = () => {
  const repo = {
    findSessionForTenant: vi.fn().mockResolvedValue({
      id: 1,
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-12-31"),
    }),
    updateSession: vi.fn().mockResolvedValue({ count: 1 }),
  };
  return { repo, service: new SessionService(repo as unknown as SessionRepository) };
};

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

  it("does not look up the session when only the name changes", async () => {
    const { repo, service } = makeService();
    await service.update(1, 7, { name: "২০২৬" } as never);
    expect(repo.findSessionForTenant).not.toHaveBeenCalled();
  });
});
