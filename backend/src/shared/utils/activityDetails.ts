import { prisma } from "../database/prisma";
import { extendedSnapshotLoaders } from "./activityExtendedSnapshots";
import { tenantClassNameSelect, tenantDivisionNameSelect, tenantClassName, tenantDivisionName, linkName } from "./tenant-name.util";

/**
 * Human-readable "what exactly changed" text for the activity log.
 *
 * The auto activity logger (activityLogger.middleware.ts) used to write only
 * "আইডি: 129" for most edits - meaningless to madrasa staff. For the entities
 * registered here it now snapshots the record before the request runs and
 * again after it finishes, and logs the record's name plus a
 * "field: old → new" line per changed field (or the record's summary on
 * create/delete).
 *
 * Every value is already a display string by the time it leaves a loader, so
 * the diff is a plain string compare and ids (class, division, exam) are
 * resolved to names instead of leaking raw keys into the log.
 */

export type ActivitySnapshot = {
  madrasaId: number;
  /** First line of the log detail, e.g. "পরীক্ষা: বার্ষিক পরীক্ষা (2026)". */
  title: string;
  /** Ordered label → display value. */
  fields: Record<string, string>;
  /** Labels to list on create/delete (default: every non-empty field). */
  summary?: string[];
};

/** A loader returns every tenant's copy when the route id is a shared
 * catalogue id (বিভাগ/শ্রেণি/কিতাব) - the middleware keeps only the acting
 * madrasa's one once the request is tenant-resolved. */
export type SnapshotResult = ActivitySnapshot | ActivitySnapshot[] | null;
type SnapshotLoader = (id: number) => Promise<SnapshotResult>;

const EMPTY = "—";

const isEmpty = (value: unknown) => value === null || value === undefined || String(value).trim() === "";

const formatDate = (value: Date) => value.toISOString().slice(0, 10);

const formatValue = (value: unknown): string => {
  if (isEmpty(value)) return EMPTY;
  if (value instanceof Date) return formatDate(value);
  if (typeof value === "boolean") return value ? "হ্যাঁ" : "না";
  return String(value).trim();
};

const formatMoney = (value: unknown) => (isEmpty(value) ? EMPTY : `৳${Number(value).toLocaleString("en-US")}`);

const onOff = (active: boolean) => (active ? "চালু" : "বন্ধ");

/* ================= STUDENT ================= */

/** Bangla labels for Student fields (Prisma camelCase names) - also used for
 * the bulk-update log, whose per-row `changes` carry these same names. */
export const STUDENT_FIELD_LABELS: Record<string, string> = {
  nameBn: "নাম (বাংলা)",
  arabicName: "নাম (আরবি)",
  nameEn: "নাম (ইংরেজি)",
  nid: "জন্ম নিবন্ধন/NID",
  gender: "লিঙ্গ",
  dob: "জন্ম তারিখ",
  age: "বয়স",
  bloodGroup: "রক্তের গ্রুপ",
  residencyType: "আবাসিক/অনাবাসিক",
  isOrphan: "এতিম",
  divisionId: "বিভাগ",
  classId: "শ্রেণি",
  academicYear: "শিক্ষাবর্ষ",
  roll: "রোল",
  registrationNo: "রেজিস্ট্রেশন নম্বর",
  previousClassId: "পূর্ববর্তী শ্রেণি",
  previousInstitution: "পূর্ববর্তী প্রতিষ্ঠান",
  previousResult: "পূর্ববর্তী ফলাফল",
  admissionDate: "ভর্তির তারিখ",
  admissionType: "ভর্তির ধরন",
  fatherName: "পিতার নাম",
  fatherArabicName: "পিতার নাম (আরবি)",
  fatherNameEn: "পিতার নাম (ইংরেজি)",
  fatherNid: "পিতার NID",
  fatherOccupation: "পিতার পেশা",
  motherName: "মাতার নাম",
  motherArabicName: "মাতার নাম (আরবি)",
  motherNameEn: "মাতার নাম (ইংরেজি)",
  motherNid: "মাতার NID",
  motherOccupation: "মাতার পেশা",
  guardianPhone: "অভিভাবকের মোবাইল",
  guardianPhone2: "অভিভাবকের মোবাইল ২",
  altGuardianName: "বিকল্প অভিভাবকের নাম",
  altGuardianArabicName: "বিকল্প অভিভাবকের নাম (আরবি)",
  altGuardianNameEn: "বিকল্প অভিভাবকের নাম (ইংরেজি)",
  altGuardianRelation: "বিকল্প অভিভাবকের সম্পর্ক",
  altGuardianNid: "বিকল্প অভিভাবকের NID",
  altGuardianAddress: "বিকল্প অভিভাবকের ঠিকানা",
  altGuardianPhone: "বিকল্প অভিভাবকের মোবাইল",
  referenceName: "তালিমী মুরুব্বি / রেফারেন্স",
  referencePhone: "তালিমী মুরুব্বি / রেফারেন্সের মোবাইল",
  division: "ঠিকানা: বিভাগ",
  district: "ঠিকানা: জেলা",
  thana: "ঠিকানা: থানা",
  village: "ঠিকানা: গ্রাম",
  isActive: "অবস্থা",
};

