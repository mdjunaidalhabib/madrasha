import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));

import { logActivity } from "../../../shared/utils/activity.util";
import {
  duplicateAccountIds,
  groupImportRows,
  groupKeyOf,
  groupMatchesSearch,
  ImportSourceRow,
  normaliseBdMobile,
  normaliseName,
} from "../donor-member-import.rules";
import { DonorMemberImportService } from "../donor-member-import.service";
import type { DonorMemberImportRepository } from "../donor-member-import.repository";
import { applyBodySchema } from "../donor-member-import.dto";

const NOW = new Date("2026-06-15T04:00:00.000Z");
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const src = (o: Partial<ImportSourceRow> & { id: number }): ImportSourceRow => ({
  entryDate: "2025-01-10",
  amount: 100,
  fund: "সাধারণ ফান্ড",
  category: "দান",
  receiptNo: null,
  description: null,
  paymentMethod: "নগদ",
  donorName: "আব্দুল করিম",
  mobile: null,
  address: null,
  ...o,
});

describe("normalisation", () => {
  it("normalises BD mobiles (Bangla digits, +88, spaces) and rejects others", () => {
    expect(normaliseBdMobile("+880 1711-000000")).toBe("01711000000");
    expect(normaliseBdMobile("০১৭১১০০০০০০")).toBe("01711000000");
    expect(normaliseBdMobile("008801911222333")).toBe("01911222333");
    expect(normaliseBdMobile("01211000000")).toBeNull(); // 012 is not a mobile operator
    expect(normaliseBdMobile("1711000000")).toBeNull();
    expect(normaliseBdMobile("")).toBeNull();
    expect(normaliseBdMobile(null)).toBeNull();
  });

  it("normalises names: trim, collapse spaces, case-fold", () => {
    expect(normaliseName("  Abdul   KARIM ")).toBe("abdul karim");
    expect(normaliseName("আব্দুল\u00a0 করিম")).toBe("আব্দুল করিম");
  });

  it("group key = phone when valid, else name", () => {
    expect(groupKeyOf("Karim", "01711-000000")).toBe("p:01711000000");
    expect(groupKeyOf(" Karim  Uddin ", "12345")).toBe("n:karim uddin");
    expect(groupKeyOf("  ", null)).toBeNull();
  });
});

describe("grouping + matching", () => {
  const rows = [
    src({ id: 1, donorName: "Abdul Karim", mobile: "01711000000", entryDate: "2025-02-01", amount: 200, fund: "মাদরাসা ফান্ড" }),
    src({ id: 2, donorName: "abdul  karim", mobile: "+8801711000000", entryDate: "2025-01-01", amount: 300.5 }),
    src({ id: 3, donorName: "Rahim", mobile: null, entryDate: "2025-03-01", amount: 50 }),
    src({ id: 4, donorName: " RAHIM ", mobile: "bad", entryDate: "2025-04-01", amount: 50 }),
    src({ id: 5, donorName: "Selim", mobile: null, amount: 70 }),
  ];
  const members = [
    { memberNo: 105, name: "Someone", phone: null, altPhone: "01711 000000" },
    { memberNo: 103, name: "rahim", phone: null, altPhone: null },
  ];

  it("groups by phone else name, sums amounts, keeps date range + funds", () => {
    const groups = groupImportRows(rows, members);
    expect(groups.map((g) => g.key)).toEqual(["p:01711000000", "n:rahim", "n:selim"]);
    const karim = groups[0];
    expect(karim).toMatchObject({
      count: 2,
      total: 500.5,
      firstDate: "2025-01-01",
      lastDate: "2025-02-01",
      accountIds: [2, 1],
      phone: "01711000000",
      funds: ["মাদরাসা ফান্ড", "সাধারণ ফান্ড"],
    });
    expect(groups[1]).toMatchObject({ count: 2, total: 100, phone: null, accountIds: [3, 4] });
  });

  it("matches by phone/altPhone first, else exact normalised name", () => {
    const groups = groupImportRows(rows, members);
    expect(groups[0].match).toEqual({ memberNo: 105, name: "Someone" });
    expect(groups[1].match).toEqual({ memberNo: 103, name: "rahim" });
    expect(groups[2].match).toBeNull();
  });

  it("search matches name or phone digits", () => {
    const [karim, rahim] = groupImportRows(rows, members);
    expect(groupMatchesSearch(karim, "karim")).toBe(true);
    expect(groupMatchesSearch(karim, "01711")).toBe(true);
    expect(groupMatchesSearch(karim, "1711")).toBe(false);
    expect(groupMatchesSearch(karim, "0171")).toBe(false);
    expect(groupMatchesSearch(rahim, "karim")).toBe(false);
    expect(groupMatchesSearch(rahim, "")).toBe(true);
  });

  it("finds duplicate account ids across items", () => {
    expect(duplicateAccountIds([{ accountIds: [1, 2] }, { accountIds: [3, 2, 1] }])).toEqual([1, 2]);
    expect(duplicateAccountIds([{ accountIds: [1] }, { accountIds: [2] }])).toEqual([]);
  });
});

