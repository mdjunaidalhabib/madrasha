import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../students/student.repository", () => ({ studentRepository: {} }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: {} }));
vi.mock("../../accounts/account.service", () => ({ accountService: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../../shared/utils/activityDetails", () => ({ describeStudentsByClass: vi.fn() }));
vi.mock("../../exam-candidate/exam-candidate.hooks", () => ({ autoRegisterOnInvoicePaid: vi.fn() }));

import { FeeService, isSystemFeeCategory } from "../fee.service";
import { EXAM_FEE_CATEGORY_NAME } from "../fee.constants";
import { BadRequestError } from "../../../shared/errors";

const M = 1;
type Cat = { id: number; madrasaId: number; name: string; isAdmissionType: boolean; isSessionCharge: boolean; isActive: boolean; sortOrder: number };

const CATS: Cat[] = [
  { id: 1, madrasaId: M, name: "ভর্তি ফি", isAdmissionType: true, isSessionCharge: false, isActive: true, sortOrder: 0 },
  { id: 2, madrasaId: M, name: "সেশন চার্জ", isAdmissionType: false, isSessionCharge: true, isActive: true, sortOrder: 1 },
  { id: 3, madrasaId: M, name: EXAM_FEE_CATEGORY_NAME, isAdmissionType: false, isSessionCharge: false, isActive: true, sortOrder: 2 },
  { id: 4, madrasaId: M, name: "বেতন", isAdmissionType: false, isSessionCharge: false, isActive: true, sortOrder: 3 },
];

const makeRepo = () => ({
  countCategories: vi.fn(async () => CATS.length),
  seedDefaultCategories: vi.fn(),
  ensureSessionChargeCategory: vi.fn(async () => undefined),
  findCategories: vi.fn(async () => CATS),
  findCategoryForTenant: vi.fn(async (id: number) => CATS.find((c) => c.id === id) ?? null),
  nextCategorySortOrder: vi.fn(async () => 9),
  createCategory: vi.fn(async () => undefined),
  updateCategory: vi.fn(async () => undefined),
  updateStructuresActiveByFeeType: vi.fn(async () => undefined),
  withdrawUntouchedInvoicesByFeeType: vi.fn(async () => ({ count: 0 })),
  deleteCategory: vi.fn(async () => undefined),
  findCategoryByName: vi.fn(async (_m: number, name: string, excludeId?: number) =>
    CATS.find((c) => c.name === name && c.id !== excludeId) ?? null,
  ),
  renameCategoryCascade: vi.fn(async () => ({ structures: 0, invoices: 0 })),
});

let repo: ReturnType<typeof makeRepo>;
let service: FeeService;

beforeEach(() => {
  repo = makeRepo();
  service = new FeeService(repo as never);
});

describe("isSystemFeeCategory", () => {
  it("flags admission, session-charge and exam-fee categories only", () => {
    expect(CATS.map(isSystemFeeCategory)).toEqual([true, true, true, false]);
  });
});

describe("getCategories", () => {
  it("adds isSystem to every row", async () => {
    const rows = await service.getCategories(M);
    expect(rows.map((r) => [r.id, r.isSystem])).toEqual([[1, true], [2, true], [3, true], [4, false]]);
    expect(rows[0].name).toBe("ভর্তি ফি");
  });
});

describe("createCategory", () => {
  it("always creates a regular category, ignoring timing flags", async () => {
    await service.createCategory(M, { name: " নতুন ", is_admission_type: true, is_session_charge: true } as never);
    expect(repo.createCategory).toHaveBeenCalledWith(
      expect.objectContaining({ name: "নতুন", isAdmissionType: false, isSessionCharge: false }),
    );
  });
});

describe("updateCategory", () => {
  it("renames a system category and cascades the name to its fees", async () => {
    await service.updateCategory(1, M, { name: " নতুন ভর্তি ফি " } as never);
    expect(repo.renameCategoryCascade).toHaveBeenCalledWith(M, 1, "ভর্তি ফি", "নতুন ভর্তি ফি");
    expect(repo.updateCategory).not.toHaveBeenCalled();
  });

  it("keeps the exam fee type's name locked", async () => {
    await expect(service.updateCategory(3, M, { name: "পরীক্ষা ফি" } as never)).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.renameCategoryCascade).not.toHaveBeenCalled();
  });

  it("refuses a name another fee type already has", async () => {
    await expect(service.updateCategory(4, M, { name: "সেশন চার্জ" } as never)).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.renameCategoryCascade).not.toHaveBeenCalled();
  });

  it("an on/off with a rename switches the fees under the NEW name", async () => {
    await service.updateCategory(2, M, { name: "পুরাতন ভর্তি ফি", is_active: false } as never);
    expect(repo.renameCategoryCascade).toHaveBeenCalledWith(M, 2, "সেশন চার্জ", "পুরাতন ভর্তি ফি");
    expect(repo.updateStructuresActiveByFeeType).toHaveBeenCalledWith(M, "পুরাতন ভর্তি ফি", false);
    expect(repo.withdrawUntouchedInvoicesByFeeType).not.toHaveBeenCalled();
  });

  it("allows a system category's same name + on/off without touching the name", async () => {
    await service.updateCategory(3, M, { name: ` ${EXAM_FEE_CATEGORY_NAME} `, is_active: false } as never);
    expect(repo.updateCategory).toHaveBeenCalledWith(3, { isActive: false });
    expect(repo.updateStructuresActiveByFeeType).toHaveBeenCalledWith(M, EXAM_FEE_CATEGORY_NAME, false);
    // বন্ধ করলে অপরিশোধিত পরীক্ষার ফি-ও উঠে যায়
    expect(repo.withdrawUntouchedInvoicesByFeeType).toHaveBeenCalledWith(M, EXAM_FEE_CATEGORY_NAME);
  });

  it("still fails 'nothing to update' when only the same name / flags are sent", async () => {
    await expect(
      service.updateCategory(2, M, { name: "সেশন চার্জ", is_session_charge: false } as never),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.updateCategory).not.toHaveBeenCalled();
  });

  it("ignores timing flags and renames a regular category", async () => {
    await service.updateCategory(4, M, { name: "মাসিক বেতন", is_admission_type: true, is_session_charge: true } as never);
    expect(repo.renameCategoryCascade).toHaveBeenCalledWith(M, 4, "বেতন", "মাসিক বেতন");
    expect(repo.updateCategory).not.toHaveBeenCalled();
  });
});

describe("deleteCategory", () => {
  it("refuses to delete a system category", async () => {
    for (const id of [1, 2, 3]) {
      await expect(service.deleteCategory(id, M)).rejects.toBeInstanceOf(BadRequestError);
    }
    expect(repo.deleteCategory).not.toHaveBeenCalled();
  });

  it("deletes a regular category", async () => {
    await service.deleteCategory(4, M);
    expect(repo.deleteCategory).toHaveBeenCalledWith(4);
  });
});
