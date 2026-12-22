import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { AccountService } from "../account.service";
import type { AccountRepository } from "../account.repository";

const entry = { id: 9, madrasaId: 2, type: "income", donorName: "দাতা", amount: 100 };

const makeRepository = (linked: number[]) => ({
  findForTenant: vi.fn(async () => entry),
  update: vi.fn(async (_id, data) => ({ ...entry, ...data })),
  softDelete: vi.fn(async () => entry),
  softDeleteMany: vi.fn(async () => ({ count: 1 })),
  findManyForTenant: vi.fn(async () => [entry]),
  findDonorLinkedIds: vi.fn(async () => linked),
  findMany: vi.fn(async () => [
    { ...entry, donorPayment: { member: { memberNo: 105 } } },
    { ...entry, id: 10, donorPayment: null },
  ]),
});

describe("accounts rows created by a দাতা সদস্য payment", () => {
  it("cannot be edited or deleted from the accounts module (409)", async () => {
    const repository = makeRepository([9]);
    const service = new AccountService(repository as unknown as AccountRepository);
    await expect(service.update(2, 3, 9, { note: "x" })).rejects.toMatchObject({
      statusCode: 409,
      message: "এই এন্ট্রি দাতা সদস্যের চাঁদা থেকে এসেছে — সদস্যের পাতা থেকে পরিবর্তন করুন",
    });
    await expect(service.remove(2, 3, 9)).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.removeMany(2, 3, { ids: [9, 10] })).rejects.toMatchObject({ statusCode: 409 });
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.softDelete).not.toHaveBeenCalled();
    expect(repository.softDeleteMany).not.toHaveBeenCalled();
  });

  it("other rows are unaffected", async () => {
    const repository = makeRepository([]);
    const service = new AccountService(repository as unknown as AccountRepository);
    await service.remove(2, 3, 9);
    expect(repository.softDelete).toHaveBeenCalledWith(9);
  });

  it("list exposes donorMemberNo", async () => {
    const rows = await new AccountService(makeRepository([]) as unknown as AccountRepository).list(2, {});
    expect(rows.map((r) => r.donorMemberNo)).toEqual([105, null]);
    expect(rows[0]).not.toHaveProperty("donorPayment");
  });
});
