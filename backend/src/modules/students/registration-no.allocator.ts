import { TransactionClient } from "../../shared/database/transaction";
import { BadRequestError } from "../../shared/errors";
import { createAvailableNumberPool } from "../../shared/utils/available-number.util";
import { getReservedPersonnelNumbers } from "../../shared/utils/personnel-number.util";

/** All allocators share this tenant lock, including promotion and class changes. */
export const lockStudentRegistrationScopeOnTx = (tx: TransactionClient, madrasaId: number) => {
  const key = "student-registration:" + madrasaId;
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
};

export class RegistrationBlockFullError extends BadRequestError {
  /** `extraCount` = how many অতিরিক্ত ব্লক the class already drained too. */
  constructor(start: number, end: number, extraCount = 0) {
    super(
      `এই শ্রেণির রেজিস্ট্রেশন নম্বরের ব্লক (${start}–${end})` +
        (extraCount > 0 ? ` ও এর ${extraCount} টি অতিরিক্ত ব্লক` : "") +
        " পূর্ণ হয়ে গেছে। " +
        "তালিমাত সেটিংস → রেজি. নম্বর থেকে ব্লকটি বাড়ান অথবা একটি অতিরিক্ত ব্লক যোগ করে আবার চেষ্টা করুন।",
    );
  }
}

/** Where a range's next number search starts: after its high-water mark. */
export const registrationRangeFrom = (start: number, lastIssued: number | null | undefined) =>
  Math.max(start, (lastIssued ?? start - 1) + 1);

/** Highest number any block (main or অতিরিক্ত) of the madrasa reaches. */
export async function maxRegistrationBlockEndOnTx(tx: TransactionClient, madrasaId: number): Promise<number> {
  const [main, extra] = await Promise.all([
    tx.madrasaClass.aggregate({ where: { madrasaId }, _max: { regNoEnd: true } }),
    tx.madrasaClassRegExtraBlock.aggregate({ where: { madrasaId }, _max: { regNoEnd: true } }),
  ]);
  return Math.max(main._max.regNoEnd ?? 0, extra._max.regNoEnd ?? 0);
}

/** Caller holds lockStudentRegistrationScopeOnTx. Trash retains its numbers. */
export async function allocateStudentRegistrationNoOnTx(
  tx: TransactionClient,
  madrasaId: number,
  classId: number,
): Promise<number> {
  const batch = createRegistrationNoBatchOnTx(tx, madrasaId);
  const next = await batch.next(classId);
  await batch.flush();
  return next;
}

/** One numeric roster read per batch; all class pools share the same occupied
 * set. A class drains its main block first, then each অতিরিক্ত ব্লক in
 * regNoStart order, every range continuing after its own high-water mark. */
export function createRegistrationNoBatchOnTx(tx: TransactionClient, madrasaId: number) {
  type Range = {
    kind: "main" | "extra";
    id: number;
    start: number;
    end: number;
    last: number;
    pool: ReturnType<typeof createAvailableNumberPool>;
  };
  type ClassBlocks = { main: Range; extras: Range[] };
  const blocks = new Map<number, ClassBlocks | null>();
  const dirty = new Set<Range>();
  let used: Set<number> | null = null;
  let fallback: ReturnType<typeof createAvailableNumberPool> | null = null;

  async function occupied() {
    if (used == null) {
      used = new Set(await getReservedPersonnelNumbers(tx, madrasaId, "student-registration"));
    }
    return used;
  }

  async function makeRange(
    kind: Range["kind"],
    row: { id: number; regNoStart: number; regNoEnd: number; regNoLastIssued: number | null },
  ): Promise<Range> {
    const start = row.regNoStart,
      end = row.regNoEnd;
    return {
      kind,
      id: row.id,
      start,
      end,
      last:
        row.regNoLastIssued != null && row.regNoLastIssued >= start && row.regNoLastIssued <= end
          ? row.regNoLastIssued
          : start - 1,
      pool: createAvailableNumberPool(await occupied(), registrationRangeFrom(start, row.regNoLastIssued), end),
    };
  }

  async function loadBlock(classId: number) {
    if (blocks.has(classId)) return blocks.get(classId)!;
    const block = await tx.madrasaClass.findFirst({
      where: { madrasaId, classId },
      select: {
        id: true,
        regNoStart: true,
        regNoEnd: true,
        regNoLastIssued: true,
        regExtraBlocks: {
          select: { id: true, regNoStart: true, regNoEnd: true, regNoLastIssued: true },
          orderBy: [{ regNoStart: "asc" }, { id: "asc" }],
        },
      },
    });
    let state: ClassBlocks | null = null;
    if (block?.regNoStart != null && block.regNoEnd != null) {
      const main = await makeRange("main", {
        id: block.id,
        regNoStart: block.regNoStart,
        regNoEnd: block.regNoEnd,
        regNoLastIssued: block.regNoLastIssued,
      });
      const extras: Range[] = [];
      for (const extra of block.regExtraBlocks ?? []) extras.push(await makeRange("extra", extra));
      state = { main, extras };
    }
    blocks.set(classId, state);
    return state;
  }

  return {
    async next(classId: number): Promise<number> {
      const block = await loadBlock(classId);
      if (block) {
        for (const range of [block.main, ...block.extras]) {
          const next = range.pool.next();
          if (next == null) continue;
          range.last = Math.max(range.last, next);
          dirty.add(range);
          return next;
        }
        throw new RegistrationBlockFullError(block.main.start, block.main.end, block.extras.length);
      }
      if (!fallback) {
        const maxEnd = await maxRegistrationBlockEndOnTx(tx, madrasaId);
        const numbers = await occupied();
        const highest = [...numbers].reduce((max, n) => Math.max(max, n), 0);
        fallback = createAvailableNumberPool(numbers, Math.max(maxEnd, highest) + 1, 2147483647);
      }
      const next = fallback.next();
      if (next == null) throw new BadRequestError("No available registration number");
      return next;
    },
    async flush() {
      for (const range of dirty) {
        if (range.kind === "main") {
          await tx.madrasaClass.update({ where: { id: range.id }, data: { regNoLastIssued: range.last } });
        } else {
          await tx.madrasaClassRegExtraBlock.update({
            where: { id: range.id },
            data: { regNoLastIssued: range.last },
          });
        }
      }
      dirty.clear();
    },
  };
}
