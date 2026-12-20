import { describe, expect, it, vi } from "vitest";

// Captures the Prisma where clause - no DB is touched.
const { findMany } = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../shared/database/prisma", () => ({ prisma: { session: { findMany } } }));

import { SessionRepository } from "../session.repository";

type Range = { lte: Date } | { gte: Date };

/** Applies the captured startDate/endDate filter to an existing session. */
const matches = (where: { startDate: Range; endDate: Range }, existing: { startDate: Date; endDate: Date }) =>
  existing.startDate.getTime() <= (where.startDate as { lte: Date }).lte.getTime() &&
  existing.endDate.getTime() >= (where.endDate as { gte: Date }).gte.getTime();

describe("SessionRepository.findDateOverlapping - end dates are inclusive", () => {
  const existing = { startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };

  const whereFor = async (start: string, end: string) => {
    findMany.mockClear();
    await new SessionRepository().findDateOverlapping(7, new Date(start), new Date(end), 3);
    return findMany.mock.calls[0][0].where;
  };

  it("a session starting on the other's last day overlaps it", async () => {
    const where = await whereFor("2026-12-31", "2027-12-30");
    expect(where).toMatchObject({ madrasaId: 7, id: { not: 3 } });
    expect(matches(where, existing)).toBe(true);
  });

  it("a session ending on the other's first day overlaps it", async () => {
    expect(matches(await whereFor("2025-01-01", "2026-01-01"), existing)).toBe(true);
  });

  it("a session starting the day after the other ends does not overlap", async () => {
    expect(matches(await whereFor("2027-01-01", "2027-12-31"), existing)).toBe(false);
  });
});
