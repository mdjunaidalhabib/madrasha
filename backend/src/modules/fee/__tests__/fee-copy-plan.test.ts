import { describe, expect, it, vi } from "vitest";
import { FeeService } from "../fee.service";

/**
 * Multi-বিভাগ fee carry-over (planSessionFeeCopy): the real copy
 * (ensureSessionFeeStructures) and the promotion preview must pick the same
 * sources and rows.
 *
 * বিভাগ: 1 = হিফজ, 2 = কিতাব, 3 = নূরানী. Classes: 10 (হিফজ), 20 (কিতাব),
 * 30 (নূরানী), 40 (no বিভাগ).
 */
const M = 7;
const H = 1;
const K = 2;

type Sess = { id: number; name: string; divisionIds: number[]; isActive: boolean; startDate: Date; endDate: Date };
type Row = { classId: number | null; divisionId: number | null; name: string; amount: number; frequency: string; feeType: string };

const sess = (id: number, name: string, divisionIds: number[], isActive: boolean, start: string, end: string): Sess => ({
  id,
  name,
  divisionIds,
  isActive,
  startDate: new Date(start),
  endDate: new Date(end),
});
const row = (classId: number | null, divisionId: number | null, name: string, amount: number, frequency = "ONE_TIME"): Row => ({
  classId,
  divisionId,
  name,
  amount,
  frequency,
  feeType: name,
});

/** In-memory repository honouring the same filters as the Prisma queries. */
/** Tenant classes per বিভাগ: হিফজ 10, 11; কিতাব 20; নূরানী 30. */
const CLASSES = [
  { classId: 10, divisionId: H },
  { classId: 11, divisionId: H },
  { classId: 20, divisionId: K },
  { classId: 30, divisionId: 3 },
];

function setup(sessions: Sess[], structures: Record<number, Row[]>, tenantDivisionIds: number[] = [H, K, 3]) {
  const usableForAny = (s: Sess, divs: number[]) => !s.divisionIds.length || s.divisionIds.some((d) => divs.includes(d));
  const newestFirst = (a: Sess, b: Sess) => b.startDate.getTime() - a.startDate.getTime() || b.id - a.id;
  const repository = {
    findSessionForTenant: vi.fn(async (_m: number, id: number) => sessions.find((s) => s.id === id) ?? null),
    findCurrentSessionForBucket: vi.fn(async (_m: number, _d: number[]) =>
      sessions.filter((s) => s.isActive && !s.divisionIds.length).sort(newestFirst)[0] ?? null,
    ),
    findPreviousSessionWithFees: vi.fn(async (_m: number, _d: number[], excludeId: number, before: Date) =>
      sessions
        .filter((s) => !s.divisionIds.length && s.id !== excludeId && s.startDate < before && (structures[s.id] ?? []).length)
        .sort(newestFirst)[0] ?? null,
    ),
    findActiveSessionsForDivisions: vi.fn(async (_m: number, divs: number[]) =>
      sessions.filter((s) => s.isActive && usableForAny(s, divs)).sort(newestFirst),
    ),
    findEarlierSessionsWithFeesForDivisions: vi.fn(async (_m: number, divs: number[], excludeId: number, before: Date) =>
      sessions
        .filter((s) => s.id !== excludeId && s.startDate < before && usableForAny(s, divs) && (structures[s.id] ?? []).length)
        .sort(newestFirst),
    ),
    findCopyableStructures: vi.fn(async (_m: number, id: number) => structures[id] ?? []),
    findTenantDivisionIds: vi.fn().mockResolvedValue(tenantDivisionIds),
    findTenantClassesForDivisions: vi.fn(async (_m: number, divs: number[]) => CLASSES.filter((c) => divs.includes(c.divisionId))),
    countStructuresForSession: vi.fn().mockResolvedValue(0),
    runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn({})),
    lockSessionStructureCopyOnTx: vi.fn().mockResolvedValue(1),
    countStructuresForSessionOnTx: vi.fn().mockResolvedValue(0),
    createStructuresOnTx: vi.fn((_tx: unknown, rows: unknown[]) => Promise.resolve({ count: rows.length })),
    findAdmissionCategoryNames: vi.fn().mockResolvedValue([]),
    findSessionChargeCategoryNames: vi.fn().mockResolvedValue([]),
    findCategories: vi.fn().mockResolvedValue([]),
    findActiveStructuresForBilling: vi.fn(() => {
      throw new Error("an empty target must preview the copy plan");
    }),
  };
  const service = new FeeService(repository as any);
  vi.spyOn(service, "backfillInvoicesForAllStudents").mockResolvedValue({
    totalStudents: 0,
    studentsProcessed: 0,
    invoicesCreated: 0,
    failed: 0,
  });
  const copiedRows = async (targetId: number) => {
    await service.ensureSessionFeeStructures(M, targetId);
    const call = repository.createStructuresOnTx.mock.calls[0];
    return (call?.[1] ?? []) as Array<{ classId: number | null; name: string; amount: number; sessionId: number }>;
  };
  return { repository, service, copiedRows };
}