describe("apply body", () => {
  it("requires exactly one of memberNo / create", () => {
    expect(applyBodySchema.safeParse({ items: [{ accountIds: [1], memberNo: 101 }] }).success).toBe(true);
    expect(applyBodySchema.safeParse({ items: [{ accountIds: [1], create: { name: "X" } }] }).success).toBe(true);
    expect(applyBodySchema.safeParse({ items: [{ accountIds: [1] }] }).success).toBe(false);
    expect(applyBodySchema.safeParse({ items: [{ accountIds: [1], memberNo: 101, create: { name: "X" } }] }).success).toBe(false);
    expect(applyBodySchema.safeParse({ items: [{ accountIds: [], memberNo: 101 }] }).success).toBe(false);
  });
});

/* ================= service ================= */

const account = (id: number, o: Record<string, unknown> = {}) => ({
  id,
  entryDate: d("2025-01-10"),
  createdAt: d("2025-01-10"),
  amount: new Prisma.Decimal(100),
  fund: "সাধারণ ফান্ড",
  category: "দান",
  receiptNo: null,
  description: "দান",
  paymentMethod: "নগদ",
  donorName: "Karim",
  mobile: "01711000000",
  address: "মিরপুর",
  donorPayment: null as { id: number } | null,
  ...o,
});

const makeRepo = () => {
  const tx = { tag: "tx" };
  return {
    tx,
    runTransaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    findCandidateAccounts: vi.fn(async () => [account(1), account(2, { entryDate: d("2024-12-01") }), account(3, { mobile: null, donorName: "Rahim" })]),
    findMembersForMatch: vi.fn(async () => [{ id: 9, memberNo: 101, name: "Karim Uddin", phone: "01711000000", altPhone: null }]),
    findIncomeAccounts: vi.fn(async () => [account(1), account(2, { entryDate: d("2024-12-01") }), account(3, { donorPayment: { id: 50 } }), account(4, { amount: new Prisma.Decimal(0) })]),
    findMemberByNo: vi.fn(async () => ({ id: 9, memberNo: 101, name: "Karim Uddin" }) as unknown),
    maxMemberNo: vi.fn(async () => 120 as number | null),
    findType: vi.fn(async () => ({ id: 4, name: "মাসিক", frequency: "MONTHLY" }) as unknown),
    findArea: vi.fn(async () => ({ id: 6, name: "মিরপুর", defaultCollectorId: 8 }) as unknown),
    findCollector: vi.fn(async () => ({ id: 8, name: "রহিম" }) as unknown),
    createMember: vi.fn(async (_tx: unknown, data: { memberNo: number; name: string }) => ({ id: 30 + data.memberNo, memberNo: data.memberNo, name: data.name })),
    createPledge: vi.fn(async () => ({ id: 1 })),
    createPayments: vi.fn(async (_tx: unknown, data: unknown[]) => ({ count: data.length })),
  };
};

let repo: ReturnType<typeof makeRepo>;
let service: DonorMemberImportService;

beforeEach(() => {
  vi.clearAllMocks();
  repo = makeRepo();
  service = new DonorMemberImportService(repo as unknown as DonorMemberImportRepository, () => NOW);
});

