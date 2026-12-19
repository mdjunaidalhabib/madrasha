import type { InstitutionType } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { getReservedPersonnelNumbers } from "../../shared/utils/personnel-number.util";
import { linkName } from "../../shared/utils/tenant-name.util";
import { getActivePlanBlockSizeResolver } from "../students/registration-block.provisioner";
import type { TransactionClient as Tx } from "../../shared/database/transaction";

export class ClassPanelRepository {
  async findAcademicReferences(madrasaId: number) {
    const [divisions, classes, books] = await Promise.all([
      prisma.madrasaDivision.findMany({ where: { madrasaId }, include: { division: true }, orderBy: { localNo: "asc" } }),
      prisma.madrasaClass.findMany({ where: { madrasaId }, include: { class: true }, orderBy: { localNo: "asc" } }),
      prisma.madrasaBook.findMany({ where: { madrasaId }, include: { book: true }, orderBy: { localNo: "asc" } }),
    ]);
    return {
      divisions: divisions.map((r) => ({ division_id: r.divisionId, local_no: r.localNo, division_name_bn: linkName(r, r.division), is_active: r.isActive, deleted_at: r.deletedAt })),
      classes: classes.map((r) => ({ class_id: r.classId, local_no: r.localNo, class_name_bn: linkName(r, r.class), division_id: r.class.divisionId, is_active: r.isActive, deleted_at: r.deletedAt })),
      subjects: books.map((r) => ({ book_id: r.bookId, local_no: r.localNo, book_name_bn: r.book.nameBn, class_id: r.book.classId, is_active: r.isActive, deleted_at: r.deletedAt })),
    };
  }

