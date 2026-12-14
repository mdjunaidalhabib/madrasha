import { beforeEach, describe, expect, it, vi } from "vitest";

// ClassPanelService only talks to its injected repository; the transaction
// helper runs the callback against a stub tx (the registration lock is a
// raw query on it).
const tx = { $executeRaw: vi.fn(async () => 0) };
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/database/transaction", () => ({
  withTransaction: (fn: (t: unknown) => unknown) => fn(tx),
}));
vi.mock("../../fee/exam-fee.service", () => ({ examFeeService: { syncAllExams: vi.fn() } }));
vi.mock("../../ResultPanel/result-panel.service", () => ({ resultPanelService: {} }));

import { ClassPanelService } from "../class-panel.service";
import type { ClassPanelRepository } from "../class-panel.repository";

type Extra = { id: number; start: number; end: number; last?: number | null };
type Row = {
  classId: number;
  name: string;
  start: number | null;
  end: number | null;
  divisionId?: number;
  last?: number | null;
  extras?: Extra[];
  /** Inactive/trashed link: only in findAllRegistrationRanges. */
  inactive?: boolean;
};

function build(rows: Row[], reserved: number[] = [], planSize: number | null = 50) {
  const extrasOf = (r: Row) =>
    [...(r.extras ?? [])]
      .sort((a, b) => a.start - b.start || a.id - b.id)
      .map((x) => ({ id: x.id, regNoStart: x.start, regNoEnd: x.end, regNoLastIssued: x.last ?? null }));
  const repository = {
    findActiveDivisions: vi.fn(async () => [{ division: { id: 1, nameBn: "কিতাব", name: null }, nameBn: null }]),
    findActiveClassRegistrationBlocks: vi.fn(async () =>
      rows
        .filter((r) => !r.inactive)
        .map((r) => ({
          id: r.classId * 10,
          classId: r.classId,
          sortOrder: r.classId,
          regNoStart: r.start,
          regNoEnd: r.end,
          regNoLastIssued: r.last ?? null,
          nameBn: r.name,
          class: { nameBn: r.name, name: null, divisionId: r.divisionId ?? 1 },
          regExtraBlocks: extrasOf(r),
        })),
    ),
    findAllRegistrationRanges: vi.fn(async () =>
      rows.map((r) => ({
        classId: r.classId,
        regNoStart: r.start,
        regNoEnd: r.end,
        nameBn: r.name,
        class: { nameBn: r.name, name: null },
        regExtraBlocks: extrasOf(r).map(({ id, regNoStart, regNoEnd }) => ({ id, regNoStart, regNoEnd })),
      })),
    ),
    getReservedRegistrationNumbers: vi.fn(async () => reserved),
    getPlanBlockSizeResolver: vi.fn(async () => () => planSize),
    updateClassRegistrationBlock: vi.fn(async () => ({ count: 1 })),
    createRegistrationExtraBlock: vi.fn(async (_m: number, _c: number, start: number, end: number) => ({
      id: 77,
      regNoStart: start,
      regNoEnd: end,
    })),
    findRegistrationExtraBlock: vi.fn(async (_m: number, id: number) => {
      for (const r of rows) {
        const x = (r.extras ?? []).find((e) => e.id === id);
        if (x) {
          return {
            id: x.id,
            regNoStart: x.start,
            regNoEnd: x.end,
            madrasaClass: { classId: r.classId, nameBn: r.name, class: { nameBn: r.name, name: null } },
          };
        }
      }
      return null;
    }),
    deleteRegistrationExtraBlock: vi.fn(async () => ({ count: 1 })),
  };
  const service = new ClassPanelService(repository as unknown as ClassPanelRepository, {} as never);
  const saved = () =>
    repository.updateClassRegistrationBlock.mock.calls.map((c: unknown[]) => [c[1], c[2], c[3]]);
  return { service, repository, saved };
}

const A = { classId: 1, name: "মিযান", start: 1, end: 50 };
const B = { classId: 2, name: "নাহবেমীর", start: 51, end: 100 };
const C = { classId: 3, name: "হেদায়াতুন্নাহু", start: 101, end: 150 };