/** নতুন / পুরাতন, worded the same everywhere in the activity log. */
export const admissionTypeBn = (type: unknown) => (type === "RE_ADMISSION" ? "পুরাতন (পুনঃভর্তি)" : "নতুন");

const STUDENT_STATUS: Record<number, string> = { 1: "সক্রিয়", 0: "বহিষ্কৃত", 2: "নিষ্ক্রিয়" };

/** Formats one Student field value; class/division ids go through the given name maps. */
export const formatStudentValue = (
  field: string,
  value: unknown,
  names: { classes: Map<number, string>; divisions: Map<number, string> },
): string => {
  if (isEmpty(value)) return EMPTY;
  switch (field) {
    case "gender":
      return Number(value) === 1 ? "ছেলে" : Number(value) === 2 ? "মেয়ে" : formatValue(value);
    case "residencyType":
      return Number(value) === 1 ? "আবাসিক" : Number(value) === 2 ? "অনাবাসিক" : formatValue(value);
    case "isOrphan":
      return value === true || Number(value) === 1 ? "হ্যাঁ" : "না";
    case "admissionType":
      return admissionTypeBn(value);
    case "isActive":
      return STUDENT_STATUS[Number(value)] ?? formatValue(value);
    case "classId":
    case "previousClassId":
      return names.classes.get(Number(value)) ?? formatValue(value);
    case "divisionId":
      return names.divisions.get(Number(value)) ?? formatValue(value);
    default:
      return formatValue(value);
  }
};

