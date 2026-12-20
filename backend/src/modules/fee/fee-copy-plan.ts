import type { FeeRepository } from "./fee.repository";
import { feeOverrideKey } from "./fee-override.util";

/**
 * আগের সেশনের ফি → নতুন (খালি) সেশনে কপির পরিকল্পনা.
 *
 * ONE function decides which fee structures an empty session receives, used
 * by both FeeService.ensureSessionFeeStructures (the real copy) and
 * FeeService.previewPromotionBilling (the read-only preview), so the two can
 * never disagree. Read-only.
 *
 * Per-বিভাগ sources - for each বিভাগ d of the target:
 *  - upcoming target: the current session usable for d (its own first, else
 *    the shared one) if it has copyable fees relevant to d;
 *  - otherwise / fallback: the latest earlier session usable for d (covers d
 *    or is shared) with relevant fees (class fees of d, or general ones).
 *  From source_d the structures whose class is in d are copied.
 *
 * General fees (classId null): a general fee of a বিভাগ-only session bills
 * only that session's students, i.e. it is really a fee of those বিভাগ. So
 * they stay general only when every target বিভাগ got a source and those
 * sources are the same session (or all carry the identical general fee
 * set); otherwise each source_d's general fees become one class fee per
 * active class of d (skipped where source_d has that class's own fee of the
 * same key - it would replace the general one in billing anyway).
 * বিভাগভিত্তিক fees (classId null, scopeDivisionId d) are fees of d: they
 * are copied with source_d like d's class fees, and stay বিভাগভিত্তিক.
 * Fees of classes without a বিভাগ come from ONE source (the one covering the
 * most target বিভাগ; tie → latest start, then highest id). Identical rows
 * are de-duplicated.
 *
 * সকল বিভাগ (shared) target: an upcoming one copies everything of the shared
 * current session when there is one (old rule). Otherwise the per-বিভাগ rule
 * runs over every বিভাগ of the tenant; if that picks one shared session for
 * all of them, everything of it is copied (old rule); with no বিভাগ / no
 * per-বিভাগ source, the latest earlier shared session with fees is used.
 */

export type FeeCopySource = { id: number; name: string };

type CopyableRow = Awaited<ReturnType<FeeRepository["findCopyableStructures"]>>[number];

export type PlannedFeeRow = Pick<CopyableRow, "classId" | "scopeDivisionId" | "name" | "amount" | "frequency" | "feeType"> & {
  source: FeeCopySource;
};

export type FeeCopyPlan = { rows: PlannedFeeRow[]; sources: FeeCopySource[] };

type PlanRepository = Pick<
  FeeRepository,
  | "findCurrentSessionForBucket"
  | "findPreviousSessionWithFees"
  | "findActiveSessionsForDivisions"
  | "findEarlierSessionsWithFeesForDivisions"
  | "findCopyableStructures"
  | "findTenantDivisionIds"
  | "findTenantClassesForDivisions"
>;

type PlanTarget = { id: number; name: string; isActive: boolean; startDate: Date; divisionIds: number[] };
type Candidate = { id: number; name: string; startDate: Date; divisionIds: number[] };
type Loader = (sessionId: number) => Promise<CopyableRow[]>;

const EMPTY: FeeCopyPlan = { rows: [], sources: [] };

/** Not tied to one বিভাগ: a general fee, or a fee of a class without বিভাগ. */
const isGeneral = (s: CopyableRow) => s.divisionId == null;
/** A general fee (every class, every বিভাগ) - not a বিভাগভিত্তিক one. */
const isPureGeneral = (s: CopyableRow) => s.classId == null && s.scopeDivisionId == null;
const usableFor = (session: Candidate, divisionId: number) =>
  session.divisionIds.length === 0 || session.divisionIds.includes(divisionId);
const relevantFor = (rows: CopyableRow[], d: number) => rows.some((s) => s.divisionId === d || isGeneral(s));
const feeKey = (r: { name: string; feeType: string; frequency: string; amount: unknown }) =>
  `${r.name}|${r.feeType}|${r.frequency}|${String(r.amount)}`;