describe("bulk registration-block save", () => {
  beforeEach(() => tx.$executeRaw.mockClear());

  it("saves a cascaded layout in one transaction under the registration lock", async () => {
    const { service, repository, saved } = build([A, B, C], [3, 40]);
    const res = await service.updateRegistrationBlocks(5, {
      blocks: [
        { class_id: 1, reg_no_start: 1, reg_no_end: 80 },
        { class_id: 2, reg_no_start: "81", reg_no_end: "130" },
        { class_id: 3, reg_no_start: 131, reg_no_end: 180 },
      ],
    });
    expect(res.updated).toBe(3);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(saved()).toEqual([
      [1, 1, 80],
      [2, 81, 130],
      [3, 131, 180],
    ]);
    expect(repository.updateClassRegistrationBlock.mock.calls[0][4]).toBe(tx);
  });

  it("refuses a block that no longer contains numbers already issued from it", async () => {
    const { service, saved } = build([A, B, C], [55, 60]);
    await expect(
      service.updateRegistrationBlocks(5, {
        blocks: [
          { class_id: 1, reg_no_start: 1, reg_no_end: 56 },
          { class_id: 2, reg_no_start: 57, reg_no_end: 100 },
        ],
      }),
    ).rejects.toThrow("“নাহবেমীর” শ্রেণির ব্লক থেকে ইতিমধ্যে ৫৫–৬০ নম্বর দেওয়া হয়েছে");
    expect(saved()).toEqual([]);
  });

  it("refuses clearing a block that has issued numbers", async () => {
    const { service } = build([A, B], [10]);
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: null, reg_no_end: "" }] }),
    ).rejects.toThrow("১০–১০");
  });

  it("checks overlap against unchanged blocks of classes not in the payload", async () => {
    const { service, saved } = build([A, B, C]);
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: 1, reg_no_end: 60 }] }),
    ).rejects.toThrow("“নাহবেমীর” শ্রেণির ব্লক (৫১–১০০) “মিযান” শ্রেণির ব্লকের (১–৬০) সাথে মিলে যাচ্ছে");
    expect(saved()).toEqual([]);
  });

  it("allows growing a block when the following ones move in the same request", async () => {
    const { service, saved } = build([A, B, C]);
    await service.updateRegistrationBlocks(5, {
      blocks: [
        { class_id: 1, reg_no_start: 1, reg_no_end: 60 },
        { class_id: 2, reg_no_start: 61, reg_no_end: 110 },
        { class_id: 3, reg_no_start: 111, reg_no_end: 160 },
      ],
    });
    expect(saved()).toHaveLength(3);
  });

  it("validates the payload shape", async () => {
    const { service } = build([A, B]);
    await expect(service.updateRegistrationBlocks(5, { blocks: [] })).rejects.toThrow();
    await expect(
      service.updateRegistrationBlocks(5, {
        blocks: [
          { class_id: 1, reg_no_start: 1, reg_no_end: 10 },
          { class_id: 1, reg_no_start: 11, reg_no_end: 20 },
        ],
      }),
    ).rejects.toThrow("একাধিকবার");
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: 1, reg_no_end: null }] }),
    ).rejects.toThrow("“মিযান” শ্রেণি: শুরু ও শেষ");
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: 20, reg_no_end: 10 }] }),
    ).rejects.toThrow("(২০)");
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: 0, reg_no_end: 10 }] }),
    ).rejects.toThrow();
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 1, reg_no_start: 1.5, reg_no_end: 10 }] }),
    ).rejects.toThrow();
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 99, reg_no_start: 1, reg_no_end: 10 }] }),
    ).rejects.toThrow("পাওয়া যায়নি");
    await expect(service.updateRegistrationBlocks(undefined, { blocks: [] })).rejects.toThrow();
  });

  it("single-class PUT uses the same used-number guard", async () => {
    const { service, saved } = build([A, B], [30]);
    await expect(
      service.updateRegistrationBlock(5, 1, { reg_no_start: 31, reg_no_end: 50 }),
    ).rejects.toThrow("৩০–৩০");
    await service.updateRegistrationBlock(5, 1, { reg_no_start: 30, reg_no_end: 50 });
    expect(saved()).toEqual([[1, 30, 50]]);
  });

  it("lists plan block size per division and used range per class", async () => {
    const { service } = build([A, B, { classId: 3, name: "x", start: null, end: null }], [4, 9, 60], 50);
    const [division] = await service.listRegistrationBlocks(5);
    expect(division.plan_block_size).toBe(50);
    expect(division.classes.map((c) => [c.class_id, c.used_count, c.min_used_no, c.max_used_no])).toEqual([
      [1, 2, 4, 9],
      [2, 1, 60, 60],
      [3, 0, null, null],
    ]);
  });
});