  findActiveDivisions(madrasaId: number) {
    return prisma.madrasaDivision.findMany({
      where: { madrasaId, isActive: 1 },
      select: { id: true, localNo: true, sortOrder: true, nameBn: true, division: { select: { id: true, nameBn: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  /** Renames only this madrasa's link row - Division is a shared catalogue. */
  updateDivisionName(madrasaId: number, divisionId: number, nameBn: string) {
    return prisma.madrasaDivision.updateMany({ where: { madrasaId, divisionId }, data: { nameBn } });
  }

  async reorderDivisions(madrasaId: number, orderedDivisionIds: number[]) {
    await prisma.$transaction(
      orderedDivisionIds.map((divisionId, index) =>
        prisma.madrasaDivision.updateMany({
          where: { madrasaId, divisionId, isActive: 1 },
          data: { sortOrder: index },
        }),
      ),
    );
  }

  findActiveClassesByDivision(madrasaId: number, divisionId: number) {
    return prisma.madrasaClass.findMany({
      where: { madrasaId, isActive: 1, class: { divisionId } },
      select: { id: true, localNo: true, sortOrder: true, nameBn: true, class: { select: { id: true, nameBn: true, name: true, divisionId: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findActiveClassForMadrasa(madrasaId: number, classId: number) {
    return prisma.madrasaClass.findFirst({
      where: { madrasaId, classId, isActive: 1 },
      select: { id: true },
    });
  }

  /** A madrasa's own class - owned by it, so the Super Admin catalogue and
   * other madrasas never see it. */
  createClass(madrasaId: number, nameBn: string, divisionId: number) {
    return prisma.class.create({ data: { nameBn, divisionId, isActive: true, ownerMadrasaId: madrasaId } });
  }

  async linkClassToMadrasa(madrasaId: number, classId: number, divisionId: number) {
    // Class order is per-tenant (like books), so a newly linked class sorts
    // after this madrasa's current last class in the division, not the
    // shared global catalogue order.
    const last = await prisma.madrasaClass.findFirst({
      where: { madrasaId, isActive: 1, class: { divisionId } },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    return prisma.madrasaClass.create({
      data: { madrasaId, classId, sortOrder: (last?.sortOrder ?? -1) + 1 },
    });
  }

  /** Renames only this madrasa's link row - Class is a shared catalogue. */
  updateClassName(madrasaId: number, classId: number, nameBn: string) {
    return prisma.madrasaClass.updateMany({ where: { madrasaId, classId }, data: { nameBn } });
  }

  deactivateMadrasaClass(madrasaId: number, classId: number) {
    return prisma.madrasaClass.updateMany({
      where: { classId, madrasaId },
      data: { isActive: 0, deletedAt: new Date() },
    });
  }

  deactivateMadrasaDivision(madrasaId: number, divisionId: number) {
    return prisma.madrasaDivision.updateMany({
      where: { divisionId, madrasaId },
      data: { isActive: 0, deletedAt: new Date() },
    });
  }

  async reorderClasses(madrasaId: number, orderedClassIds: number[]) {
    await prisma.$transaction(
      orderedClassIds.map((classId, index) =>
        prisma.madrasaClass.updateMany({
          where: { madrasaId, classId, isActive: 1 },
          data: { sortOrder: index },
        }),
      ),
    );
  }

  /* ---- student registration-number blocks (see MadrasaClass.regNoStart) ---- */

  /** Active class links whose বিভাগ is also active here. A class left behind
   * by a trashed (or permanently deleted) বিভাগ is hidden everywhere in the
   * UI, so its block must not block the visible classes either. */
  findActiveClassRegistrationBlocks(madrasaId: number, tx: Tx = prisma) {
    return tx.madrasaClass.findMany({
      where: {
        madrasaId,
        isActive: 1,
        class: { division: { madrasaDivisions: { some: { madrasaId, isActive: 1, deletedAt: null } } } },
      },
      select: {
        id: true,
        classId: true,
        sortOrder: true,
        regNoStart: true,
        regNoEnd: true,
        regNoLastIssued: true,
        nameBn: true,
        class: { select: { nameBn: true, name: true, divisionId: true } },
        regExtraBlocks: {
          select: { id: true, regNoStart: true, regNoEnd: true, regNoLastIssued: true },
          orderBy: [{ regNoStart: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  /** Every class link of the madrasa (active, inactive or trashed) with its
   * main block and অতিরিক্ত ব্লক - the ranges a new range must not overlap. */
  findAllRegistrationRanges(madrasaId: number, tx: Tx = prisma) {
    return tx.madrasaClass.findMany({
      where: { madrasaId },
      select: {
        classId: true,
        regNoStart: true,
        regNoEnd: true,
        nameBn: true,
        class: { select: { nameBn: true, name: true } },
        regExtraBlocks: {
          select: { id: true, regNoStart: true, regNoEnd: true },
          orderBy: [{ regNoStart: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  createRegistrationExtraBlock(
    madrasaId: number,
    madrasaClassId: number,
    start: number,
    end: number,
    tx: Tx = prisma,
  ) {
    return tx.madrasaClassRegExtraBlock.create({
      data: { madrasaId, madrasaClassId, regNoStart: start, regNoEnd: end },
      select: { id: true, regNoStart: true, regNoEnd: true },
    });
  }

  findRegistrationExtraBlock(madrasaId: number, id: number, tx: Tx = prisma) {
    return tx.madrasaClassRegExtraBlock.findFirst({
      where: { id, madrasaId },
      select: {
        id: true,
        regNoStart: true,
        regNoEnd: true,
        madrasaClass: {
          select: { classId: true, nameBn: true, class: { select: { nameBn: true, name: true } } },
        },
      },
    });
  }

  deleteRegistrationExtraBlock(madrasaId: number, id: number, tx: Tx = prisma) {
    return tx.madrasaClassRegExtraBlock.deleteMany({ where: { id, madrasaId } });
  }

  /** Every issued student registration number - reserved forever, even after
   * class changes and permanent deletion. */
  getReservedRegistrationNumbers(madrasaId: number, tx: Tx = prisma) {
    return getReservedPersonnelNumbers(tx, madrasaId, "student-registration");
  }

  /** Active plan's block size per বিভাগ (see registration-block.provisioner). */
  getPlanBlockSizeResolver(madrasaId: number, tx: Tx = prisma) {
    return getActivePlanBlockSizeResolver(tx, madrasaId);
  }

  updateClassRegistrationBlock(
    madrasaId: number,
    classId: number,
    start: number | null,
    end: number | null,
    tx: Tx = prisma,
  ) {
    return tx.madrasaClass.updateMany({
      where: { madrasaId, classId, isActive: 1 },
      data: { regNoStart: start, regNoEnd: end },
    });
  }

  findActiveSubjectsByClass(madrasaId: number, classId: number) {
    return prisma.madrasaBook.findMany({
      where: { madrasaId, isActive: 1, book: { classId } },
      select: {
        id: true,
        isMiyari: true,
        localNo: true,
        isOptional: true,
        fullMark: true,
        passMark: true,
        sortOrder: true,
        book: { select: { id: true, nameBn: true, classId: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { book: { id: "asc" } }],
    });
  }

  updateSubjectFullMark(madrasaId: number, bookId: number, fullMark: number) {
    return prisma.madrasaBook.updateMany({
      where: { madrasaId, bookId, isActive: 1 },
      data: { fullMark },
    });
  }

  /** `passMark: null` clears the override so this subject falls back to the
   * madrasa's global fail mark setting. */
  updateSubjectPassMark(madrasaId: number, bookId: number, passMark: number | null) {
    return prisma.madrasaBook.updateMany({
      where: { madrasaId, bookId, isActive: 1 },
      data: { passMark },
    });
  }

  async reorderSubjects(madrasaId: number, orderedBookIds: number[]) {
    await prisma.$transaction(
      orderedBookIds.map((bookId, index) =>
        prisma.madrasaBook.updateMany({
          where: { madrasaId, bookId, isActive: 1 },
          data: { sortOrder: index },
        }),
      ),
    );
  }

  setOptionalSubjects(madrasaId: number, classId: number, bookIds: number[]) {
    return prisma.$transaction([
      prisma.madrasaBook.updateMany({
        where: { madrasaId, isActive: 1, book: { classId } },
        data: { isOptional: false },
      }),
      prisma.madrasaBook.updateMany({
        where: { madrasaId, isActive: 1, bookId: { in: bookIds }, book: { classId } },
        data: { isOptional: true },
      }),
    ]);
  }

  setMiyariSubjects(madrasaId: number, classId: number, bookIds: number[]) {
    return prisma.$transaction([
      prisma.madrasaBook.updateMany({
        where: { madrasaId, isActive: 1, book: { classId } },
        data: { isMiyari: false },
      }),
      prisma.madrasaBook.updateMany({
        where: {
          madrasaId,
          isActive: 1,
          bookId: { in: bookIds },
          book: { classId },
        },
        data: { isMiyari: true },
      }),
    ]);
  }

  createAndLinkSubject(
    madrasaId: number,
    nameBn: string,
    classId: number,
    marks: { fullMark?: number; passMark?: number | null } = {},
  ) {
    return prisma.$transaction(async (tx) => {
      const lastSubject = await tx.madrasaBook.findFirst({
        where: { madrasaId, isActive: 1, book: { classId } },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });

      const book = await tx.book.create({ data: { nameBn, classId, ownerMadrasaId: madrasaId } });
      await tx.madrasaBook.create({
        data: {
          madrasaId,
          bookId: book.id,
          sortOrder: (lastSubject?.sortOrder ?? -1) + 1,
          ...(marks.fullMark !== undefined ? { fullMark: marks.fullMark } : {}),
          ...(marks.passMark !== undefined ? { passMark: marks.passMark } : {}),
        },
      });
      return book;
    });
  }

  findSubjectForMadrasa(madrasaId: number, bookId: number) {
    return prisma.madrasaBook.findFirst({
      where: { madrasaId, bookId, isActive: 1 },
      select: {
        fullMark: true,
        passMark: true,
        book: { select: { id: true, classId: true, nameBn: true } },
      },
    });
  }

  updateSubjectForMadrasa(madrasaId: number, bookId: number, nameBn: string) {
    return prisma.$transaction(async (tx) => {
      const link = await tx.madrasaBook.findFirst({
        where: { madrasaId, bookId, isActive: 1 },
        select: {
          id: true,
          book: { select: { id: true, classId: true, name: true, nameBn: true, ownerMadrasaId: true } },
        },
      });

      if (!link?.book) return null;

      // Only this madrasa's own book is renamed in place. A catalogue book
      // (ownerMadrasaId null) is shared by every madrasa - even one linked
      // nowhere else yet will be linked into the next madrasa created - so it
      // is copy-on-write'd and this madrasa's dependent rows move to the copy.
      if (link.book.ownerMadrasaId !== madrasaId) {
        const privateBook = await tx.book.create({
          data: {
            classId: link.book.classId,
            // `Book` has a global unique constraint on (classId, name).
            // Keep the tenant copy's English catalogue key null so cloning
            // a shared seeded subject cannot collide with the original.
            name: null,
            nameBn,
            ownerMadrasaId: madrasaId,
          },
        });

        await tx.madrasaBook.update({
          where: { id: link.id },
          data: { bookId: privateBook.id },
        });
        await tx.mark.updateMany({
          where: { madrasaId, bookId },
          data: { bookId: privateBook.id },
        });
        await tx.teacherAssignment.updateMany({
          where: { madrasaId, bookId },
          data: { bookId: privateBook.id },
        });
        await tx.markSubmission.updateMany({
          where: { madrasaId, bookId },
          data: { bookId: privateBook.id },
        });
        await tx.markComponentConfig.updateMany({
          where: { madrasaId, bookId },
          data: { bookId: privateBook.id },
        });
        await tx.resultCorrection.updateMany({
          where: { madrasaId, bookId },
          data: { bookId: privateBook.id },
        });

        return privateBook;
      }

      return tx.book.update({ where: { id: bookId }, data: { nameBn } });
    });
  }

  countSubjectMarks(madrasaId: number, bookId: number) {
    return prisma.mark.count({
      where: { madrasaId, bookId },
    });
  }

  // Marks are deliberately preserved here — deleting a subject only moves it
  // to Trash. Marks are only ever hard-deleted if the book is permanently
  // deleted from Trash (see trash.repository.ts#permanentDeleteBook).
  deactivateSubject(madrasaId: number, bookId: number) {
    return prisma.madrasaBook.updateMany({
      where: { bookId, madrasaId },
      data: { isActive: 0, deletedAt: new Date() },
    });
  }

  /* ---- add / duplicate (বিভাগ · শ্রেণি · কিতাব) ---- */

  findMadrasaInstitutionType(madrasaId: number) {
    return prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { institutionType: true } });
  }

  findActiveDivisionForMadrasa(madrasaId: number, divisionId: number) {
    return prisma.madrasaDivision.findFirst({ where: { madrasaId, divisionId, isActive: 1, deletedAt: null }, select: { id: true } });
  }

  /** A madrasa's own বিভাগ - owned by it, so the Super Admin catalogue and
   * other madrasas never see it. */
  createDivisionWithLink(madrasaId: number, nameBn: string, institutionType: InstitutionType) {
    return prisma.$transaction(async (tx) => {
      const last = await tx.madrasaDivision.findFirst({
        where: { madrasaId, isActive: 1 },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      const division = await tx.division.create({
        data: { nameBn, institutionType, ownerMadrasaId: madrasaId },
      });
      await tx.madrasaDivision.create({
        data: { madrasaId, divisionId: division.id, sortOrder: (last?.sortOrder ?? -1) + 1 },
      });
      return division;
    });
  }

  /** Copies every active কিতাব (with full/pass marks, miyari/optional flags,
   * order and mark-component split) of one class into another class. */
  private async copyBooksOnTx(tx: Tx, madrasaId: number, sourceClassId: number, targetClassId: number) {
    const links = await tx.madrasaBook.findMany({
      where: { madrasaId, isActive: 1, book: { classId: sourceClassId } },
      select: {
        bookId: true,
        isMiyari: true,
        isOptional: true,
        fullMark: true,
        passMark: true,
        sortOrder: true,
        book: { select: { nameBn: true, name: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { bookId: "asc" }],
    });

    for (const [index, link] of links.entries()) {
      const book = await tx.book.create({
        data: {
          nameBn: link.book.nameBn || link.book.name,
          classId: targetClassId,
          ownerMadrasaId: madrasaId,
        },
      });
      await tx.madrasaBook.create({
        data: {
          madrasaId,
          bookId: book.id,
          isMiyari: link.isMiyari,
          isOptional: link.isOptional,
          fullMark: link.fullMark,
          passMark: link.passMark,
          sortOrder: index,
        },
      });
      const configs = await tx.markComponentConfig.findMany({ where: { madrasaId, bookId: link.bookId } });
      if (configs.length) {
        await tx.markComponentConfig.createMany({
          data: configs.map((c) => ({
            madrasaId,
            bookId: book.id,
            examId: c.examId,
            component: c.component,
            fullMark: c.fullMark,
            sortOrder: c.sortOrder,
          })),
        });
      }
    }
    return links.length;
  }

  private async copyClassOnTx(
    tx: Tx,
    madrasaId: number,
    source: { classId: number; nameBn: string },
    targetDivisionId: number,
    withBooks: boolean,
  ) {
    const last = await tx.madrasaClass.findFirst({
      where: { madrasaId, isActive: 1, class: { divisionId: targetDivisionId } },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const created = await tx.class.create({
      data: { nameBn: source.nameBn, divisionId: targetDivisionId, isActive: true, ownerMadrasaId: madrasaId },
    });
    await tx.madrasaClass.create({
      data: { madrasaId, classId: created.id, sortOrder: (last?.sortOrder ?? -1) + 1 },
    });
    const bookCount = withBooks ? await this.copyBooksOnTx(tx, madrasaId, source.classId, created.id) : 0;
    return { classId: created.id, bookCount };
  }

  /** Deep copy of a বিভাগ: the বিভাগ, all its active শ্রেণি and every কিতাব. */
  duplicateDivision(madrasaId: number, divisionId: number, newName: (original: string) => string) {
    return prisma.$transaction(
      async (tx) => {
        const link = await tx.madrasaDivision.findFirst({
          where: { madrasaId, divisionId, isActive: 1 },
          select: {
            nameBn: true,
            failMark: true,
            division: { select: { id: true, nameBn: true, name: true, institutionType: true } },
          },
        });
        if (!link) return null;

        const last = await tx.madrasaDivision.findFirst({
          where: { madrasaId, isActive: 1 },
          orderBy: { sortOrder: "desc" },
          select: { sortOrder: true },
        });
        const division = await tx.division.create({
          data: {
            nameBn: newName(linkName(link, link.division) || ""),
            institutionType: link.division.institutionType,
            ownerMadrasaId: madrasaId,
          },
        });
        await tx.madrasaDivision.create({
          data: {
            madrasaId,
            divisionId: division.id,
            failMark: link.failMark,
            sortOrder: (last?.sortOrder ?? -1) + 1,
          },
        });

        const classes = await tx.madrasaClass.findMany({
          where: { madrasaId, isActive: 1, class: { divisionId } },
          select: { classId: true, nameBn: true, class: { select: { nameBn: true, name: true } } },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        });
        let classCount = 0;
        let bookCount = 0;
        for (const row of classes) {
          const copied = await this.copyClassOnTx(
            tx,
            madrasaId,
            { classId: row.classId, nameBn: linkName(row, row.class) || "" },
            division.id,
            true,
          );
          classCount += 1;
          bookCount += copied.bookCount;
        }
        return { divisionId: division.id, classCount, bookCount };
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  /** Copy of a শ্রেণি (inside the same বিভাগ) with all its কিতাব. */
  duplicateClass(madrasaId: number, classId: number, newName: (original: string) => string) {
    return prisma.$transaction(
      async (tx) => {
        const link = await tx.madrasaClass.findFirst({
          where: { madrasaId, classId, isActive: 1 },
          select: { nameBn: true, class: { select: { nameBn: true, name: true, divisionId: true } } },
        });
        if (!link?.class.divisionId) return null;

        const copied = await this.copyClassOnTx(
          tx,
          madrasaId,
          { classId, nameBn: newName(linkName(link, link.class) || "") },
          link.class.divisionId,
          true,
        );
        return { divisionId: link.class.divisionId, ...copied };
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  /** Copy of a কিতাব inside the same শ্রেণি (marks, flags and split kept). */
  duplicateSubject(madrasaId: number, bookId: number, newName: (original: string) => string) {
    return prisma.$transaction(async (tx) => {
      const link = await tx.madrasaBook.findFirst({
        where: { madrasaId, bookId, isActive: 1 },
        select: {
          isMiyari: true,
          isOptional: true,
          fullMark: true,
          passMark: true,
          book: { select: { classId: true, nameBn: true, name: true } },
        },
      });
      if (!link?.book) return null;

      const last = await tx.madrasaBook.findFirst({
        where: { madrasaId, isActive: 1, book: { classId: link.book.classId } },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      const book = await tx.book.create({
        data: {
          nameBn: newName(link.book.nameBn || link.book.name || ""),
          classId: link.book.classId,
          ownerMadrasaId: madrasaId,
        },
      });
      await tx.madrasaBook.create({
        data: {
          madrasaId,
          bookId: book.id,
          isMiyari: link.isMiyari,
          isOptional: link.isOptional,
          fullMark: link.fullMark,
          passMark: link.passMark,
          sortOrder: (last?.sortOrder ?? -1) + 1,
        },
      });
      const configs = await tx.markComponentConfig.findMany({ where: { madrasaId, bookId } });
      if (configs.length) {
        await tx.markComponentConfig.createMany({
          data: configs.map((c) => ({
            madrasaId,
            bookId: book.id,
            examId: c.examId,
            component: c.component,
            fullMark: c.fullMark,
            sortOrder: c.sortOrder,
          })),
        });
      }
      return { bookId: book.id, classId: link.book.classId };
    });
  }

  /**
   * Re-lays every division/class/book ID (local_no) of one madrasa so it follows
   * the settings-screen serial: 1, 2, 3… per scope (divisions per madrasa,
   * classes per division, books per class). Active rows come first in their
   * sort order, then inactive, then trash, so trash keeps a number too.
   * Only database IDs are used as references, so nothing else moves; Excel
   * workbooks carry their own hidden ID map. The per-scope counters are reset
   * to the new maximum so the next new row gets the next serial.
   * Needs migration 20261214100000_academic_renumber_by_serial (trigger bypass).
   */
  async renumberAcademicIds(madrasaId: number) {
    return prisma.$transaction(async (tx) => {
      // Serializes against concurrent inserts, which upsert these counter rows.
      await tx.$queryRaw`SELECT 1 FROM academic_sequences WHERE madrasa_id = ${madrasaId} FOR UPDATE`;
      await tx.$queryRaw`SELECT set_config('app.academic_renumber', 'on', true)`;

      const before = await tx.$queryRaw<{ t: string; id: number; local_no: number | null }[]>`
        SELECT 'd' AS t, id, local_no FROM madrasa_divisions WHERE madrasa_id = ${madrasaId}
        UNION ALL SELECT 'c', id, local_no FROM madrasa_classes WHERE madrasa_id = ${madrasaId}
        UNION ALL SELECT 'b', id, local_no FROM madrasa_books WHERE madrasa_id = ${madrasaId}`;

      // Phase 1: park every row on a unique negative number so phase 2 never
      // trips the (madrasa, scope, local_no) unique indexes mid-statement.
      await tx.$executeRaw`UPDATE madrasa_divisions SET local_no = -id WHERE madrasa_id = ${madrasaId}`;
      await tx.$executeRaw`UPDATE madrasa_classes SET local_no = -id WHERE madrasa_id = ${madrasaId}`;
      await tx.$executeRaw`UPDATE madrasa_books SET local_no = -id WHERE madrasa_id = ${madrasaId}`;

      // Phase 2: serial order.
      await tx.$executeRaw`
        UPDATE madrasa_divisions d SET local_no = r.rn
        FROM (
          SELECT id, ROW_NUMBER() OVER (
            ORDER BY CASE WHEN deleted_at IS NOT NULL THEN 2 WHEN is_active = 1 THEN 0 ELSE 1 END, sort_order, id
          ) AS rn
          FROM madrasa_divisions WHERE madrasa_id = ${madrasaId}
        ) r
        WHERE d.id = r.id`;
      await tx.$executeRaw`
        UPDATE madrasa_classes c SET local_no = r.rn
        FROM (
          SELECT id, ROW_NUMBER() OVER (
            PARTITION BY local_scope_id
            ORDER BY CASE WHEN deleted_at IS NOT NULL THEN 2 WHEN is_active = 1 THEN 0 ELSE 1 END, sort_order, id
          ) AS rn
          FROM madrasa_classes WHERE madrasa_id = ${madrasaId}
        ) r
        WHERE c.id = r.id`;
      await tx.$executeRaw`
        UPDATE madrasa_books b SET local_no = r.rn
        FROM (
          SELECT id, ROW_NUMBER() OVER (
            PARTITION BY local_scope_id
            ORDER BY CASE WHEN deleted_at IS NOT NULL THEN 2 WHEN is_active = 1 THEN 0 ELSE 1 END, sort_order, book_id
          ) AS rn
          FROM madrasa_books WHERE madrasa_id = ${madrasaId}
        ) r
        WHERE b.id = r.id`;

      // Counters follow the new maximum (0 for a scope that is now empty).
      await tx.$executeRaw`
        UPDATE academic_sequences s SET last_value = COALESCE(
          (SELECT MAX(local_no) FROM madrasa_divisions WHERE madrasa_id = s.madrasa_id), 0)
        WHERE s.madrasa_id = ${madrasaId} AND s.kind = 'division'`;
      await tx.$executeRaw`
        UPDATE academic_sequences s SET last_value = COALESCE(
          (SELECT MAX(local_no) FROM madrasa_classes c
            WHERE c.madrasa_id = s.madrasa_id AND 'class:' || c.local_scope_id = s.kind), 0)
        WHERE s.madrasa_id = ${madrasaId} AND s.kind LIKE 'class:%'`;
      await tx.$executeRaw`
        UPDATE academic_sequences s SET last_value = COALESCE(
          (SELECT MAX(local_no) FROM madrasa_books b
            WHERE b.madrasa_id = s.madrasa_id AND 'book:' || b.local_scope_id = s.kind), 0)
        WHERE s.madrasa_id = ${madrasaId} AND s.kind LIKE 'book:%'`;

      const after = await tx.$queryRaw<{ t: string; id: number; local_no: number }[]>`
        SELECT 'd' AS t, id, local_no FROM madrasa_divisions WHERE madrasa_id = ${madrasaId}
        UNION ALL SELECT 'c', id, local_no FROM madrasa_classes WHERE madrasa_id = ${madrasaId}
        UNION ALL SELECT 'b', id, local_no FROM madrasa_books WHERE madrasa_id = ${madrasaId}`;

      const old = new Map(before.map((r) => [`${r.t}:${r.id}`, r.local_no]));
      const changed = { divisions: 0, classes: 0, books: 0 };
      for (const r of after) {
        if (old.get(`${r.t}:${r.id}`) === r.local_no) continue;
        if (r.t === "d") changed.divisions += 1;
        else if (r.t === "c") changed.classes += 1;
        else changed.books += 1;
      }
      return changed;
    });
  }
}

export const classPanelRepository = new ClassPanelRepository();
