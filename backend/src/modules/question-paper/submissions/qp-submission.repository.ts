import { Prisma, QuestionPaperSubmission } from "@prisma/client";
import { prisma } from "../../../shared/database/prisma";
import { tenantClassNameSelect, tenantDivisionNameSelect } from "../../../shared/utils/tenant-name.util";

export type QpSubmissionRow = QuestionPaperSubmission;

export interface QpTaskKey {
  examId: number;
  classId: number;
  bookId: number;
  teacherId: number;
}

const detailInclude = (madrasaId: number) =>
  ({
    exam: { select: { id: true, name: true, questionPaperDeadline: true } },
    class: { select: { id: true, ...tenantClassNameSelect(madrasaId), division: { select: tenantDivisionNameSelect(madrasaId) } } },
    book: { select: { id: true, nameBn: true, name: true } },
    teacher: { select: { id: true, nameBn: true, image: true, phone: true } },
  }) satisfies Prisma.QuestionPaperSubmissionInclude;

export class QpSubmissionRepository {
  findOne(madrasaId: number, key: QpTaskKey) {
    return prisma.questionPaperSubmission.findFirst({ where: { madrasaId, ...key } });
  }

  findForTeacher(madrasaId: number, teacherId: number) {
    return prisma.questionPaperSubmission.findMany({ where: { madrasaId, teacherId } });
  }

  findForExam(madrasaId: number, examId: number) {
    return prisma.questionPaperSubmission.findMany({ where: { madrasaId, examId } });
  }

  findDetail(madrasaId: number, id: number) {
    return prisma.questionPaperSubmission.findFirst({ where: { id, madrasaId }, include: detailInclude(madrasaId) });
  }

  /** The DRAFT row for this task, created on first use (race-safe via the unique key). */
  ensure(madrasaId: number, key: QpTaskKey) {
    return prisma.questionPaperSubmission.upsert({
      where: { examId_classId_bookId_teacherId: key },
      update: {},
      create: { madrasaId, ...key, status: "DRAFT", files: [] },
    });
  }

  /**
   * Read-modify-write under a row lock, so two concurrent uploads/deletes
   * never overwrite each other's `files` list. `fn` may throw to abort
   * (nothing is written); returning null writes nothing either.
   */
  mutate(
    madrasaId: number,
    id: number,
    fn: (row: QpSubmissionRow) => Prisma.QuestionPaperSubmissionUpdateInput | null,
  ): Promise<QpSubmissionRow | null> {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM question_paper_submissions WHERE id = ${id} AND madrasa_id = ${madrasaId} FOR UPDATE`;
      const row = await tx.questionPaperSubmission.findFirst({ where: { id, madrasaId } });
      if (!row) return null;
      const data = fn(row);
      if (!data) return row;
      return tx.questionPaperSubmission.update({ where: { id }, data });
    });
  }

  /** Status transition guarded by the current status (0 rows = it moved meanwhile). */
  async transition(
    madrasaId: number,
    id: number,
    from: QpSubmissionRow["status"][],
    data: Prisma.QuestionPaperSubmissionUpdateManyMutationInput,
  ): Promise<boolean> {
    const result = await prisma.questionPaperSubmission.updateMany({ where: { id, madrasaId, status: { in: from } }, data });
    return result.count > 0;
  }

  /* ================= admin task roster ================= */

  findExam(madrasaId: number, examId: number) {
    return prisma.exam.findFirst({
      where: { id: examId, madrasaId, deletedAt: null },
      select: { id: true, name: true, year: true, isActive: true, questionPaperDeadline: true, divisions: { select: { divisionId: true } } },
    });
  }

  setDeadline(madrasaId: number, examId: number, deadline: Date | null) {
    return prisma.exam.updateMany({ where: { id: examId, madrasaId, deletedAt: null }, data: { questionPaperDeadline: deadline } });
  }

  /** Teacher assignments (live teachers) of the classes an exam covers - empty divisionIds = সকল বিভাগ. */
  findAssignmentsForDivisions(madrasaId: number, divisionIds: number[], classId?: number | null) {
    return prisma.teacherAssignment.findMany({
      where: {
        madrasaId,
        teacher: { deletedAt: null },
        ...(classId ? { classId } : {}),
        ...(divisionIds.length ? { class: { divisionId: { in: divisionIds } } } : {}),
      },
      select: {
        classId: true,
        bookId: true,
        teacherId: true,
        class: {
          select: {
            ...tenantClassNameSelect(madrasaId),
            divisionId: true,
            division: { select: tenantDivisionNameSelect(madrasaId) },
          },
        },
        book: { select: { id: true, nameBn: true, name: true } },
        teacher: { select: { id: true, nameBn: true, image: true, phone: true } },
      },
    });
  }

  /** Active কিতাব ids per class (madrasa_books.is_active) + their serial. */
  async activeBooks(madrasaId: number, classIds: number[]): Promise<Map<number, number>> {
    if (!classIds.length) return new Map();
    const rows = await prisma.madrasaBook.findMany({
      where: { madrasaId, isActive: 1, book: { classId: { in: classIds } } },
      select: { bookId: true, sortOrder: true },
    });
    return new Map(rows.map((r) => [r.bookId, r.sortOrder]));
  }

  /** madrasa_classes.sort_order by class id (tenant serial). */
  async classSerials(madrasaId: number, classIds: number[]): Promise<Map<number, number>> {
    if (!classIds.length) return new Map();
    const rows = await prisma.madrasaClass.findMany({
      where: { madrasaId, classId: { in: classIds } },
      select: { classId: true, sortOrder: true },
    });
    return new Map(rows.map((r) => [r.classId, r.sortOrder]));
  }

  findClassesByIds(madrasaId: number, ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return prisma.class.findMany({
      where: { id: { in: ids } },
      select: { id: true, ...tenantClassNameSelect(madrasaId), division: { select: tenantDivisionNameSelect(madrasaId) } },
    });
  }

  findBooksByIds(ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return prisma.book.findMany({ where: { id: { in: ids } }, select: { id: true, nameBn: true, name: true } });
  }

  findTeachersByIds(madrasaId: number, ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return prisma.teacher.findMany({ where: { madrasaId, id: { in: ids } }, select: { id: true, nameBn: true, image: true, phone: true } });
  }

  async userNames(ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    const rows = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  }
}

export const qpSubmissionRepository = new QpSubmissionRepository();