const SHARED_2026 = sess(1, "2026", [], true, "2026-01-01", "2026-12-31");
const SHARED_FEES: Row[] = [
  row(10, H, "হিফজ বেতন", 800, "MONTHLY"),
  row(20, K, "কিতাব বেতন", 600, "MONTHLY"),
  row(30, 3, "নূরানী বেতন", 500, "MONTHLY"),
  row(null, null, "ভর্তি ফি", 1000),
  row(40, null, "বিশেষ ফি", 200),
];

describe("planSessionFeeCopy via ensureSessionFeeStructures", () => {
  it("(a) a বিভাগ target copying from a shared session gets only its বিভাগ' class fees + general once", async () => {
    const target = sess(5, "2027 হিফজ-কিতাব", [H, K], false, "2027-01-01", "2027-12-31");
    const { copiedRows } = setup([SHARED_2026, target], { 1: SHARED_FEES });
    const rows = await copiedRows(5);
    expect(rows.map((r) => r.name)).toEqual(["হিফজ বেতন", "কিতাব বেতন", "ভর্তি ফি", "বিশেষ ফি"]);
    expect(rows.every((r) => r.sessionId === 5)).toBe(true);
    expect(rows[0]).toMatchObject({ madrasaId: M, classId: 10, academicYear: "2027 হিফজ-কিতাব", isActive: true });
  });

  it("(b) two বিভাগ from two different বিভাগ-only sessions: each gets its own general fees as class fees", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [H, K], false, "2027-02-01", "2028-01-31");
    const { copiedRows, repository } = setup([hifz, kitab, target], {
      1: [
        row(10, H, "হিফজ বেতন", 800, "MONTHLY"),
        row(null, null, "মাসিক বেতন", 800, "MONTHLY"),
        row(null, null, "বোর্ডিং", 2000, "MONTHLY"),
        row(11, H, "মাসিক বেতন", 900, "MONTHLY"), // class 11's own fee replaces the general one
      ],
      2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY"), row(null, null, "মাসিক বেতন", 500, "MONTHLY")],
    });
    const rows = await copiedRows(5);
    expect(repository.findTenantClassesForDivisions).toHaveBeenCalledWith(M, [H, K]);
    expect(rows.map((r) => `${r.classId}:${r.name}:${r.amount}`)).toEqual([
      "10:হিফজ বেতন:800",
      "11:মাসিক বেতন:900",
      "10:মাসিক বেতন:800",
      "10:বোর্ডিং:2000",
      "11:বোর্ডিং:2000",
      "20:কিতাব বেতন:600",
      "20:মাসিক বেতন:500",
    ]);
    expect(rows.some((r) => r.classId == null)).toBe(false);
  });

  it("a বিভাগভিত্তিক fee stays one বিভাগ fee and replaces the general fee when that is split per class", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [H, K], false, "2027-02-01", "2028-01-31");
    const { copiedRows } = setup([hifz, kitab, target], {
      1: [
        { ...row(null, H, "ভর্তি ফি", 1500), scopeDivisionId: H } as Row,
        row(null, null, "ভর্তি ফি", 1000),
        row(null, null, "বোর্ডিং", 2000, "MONTHLY"),
      ],
      2: [row(null, null, "ভর্তি ফি", 800)],
    });
    const rows = (await copiedRows(5)) as Array<{ classId: number | null; divisionId: number | null; name: string; amount: number }>;
    expect(rows.map((r) => `${r.classId}:${r.divisionId}:${r.name}:${r.amount}`)).toEqual([
      "null:1:ভর্তি ফি:1500",
      "10:null:বোর্ডিং:2000",
      "11:null:বোর্ডিং:2000",
      "20:null:ভর্তি ফি:800",
    ]);
  });

  it("only one বিভাগ having a source: its general fees go to its own classes only", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const target = sess(5, "2027", [H, K], false, "2027-01-01", "2027-12-31");
    const { copiedRows } = setup([hifz, target], {
      1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
    });
    expect((await copiedRows(5)).map((r) => `${r.classId}:${r.name}`)).toEqual([
      "10:হিফজ বেতন",
      "10:ভর্তি ফি",
      "11:ভর্তি ফি",
    ]);
  });

  it("identical general fees in every source stay one general fee", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [H, K], false, "2027-02-01", "2028-01-31");
    const { copiedRows, repository } = setup([hifz, kitab, target], {
      1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
      2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
    });
    const rows = await copiedRows(5);
    expect(rows.map((r) => `${r.classId}:${r.name}`)).toEqual(["10:হিফজ বেতন", "20:কিতাব বেতন", "null:ভর্তি ফি"]);
    expect(rows[2]).toMatchObject({ classId: null, sessionId: 5 });
    expect(repository.findTenantClassesForDivisions).not.toHaveBeenCalled();
  });

  it("de-duplicates identical rows", async () => {
    const target = sess(5, "2027", [H], false, "2027-01-01", "2027-12-31");
    const { copiedRows } = setup([SHARED_2026, target], {
      1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
    });
    expect((await copiedRows(5)).map((r) => r.name)).toEqual(["হিফজ বেতন", "ভর্তি ফি"]);
  });

  it("(c) a current বিভাগ target after a split falls back to an earlier shared session", async () => {
    const old = { ...SHARED_2026, isActive: false };
    const target = sess(5, "2027 হিফজ", [H], true, "2027-01-01", "2027-12-31");
    const { copiedRows, repository } = setup([old, target], { 1: SHARED_FEES });
    const rows = await copiedRows(5);
    expect(repository.findActiveSessionsForDivisions).not.toHaveBeenCalled();
    expect(repository.findEarlierSessionsWithFeesForDivisions).toHaveBeenCalledWith(M, [H], 5, target.startDate);
    expect(rows.map((r) => r.name)).toEqual(["হিফজ বেতন", "ভর্তি ফি", "বিশেষ ফি"]);
  });

  it("an upcoming বিভাগ target whose current session has no fees for it falls back to an earlier one", async () => {
    const older = sess(1, "2025", [], false, "2025-01-01", "2025-12-31");
    const kitabNow = sess(2, "2026 কিতাব", [K], true, "2026-01-01", "2026-12-31");
    const sharedNow = sess(3, "2026", [], true, "2026-01-01", "2026-12-31");
    const target = sess(5, "2027 হিফজ", [H], false, "2027-01-01", "2027-12-31");
    const { copiedRows } = setup([older, kitabNow, sharedNow, target], {
      1: [row(10, H, "হিফজ বেতন", 700, "MONTHLY")],
      2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY")],
      3: [row(20, K, "কিতাব বেতন", 650, "MONTHLY")], // shared current has nothing for হিফজ
    });
    expect((await copiedRows(5)).map((r) => `${r.name}:${r.amount}`)).toEqual(["হিফজ বেতন:700"]);
  });

  it("(d) a shared target keeps the old behaviour: every copyable fee of the one source", async () => {
    const target = sess(5, "2027", [], false, "2027-01-01", "2027-12-31");
    const { copiedRows, repository } = setup([SHARED_2026, target], { 1: SHARED_FEES });
    const rows = await copiedRows(5);
    expect(repository.findCurrentSessionForBucket).toHaveBeenCalledWith(M, []);
    expect(repository.findActiveSessionsForDivisions).not.toHaveBeenCalled();
    expect(rows.map((r) => r.name)).toEqual(SHARED_FEES.map((r) => r.name));
  });
  it("(d2) a shared upcoming target with no shared source plans per বিভাগ over every tenant বিভাগ", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [], false, "2027-02-01", "2028-01-31");
    const { copiedRows, repository } = setup(
      [hifz, kitab, target],
      {
        1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "বোর্ডিং", 2000, "MONTHLY")],
        2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY"), row(40, null, "বিশেষ ফি", 200)],
      },
      [H, K, 3],
    );
    const rows = await copiedRows(5);
    expect(repository.findActiveSessionsForDivisions).toHaveBeenCalledWith(M, [H, K, 3]);
    expect(rows.map((r) => `${r.classId}:${r.name}`)).toEqual([
      "10:হিফজ বেতন",
      "10:বোর্ডিং",
      "11:বোর্ডিং",
      "20:কিতাব বেতন",
      "40:বিশেষ ফি",
    ]);
  });

  it("a shared current target whose every বিভাগ falls back to one earlier shared session copies all of it", async () => {
    const old = { ...SHARED_2026, isActive: false };
    const target = sess(5, "2027", [], true, "2027-01-01", "2027-12-31");
    const { copiedRows } = setup([old, target], { 1: SHARED_FEES });
    expect((await copiedRows(5)).map((r) => r.name)).toEqual(SHARED_FEES.map((r) => r.name));
  });
});

