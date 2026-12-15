import { prisma } from "../database/prisma";
import type { TransactionClient } from "../database/transaction";
import { ApiError } from "../errors/ApiError";
import { HttpStatus } from "../constants/http-status";
import { t } from "../i18n";

/**
 * Student limit (Madrasa.studentLimit) enforcement.
 *
 * Counted students = enrolled ones: isActive = 1, admissionStatus = APPROVED,
 * not in Trash (same rule as plan usage / pricing - settings.repository
 * countActiveStudents). A PENDING application never counts.
 *
 * Levels: OK -> WARN_10 (10% or fewer seats left) -> WARN_5 (5% or fewer)
 * -> FULL (no seat left) -> OVER (already past the limit, e.g. the limit was
 * lowered or students were added before enforcement existed).
 * At FULL/OVER every action that adds a counted student is refused:
 * approving an admission, re-activating an inactive/expelled student,
 * restoring one from Trash and admin-side admission entry. Existing data and
 * everything else keep working. Website applications still arrive as PENDING.
 *
 * Not enforced when: no limit is set (null or <= 0), or the super admin
 * granted an exemption that has not expired (studentLimitExemptUntil).
 */

export type StudentLimitLevel = "OK" | "WARN_10" | "WARN_5" | "FULL" | "OVER";

export interface StudentCapacity {
  limit: number | null;
  used: number;
  remaining: number | null;
  percent: number | null;
  level: StudentLimitLevel;
  /** false while no limit is set or an exemption is running. */
  enforced: boolean;
  exemptUntil: Date | null;
}

export const STUDENT_LIMIT_REACHED = "STUDENT_LIMIT_REACHED";

export function studentCapacityState(input: {
  limit: number | null | undefined;
  used: number;
  exemptUntil?: Date | null;
  now?: Date;
}): StudentCapacity {
  const now = input.now ?? new Date();
  const limit = input.limit != null && input.limit > 0 ? input.limit : null;
  const exemptUntil = input.exemptUntil && input.exemptUntil > now ? input.exemptUntil : null;
  if (limit === null) {
    return { limit: null, used: input.used, remaining: null, percent: null, level: "OK", enforced: false, exemptUntil };
  }
  const remaining = limit - input.used;
  // Seat thresholds, at least one seat each so a small limit still warns.
  const warn10 = Math.max(1, Math.ceil(limit * 0.1));
  const warn5 = Math.max(1, Math.ceil(limit * 0.05));
  const level: StudentLimitLevel =
    remaining < 0 ? "OVER" : remaining === 0 ? "FULL" : remaining <= warn5 ? "WARN_5" : remaining <= warn10 ? "WARN_10" : "OK";
  return {
    limit,
    used: input.used,
    remaining: Math.max(0, remaining),
    percent: Math.round((input.used / limit) * 100),
    level,
    enforced: exemptUntil === null,
    exemptUntil,
  };
}

function countCounted(db: TransactionClient | typeof prisma, madrasaId: number) {
  return db.student.count({
    where: { madrasaId, isActive: 1, admissionStatus: "APPROVED", deletedAt: null },
  });
}

export async function getStudentCapacity(madrasaId: number, tx?: TransactionClient): Promise<StudentCapacity> {
  const db = tx ?? prisma;
  const [madrasa, used] = await Promise.all([
    db.madrasa.findUnique({ where: { id: madrasaId }, select: { studentLimit: true, studentLimitExemptUntil: true } }),
    countCounted(db, madrasaId),
  ]);
  return studentCapacityState({ limit: madrasa?.studentLimit, used, exemptUntil: madrasa?.studentLimitExemptUntil });
}

export class StudentLimitReachedError extends ApiError {
  constructor(capacity: StudentCapacity, adding: number) {
    const limit = capacity.limit ?? 0;
    const left = capacity.remaining ?? 0;
    super(
      left > 0
        ? t({
            bn: `শিক্ষার্থী সীমা ${limit} জন, খালি আছে মাত্র ${left}টি আসন — ${adding} জন যোগ করা যাবে না। প্ল্যান আপগ্রেড করুন অথবা বাড়তি শিক্ষার্থীর জন্য যোগাযোগ করুন।`,
            en: `Student limit is ${limit}; only ${left} seat(s) left, so ${adding} cannot be added. Upgrade your plan or contact us for extra students.`,
          })
        : t({
            bn: `শিক্ষার্থী সীমা (${limit} জন) পূর্ণ হয়েছে। নতুন শিক্ষার্থী যোগ করতে প্ল্যান আপগ্রেড করুন অথবা বাড়তি শিক্ষার্থীর জন্য যোগাযোগ করুন।`,
            en: `Student limit (${limit}) reached. Upgrade your plan or contact us to add more students.`,
          }),
      HttpStatus.FORBIDDEN,
      { code: STUDENT_LIMIT_REACHED, limit, used: capacity.used, remaining: left, adding },
    );
  }
}

/** Refuses (throws StudentLimitReachedError) if `adding` more counted
 * students would pass the limit. With `tx`, serialises concurrent seat-taking
 * per institution via a transaction-scoped advisory lock - always take it
 * AFTER any student/roll/registration locks of the same transaction. */
export async function assertStudentCapacity(madrasaId: number, adding = 1, tx?: TransactionClient): Promise<void> {
  if (adding <= 0) return;
  if (tx) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`student-capacity:${madrasaId}`}, 0))`;
  const capacity = await getStudentCapacity(madrasaId, tx);
  if (!capacity.enforced || capacity.limit === null) return;
  if (capacity.used + adding > capacity.limit) throw new StudentLimitReachedError(capacity, adding);
}
