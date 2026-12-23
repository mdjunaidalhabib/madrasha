import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { TeacherAssignmentService } from "../teacher-assignment.service";
import { sortClassLinks } from "../teacher-assignment.repository";

const link = (classId: number, divisionId: number, sortOrder: number, classTeacher: any = null) => ({
  id: classId * 10,
  classId,
  sortOrder,
  nameBn: classId === 1 ? "তেনান্ট নাম" : null,
  class: { id: classId, name: null, nameBn: `শ্রেণি ${classId}`, divisionId, division: { nameBn: "বিভাগ", name: null, madrasaDivisions: [] } },
  classTeacher,
});

function makeRepo(over: { teacher?: any; links?: any[] } = {}) {
  const links = over.links ?? [link(1, 1, 1, { id: 3, nameBn: "পুরনো", image: null, phone: "017", isActive: 1, deletedAt: null })];
  return {
    findClassTeacherLinks: vi.fn(async (_m: number, classId?: number) => (classId ? links.filter((l) => l.classId === classId) : links)),
    divisionSerials: vi.fn(async () => new Map([[1, 2], [2, 1]])),
    findTeacherForClassTeacher: vi.fn(async () => (over.teacher === undefined ? { id: 7, nameBn: "নতুন", isActive: 1 } : over.teacher)),
    setClassTeacher: vi.fn(async () => ({})),
    logClassTeacherChange: vi.fn(async () => undefined),
  };
}

beforeEach(() => vi.clearAllMocks());

describe("ক্লাস শিক্ষক assignment", () => {
  it("lists classes in বিভাগ then শ্রেণি serial order with tenant names", async () => {
    const repo = makeRepo({ links: [link(1, 1, 1), link(2, 2, 5), link(3, 2, 2)] });
    const rows = await new TeacherAssignmentService(repo as any).listClassTeachers(7);
    expect(rows.map((r) => r.classId)).toEqual([3, 2, 1]);
    expect(rows[2].className).toBe("তেনান্ট নাম");
    expect(rows[0].classTeacher).toBeNull();
  });

  it("assigns an active teacher and logs old + new names", async () => {
    const repo = makeRepo();
    await new TeacherAssignmentService(repo as any).setClassTeacher(7, 4, 1, 7);
    expect(repo.findTeacherForClassTeacher).toHaveBeenCalledWith(7, 7);
    expect(repo.setClassTeacher).toHaveBeenCalledWith(10, 7);
    expect(repo.logClassTeacherChange).toHaveBeenCalledWith(7, 4, 1, expect.objectContaining({ className: "তেনান্ট নাম", teacherName: "নতুন", oldTeacherName: "পুরনো" }));
  });

  it("rejects an inactive teacher", async () => {
    const repo = makeRepo({ teacher: { id: 7, nameBn: "নিষ্ক্রিয়", isActive: 0 } });
    await expect(new TeacherAssignmentService(repo as any).setClassTeacher(7, 4, 1, 7)).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.setClassTeacher).not.toHaveBeenCalled();
  });

  it("rejects a teacher of another madrasa (not found in this tenant)", async () => {
    const repo = makeRepo({ teacher: null });
    await expect(new TeacherAssignmentService(repo as any).setClassTeacher(7, 4, 1, 99)).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.setClassTeacher).not.toHaveBeenCalled();
  });

  it("404 for a class that is not this madrasa's; null clears the class teacher", async () => {
    const repo = makeRepo();
    await expect(new TeacherAssignmentService(repo as any).setClassTeacher(7, 4, 55, 7)).rejects.toMatchObject({ statusCode: 404 });
    await new TeacherAssignmentService(repo as any).setClassTeacher(7, 4, 1, null);
    expect(repo.findTeacherForClassTeacher).not.toHaveBeenCalled();
    expect(repo.setClassTeacher).toHaveBeenCalledWith(10, null);
  });

  it("sortClassLinks puts unknown বিভাগ last", () => {
    const sorted = sortClassLinks([{ classId: 1, sortOrder: 0, class: { divisionId: 9 } }, { classId: 2, sortOrder: 0, class: { divisionId: 1 } }], new Map([[1, 1]]));
    expect(sorted.map((r) => r.classId)).toEqual([2, 1]);
  });
});