/** Resolves class/division ids to this madrasa's own Bangla names in two queries. */
export const loadAcademicNames = async (madrasaId: number, classIds: number[], divisionIds: number[]) => {
  const uniq = (ids: number[]) => [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  const [classes, divisions] = await Promise.all([
    uniq(classIds).length
      ? prisma.class.findMany({
          where: { id: { in: uniq(classIds) } },
          select: { id: true, ...tenantClassNameSelect(madrasaId) },
        })
      : [],
    uniq(divisionIds).length
      ? prisma.division.findMany({
          where: { id: { in: uniq(divisionIds) } },
          select: { id: true, ...tenantDivisionNameSelect(madrasaId) },
        })
      : [],
  ]);
  return {
    classes: new Map(classes.map((c) => [c.id, tenantClassName(c) || String(c.id)])),
    divisions: new Map(divisions.map((d) => [d.id, tenantDivisionName(d) || String(d.id)])),
  };
};

export const studentHeadline = (s: {
  nameBn: string;
  className?: string | null;
  roll: number | null;
  registrationNo: number | null;
}) =>
  `নাম: ${s.nameBn}, শ্রেণি: ${s.className || EMPTY}, রোল: ${s.roll ?? EMPTY}, রেজিস্ট্রেশন নম্বর: ${s.registrationNo ?? EMPTY}`;

const loadStudent: SnapshotLoader = async (id) => {
  const student = await prisma.student.findUnique({ where: { id } });
  if (!student) return null;
  const record = student as unknown as Record<string, unknown>;
  const names = await loadAcademicNames(
    student.madrasaId,
    [student.classId, student.previousClassId ?? 0],
    [student.divisionId],
  );
  const fields: Record<string, string> = {};
  for (const [field, label] of Object.entries(STUDENT_FIELD_LABELS)) {
    fields[label] = formatStudentValue(field, record[field], names);
  }
  return {
    madrasaId: student.madrasaId,
    title: studentHeadline({ ...student, className: names.classes.get(student.classId) }),
    fields,
    summary: [STUDENT_FIELD_LABELS.classId, STUDENT_FIELD_LABELS.academicYear, STUDENT_FIELD_LABELS.fatherName],
  };
};

/** Detail text for an Excel bulk update: the counts, then each updated
 * student with its changed fields, then each skipped row with its reason. */
export const describeStudentBulkUpdate = async (madrasaId: number, result: {
  updated: number;
  unchanged: number;
  skipped: number;
  preview: Array<{
    row: number;
    id: number;
    name: string;
    status: string;
    changes: Array<{ field: string; old: unknown; new: unknown }>;
    error?: string;
  }>;
}) => {
  const updatedRows = result.preview.filter((r) => r.status === "updated");
  const changedFields = updatedRows.flatMap((r) => r.changes);
  const classFields = new Set(["classId", "previousClassId"]);
  const names = await loadAcademicNames(
    madrasaId,
    changedFields.filter((c) => classFields.has(c.field)).flatMap((c) => [Number(c.old), Number(c.new)]),
    changedFields.filter((c) => c.field === "divisionId").flatMap((c) => [Number(c.old), Number(c.new)]),
  );
  const students = await prisma.student.findMany({
    where: { id: { in: updatedRows.map((r) => r.id) } },
    select: { id: true, roll: true, registrationNo: true, classRef: { select: tenantClassNameSelect(madrasaId) } },
  });
  const byId = new Map(students.map((s) => [s.id, s]));

  const lines = [
    `মোট ${result.preview.length} সারি — আপডেট: ${result.updated}, অপরিবর্তিত: ${result.unchanged}, বাদ পড়েছে: ${result.skipped}`,
  ];
  for (const row of updatedRows) {
    const student = byId.get(row.id);
    const className = tenantClassName(student?.classRef) || EMPTY;
    lines.push(
      `• ${row.name} (শ্রেণি: ${className}, রোল: ${student?.roll ?? EMPTY}, রেজি: ${student?.registrationNo ?? EMPTY})`,
    );
    // Indented = belongs to the student line above (the admin UI nests it).
    for (const c of row.changes) {
      const label = STUDENT_FIELD_LABELS[c.field] ?? c.field;
      lines.push(
        `    ${label}: ${formatStudentValue(c.field, c.old, names)} → ${formatStudentValue(c.field, c.new, names)}`,
      );
    }
  }
  for (const row of result.preview.filter((r) => r.status === "skipped")) {
    lines.push(`• বাদ (সারি ${row.row}${row.name ? `, ${row.name}` : ""}): ${row.error ?? EMPTY}`);
  }
  return lines.join("\n");
};

/**
 * One log row for many students at once (bulk admission, bulk trash): the
 * headline, then one "• <class> — N জন" line per class in the madrasa's own
 * class order, each followed by its students (indented = nested in the admin
 * UI). Reads soft-deleted rows too, so it works after a move to trash.
 * `notes` adds a per-student suffix, e.g. "নতুন" / "পুনঃভর্তি"; `subLines`
 * adds lines under a student (e.g. that student's name changes).
 */
export const describeStudentsByClass = async (
  madrasaId: number,
  ids: number[],
  headline: string,
  notes?: Map<number, string>,
  subLines?: Map<number, string[]>,
) => {
  const students = await prisma.student.findMany({
    where: { madrasaId, id: { in: [...new Set(ids)] } },
    select: { id: true, nameBn: true, roll: true, registrationNo: true, classId: true },
    orderBy: [{ roll: "asc" }, { id: "asc" }],
  });
  const classIds = [...new Set(students.map((s) => s.classId))];
  const [names, order] = await Promise.all([
    loadAcademicNames(madrasaId, classIds, []),
    prisma.madrasaClass.findMany({
      where: { madrasaId, classId: { in: classIds } },
      select: { classId: true, sortOrder: true },
    }),
  ]);
  const sortOf = new Map(order.map((o) => [o.classId, o.sortOrder]));
  const sortedClassIds = [...classIds].sort(
    (a, b) => (sortOf.get(a) ?? Number.MAX_SAFE_INTEGER) - (sortOf.get(b) ?? Number.MAX_SAFE_INTEGER) || a - b,
  );

  const lines = [headline];
  for (const classId of sortedClassIds) {
    const inClass = students.filter((s) => s.classId === classId);
    lines.push(`• শ্রেণি: ${names.classes.get(classId) ?? EMPTY} — ${inClass.length} জন`);
    inClass.forEach((s, i) => {
      const extra = [
        s.roll != null ? `রোল: ${s.roll}` : null,
        s.registrationNo != null ? `রেজি: ${s.registrationNo}` : null,
        notes?.get(s.id) ?? null,
      ].filter(Boolean);
      lines.push(`    ${i + 1}. ${s.nameBn}${extra.length ? ` (${extra.join(", ")})` : ""}`);
      for (const sub of subLines?.get(s.id) ?? []) lines.push(`        ${sub}`);
    });
  }
  return lines.join("\n");
};

/* ================= EXAM ================= */

const loadExam: SnapshotLoader = async (id) => {
  const exam = await prisma.exam.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      name: true,
      year: true,
      examType: true,
      startDate: true,
      endDate: true,
      description: true,
      isActive: true,
      divisions: {
        select: { division: { select: { nameBn: true, name: true, madrasaDivisions: { select: { madrasaId: true, nameBn: true } } } } },
      },
    },
  });
  if (!exam) return null;
  const divisionNames = exam.divisions
    .map(
      (d) =>
        d.division.madrasaDivisions.find((l) => l.madrasaId === exam.madrasaId)?.nameBn ||
        d.division.nameBn ||
        d.division.name,
    )
    .filter(Boolean);
  return {
    madrasaId: exam.madrasaId,
    title: `পরীক্ষা: ${exam.name} (${exam.year})`,
    fields: {
      "পরীক্ষার নাম": formatValue(exam.name),
      বছর: formatValue(exam.year),
      "পরীক্ষার ধরন": formatValue(exam.examType),
      "শুরুর তারিখ": formatValue(exam.startDate),
      "শেষ তারিখ": formatValue(exam.endDate),
      বিভাগ: divisionNames.length ? divisionNames.join(", ") : "সকল বিভাগ",
      বিবরণ: formatValue(exam.description),
      অবস্থা: onOff(exam.isActive),
    },
    summary: ["বছর", "পরীক্ষার ধরন", "বিভাগ", "অবস্থা"],
  };
};