describe("অতিরিক্ত ব্লক (extra registration blocks)", () => {
  beforeEach(() => tx.$executeRaw.mockClear());

  it("GET lists extras, the real next number and one suggested start", async () => {
    const full = { ...A, last: 50, extras: [{ id: 5, start: 901, end: 920, last: 901 }, { id: 4, start: 951, end: 960 }] };
    const reserved = [...Array.from({ length: 50 }, (_, i) => i + 1), 901, 902, 960];
    const { service } = build([full, B, { classId: 9, name: "পুরনো", start: 2001, end: 2050, inactive: true }], reserved);
    const [division] = await service.listRegistrationBlocks(5);
    const a = division.classes.find((c) => c.class_id === 1)!;
    expect(a.used_count).toBe(50);
    expect(a.max_used_no).toBe(50);
    expect(a.extra_blocks).toEqual([
      { id: 5, reg_no_start: 901, reg_no_end: 920, used_count: 2, next_reg_no: 903 },
      { id: 4, reg_no_start: 951, reg_no_end: 960, used_count: 1, next_reg_no: 951 },
    ]);
    expect(a.next_reg_no).toBe(903);
    const b = division.classes.find((c) => c.class_id === 2)!;
    expect(b.extra_blocks).toEqual([]);
    expect(b.next_reg_no).toBe(51);
    // max of main ends (incl. inactive 2050), extra ends (960), reserved (960).
    expect(division.classes.every((c) => c.suggested_extra_start === 2051)).toBe(true);
  });

  it("GET next_reg_no is null when main and every extra are full", async () => {
    const full = { ...A, start: 1, end: 2, extras: [{ id: 5, start: 901, end: 901 }] };
    const { service } = build([full], [1, 2, 901]);
    const [division] = await service.listRegistrationBlocks(5);
    expect(division.classes[0].next_reg_no).toBeNull();
    expect(division.classes[0].extra_blocks[0].next_reg_no).toBeNull();
  });

  it("POST with size places the block after every block and issued number", async () => {
    const { service, repository } = build([A, { ...B, extras: [{ id: 3, start: 501, end: 510 }] }], [7, 700]);
    const res = await service.addRegistrationExtraBlock(5, 1, { size: 20 });
    expect(repository.createRegistrationExtraBlock).toHaveBeenCalledWith(5, 10, 701, 720, tx);
    expect(res.block).toMatchObject({ id: 77, reg_no_start: 701, reg_no_end: 720, class_id: 1 });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("POST with an explicit range", async () => {
    const { service, repository } = build([A, B]);
    await service.addRegistrationExtraBlock(5, 1, { reg_no_start: "901", reg_no_end: "920" });
    expect(repository.createRegistrationExtraBlock).toHaveBeenCalledWith(5, 10, 901, 920, tx);
  });

  it("POST validates the payload", async () => {
    const { service, repository } = build([A, B, { classId: 3, name: "খালি", start: null, end: null }]);
    await expect(service.addRegistrationExtraBlock(5, 1, {})).rejects.toThrow("ব্লকের আকার অথবা");
    await expect(service.addRegistrationExtraBlock(5, 1, { size: 0 })).rejects.toThrow("ব্লকের আকার");
    await expect(service.addRegistrationExtraBlock(5, 1, { size: 2.5 })).rejects.toThrow();
    await expect(service.addRegistrationExtraBlock(5, 1, { reg_no_start: 900 })).rejects.toThrow("দুটো নম্বরই");
    await expect(service.addRegistrationExtraBlock(5, 1, { reg_no_start: 920, reg_no_end: 901 })).rejects.toThrow("(৯২০)");
    await expect(service.addRegistrationExtraBlock(5, 1, { reg_no_start: 0, reg_no_end: 5 })).rejects.toThrow("১ থেকে");
    await expect(service.addRegistrationExtraBlock(5, 1, { reg_no_start: 1, reg_no_end: 1_000_000_000 })).rejects.toThrow();
    await expect(service.addRegistrationExtraBlock(5, 99, { size: 5 })).rejects.toThrow("পাওয়া যায়নি");
    await expect(service.addRegistrationExtraBlock(5, 3, { size: 5 })).rejects.toThrow("মূল রেজি. নম্বরের ব্লক নেই");
    await expect(service.addRegistrationExtraBlock(undefined, 1, { size: 5 })).rejects.toThrow();
    expect(repository.createRegistrationExtraBlock).not.toHaveBeenCalled();
  });

  it("POST refuses overlap with any main or extra block, naming the class", async () => {
    const { service, repository } = build([A, { ...B, extras: [{ id: 3, start: 901, end: 920 }] }]);
    await expect(
      service.addRegistrationExtraBlock(5, 1, { reg_no_start: 90, reg_no_end: 95 }),
    ).rejects.toThrow("“নাহবেমীর” শ্রেণির ব্লকের (৫১–১০০) সাথে মিলে যাচ্ছে");
    await expect(
      service.addRegistrationExtraBlock(5, 1, { reg_no_start: 915, reg_no_end: 930 }),
    ).rejects.toThrow("“নাহবেমীর” শ্রেণির অতিরিক্ত ব্লকের (৯০১–৯২০)");
    expect(repository.createRegistrationExtraBlock).not.toHaveBeenCalled();
  });

  it("POST refuses a range that holds an issued number", async () => {
    const { service, repository } = build([A, B], [905]);
    await expect(
      service.addRegistrationExtraBlock(5, 1, { reg_no_start: 901, reg_no_end: 920 }),
    ).rejects.toThrow("আগেই দেওয়া হয়েছে");
    expect(repository.createRegistrationExtraBlock).not.toHaveBeenCalled();
  });

  it("DELETE removes an unused extra and refuses a used or foreign one", async () => {
    const row = { ...A, extras: [{ id: 3, start: 901, end: 920 }, { id: 4, start: 950, end: 960 }] };
    const { service, repository } = build([row], [955]);
    const res = await service.deleteRegistrationExtraBlock(5, 3);
    expect(repository.deleteRegistrationExtraBlock).toHaveBeenCalledWith(5, 3, tx);
    expect(res.deleted_block).toMatchObject({ id: 3, reg_no_start: 901, reg_no_end: 920, class_id: 1, class_name_bn: "মিযান" });
    await expect(service.deleteRegistrationExtraBlock(5, 4)).rejects.toThrow("এই ব্লক থেকে নম্বর দেওয়া হয়েছে, মুছা যাবে না");
    await expect(service.deleteRegistrationExtraBlock(5, 999)).rejects.toThrow("পাওয়া যায়নি");
    expect(repository.deleteRegistrationExtraBlock).toHaveBeenCalledTimes(1);
  });

  it("bulk/single PUT treats every extra block as a fixed obstacle", async () => {
    const { service, saved } = build([A, B, { ...C, extras: [{ id: 3, start: 151, end: 170 }] }]);
    await expect(
      service.updateRegistrationBlocks(5, { blocks: [{ class_id: 2, reg_no_start: 51, reg_no_end: 160 }] }),
    ).rejects.toThrow("“হেদায়াতুন্নাহু” শ্রেণির ব্লক (১০১–১৫০) “নাহবেমীর” শ্রেণির ব্লকের (৫১–১৬০)");
    await expect(
      service.updateRegistrationBlock(5, 3, { reg_no_start: 101, reg_no_end: 155 }),
    ).rejects.toThrow("“হেদায়াতুন্নাহু” শ্রেণির অতিরিক্ত ব্লক (১৫১–১৭০) “হেদায়াতুন্নাহু” শ্রেণির ব্লকের (১০১–১৫৫)");
    expect(saved()).toEqual([]);
    await service.updateRegistrationBlock(5, 3, { reg_no_start: 101, reg_no_end: 150 });
    expect(saved()).toEqual([[3, 101, 150]]);
  });

  it("refuses clearing a main block that still has extras", async () => {
    const { service, saved } = build([A, { ...B, extras: [{ id: 3, start: 901, end: 920 }] }]);
    await expect(
      service.updateRegistrationBlock(5, 2, { reg_no_start: null, reg_no_end: null }),
    ).rejects.toThrow("আগে অতিরিক্ত ব্লক মুছুন");
    expect(saved()).toEqual([]);
  });
});
