/**
 * Session ↔ বিভাগ scope on the client - mirrors backend
 * shared/session/session-scope.ts. A session covers the বিভাগ in
 * `divisionIds`; an empty list means "সকল বিভাগ" (the shared session, which
 * any বিভাগ without its own session falls back to).
 */
export type ScopedSession = { divisionIds?: number[] | null };

export const isSharedSession = (session: ScopedSession) => !session.divisionIds?.length;

/** The session explicitly covers this বিভাগ (shared sessions excluded). */
export const sessionCoversDivision = (session: ScopedSession, divisionId: number | string | null | undefined) =>
  divisionId != null && divisionId !== "" && !!session.divisionIds?.includes(Number(divisionId));

/** Usable for this বিভাগ: its own session or a সকল বিভাগ one. No বিভাগ ->
 *  every session is usable. */
export const sessionUsableForDivision = (session: ScopedSession, divisionId: number | string | null | undefined) =>
  divisionId == null || divisionId === "" || isSharedSession(session) || sessionCoversDivision(session, divisionId);

/** First matching session of the বিভাগ itself, else the first shared one. */
export function pickSessionForDivision<T extends ScopedSession>(
  sessions: T[],
  divisionId: number | string | null | undefined,
  match: (session: T) => boolean = () => true,
): T | undefined {
  return (
    sessions.find((s) => match(s) && sessionCoversDivision(s, divisionId)) ??
    sessions.find((s) => match(s) && isSharedSession(s))
  );
}

/** Two sessions are in the same "bucket" (compete for current / admission)
 *  when they share a বিভাগ, or are both সকল বিভাগ. */
export const sessionsOverlap = (a: ScopedSession, b: ScopedSession) =>
  isSharedSession(a) || isSharedSession(b)
    ? isSharedSession(a) && isSharedSession(b)
    : !!a.divisionIds?.some((id) => b.divisionIds?.includes(id));