describe("import service", () => {
  it("candidates: groups + match + minCount/search filters", async () => {
    const all = await service.candidates(2, { minCount: 1 });
    expect(all.totalGroups).toBe(2);
    expect(all.groups[0]).toMatchObject({ key: "p:01711000000", count: 2, total: 200, match: { memberNo: 101 } });
    expect((await service.candidates(2, { minCount: 2 })).totalGroups).toBe(1);
    expect((await service.candidates(2, { minCount: 1, search: "rahim" })).groups.map((g) => g.key)).toEqual(["n:rahim"]);
  });

  it("entries of one group", async () => {
    const rows = await service.entries(2, "p:01711000000", { minCount: 1 });
    expect(rows.map((r) => r.id)).toEqual([2, 1]);
    await expect(service.entries(2, "n:nobody", { minCount: 1 })).rejects.toMatchObject({ statusCode: 404 });
  });

  it("apply: links to an existing member as legacy IMPORT payments, skips linked / ৳0 rows", async () => {
    const res = await service.apply(2, 1, { items: [{ accountIds: [1, 2, 3, 4, 99], memberNo: 101 }] });
    expect(res).toMatchObject({ created: 0, linked: 1, payments: 2, skipped: 3, skippedAccountIds: [3, 4, 99], total: 200 });
    const payments = repo.createPayments.mock.calls[0][1] as Record<string, unknown>[];
    expect(payments.map((p) => p.accountId)).toEqual([2, 1]); // oldest first
    expect(payments[0]).toMatchObject({
      madrasaId: 2,
      memberId: 9,
      receiptNo: "I-2",
      isLegacy: true,
      source: "IMPORT",
      collectorId: null,
      handoverId: null,
      bookId: null,
      isCash: false,
      method: "নগদ",
      paidOn: d("2024-12-01"),
    });
    expect(repo.createMember).not.toHaveBeenCalled();
    expect(logActivity).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logActivity).mock.calls[0][0]).toMatchObject({ entity: "donor-members/import", action: "CREATE" });
    expect(vi.mocked(logActivity).mock.calls[0][0].details).toContain("০ জন সদস্য তৈরি, ২ টি এন্ট্রি যুক্ত");
  });

  it("apply: creates new members with consecutive memberNos, area default collector, join date, optional pledge", async () => {
    repo.findIncomeAccounts.mockResolvedValueOnce([account(1), account(2, { entryDate: d("2024-12-01") }), account(5), account(6)]);
    const res = await service.apply(2, 1, {
      items: [
        { accountIds: [1, 2], create: { name: "Karim", phone: "01711000000", areaId: 6, typeId: 4, pledge: { amount: 300 } } },
        { accountIds: [5, 6], create: { name: "Rahim", collectorId: null } },
      ],
    });
    expect(res).toMatchObject({ created: 2, linked: 0, payments: 4, skipped: 0 });
    expect(res.members.map((m) => m.memberNo)).toEqual([121, 122]);
    expect(repo.maxMemberNo).toHaveBeenCalledTimes(1);
    expect(repo.createMember.mock.calls[0][1]).toMatchObject({
      memberNo: 121,
      areaId: 6,
      area: "মিরপুর",
      collectorId: 8,
      typeId: 4,
      joinDate: d("2024-12-01"),
      status: "ACTIVE",
    });
    expect(repo.createMember.mock.calls[1][1]).toMatchObject({ memberNo: 122, collectorId: null, areaId: null });
    expect(repo.createPledge).toHaveBeenCalledTimes(1);
    expect(repo.createPledge.mock.calls[0][1]).toMatchObject({ amount: 300, frequency: "MONTHLY", startMonth: d("2026-06-01") });
    expect(logActivity).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logActivity).mock.calls[0][0].details).toContain("২ জন সদস্য তৈরি, ৪ টি এন্ট্রি যুক্ত");
  });

  it("apply: never creates an empty member when every entry is already linked", async () => {
    const res = await service.apply(2, 1, { items: [{ accountIds: [3], create: { name: "X" } }] });
    expect(res).toMatchObject({ created: 0, payments: 0, skipped: 1 });
    expect(repo.createMember).not.toHaveBeenCalled();
    expect(repo.createPayments).not.toHaveBeenCalled();
  });

  it("apply: 404 for an unknown member, 400 for the same entry in two items", async () => {
    repo.findMemberByNo.mockResolvedValueOnce(null);
    await expect(service.apply(2, 1, { items: [{ accountIds: [1], memberNo: 999 }] })).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      service.apply(2, 1, { items: [{ accountIds: [1], memberNo: 101 }, { accountIds: [1], create: { name: "X" } }] }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("apply: retries the whole transaction after a unique race", async () => {
    let first = true;
    repo.runTransaction.mockImplementation(async (fn: (t: unknown) => unknown) => {
      if (first) {
        first = false;
        throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6" });
      }
      return fn(repo.tx);
    });
    const res = await service.apply(2, 1, { items: [{ accountIds: [1], memberNo: 101 }] });
    expect(res.payments).toBe(1);
    expect(repo.runTransaction).toHaveBeenCalledTimes(2);
  });
});