/** পরীক্ষার ফি (ফি সেটাপ exam × class table) - id is the EXAM id. */
const loadExamFee: SnapshotLoader = async (examId) => {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { madrasaId: true, name: true, year: true, isActive: true },
  });
  if (!exam) return null;
  const rows = await prisma.feeStructure.findMany({
    where: { madrasaId: exam.madrasaId, examId },
    orderBy: [{ classId: "asc" }, { id: "asc" }],
    select: { amount: true, isActive: true, class: { select: tenantClassNameSelect(exam.madrasaId) } },
  });
  const fields: Record<string, string> = {
    "ফি অবস্থা": onOff(exam.isActive && rows.some((r) => r.isActive)),
  };
  for (const row of rows) {
    const className = row.class ? tenantClassName(row.class) : "সব শ্রেণি";
    fields[`${className} শ্রেণির ফি`] = formatMoney(row.amount);
  }
  return { madrasaId: exam.madrasaId, title: `পরীক্ষা: ${exam.name} (${exam.year})`, fields };
};

/* ================= FEE ================= */

// ONE_TIME and YEARLY bill identically (once per session), so both read the same.
const FREQUENCY_LABELS: Record<string, string> = { ONE_TIME: "সেশনে একবার", MONTHLY: "মাসিক", YEARLY: "সেশনে একবার" };

const loadFeeStructure: SnapshotLoader = async (id) => {
  const fee = await prisma.feeStructure.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      name: true,
      feeType: true,
      amount: true,
      frequency: true,
      academicYear: true,
      isActive: true,
      class: { select: { nameBn: true, name: true, madrasaClasses: { select: { madrasaId: true, nameBn: true } } } },
      division: {
        select: { nameBn: true, name: true, madrasaDivisions: { select: { madrasaId: true, nameBn: true } } },
      },
      exam: { select: { name: true } },
    },
  });
  if (!fee) return null;
  const divisionName = fee.division
    ? fee.division.madrasaDivisions.find((l) => l.madrasaId === fee.madrasaId)?.nameBn ||
      fee.division.nameBn ||
      fee.division.name
    : null;
  return {
    madrasaId: fee.madrasaId,
    title: `ফি: ${fee.name}`,
    fields: {
      "ফি-এর নাম": formatValue(fee.name),
      "ফি ধরণ": formatValue(fee.feeType),
      শ্রেণি: fee.class
        ? formatValue(
            fee.class.madrasaClasses.find((l) => l.madrasaId === fee.madrasaId)?.nameBn ||
              fee.class.nameBn ||
              fee.class.name,
          )
        : divisionName
          ? `${divisionName}-এর সকল শ্রেণি`
          : "সকল শ্রেণি",
      পরিমাণ: formatMoney(fee.amount),
      "আদায়ের ধরন": FREQUENCY_LABELS[fee.frequency] ?? fee.frequency,
      শিক্ষাবর্ষ: formatValue(fee.academicYear),
      পরীক্ষা: formatValue(fee.exam?.name),
      অবস্থা: onOff(fee.isActive),
    },
    summary: ["ফি ধরণ", "শ্রেণি", "পরিমাণ", "আদায়ের ধরন", "শিক্ষাবর্ষ"],
  };
};