const rowKey = (r: { classId: number | null; scopeDivisionId: number | null } & Parameters<typeof feeKey>[0]) =>
  `${r.classId ?? ""}|${r.scopeDivisionId ?? ""}|${feeKey(r)}`;

export async function planSessionFeeCopy(
  repository: PlanRepository,
  madrasaId: number,
  target: PlanTarget,
): Promise<FeeCopyPlan> {
  const cache = new Map<number, Promise<CopyableRow[]>>();
  const load: Loader = (sessionId) => {
    let hit = cache.get(sessionId);
    if (!hit) {
      hit = repository.findCopyableStructures(madrasaId, sessionId);
      cache.set(sessionId, hit);
    }
    return hit;
  };

  if (target.divisionIds.length) {
    const sources = await pickSources(repository, madrasaId, target, target.divisionIds, load);
    return buildRows(repository, madrasaId, target.divisionIds, sources, load);
  }

  // সকল বিভাগ target.
  if (!target.isActive) {
    const current = await repository.findCurrentSessionForBucket(madrasaId, []);
    if (current && current.id !== target.id) return copyWhole(current, load);
  }
  const divisionIds = await repository.findTenantDivisionIds(madrasaId);
  if (divisionIds.length) {
    const sources = await pickSources(repository, madrasaId, target, divisionIds, load);
    const distinct = [...new Map([...sources.values()].map((s) => [s.id, s])).values()];
    if (distinct.length === 1 && distinct[0].divisionIds.length === 0 && sources.size === divisionIds.length) {
      return copyWhole(distinct[0], load);
    }
    if (sources.size) return buildRows(repository, madrasaId, divisionIds, sources, load);
  }
  const previous = await repository.findPreviousSessionWithFees(madrasaId, [], target.id, target.startDate);
  return previous && previous.id !== target.id ? copyWhole(previous, load) : EMPTY;
}

/** Old rule: every copyable structure of one session. */
async function copyWhole(source: { id: number; name: string }, load: Loader): Promise<FeeCopyPlan> {
  const from = { id: source.id, name: source.name };
  const rows = (await load(source.id)).map((s) => ({
    classId: s.classId,
    scopeDivisionId: s.scopeDivisionId,
    name: s.name,
    amount: s.amount,
    frequency: s.frequency,
    feeType: s.feeType,
    source: from,
  }));
  return { rows, sources: rows.length ? [from] : [] };
}

/** source_d for every বিভাগ d (see the module comment). */
async function pickSources(
  repository: PlanRepository,
  madrasaId: number,
  target: PlanTarget,
  divisionIds: number[],
  load: Loader,
) {
  const active = target.isActive
    ? []
    : (await repository.findActiveSessionsForDivisions(madrasaId, divisionIds)).filter((s) => s.id !== target.id);
  let earlier: Candidate[] | null = null;
  const earlierSessions = async () =>
    (earlier ??= await repository.findEarlierSessionsWithFeesForDivisions(madrasaId, divisionIds, target.id, target.startDate));

  const sourceByDivision = new Map<number, Candidate>();
  for (const d of divisionIds) {
    let source: Candidate | null = null;
    if (!target.isActive) {
      const current = active.find((s) => s.divisionIds.includes(d)) ?? active.find((s) => s.divisionIds.length === 0) ?? null;
      if (current && relevantFor(await load(current.id), d)) source = current;
    }
    if (!source) {
      for (const candidate of (await earlierSessions()).filter((s) => usableFor(s, d))) {
        if (relevantFor(await load(candidate.id), d)) {
          source = candidate;
          break;
        }
      }
    }
    if (source) sourceByDivision.set(d, source);
  }
  return sourceByDivision;
}

