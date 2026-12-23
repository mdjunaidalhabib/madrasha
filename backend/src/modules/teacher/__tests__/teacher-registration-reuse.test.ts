import { describe, expect, it, vi } from "vitest";
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
import { TeacherService } from "../teacher.service";

describe("teacher permanent registration numbers", () => {
  const setup = () => {
    const tx = {};
    const repo = {
      runTransaction: vi.fn(async (fn: any) => fn(tx)),
      lockRegistrationScopeOnTx: vi.fn(async () => {}),
      getRegistrationNumbersOnTx: vi.fn(async () => [1, 3]),
      getMaxSortOrderOnTx: vi.fn(async () => 9),
      createOnTx: vi.fn(async (_tx: unknown, data: any) => ({ id: 100 + data.registrationNo })),
      findByNidOnTx: vi.fn(async (_tx: unknown, _tenant: number, nid: string) =>
        nid === "existing" ? { id: 1, nameBn: "Existing" } : null,
      ),
      updateOnTx: vi.fn(async () => ({})),
    };
    return { repo, tx, service: new TeacherService(repo as any) };
  };
  it("continues above issued numbers under the tenant lock", async () => {
    const { repo, tx, service } = setup();
    await service.createTeacher({ name_bn: "New", academic_division: 10 }, 7);
    expect(repo.lockRegistrationScopeOnTx).toHaveBeenCalledWith(tx, 7);
    expect(repo.createOnTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ madrasaId: 7, registrationNo: 4 }),
    );
  });
  it("keeps bulk allocations unique and does not allocate a number for NID updates", async () => {
    const { repo, service } = setup();
    await service.bulkCreateTeachers(
      [
        { name_bn: "First", academic_division: 10 },
        { name_bn: "Existing", academic_division: 10, nid: "existing" },
        { name_bn: "Next", academic_division: 10 },
      ],
      7,
    );
    expect(repo.createOnTx.mock.calls.map((call) => call[1].registrationNo)).toEqual([4, 5]);
    // ক্রম: new teachers go to the end, one after another.
    expect(repo.createOnTx.mock.calls.map((call) => call[1].sortOrder)).toEqual([10, 11]);
  });
  it("puts a single new teacher at the end of the ক্রম", async () => {
    const { repo, service } = setup();
    await service.createTeacher({ name_bn: "New", academic_division: 10 }, 7);
    expect(repo.createOnTx.mock.calls[0][1].sortOrder).toBe(10);
  });
});

describe("teacher ক্রম reorder", () => {
  const setup = (liveIds: number[]) => {
    const tx = {};
    const repo = {
      runTransaction: vi.fn(async (fn: any) => fn(tx)),
      lockRegistrationScopeOnTx: vi.fn(async () => {}),
      findIdsInDisplayOrderOnTx: vi.fn(async () => liveIds.map((id) => ({ id }))),
      setSortOrderOnTx: vi.fn(async () => ({ count: 1 })),
    };
    return { repo, service: new TeacherService(repo as any) };
  };
  const written = (repo: any) => repo.setSortOrderOnTx.mock.calls.map((c: any[]) => [c[1], c[3]]);

  it("renumbers 1..n in the given order without touching registration no", async () => {
    const { repo, service } = setup([1, 2, 3]);
    await service.reorderTeachers(7, [3, 1, 2]);
    expect(written(repo)).toEqual([[3, 1], [1, 2], [2, 3]]);
  });
  it("keeps teachers left out of the list after the given ones", async () => {
    const { repo, service } = setup([1, 2, 3, 4]);
    await service.reorderTeachers(7, [4, 2]);
    expect(written(repo)).toEqual([[4, 1], [2, 2], [1, 3], [3, 4]]);
  });
  it("rejects ids of other madrasas / trashed teachers", async () => {
    const { repo, service } = setup([1, 2]);
    await expect(service.reorderTeachers(7, [1, 99])).rejects.toThrow();
    expect(repo.setSortOrderOnTx).not.toHaveBeenCalled();
  });
});