const loadFeeCategory: SnapshotLoader = async (id) => {
  const category = await prisma.feeCategory.findUnique({
    where: { id },
    select: { madrasaId: true, name: true, isAdmissionType: true, sortOrder: true, isActive: true },
  });
  if (!category) return null;
  return {
    madrasaId: category.madrasaId,
    title: `ফি ধরণ: ${category.name}`,
    fields: {
      নাম: formatValue(category.name),
      "ভর্তির সময় আদায়যোগ্য": category.isAdmissionType ? "হ্যাঁ" : "না",
      ক্রম: formatValue(category.sortOrder),
      অবস্থা: onOff(category.isActive),
    },
    summary: ["ভর্তির সময় আদায়যোগ্য", "অবস্থা"],
  };
};

/* ================= TRASH (restore / permanent delete) ================= */
// Trash routes take the trashed row's own id (link-row id for division/
// class/book) - these read it regardless of deletedAt.

const loadTeacher: SnapshotLoader = async (id) => {
  const teacher = await prisma.teacher.findUnique({
    where: { id },
    select: { madrasaId: true, nameBn: true, designation: true, phone: true },
  });
  if (!teacher) return null;
  return {
    madrasaId: teacher.madrasaId,
    title: `নাম: ${teacher.nameBn}`,
    fields: { পদবি: formatValue(teacher.designation), মোবাইল: formatValue(teacher.phone) },
  };
};

const loadMadrasaDivision: SnapshotLoader = async (id) => {
  const link = await prisma.madrasaDivision.findUnique({
    where: { id },
    select: { madrasaId: true, nameBn: true, division: { select: { nameBn: true, name: true } } },
  });
  if (!link) return null;
  return { madrasaId: link.madrasaId, title: `বিভাগ: ${linkName(link, link.division) ?? EMPTY}`, fields: {} };
};

const loadMadrasaClass: SnapshotLoader = async (id) => {
  const link = await prisma.madrasaClass.findUnique({
    where: { id },
    select: { madrasaId: true, nameBn: true, class: { select: { nameBn: true, name: true } } },
  });
  if (!link) return null;
  return { madrasaId: link.madrasaId, title: `শ্রেণি: ${linkName(link, link.class) ?? EMPTY}`, fields: {} };
};

const loadMadrasaBook: SnapshotLoader = async (id) => {
  const link = await prisma.madrasaBook.findUnique({
    where: { id },
    select: { madrasaId: true, book: { select: { nameBn: true, name: true, classId: true } } },
  });
  if (!link) return null;
  const names = await loadAcademicNames(link.madrasaId, [link.book.classId], []);
  return {
    madrasaId: link.madrasaId,
    title: `কিতাব: ${link.book.nameBn || link.book.name || EMPTY}`,
    fields: { শ্রেণি: names.classes.get(link.book.classId) ?? EMPTY },
  };
};

const loadResultMaster: SnapshotLoader = async (id) => {
  const master = await prisma.resultMaster.findUnique({
    where: { id },
    select: { madrasaId: true, classId: true, exam: { select: { name: true, year: true } } },
  });
  if (!master) return null;
  const names = await loadAcademicNames(master.madrasaId, [master.classId], []);
  return {
    madrasaId: master.madrasaId,
    title: `ফলাফল: ${master.exam?.name ?? EMPTY}${master.exam?.year ? ` (${master.exam.year})` : ""}`,
    fields: { শ্রেণি: names.classes.get(master.classId) ?? EMPTY },
  };
};

/* ================= ACADEMIC STRUCTURE (catalogue ids) ================= */
// /madrasa-divisions/:id, /madrasa-classes/:id and /madrasa-books/:id take
// the shared catalogue id, not the per-madrasa link row id - so every
// madrasa's link row is returned and the middleware keeps its own.

const loadDivisionLinks: SnapshotLoader = async (divisionId) => {
  const rows = await prisma.madrasaDivision.findMany({
    where: { divisionId },
    select: {
      madrasaId: true,
      nameBn: true,
      failMark: true,
      division: { select: { nameBn: true, name: true } },
    },
  });
  return rows.map((link) => {
    const name = linkName(link, link.division) ?? EMPTY;
    return {
      madrasaId: link.madrasaId,
      title: `বিভাগ: ${name}`,
      fields: { নাম: name, "ফেল মার্ক": formatValue(link.failMark) },
      summary: ["নাম"],
    };
  });
};

const loadClassLinks: SnapshotLoader = async (classId) => {
  const rows = await prisma.madrasaClass.findMany({
    where: { classId },
    select: {
      madrasaId: true,
      nameBn: true,
      regNoStart: true,
      regNoEnd: true,
      class: { select: { nameBn: true, name: true } },
    },
  });
  return rows.map((link) => {
    const name = linkName(link, link.class) ?? EMPTY;
    const block =
      link.regNoStart || link.regNoEnd ? `${link.regNoStart ?? EMPTY} – ${link.regNoEnd ?? EMPTY}` : EMPTY;
    return {
      madrasaId: link.madrasaId,
      title: `শ্রেণি: ${name}`,
      fields: { নাম: name, "রেজিস্ট্রেশন নম্বরের ব্লক": block },
      summary: ["নাম"],
    };
  });
};

