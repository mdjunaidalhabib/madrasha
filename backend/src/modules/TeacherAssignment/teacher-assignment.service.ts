import { linkName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import {
  ClassTeacherLink,
  sortClassLinks,
  teacherAssignmentRepository,
  TeacherAssignmentRepository,
} from "./teacher-assignment.repository";
import {
  AssignmentAlreadyExistsError,
  ClassNotFoundForClassTeacherError,
  GroupedAssignment,
  InactiveClassTeacherError,
  InvalidAssignmentRequestError,
} from "./teacher-assignment.types";

export class TeacherAssignmentService {
  constructor(
    private readonly repository: TeacherAssignmentRepository = teacherAssignmentRepository,
  ) {}

  async saveGrouped(
    madrasaId: number,
    teacherId: number,
    groups: Array<{ class_id: number; book_ids: number[] }>,
    replace = false,
  ) {
    const [teacher, existingCount, catalog] = await Promise.all([
      this.repository.findTeacher(madrasaId, teacherId),
      this.repository.countForTeacher(madrasaId, teacherId),
      this.repository.getCatalog(madrasaId),
    ]);
    if (!teacher) throw new InvalidAssignmentRequestError();
    if (!replace && existingCount > 0) throw new AssignmentAlreadyExistsError();
    const bookClasses = new Map(catalog.books.map((book) => [book.book_id, book.class_id]));
    if (replace) {
      // Existing subjects can still be retained after they leave the active catalogue.
      const existing = await this.repository.findAllForTenant(madrasaId);
      existing
        .filter((row) => row.teacher.id === teacherId)
        .forEach((row) => bookClasses.set(row.bookId, row.classId));
    }
    const ids = groups.flatMap((group) => group.book_ids);
    if (
      !groups.length ||
      new Set(groups.map((group) => group.class_id)).size !== groups.length ||
      !ids.length ||
      new Set(ids).size !== ids.length ||
      groups.some(
        (group) =>
          !group.book_ids.length ||
          group.book_ids.some((id) => bookClasses.get(id) !== group.class_id),
      )
    ) {
      throw new InvalidAssignmentRequestError();
    }
    const conflicts = replace
      ? await this.repository.findAssignedBooks(madrasaId, ids, teacherId)
      : await this.repository.findAssignedBooks(madrasaId, ids);
    if (conflicts.length) throw new InvalidAssignmentRequestError();
    if (replace) await this.repository.replaceGrouped(madrasaId, teacherId, groups);
    else await this.repository.createGrouped(madrasaId, teacherId, groups);
  }

  async getBookIds(madrasaId: number, teacherId: number, classId: number): Promise<number[]> {
    const rows = await this.repository.findBookIds(madrasaId, teacherId, classId);
    return rows.map((r) => Number(r.bookId));
  }

  async getAllGrouped(madrasaId: number): Promise<GroupedAssignment[]> {
    const rows = await this.repository.findAllForTenant(madrasaId);

    const grouped: Record<string, GroupedAssignment> = {};

    rows.forEach((row) => {
      const key = `${row.teacher.id}-${row.classId}`;

      if (!grouped[key]) {
        grouped[key] = {
          teacher_id: row.teacher.id,
          teacher_name: row.teacher.nameBn,
          class_id: row.classId,
          books: [],
        };
      }

      grouped[key].books.push({
        book_id: row.bookId,
        book_name_bn: row.book.nameBn || row.book.name || `#${row.bookId}`,
      });
    });

    return Object.values(grouped);
  }

  async saveAssignment(madrasaId: number, teacherId: number, classId: number, bookIds: number[]) {
    // Teacher already assigned (within this madrasa)? block new create
    const existingCount = await this.repository.countForTeacher(madrasaId, teacherId);
    if (existingCount > 0) {
      throw new AssignmentAlreadyExistsError();
    }

    if (bookIds.length > 0) {
      await this.repository.createMany(madrasaId, teacherId, classId, bookIds);
    }
  }

  async updateAssignment(madrasaId: number, teacherId: number, classId: number, bookIds: number[]) {
    await this.repository.replaceBooks(madrasaId, teacherId, classId, bookIds);
  }

  async deleteAssignment(madrasaId: number, teacherId: number, classId: number) {
    await this.repository.deleteMany(madrasaId, teacherId, classId);
  }

  /* ================= ক্লাস শিক্ষক ================= */

  /** Every active class of the madrasa (class order) with its class teacher. */
  async listClassTeachers(madrasaId: number): Promise<ClassTeacherRow[]> {
    const [links, serials] = await Promise.all([
      this.repository.findClassTeacherLinks(madrasaId),
      this.repository.divisionSerials(madrasaId),
    ]);
    return sortClassLinks(links, serials).map(toClassTeacherRow);
  }

  /** Sets (or clears with null) the one class teacher of a class. The teacher
   * must be an active teacher of the same madrasa. */
  async setClassTeacher(madrasaId: number, userId: number | null, classId: number, teacherId: number | null): Promise<ClassTeacherRow> {
    const [link] = await this.repository.findClassTeacherLinks(madrasaId, classId);
    if (!link) throw new ClassNotFoundForClassTeacherError();

    let teacherName: string | null = null;
    if (teacherId !== null) {
      const teacher = await this.repository.findTeacherForClassTeacher(madrasaId, teacherId);
      if (!teacher) throw new InvalidAssignmentRequestError();
      if (teacher.isActive !== 1) throw new InactiveClassTeacherError();
      teacherName = teacher.nameBn;
    }

    const old = link.classTeacher;
    if ((old?.id ?? null) !== teacherId) {
      await this.repository.setClassTeacher(link.id, teacherId);
      await this.repository.logClassTeacherChange(madrasaId, userId, classId, {
        className: toClassTeacherRow(link).className,
        teacherId,
        teacherName,
        oldTeacherId: old?.id ?? null,
        oldTeacherName: old?.nameBn ?? null,
      });
    }

    const [fresh] = await this.repository.findClassTeacherLinks(madrasaId, classId);
    return toClassTeacherRow(fresh ?? link);
  }
}

export interface ClassTeacherRow {
  classId: number;
  className: string;
  divisionId: number | null;
  divisionName: string | null;
  sortOrder: number;
  classTeacher: { id: number; name: string; photo: string | null; phone: string | null; isActive: boolean } | null;
}

export const toClassTeacherRow = (link: ClassTeacherLink): ClassTeacherRow => {
  const teacher = link.classTeacher && !link.classTeacher.deletedAt ? link.classTeacher : null;
  return {
    classId: link.classId,
    className: linkName(link, link.class) || `#${link.classId}`,
    divisionId: link.class.divisionId,
    divisionName: tenantDivisionName(link.class.division),
    sortOrder: link.sortOrder,
    classTeacher: teacher
      ? { id: teacher.id, name: teacher.nameBn, photo: teacher.image, phone: teacher.phone, isActive: teacher.isActive === 1 }
      : null,
  };
};

export const teacherAssignmentService = new TeacherAssignmentService();
