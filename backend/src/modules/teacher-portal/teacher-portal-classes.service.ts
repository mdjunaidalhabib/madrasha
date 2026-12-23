import { linkName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { sortClassLinks } from "../TeacherAssignment/teacher-assignment.repository";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { TeacherPortalActor } from "./teacher-portal.types";

/** One of "my classes": ক্লাস শিক্ষক of it and/or assigned কিতাব in it. */
export interface MyClass {
  classId: number;
  className: string;
  divisionId: number | null;
  divisionName: string | null;
  isClassTeacher: boolean;
  /** Books from TeacherAssignment (class+book pairs). */
  assignedBookIds: number[];
}

export interface MyClassWithBooks extends MyClass {
  /** Books I may schedule for: assigned ones, or every book of the class when I am its class teacher. */
  books: Array<{ bookId: number; bookName: string }>;
}

/**
 * "My classes" of a teacher = classes they are ক্লাস শিক্ষক of
 * (MadrasaClass.classTeacherId) ∪ classes in their TeacherAssignment, in this
 * madrasa's class order. Shared by the portal's online class + messages.
 */
export class TeacherPortalClassesService {
  constructor(private readonly repository: TeacherPortalRepository = teacherPortalRepository) {}

  async myClasses(actor: TeacherPortalActor): Promise<MyClass[]> {
    const [classTeacherLinks, assignments, serials] = await Promise.all([
      this.repository.findClassTeacherClasses(actor.madrasaId, actor.teacherId),
      this.repository.findAssignments(actor.madrasaId, actor.teacherId),
      this.repository.divisionSerials(actor.madrasaId),
    ]);
    const classTeacherIds = new Set(classTeacherLinks.map((l) => l.classId));
    const booksByClass = new Map<number, number[]>();
    for (const a of assignments) booksByClass.set(a.classId, [...(booksByClass.get(a.classId) ?? []), a.bookId]);

    const extraIds = [...booksByClass.keys()].filter((id) => !classTeacherIds.has(id));
    const extraLinks = await this.repository.findClassLinks(actor.madrasaId, extraIds);
    const links = sortClassLinks([...classTeacherLinks, ...extraLinks], serials);
    return links.map((l) => ({
      classId: l.classId,
      className: linkName(l, l.class) || `#${l.classId}`,
      divisionId: l.class.divisionId,
      divisionName: tenantDivisionName(l.class.division),
      isClassTeacher: classTeacherIds.has(l.classId),
      assignedBookIds: booksByClass.get(l.classId) ?? [],
    }));
  }

  async findMyClass(actor: TeacherPortalActor, classId: number): Promise<MyClass | null> {
    return (await this.myClasses(actor)).find((c) => c.classId === classId) ?? null;
  }

  async withBooks(actor: TeacherPortalActor, classes: MyClass[]): Promise<MyClassWithBooks[]> {
    const books = await this.repository.findClassBooks(actor.madrasaId, classes.map((c) => c.classId));
    return classes.map((c) => {
      const allowed = new Set(c.assignedBookIds);
      return {
        ...c,
        books: books
          .filter((b) => b.book.classId === c.classId && (c.isClassTeacher || allowed.has(b.bookId)))
          .map((b) => ({ bookId: b.bookId, bookName: b.book.nameBn || b.book.name || "" })),
      };
    });
  }

  /** Current session of the class's বিভাগ (null = no session filter), as the class-attendance roster uses. */
  async sessionIdFor(madrasaId: number, cls: Pick<MyClass, "divisionId">): Promise<number | null> {
    return (await this.repository.findCurrentSession(madrasaId, cls.divisionId))?.id ?? null;
  }
}

export const teacherPortalClassesService = new TeacherPortalClassesService();