const loadBookLinks: SnapshotLoader = async (bookId) => {
  const rows = await prisma.madrasaBook.findMany({
    where: { bookId },
    select: {
      madrasaId: true,
      fullMark: true,
      passMark: true,
      isMiyari: true,
      isOptional: true,
      book: { select: { nameBn: true, name: true, class: { select: { nameBn: true, name: true } } } },
    },
  });
  return rows.map((link) => {
    const name = link.book.nameBn || link.book.name || EMPTY;
    return {
      madrasaId: link.madrasaId,
      title: `কিতাব: ${name}`,
      fields: {
        নাম: name,
        শ্রেণি: link.book.class?.nameBn || link.book.class?.name || EMPTY,
        "পূর্ণ নম্বর": formatValue(link.fullMark),
        "পাস নম্বর": link.passMark === null ? "সাধারণ ফেল মার্ক" : formatValue(link.passMark),
        মিয়ারি: link.isMiyari ? "হ্যাঁ" : "না",
        ঐচ্ছিক: link.isOptional ? "হ্যাঁ" : "না",
      },
      summary: ["শ্রেণি", "পূর্ণ নম্বর", "পাস নম্বর"],
    };
  });
};

/* ================= ROUTINES / GRADES / OTHER SETTINGS ================= */

const WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
const ROUTINE_STATUS: Record<string, string> = { DRAFT: "খসড়া", PUBLISHED: "প্রকাশিত", CANCELLED: "বাতিল" };
const timeRange = (start: string | null, end: string | null) =>
  start || end ? `${start || EMPTY} – ${end || EMPTY}` : EMPTY;

const loadClassRoutine: SnapshotLoader = async (id) => {
  const row = await prisma.classRoutine.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      classId: true,
      dayOfWeek: true,
      subject: true,
      startTime: true,
      endTime: true,
      isActive: true,
      teacher: { select: { nameBn: true } },
    },
  });
  if (!row) return null;
  const names = await loadAcademicNames(row.madrasaId, [row.classId], []);
  const className = names.classes.get(row.classId) ?? EMPTY;
  const day = WEEKDAYS[row.dayOfWeek] ?? formatValue(row.dayOfWeek);
  return {
    madrasaId: row.madrasaId,
    title: `ক্লাস রুটিন: ${className}, ${day} — ${row.subject}`,
    fields: {
      শ্রেণি: className,
      দিন: day,
      বিষয়: formatValue(row.subject),
      সময়: timeRange(row.startTime, row.endTime),
      শিক্ষক: formatValue(row.teacher?.nameBn),
      অবস্থা: onOff(row.isActive),
    },
    summary: ["সময়", "শিক্ষক"],
  };
};

const loadExamRoutine: SnapshotLoader = async (id) => {
  const row = await prisma.examRoutine.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      classId: true,
      subject: true,
      examDate: true,
      startTime: true,
      endTime: true,
      roomNo: true,
      status: true,
      exam: { select: { name: true, year: true } },
      room: { select: { name: true } },
    },
  });
  if (!row) return null;
  const names = await loadAcademicNames(row.madrasaId, [row.classId], []);
  const className = names.classes.get(row.classId) ?? EMPTY;
  return {
    madrasaId: row.madrasaId,
    title: `পরীক্ষার রুটিন: ${row.exam?.name ?? EMPTY} — ${className}, ${row.subject}`,
    fields: {
      পরীক্ষা: formatValue(row.exam?.name),
      শ্রেণি: className,
      বিষয়: formatValue(row.subject),
      তারিখ: formatValue(row.examDate),
      সময়: timeRange(row.startTime, row.endTime),
      কক্ষ: formatValue(row.room?.name ?? row.roomNo),
      অবস্থা: ROUTINE_STATUS[row.status] ?? formatValue(row.status),
    },
    summary: ["তারিখ", "সময়", "কক্ষ"],
  };
};