async function buildRows(
  repository: PlanRepository,
  madrasaId: number,
  divisionIds: number[],
  sourceByDivision: Map<number, Candidate>,
  load: Loader,
): Promise<FeeCopyPlan> {
  if (!sourceByDivision.size) return EMPTY;

  const rows: PlannedFeeRow[] = [];
  const seen = new Set<string>();
  const push = (s: Omit<PlannedFeeRow, "source">, source: Candidate) => {
    const key = rowKey(s);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({
      classId: s.classId,
      scopeDivisionId: s.scopeDivisionId,
      name: s.name,
      amount: s.amount,
      frequency: s.frequency,
      feeType: s.feeType,
      source: { id: source.id, name: source.name },
    });
  };

  // Sources ranked: most target বিভাগ covered, then latest start, then id.
  const coverage = new Map<number, { session: Candidate; covers: number }>();
  for (const source of sourceByDivision.values()) {
    const entry = coverage.get(source.id);
    if (entry) entry.covers += 1;
    else coverage.set(source.id, { session: source, covers: 1 });
  }
  const ranked = [...coverage.values()]
    .sort(
      (a, b) =>
        b.covers - a.covers ||
        b.session.startDate.getTime() - a.session.startDate.getTime() ||
        b.session.id - a.session.id,
    )
    .map((c) => c.session);
  const firstHaving = async (pick: (s: CopyableRow) => boolean) => {
    for (const session of ranked) if ((await load(session.id)).some(pick)) return session;
    return null;
  };

  // General (classId null) fees stay general only when they mean the same for
  // every target বিভাগ.
  const generalSet = async (sessionId: number) =>
    (await load(sessionId))
      .filter(isPureGeneral)
      .map(feeKey)
      .sort()
      .join("\n");
  const allCovered = divisionIds.every((d) => sourceByDivision.has(d));
  let keepGeneral = allCovered && ranked.length === 1;
  if (allCovered && !keepGeneral) {
    const sets = await Promise.all(ranked.map((s) => generalSet(s.id)));
    keepGeneral = sets.every((set) => set === sets[0]);
  }

  const classesOf = new Map<number, number[]>();
  if (!keepGeneral) {
    const withGeneral: number[] = [];
    for (const [d, source] of sourceByDivision) {
      if ((await load(source.id)).some(isPureGeneral)) withGeneral.push(d);
    }
    for (const c of await repository.findTenantClassesForDivisions(madrasaId, withGeneral)) {
      classesOf.set(c.divisionId, [...(classesOf.get(c.divisionId) ?? []), c.classId]);
    }
  }

  for (const d of divisionIds) {
    const source = sourceByDivision.get(d);
    if (!source) continue;
    const sourceRows = await load(source.id);
    // d's class fees and বিভাগভিত্তিক fees.
    for (const s of sourceRows) if (s.divisionId === d) push(s, source);
    if (keepGeneral) continue;
    // source_d's general fees → one fee per class of d, unless that class has
    // its own fee of the same key in source_d, or d has a বিভাগভিত্তিক one
    // (either would replace it).
    const own = new Set(sourceRows.filter((s) => s.classId != null).map((s) => `${s.classId}|${feeOverrideKey(s)}`));
    const ofDivision = new Set(
      sourceRows.filter((s) => s.classId == null && s.scopeDivisionId === d).map((s) => feeOverrideKey(s)),
    );
    for (const g of sourceRows.filter(isPureGeneral)) {
      if (ofDivision.has(feeOverrideKey(g))) continue;
      for (const classId of classesOf.get(d) ?? []) {
        if (!own.has(`${classId}|${feeOverrideKey(g)}`)) push({ ...g, classId, scopeDivisionId: null }, source);
      }
    }
  }

  if (keepGeneral) {
    const generalSource = await firstHaving(isPureGeneral);
    if (generalSource) for (const s of await load(generalSource.id)) if (isPureGeneral(s)) push(s, generalSource);
  }
  // Fees of classes without a বিভাগ: from one source only.
  const looseSource = await firstHaving((s) => s.classId != null && s.divisionId == null);
  if (looseSource) {
    for (const s of await load(looseSource.id)) if (s.classId != null && s.divisionId == null) push(s, looseSource);
  }

  return { rows, sources: distinctSources(rows) };
}

const distinctSources = (rows: Array<{ source: FeeCopySource }>) => {
  const byId = new Map<number, FeeCopySource>();
  for (const r of rows) if (!byId.has(r.source.id)) byId.set(r.source.id, r.source);
  return [...byId.values()];
};

/** Source session names joined for display ("2026 হিফজ, 2026 কিতাব"). */
export const sourceNames = (rows: Array<{ source: FeeCopySource }>) =>
  distinctSources(rows)
    .map((s) => s.name)
    .join(", ");
