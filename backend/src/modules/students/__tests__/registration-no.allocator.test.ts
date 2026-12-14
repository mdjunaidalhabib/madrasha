import { describe, expect, it, vi } from "vitest";
import {
  allocateStudentRegistrationNoOnTx,
  createRegistrationNoBatchOnTx,
  RegistrationBlockFullError,
} from "../registration-no.allocator";

type Block = {
  id: number;
  regNoStart: number | null;
  regNoEnd: number | null;
  regNoLastIssued: number | null;
  regExtraBlocks?: Array<{ id: number; regNoStart: number; regNoEnd: number; regNoLastIssued: number | null }>;
};

/** Minimal fake of the Prisma tx calls the allocator makes. */
const makeTx = (opts: {
  block: Block | null;
  regNos: number[];
  maxBlockEnd?: number | null;
  maxExtraEnd?: number | null;
}) => {
  const update = vi.fn(async () => ({}));
  const extraUpdate = vi.fn(async () => ({}));
  const tx = {
    $queryRaw: vi.fn(async () => opts.regNos.map((number) => ({ number }))),
    madrasaClass: {
      findFirst: vi.fn(async () => opts.block),
      update,
      aggregate: vi.fn(async () => ({ _max: { regNoEnd: opts.maxBlockEnd ?? null } })),
    },
    madrasaClassRegExtraBlock: {
      update: extraUpdate,
      aggregate: vi.fn(async () => ({ _max: { regNoEnd: opts.maxExtraEnd ?? null } })),
    },
    student: {
      findMany: vi.fn(async () => opts.regNos.map((registrationNo) => ({ registrationNo }))),
    },
  };
  return { tx: tx as any, update, extraUpdate };
};