describe("previewPromotionBilling matches the copy plan", () => {
  it("(e) each বিভাগ group sees exactly its copied rows (own general fees materialised)", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [H, K], false, "2027-02-01", "2028-01-31");
    const structures = {
      1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
      2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY"), row(null, null, "ভর্তি ফি", 1200)],
    };
    const { service, copiedRows } = setup([hifz, kitab, target], structures);
    const [hifzGroup, kitabGroup] = await service.previewPromotionBilling(
      M,
      [
        { classId: 10, className: "হিফজ", sessionId: 5, studentCount: 2 },
        { classId: 20, className: "কিতাব", sessionId: 5, studentCount: 1 },
      ],
      new Date("2027-01-15T00:00:00Z"),
    );
    expect(hifzGroup.fees.map((f) => `${f.name}:${f.amount}`)).toEqual(["হিফজ বেতন:800", "ভর্তি ফি:1000"]);
    expect(hifzGroup.fees_copied_from).toBe("2026 হিফজ");
    expect(kitabGroup.fees.map((f) => `${f.name}:${f.amount}`)).toEqual(["কিতাব বেতন:600", "ভর্তি ফি:1200"]);
    expect(kitabGroup.fees_copied_from).toBe("2026 কিতাব");

    const copied = await copiedRows(5);
    const forClass = (classId: number) =>
      copied.filter((r) => r.classId === classId || r.classId == null).map((r) => `${r.name}:${r.amount}`);
    expect(forClass(10)).toEqual(hifzGroup.fees.map((f) => `${f.name}:${f.amount}`));
    expect(forClass(20)).toEqual(kitabGroup.fees.map((f) => `${f.name}:${f.amount}`));
  });

  it("(e2) a general fee kept general is shown with every source used for the group", async () => {
    const hifz = sess(1, "2026 হিফজ", [H], true, "2026-01-01", "2026-12-31");
    const kitab = sess(2, "2026 কিতাব", [K], true, "2026-02-01", "2027-01-31");
    const target = sess(5, "2027", [H, K], false, "2027-02-01", "2028-01-31");
    const { service, copiedRows } = setup([hifz, kitab, target], {
      1: [row(10, H, "হিফজ বেতন", 800, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
      2: [row(20, K, "কিতাব বেতন", 600, "MONTHLY"), row(null, null, "ভর্তি ফি", 1000)],
    });
    const [g] = await service.previewPromotionBilling(M, [{ classId: 10, className: "হিফজ", sessionId: 5, studentCount: 1 }]);
    // class fee from হিফজ, the shared general one from the later-starting কিতাব session
    expect(g.fees_copied_from).toBe("2026 হিফজ, 2026 কিতাব");
    const copied = await copiedRows(5);
    expect(g.fees.map((f) => f.name)).toEqual(copied.filter((r) => r.classId === 10 || r.classId == null).map((r) => r.name));
  });
});