const gradeLoader =
  (model: "generalGrade" | "madrasaGrade", noun: string): SnapshotLoader =>
  async (id) => {
    const select = { madrasaId: true, name: true, minMark: true, maxMark: true, point: true, divisionId: true };
    const row =
      model === "generalGrade"
        ? await prisma.generalGrade.findUnique({ where: { id }, select })
        : await prisma.madrasaGrade.findUnique({ where: { id }, select });
    if (!row) return null;
    const names = row.divisionId ? await loadAcademicNames(row.madrasaId, [], [row.divisionId]) : null;
    return {
      madrasaId: row.madrasaId,
      title: `${noun}: ${row.name}`,
      fields: {
        নাম: formatValue(row.name),
        "নম্বরের সীমা": `${row.minMark} – ${row.maxMark}`,
        পয়েন্ট: formatValue(row.point),
        প্রযোজ্য: row.divisionId ? `বিভাগ: ${names?.divisions.get(row.divisionId) ?? row.divisionId}` : "সব বিভাগ",
      },
    };
  };

const PAYMENT_METHOD_TYPES: Record<string, string> = {
  CASH: "নগদ",
  BKASH: "বিকাশ",
  NAGAD: "নগদ (মোবাইল)",
  BANK: "ব্যাংক",
  OTHER: "অন্যান্য",
};

const loadPaymentMethod: SnapshotLoader = async (id) => {
  const row = await prisma.paymentMethodSetting.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      methodType: true,
      label: true,
      accountName: true,
      accountNumber: true,
      bankName: true,
      branch: true,
      isActive: true,
    },
  });
  if (!row) return null;
  return {
    madrasaId: row.madrasaId,
    title: `পেমেন্ট পদ্ধতি: ${row.label}`,
    fields: {
      নাম: formatValue(row.label),
      ধরন: PAYMENT_METHOD_TYPES[row.methodType] ?? formatValue(row.methodType),
      "অ্যাকাউন্টের নাম": formatValue(row.accountName),
      "অ্যাকাউন্ট নম্বর": formatValue(row.accountNumber),
      ব্যাংক: formatValue(row.bankName),
      শাখা: formatValue(row.branch),
      অবস্থা: onOff(row.isActive),
    },
    summary: ["ধরন", "অ্যাকাউন্ট নম্বর", "অবস্থা"],
  };
};

const loadPrintableNotice: SnapshotLoader = async (id) => {
  const row = await prisma.printableNotice.findUnique({
    where: { id },
    select: { madrasaId: true, title: true, body: true },
  });
  if (!row) return null;
  const body = row.body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return {
    madrasaId: row.madrasaId,
    title: `নোটিশ: ${row.title}`,
    fields: {
      শিরোনাম: formatValue(row.title),
      // A content edit shows as "changed" without dumping the whole notice.
      বিষয়বস্তু: body ? `${body.slice(0, 80)}${body.length > 80 ? "…" : ""}` : EMPTY,
    },
    summary: ["বিষয়বস্তু"],
  };
};

const INVIGILATOR_ROLE: Record<string, string> = { CHIEF: "প্রধান পরিদর্শক", ASSISTANT: "সহকারী পরিদর্শক" };
const INVIGILATOR_STATUS: Record<string, string> = { ASSIGNED: "নির্ধারিত", CONFIRMED: "নিশ্চিত", CANCELLED: "বাতিল" };

const loadInvigilator: SnapshotLoader = async (id) => {
  const row = await prisma.examInvigilatorAssignment.findUnique({
    where: { id },
    select: {
      madrasaId: true,
      invigilatorType: true,
      invigilatorId: true,
      role: true,
      status: true,
      notes: true,
      examRoutine: { select: { subject: true, examDate: true, exam: { select: { name: true } } } },
    },
  });
  if (!row) return null;
  const person =
    row.invigilatorType === "TEACHER"
      ? await prisma.teacher.findUnique({ where: { id: row.invigilatorId }, select: { nameBn: true } })
      : await prisma.staff.findUnique({ where: { id: row.invigilatorId }, select: { nameBn: true } });
  const slot = row.examRoutine
    ? `${row.examRoutine.exam?.name ?? EMPTY} — ${row.examRoutine.subject} (${formatValue(row.examRoutine.examDate)})`
    : EMPTY;
  return {
    madrasaId: row.madrasaId,
    title: `পরিদর্শক: ${person?.nameBn ?? row.invigilatorId}`,
    fields: {
      "পরীক্ষার স্লট": slot,
      দায়িত্ব: INVIGILATOR_ROLE[row.role] ?? formatValue(row.role),
      অবস্থা: INVIGILATOR_STATUS[row.status] ?? formatValue(row.status),
      মন্তব্য: formatValue(row.notes),
    },
    summary: ["পরীক্ষার স্লট", "দায়িত্ব"],
  };
};

