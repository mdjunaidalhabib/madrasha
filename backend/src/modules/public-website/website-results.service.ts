import { prisma } from "../../shared/database/prisma";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { tenantClassName, tenantClassNameSelect } from "../../shared/utils/tenant-name.util";
import { resultPanelRepository } from "../ResultPanel/result-panel.repository";
import { MadrasaGradingConfig } from "../ResultPanel/result-grading-config";
import { guardianRepository } from "../guardian/guardian.repository";
import { websiteService } from "./website.service";

/** Only PUBLISHED, non-trashed result sessions of a non-trashed exam are public. */
const publishedWhere = (madrasaId: number) => ({
  madrasaId,
  status: "PUBLISHED" as const,
  deletedAt: null,
  exam: { deletedAt: null },
});

const positiveInt = (value: unknown) => {
  const text = String(value ?? "").trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  if (!/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  return n > 0 ? n : null;
};

const notFound = () =>
  new NotFoundError(t({
    bn: "এই রেজিস্ট্রেশন নম্বরে নির্বাচিত শ্রেণিতে কোনো প্রকাশিত ফলাফল পাওয়া যায়নি। বিভাগ, শ্রেণি ও রেজিস্ট্রেশন নম্বর আবার যাচাই করুন।",
    en: "No published result was found for this registration number in the selected class. Please check the division, class and registration number.",
  }));

/**
 * Public website ফলাফল: a visitor picks বিভাগ → শ্রেণি and enters a
 * registration number; the student's newest published marksheet for that
 * class is shown (other published exams of the same class can be switched
 * to). Never lists students, never reaches a DRAFT result, no DOB/photo.
 */
export const websiteResultsService = {
  /** Divisions → classes that have at least one published, non-empty result. */
  async listClasses(slug: string) {
    const madrasaId = await websiteService.resolvePublicResultsMadrasa(slug);
    const masters = await prisma.resultMaster.findMany({
      where: { ...publishedWhere(madrasaId), summary: { some: {} } },
      distinct: ["classId"],
      select: {
        classId: true,
        class: {
          select: {
            ...tenantClassNameSelect(madrasaId),
            madrasaClasses: { where: { madrasaId }, select: { nameBn: true, sortOrder: true }, take: 1 },
            division: {
              select: {
                id: true,
                nameBn: true,
                name: true,
                madrasaDivisions: { where: { madrasaId }, select: { nameBn: true, sortOrder: true }, take: 1 },
              },
            },
          },
        },
      },
    });

    const LAST = Number.MAX_SAFE_INTEGER;
    const divisions = new Map<number, { id: number; name: string; order: number; classes: { id: number; name: string; order: number }[] }>();
    for (const m of masters) {
      const div = m.class.division;
      const key = div?.id ?? 0;
      const entry = divisions.get(key) ?? {
        id: key,
        name: div ? div.madrasaDivisions[0]?.nameBn || div.nameBn || div.name || "" : "",
        order: div?.madrasaDivisions[0]?.sortOrder ?? LAST,
        classes: [],
      };
      entry.classes.push({ id: m.classId, name: tenantClassName(m.class) || "", order: m.class.madrasaClasses[0]?.sortOrder ?? LAST });
      divisions.set(key, entry);
    }
    return [...divisions.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ order: _o, classes, ...div }) => ({
        ...div,
        classes: classes.sort((a, b) => a.order - b.order).map(({ order: _c, ...row }) => row),
      }));
  },

  /** Marksheet by class + registration no (newest published exam unless one is chosen). */
  async search(slug: string, body: Record<string, unknown>) {
    const madrasaId = await websiteService.resolvePublicResultsMadrasa(slug);
    const classId = positiveInt(body?.class_id);
    const registrationNo = positiveInt(body?.registration_no);
    const chosen = positiveInt(body?.result_master_id);
    if (!classId || !registrationNo) {
      throw new BadRequestError(t({ bn: "বিভাগ, শ্রেণি ও সঠিক রেজিস্ট্রেশন নম্বর দিন", en: "Choose division, class and enter a valid registration number" }));
    }

    const rows = await prisma.resultSummary.findMany({
      where: {
        student: { registrationNo, madrasaId },
        resultMaster: { ...publishedWhere(madrasaId), classId },
      },
      select: {
        studentId: true,
        resultMasterId: true,
        resultMaster: { select: { publishedAt: true, createdAt: true, exam: { select: { name: true, year: true } } } },
      },
    });
    if (!rows.length) throw notFound();
    rows.sort((a, b) =>
      (b.resultMaster.publishedAt ?? b.resultMaster.createdAt).getTime() -
      (a.resultMaster.publishedAt ?? a.resultMaster.createdAt).getTime());
    const row = rows.find((r) => r.resultMasterId === chosen) ?? rows[0];
    const { studentId, resultMasterId } = row;

    const detail = await guardianRepository.findResultSummaryDetail(madrasaId, studentId, resultMasterId);
    if (!detail) throw notFound();

    const [marks, subjects, failMark, extra] = await Promise.all([
      guardianRepository.findMarksForResult(resultMasterId, studentId),
      resultPanelRepository.findActiveSubjectsForClass(madrasaId, classId),
      new MadrasaGradingConfig(resultPanelRepository, madrasaId).failMarkForClass(classId),
      prisma.resultSummary.findUnique({
        where: { resultMasterId_studentId: { resultMasterId, studentId } },
        select: { gpa: true, placeNo: true },
      }),
    ]);
    const fullMarks = new Map(subjects.filter((s) => s.book).map((s) => [s.book!.id, s.fullMark]));
    const passMarks = new Map(subjects.filter((s) => s.book).map((s) => [s.book!.id, s.passMark ?? failMark]));

    return {
      resultMasterId,
      exams: rows.map((r) => ({ resultMasterId: r.resultMasterId, examName: r.resultMaster.exam.name, examYear: r.resultMaster.exam.year })),
      examName: detail.resultMaster.exam.name,
      examYear: detail.resultMaster.exam.year,
      className: tenantClassName(detail.resultMaster.class) || "",
      publishedAt: row.resultMaster.publishedAt,
      studentName: detail.student.nameBn,
      fatherName: detail.student.fatherName,
      roll: detail.roll ?? detail.student.roll,
      registrationNo: detail.student.registrationNo,
      total: detail.total,
      average: detail.average,
      gpa: extra?.gpa ?? null,
      generalGrade: detail.generalGrade,
      madrasaGrade: detail.madrasaGrade,
      status: detail.status,
      rankNo: detail.rankNo,
      placeNo: extra?.placeNo ?? null,
      subjects: marks.map((m) => ({
        bookId: m.bookId,
        subjectName: m.book.nameBn || m.book.name || `#${m.bookId}`,
        mark: m.isAbsent ? null : Number(m.mark),
        isAbsent: m.isAbsent,
        fullMarks: fullMarks.get(m.bookId) ?? null,
        passMark: passMarks.get(m.bookId) ?? failMark,
      })),
    };
  },
};
