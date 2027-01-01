import { prisma } from "../database/prisma";
import { admissionTypeBn } from "./activityDetails";

/**
 * Older admission rows (before 2027-01) don't say whether the student was
 * নতুন or পুরাতন. This fills it in for display only - the stored log is never
 * changed. A student record holds just its latest type, so a row is filled
 * only when it clearly belongs to that record's own submission/review
 * (matching timestamps); anything uncertain stays as it was logged.
 */
type LogRow = { id: number; entity: string | null; entity_id: number | null; details: string | null; created_at: Date | string };
type StudentRow = {
  id: number;
  nameBn: string;
  registrationNo: number | null;
  admissionType: string;
  createdAt: Date;
  reviewedAt: Date | null;
};

const LABEL = "ভর্তির ধরন";
const SUBMIT = "students/admission";
const TYPE_CHANGE = "students/admission-type";
const REVIEW = new Set(["students/approve", "students/reapprove", "students/reject"]);
const BULK_APPROVE = new Set(["students/admission/approve-bulk", "students/admission/reapprove-bulk"]);

const MINUTE = 60_000;
const BULK_WINDOW = 30 * MINUTE; // a big batch is approved one by one before its row is logged
const SUBMIT_TO_REVIEW_MAX = 60 * 24 * 60 * MINUTE; // a later review may be a re-admission in another year

const HEADLINE_SPLIT = / — (?=মুহতামিম কর্তৃক|নতুন শিক্ষার্থী ভর্তির|পুরনো শিক্ষার্থীকে)/;
const BULK_LINE = /^(\s+\d+\. )(.+) \(রোল: ([^,]+), রেজি: (\d+)\)$/;

const time = (value: Date | string) => new Date(value).getTime();
const opposite = (type: string) => (type === "RE_ADMISSION" ? "NEW" : "RE_ADMISSION");

const addToHeadline = (details: string, type: string) =>
  details
    .replace(HEADLINE_SPLIT, `, ${LABEL}: ${admissionTypeBn(type)} — `)
    .replace("— নতুন শিক্ষার্থী ভর্তির আবেদন", "— শিক্ষার্থী ভর্তির আবেদন");

/** Pure part: the new details for one row, or null to leave it alone. */
export const fillAdmissionType = (
  row: LogRow,
  byId: Map<number, StudentRow>,
  byRegNo: Map<number, StudentRow>,
  /** how many times each student's type was switched / application submitted */
  changes: Map<number, number>,
  submits: Map<number, number>,
): string | null => {
  const { entity, details } = row;
  if (!entity || !details || details.includes(LABEL)) return null;
  const at = time(row.created_at);

  if (BULK_APPROVE.has(entity)) {
    const text = details
      .split("\n")
      .map((line) => {
        const m = BULK_LINE.exec(line);
        const s = m && byRegNo.get(Number(m[4]));
        if (!m || !s || s.nameBn !== m[2] || !s.reviewedAt) return line;
        const gap = at - time(s.reviewedAt);
        if (gap < -MINUTE || gap > BULK_WINDOW) return line;
        return `${m[1]}${m[2]} (রোল: ${m[3]}, রেজি: ${m[4]}, ${admissionTypeBn(s.admissionType)})`;
      })
      .join("\n");
    return text === details ? null : text;
  }

  const student = row.entity_id != null ? byId.get(row.entity_id) : undefined;
  if (!student) return null;

  if (REVIEW.has(entity)) {
    if (!student.reviewedAt || Math.abs(at - time(student.reviewedAt)) > MINUTE) return null;
    return addToHeadline(details, student.admissionType);
  }

  // Submission / type switch: trust the record only while it is still that
  // one application (submitted once, not reviewed long after).
  const switched = changes.get(student.id) ?? 0;
  const sameApplication =
    (submits.get(student.id) ?? 0) <= 1 &&
    (!student.reviewedAt || time(student.reviewedAt) - at < SUBMIT_TO_REVIEW_MAX) &&
    switched <= 1;
  if (!sameApplication) return null;

  if (entity === SUBMIT) {
    if (Math.abs(at - time(student.createdAt)) > MINUTE) return null;
    return addToHeadline(details, switched ? opposite(student.admissionType) : student.admissionType);
  }
  if (entity === TYPE_CHANGE && switched === 1) {
    return `${details}\n${LABEL}: ${admissionTypeBn(opposite(student.admissionType))} → ${admissionTypeBn(student.admissionType)}`;
  }
  return null;
};

export const withAdmissionTypes = async <T extends LogRow>(madrasaId: number, rows: T[]): Promise<T[]> => {
  const pending = rows.filter((r) => r.entity && r.details && !r.details.includes(LABEL));
  const single = pending.filter((r) => r.entity === SUBMIT || r.entity === TYPE_CHANGE || REVIEW.has(r.entity!));
  const ids = [...new Set(single.flatMap((r) => (r.entity_id != null ? [r.entity_id] : [])))];
  const regNos = [
    ...new Set(
      pending
        .filter((r) => BULK_APPROVE.has(r.entity!))
        .flatMap((r) => r.details!.split("\n").flatMap((line) => Number(BULK_LINE.exec(line)?.[4]) || [])),
    ),
  ];
  if (!ids.length && !regNos.length) return rows;

  const [students, counts] = await Promise.all([
    prisma.student.findMany({
      where: { madrasaId, OR: [{ id: { in: ids } }, { registrationNo: { in: regNos } }] },
      select: { id: true, nameBn: true, registrationNo: true, admissionType: true, createdAt: true, reviewedAt: true },
    }),
    ids.length
      ? prisma.activityLog.groupBy({
          by: ["entity", "entityId"],
          where: { madrasaId, entityId: { in: ids }, entity: { in: [SUBMIT, TYPE_CHANGE] } },
          _count: { _all: true },
        })
      : [],
  ]);
  const byId = new Map(students.map((s) => [s.id, s]));
  const byRegNo = new Map(students.flatMap((s) => (s.registrationNo != null ? [[s.registrationNo, s] as const] : [])));
  const countOf = (entity: string) =>
    new Map(counts.flatMap((c) => (c.entity === entity && c.entityId != null ? [[c.entityId, c._count._all] as const] : [])));
  const changes = countOf(TYPE_CHANGE);
  const submits = countOf(SUBMIT);

  return rows.map((row) => {
    const details = fillAdmissionType(row, byId, byRegNo, changes, submits);
    return details ? { ...row, details } : row;
  });
};
