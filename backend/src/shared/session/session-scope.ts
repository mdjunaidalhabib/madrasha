import { Prisma } from "@prisma/client";

/**
 * Session ↔ বিভাগ scope (see Session / SessionDivision in session.prisma).
 *
 * A session covers the বিভাগ listed in its SessionDivision rows; a session
 * with none is "সকল বিভাগ" (shared) and is the fallback for any বিভাগ that
 * has no session of its own. Every "which session is current for this
 * বিভাগ / class / student" lookup goes through these helpers so the rule
 * lives in one place.
 */

type SessionDelegate = Pick<Prisma.TransactionClient, "session">;

/** Sessions that are the shared "সকল বিভাগ" session. */
export const sharedSessionWhere: Prisma.SessionWhereInput = { divisions: { none: {} } };

/** Sessions that explicitly cover this বিভাগ (shared ones excluded). */
export const sessionOfDivisionWhere = (divisionId: number): Prisma.SessionWhereInput => ({
  divisions: { some: { divisionId } },
});

/** Sessions in the same bucket as a session covering `divisionIds`: any
 *  session sharing one of those বিভাগ, or - for a shared session (empty
 *  list) - the other shared sessions. */
export const sameBucketWhere = (divisionIds: number[]): Prisma.SessionWhereInput =>
  divisionIds.length ? { divisions: { some: { divisionId: { in: divisionIds } } } } : sharedSessionWhere;

/** Sessions usable for a বিভাগ: its own ones plus the shared ones. */
export const sessionUsableForDivisionWhere = (divisionId: number | null | undefined): Prisma.SessionWhereInput =>
  divisionId == null ? sharedSessionWhere : { OR: [sessionOfDivisionWhere(divisionId), sharedSessionWhere] };

/** Prisma include/select fragment returning just the covered বিভাগ ids. */
export const sessionDivisionIdsSelect = { divisions: { select: { divisionId: true } } } as const;

export const divisionIdsOf = (row: { divisions?: Array<{ divisionId: number }> | null }): number[] =>
  (row.divisions ?? []).map((d) => d.divisionId).sort((a, b) => a - b);

/** Picks among several candidate sessions the one that belongs to the
 *  বিভাগ itself before the shared one (same order as everywhere else). */
const preferOwn = <T extends { divisions: Array<{ divisionId: number }> }>(rows: T[], divisionId: number | null | undefined) =>
  (divisionId != null ? rows.find((r) => r.divisions.some((d) => d.divisionId === divisionId)) : undefined) ??
  rows.find((r) => r.divisions.length === 0) ??
  null;

/** The current session of a বিভাগ: its own, else the shared one. With no
 *  বিভাগ only the shared current session is returned. */
export async function findCurrentSessionForDivision(
  client: SessionDelegate,
  madrasaId: number,
  divisionId: number | null | undefined,
) {
  const rows = await client.session.findMany({
    where: { madrasaId, isActive: true, ...sessionUsableForDivisionWhere(divisionId) },
    include: sessionDivisionIdsSelect,
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  });
  return preferOwn(rows, divisionId);
}

/** A session by name for a বিভাগ: its own one of that name, else a shared
 *  one of that name. divisionId undefined = any session of that name. */
export async function findSessionByNameForDivision(
  client: SessionDelegate,
  madrasaId: number,
  name: string,
  divisionId?: number | null,
) {
  if (divisionId === undefined) {
    return client.session.findFirst({
      where: { madrasaId, name },
      include: sessionDivisionIdsSelect,
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    });
  }
  const rows = await client.session.findMany({
    where: { madrasaId, name, ...sessionUsableForDivisionWhere(divisionId) },
    include: sessionDivisionIdsSelect,
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  });
  return preferOwn(rows, divisionId);
}

/** Students who sit in a বিভাগ outside `divisionIds`. */
export const studentOutsideDivisionsWhere = (divisionIds: number[]): Prisma.StudentWhereInput => ({
  divisionId: { notIn: divisionIds },
});