const loadSessionAdmission: SnapshotLoader = async (id) => {
  const row = await prisma.session.findUnique({
    where: { id },
    select: { madrasaId: true, name: true, isAdmissionOpen: true },
  });
  if (!row?.madrasaId) return null;
  return {
    madrasaId: row.madrasaId,
    title: `শিক্ষাবর্ষ: ${row.name}`,
    fields: { "ভর্তি চালু": row.isAdmissionOpen ? "হ্যাঁ" : "না" },
  };
};

/* ================= REGISTRY ================= */

const LOADERS_BY_ENTITY: Record<string, SnapshotLoader> = {
  ...extendedSnapshotLoaders,
  teachers: loadTeacher,
  "trash/students": loadStudent,
  "trash/students/restore": loadStudent,
  "trash/teachers": loadTeacher,
  "trash/teachers/restore": loadTeacher,
  "trash/exams": loadExam,
  "trash/exams/restore": loadExam,
  "trash/divisions": loadMadrasaDivision,
  "trash/divisions/restore": loadMadrasaDivision,
  "trash/classes": loadMadrasaClass,
  "trash/classes/restore": loadMadrasaClass,
  "trash/books": loadMadrasaBook,
  "trash/books/restore": loadMadrasaBook,
  "trash/results": loadResultMaster,
  "trash/results/restore": loadResultMaster,
  exams: loadExam,
  "fee-structures": loadFeeStructure,
  "fee-structures/exam-fees": loadExamFee,
  "fee-structures/exam-fees/status": loadExamFee,
  "fee-categories": loadFeeCategory,
  "madrasa-divisions": loadDivisionLinks,
  "madrasa-classes": loadClassLinks,
  "madrasa-classes/registration-block": loadClassLinks,
  "madrasa-books": loadBookLinks,
  "class-routine": loadClassRoutine,
  "exam-routine": loadExamRoutine,
  "general-grades": gradeLoader("generalGrade", "সাধারণ গ্রেড"),
  "madrasa-grades": gradeLoader("madrasaGrade", "মাদরাসা গ্রেড"),
  "payment-methods": loadPaymentMethod,
  notices: loadPrintableNotice,
  "exam-invigilators": loadInvigilator,
  "sessions/admission": loadSessionAdmission,
};

/** The snapshot loader for an auto-logged entity path, if it has one. Every
 * students sub-route (update, expel, inactive, photo, ...) shares the student
 * loader so the log names the student and shows what changed. */
export const findSnapshotLoader = (entity: string): SnapshotLoader | null => {
  if (LOADERS_BY_ENTITY[entity]) return LOADERS_BY_ENTITY[entity];
  if (entity === "students" || entity.startsWith("students/")) return loadStudent;
  if (entity.startsWith("attendance-leaves/") || entity.startsWith("guardian/leaves"))
    return extendedSnapshotLoaders["attendance-leaves"];
  if (entity === "sessions/set-current") return extendedSnapshotLoaders.sessions;
  if (entity === "payroll/pay") return extendedSnapshotLoaders.payroll;
  if (entity.startsWith("library/borrow-records/")) return extendedSnapshotLoaders["library/borrow-records"];
  if (entity.startsWith("online-classes/")) return extendedSnapshotLoaders["online-classes"];
  if (entity === "trash/donor-members" || entity === "trash/donor-members/restore")
    return extendedSnapshotLoaders["trash/donor-members"];
  if (entity.startsWith("attendance-devices/devices/")) return extendedSnapshotLoaders["attendance-devices/devices"];
  if (entity === "roles/permissions") return extendedSnapshotLoaders.roles;
  return null;
};

const listSummary = (snapshot: ActivitySnapshot) => {
  const labels = snapshot.summary ?? Object.keys(snapshot.fields);
  return labels
    .filter((label) => snapshot.fields[label] !== undefined && snapshot.fields[label] !== EMPTY)
    .map((label) => `${label}: ${snapshot.fields[label]}`);
};

/**
 * Builds the multi-line detail text from the before/after snapshots:
 * - both → title + one "label: old → new" line per changed field
 * - before only (deleted) → title + the record's summary
 * - after only (created) → title + the record's summary
 */
export const buildSnapshotDetails = (
  before: ActivitySnapshot | null,
  after: ActivitySnapshot | null,
): string | null => {
  if (before && after) {
    const labels = [
      ...Object.keys(after.fields),
      ...Object.keys(before.fields).filter((label) => !(label in after.fields)),
    ];
    const changes = labels
      .map((label) => ({ label, old: before.fields[label] ?? EMPTY, next: after.fields[label] ?? EMPTY }))
      .filter((c) => c.old !== c.next)
      .map((c) => `${c.label}: ${c.old} → ${c.next}`);
    return [after.title, ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n");
  }
  const only = before ?? after;
  if (!only) return null;
  return [only.title, ...listSummary(only)].join("\n");
};