describe("allocateStudentRegistrationNoOnTx", () => {
  it("starts an empty block at its first number", async () => {
    const { tx, update } = makeTx({
      block: { id: 7, regNoStart: 51, regNoEnd: 100, regNoLastIssued: null },
      regNos: [1, 2, 3, 120],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(51);
    expect(update).toHaveBeenCalledWith({ where: { id: 7 }, data: { regNoLastIssued: 51 } });
  });

  it("continues after the class high-water mark", async () => {
    const { tx } = makeTx({
      block: { id: 7, regNoStart: 1, regNoEnd: 50, regNoLastIssued: 10 },
      regNos: [3, 12, 51, 70],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(11);
  });

  it("never reuses numbers below the old high-water mark", async () => {
    // 20 was issued, its holder was promoted out of the block.
    const { tx } = makeTx({
      block: { id: 7, regNoStart: 1, regNoEnd: 50, regNoLastIssued: 20 },
      regNos: [1, 2, 19],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(21);
  });

  it("ignores a last-issued value outside a since-changed block", async () => {
    const { tx } = makeTx({
      block: { id: 7, regNoStart: 101, regNoEnd: 150, regNoLastIssued: 30 },
      regNos: [30],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(101);
  });

  it("refuses once the block is used up", async () => {
    const { tx, update } = makeTx({
      block: { id: 7, regNoStart: 1, regNoEnd: 3, regNoLastIssued: 3 },
      regNos: [1, 2, 3],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).rejects.toBeInstanceOf(
      RegistrationBlockFullError,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("without a block, continues beyond blocks and issued history", async () => {
    const { tx } = makeTx({ block: null, regNos: [5, 40], maxBlockEnd: 100 });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(101);

    const noBlocks = makeTx({ block: null, regNos: [5, 40] });
    await expect(allocateStudentRegistrationNoOnTx(noBlocks.tx, 1, 5)).resolves.toBe(41);
  });
});

describe("createRegistrationNoBatchOnTx", () => {
  it("refuses to reuse holes in an exhausted block", async () => {
    const { tx } = makeTx({
      block: { id: 9, regNoStart: 1, regNoEnd: 5, regNoLastIssued: 5 },
      regNos: [1, 3, 5],
    });
    const batch = createRegistrationNoBatchOnTx(tx, 1);
    await expect(batch.next(5)).rejects.toBeInstanceOf(RegistrationBlockFullError);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });
  it("counts up in memory and writes the block once on flush", async () => {
    const { tx, update } = makeTx({
      block: { id: 9, regNoStart: 51, regNoEnd: 53, regNoLastIssued: null },
      regNos: [51],
    });
    const batch = createRegistrationNoBatchOnTx(tx, 1);
    await expect(batch.next(5)).resolves.toBe(52);
    await expect(batch.next(5)).resolves.toBe(53);
    await expect(batch.next(5)).rejects.toBeInstanceOf(RegistrationBlockFullError);
    expect(tx.madrasaClass.findFirst).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    await batch.flush();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ where: { id: 9 }, data: { regNoLastIssued: 53 } });
  });

  it("no-block class continues above every block", async () => {
    const { tx, update } = makeTx({ block: null, regNos: [7], maxBlockEnd: 100 });
    const batch = createRegistrationNoBatchOnTx(tx, 1);
    await expect(batch.next(5)).resolves.toBe(101);
    await expect(batch.next(5)).resolves.toBe(102);
    await batch.flush();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("অতিরিক্ত ব্লক spill-over", () => {
  it("drains the main block first, then extras in start order, each after its own high-water mark", async () => {
    const { tx, update, extraUpdate } = makeTx({
      block: {
        id: 9,
        regNoStart: 1,
        regNoEnd: 3,
        regNoLastIssued: 1,
        // Already ordered by regNoStart asc, id asc (the query's orderBy).
        regExtraBlocks: [
          { id: 21, regNoStart: 901, regNoEnd: 904, regNoLastIssued: 902 },
          { id: 20, regNoStart: 950, regNoEnd: 951, regNoLastIssued: null },
        ],
      },
      regNos: [1, 3, 901, 904],
    });
    const batch = createRegistrationNoBatchOnTx(tx, 1);
    await expect(batch.next(5)).resolves.toBe(2);
    // 903 (after lastIssued 902), 904 taken -> then the next extra.
    await expect(batch.next(5)).resolves.toBe(903);
    await expect(batch.next(5)).resolves.toBe(950);
    await expect(batch.next(5)).resolves.toBe(951);
    await expect(batch.next(5)).rejects.toThrow("অতিরিক্ত ব্লক");
    await batch.flush();
    expect(update).toHaveBeenCalledWith({ where: { id: 9 }, data: { regNoLastIssued: 2 } });
    expect(extraUpdate).toHaveBeenCalledTimes(2);
    expect(extraUpdate).toHaveBeenCalledWith({ where: { id: 21 }, data: { regNoLastIssued: 903 } });
    expect(extraUpdate).toHaveBeenCalledWith({ where: { id: 20 }, data: { regNoLastIssued: 951 } });
    expect(tx.madrasaClass.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          regExtraBlocks: expect.objectContaining({ orderBy: [{ regNoStart: "asc" }, { id: "asc" }] }),
        }),
      }),
    );
  });

  it("goes straight to an extra when the main block is already full", async () => {
    const { tx, update, extraUpdate } = makeTx({
      block: {
        id: 9,
        regNoStart: 1,
        regNoEnd: 2,
        regNoLastIssued: 2,
        regExtraBlocks: [{ id: 21, regNoStart: 901, regNoEnd: 920, regNoLastIssued: null }],
      },
      regNos: [1, 2],
    });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(901);
    expect(update).not.toHaveBeenCalled();
    expect(extraUpdate).toHaveBeenCalledWith({ where: { id: 21 }, data: { regNoLastIssued: 901 } });
  });

  it("full error mentions adding an extra block", async () => {
    const { tx } = makeTx({
      block: { id: 9, regNoStart: 1, regNoEnd: 1, regNoLastIssued: 1, regExtraBlocks: [] },
      regNos: [1],
    });
    const error = await allocateStudentRegistrationNoOnTx(tx, 1, 5).catch((e) => e);
    expect(error).toBeInstanceOf(RegistrationBlockFullError);
    expect(error.message).toContain("অতিরিক্ত ব্লক যোগ করে");
  });

  it("no-block fallback continues above the highest extra block", async () => {
    const { tx } = makeTx({ block: null, regNos: [7], maxBlockEnd: 100, maxExtraEnd: 920 });
    await expect(allocateStudentRegistrationNoOnTx(tx, 1, 5)).resolves.toBe(921);
  });
});
