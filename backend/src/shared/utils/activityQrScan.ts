import { prisma } from "../database/prisma";
import { env } from "../config/env";
import { tenantClassName, tenantClassNameSelect } from "./tenant-name.util";

/**
 * Activity-log text for a QR attendance scan: who was scanned and the outcome,
 * never the card's raw signed code.
 */

type PersonType = "STUDENT" | "TEACHER" | "STAFF";

const TYPE_LABEL: Record<PersonType, string> = { STUDENT: "শিক্ষার্থী", TEACHER: "শিক্ষক", STAFF: "স্টাফ" };

/** The scan outcomes that changed attendance. The rest (same card again, an
 * invalid card...) changed nothing and are not logged. */
const RECORDED_RESULTS: Record<string, string> = {
  present: "উপস্থিত",
  late: "দেরিতে উপস্থিত",
  checkout: "প্রস্থান",
};

export const isRecordedQrScan = (result: string) => result in RECORDED_RESULTS;

type ScannedPerson = {
  type: PersonType;
  name: string;
  class_name?: string | null;
  roll?: number | null;
  registration_no?: number | null;
  designation?: string | null;
};

const personLines = (p: ScannedPerson): string[] => {
  const info = [
    p.class_name && `শ্রেণি: ${p.class_name}`,
    p.roll != null && `রোল: ${p.roll}`,
    p.designation && `পদবি: ${p.designation}`,
    p.registration_no != null && `রেজি. নং: ${p.registration_no}`,
  ].filter(Boolean);
  return [`${TYPE_LABEL[p.type]}: ${p.name}`, ...(info.length ? [info.join(", ")] : [])];
};

/** Details for a new scan, from the scan endpoint's own reply. */
export function describeQrScan(data: any): string | null {
  if (!data?.person?.name) return null;
  const status = RECORDED_RESULTS[data.result];
  const at = data.scanned_at ? new Date(data.scanned_at) : null;
  const time =
    at && !isNaN(at.getTime())
      ? at.toLocaleTimeString("en-US", { timeZone: env.attendanceTimezone, hour: "numeric", minute: "2-digit" })
      : null;
  return [
    ...personLines(data.person),
    ...(status ? [`অবস্থা: ${status}${time ? ` (${time})` : ""}`] : []),
  ].join("\n");
}

const CODE_RE = /MQ1-([STF])(\d{1,9})-/;
const TYPE_OF: Record<string, PersonType> = { S: "STUDENT", T: "TEACHER", F: "STAFF" };

/**
 * Rows logged before describeQrScan hold only "কোড: MQ1-S175-…". Resolves those
 * codes to people of this madrasa; returns text by index, undefined = leave as is.
 */
export async function describeLoggedQrCodes(
  madrasaId: number,
  details: Array<string | null>,
): Promise<Array<string | undefined>> {
  const refs = details.map((text) => {
    const m = text ? CODE_RE.exec(text) : null;
    return m ? { type: TYPE_OF[m[1]], id: Number(m[2]) } : null;
  });
  const idsOf = (type: PersonType) => [...new Set(refs.filter((r) => r?.type === type).map((r) => r!.id))];
  const [studentIds, teacherIds, staffIds] = [idsOf("STUDENT"), idsOf("TEACHER"), idsOf("STAFF")];
  const staffSelect = { id: true, nameBn: true, designation: true, registrationNo: true } as const;

  const [students, teachers, staff] = await Promise.all([
    studentIds.length
      ? prisma.student.findMany({
          where: { madrasaId, id: { in: studentIds } },
          select: {
            id: true,
            nameBn: true,
            roll: true,
            registrationNo: true,
            classRef: { select: tenantClassNameSelect(madrasaId) },
          },
        })
      : [],
    teacherIds.length
      ? prisma.teacher.findMany({ where: { madrasaId, id: { in: teacherIds } }, select: staffSelect })
      : [],
    staffIds.length ? prisma.staff.findMany({ where: { madrasaId, id: { in: staffIds } }, select: staffSelect }) : [],
  ]);

  const text = new Map<string, string>();
  const add = (id: number, person: ScannedPerson) => text.set(`${person.type}:${id}`, personLines(person).join("\n"));
  for (const s of students)
    add(s.id, {
      type: "STUDENT",
      name: s.nameBn,
      class_name: tenantClassName(s.classRef),
      roll: s.roll,
      registration_no: s.registrationNo,
    });
  for (const p of teachers)
    add(p.id, { type: "TEACHER", name: p.nameBn, designation: p.designation, registration_no: p.registrationNo });
  for (const p of staff)
    add(p.id, { type: "STAFF", name: p.nameBn, designation: p.designation, registration_no: p.registrationNo });

  return refs.map((r) => (r ? text.get(`${r.type}:${r.id}`) : undefined));
}
