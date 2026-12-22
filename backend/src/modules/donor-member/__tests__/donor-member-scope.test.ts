import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
const envMock = vi.hoisted(() => ({ nodeEnv: "production" }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));

import type { Request } from "express";
import { DonorMemberService } from "../donor-member.service";
import type { DonorMemberRepository } from "../donor-member.repository";
import type { DonorMemberOpsRepository } from "../donor-member-ops.repository";
import { createMemberSchema, paymentBodySchema } from "../donor-member.dto";
import { computeDonorActor } from "../donor-member.scope";

const NOW = new Date("2026-06-15T04:00:00.000Z");
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const member = (o: Record<string, unknown> = {}) => ({
  id: 9,
  madrasaId: 2,
  memberNo: 101,
  typeId: null,
  name: "আব্দুল করিম",
  phone: "01711000000",
  altPhone: null,
  address: "মিরপুর",
  area: "মিরপুর",
  areaId: 3,
  collectorId: 5,
  photoUrl: null,
  referenceName: null,
  joinDate: d("2026-01-05"),
  status: "ACTIVE",
  smsOptIn: true,
  note: null,
  createdById: 1,
  deletedAt: null,
  createdAt: new Date("2026-01-05T04:00:00.000Z"),
  updatedAt: new Date("2026-01-05T04:00:00.000Z"),
  type: null,
  areaRef: { id: 3, name: "মিরপুর" },
  collector: { id: 5, name: "রহিম" },
  pledges: [
    { id: 11, amount: new Prisma.Decimal(100), frequency: "MONTHLY", startMonth: d("2026-01-01"), endMonth: null, createdAt: d("2026-01-01") },
  ],
  waivers: [],
  ...o,
});

const paymentRow = (o: Record<string, unknown> = {}) => ({
  id: 50,
  memberId: 9,
  amount: new Prisma.Decimal(300),
  paidOn: d("2026-06-15"),
  method: "নগদ",
  receiptNo: "1",
  accountId: 77,
  note: null,
  collectedById: 1,
  collectorId: 5,
  bookId: null,
  bookReceiptNo: null,
  handoverId: null,
  isCash: true,
  deletedAt: null,
  createdAt: NOW,
  account: { fund: "সাধারণ", category: "দান" },
  collector: { id: 5, name: "রহিম" },
  book: null,
  ...o,
});

const uniqueError = () => new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6" });

const makeRepo = () => {
  const tx = { tag: "tx" };
  return {
    tx,
    runTransaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    findType: vi.fn(async () => null),
    maxMemberNo: vi.fn(async () => 100),
    memberNoTaken: vi.fn(async () => null),
    findMemberByNo: vi.fn(async () => member() as unknown),
    findMemberById: vi.fn(async () => member() as unknown),
    findAllMembers: vi.fn(async (_m: number, where: { collectorId?: number }) =>
      [member(), member({ id: 10, memberNo: 102, collectorId: 6, collector: { id: 6, name: "করিম" } })].filter(
        (m) => where?.collectorId === undefined || m.collectorId === where.collectorId,
      ),
    ),
    createMember: vi.fn(async (_tx: unknown, data: { memberNo: number }) => ({ id: 9, memberNo: data.memberNo })),
    updateMember: vi.fn(async () => ({ id: 9, memberNo: 101 })),
    createPledge: vi.fn(async () => ({ id: 12 })),
    paymentAggregates: vi.fn(async () => new Map()),
    listMemberPayments: vi.fn(async () => []),
    findPayment: vi.fn(),
    sumPaymentsBefore: vi.fn(async () => 0),
    maxReceiptNo: vi.fn(async () => 0),
    createAccount: vi.fn(async () => ({ id: 77 })),
    createPayment: vi.fn(async (_tx: unknown, data: Record<string, unknown>) =>
      paymentRow({ ...data, amount: new Prisma.Decimal(Number(data.amount)), collector: data.collectorId ? { id: data.collectorId, name: "x" } : null }),
    ),
    softDeletePayment: vi.fn(),
    userNames: vi.fn(async () => new Map()),
    findMadrasaForSms: vi.fn(async () => ({ name: "দারুল উলুম", institutionType: "MADRASA", defaultLanguage: "bn" })),
  };
};

const makeOps = () => ({
  findArea: vi.fn(async (_m: number, id: number) => ({ id, name: "উত্তরা", defaultCollectorId: 8, sortOrder: 1, isActive: true, defaultCollector: { id: 8, name: "ক" } })),
  ensureArea: vi.fn(async (_m: number, name: string) => ({
    row: { id: 4, name, defaultCollectorId: null, sortOrder: 2, isActive: true, defaultCollector: null },
    created: true,
  })),
  findCollector: vi.fn(async (_m: number, id: number) => ({ id, name: `c${id}` })),
  findBook: vi.fn(),
  bookRanges: vi.fn(async () => [{ id: 1, bookNo: "A", startNo: 1, endNo: 50, status: "ACTIVE", collectorId: 5 }]),
  leafTaken: vi.fn(async () => null as "USED" | "VOID" | null),
});

let repo: ReturnType<typeof makeRepo>;
let ops: ReturnType<typeof makeOps>;
let service: DonorMemberService;
const own5 = { kind: "own" as const, collectorId: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  repo = makeRepo();
  ops = makeOps();
  service = new DonorMemberService(repo as unknown as DonorMemberRepository, () => NOW, vi.fn(async () => undefined), ops as unknown as DonorMemberOpsRepository);
});

describe("computeDonorActor", () => {
  const req = { tenant: { madrasa_id: 2 }, user: { id: 30 } } as unknown as Request;
  const deps = (perms: string[], collectorId: number | null = 5) => ({
    hasPermission: vi.fn(async (_r: Request, p: string) => perms.includes(p)),
    findLinkedCollectorId: vi.fn(async () => collectorId),
  });

  it("donor_member.own without read → own scope of the linked collector, no manager overrides", async () => {
    const dep = deps(["donor_member.own", "donor_member.manage"]);
    expect(await computeDonorActor(req, dep)).toEqual({ scope: { kind: "own", collectorId: 5 }, canManage: false });
    expect(dep.findLinkedCollectorId).toHaveBeenCalledWith(2, 30);
  });

  it("read → full scope (collector lookup skipped)", async () => {
    const dep = deps(["donor_member.read", "donor_member.own", "donor_member.manage"]);
    expect(await computeDonorActor(req, dep)).toEqual({ scope: { kind: "full" }, canManage: true });
    expect(dep.findLinkedCollectorId).not.toHaveBeenCalled();
  });

  it("own without a linked collector → empty own scope", async () => {
    expect((await computeDonorActor(req, deps(["donor_member.own"], null))).scope).toEqual({ kind: "own", collectorId: null });
  });
});

describe("own-scoped collector", () => {
  it("lists only own members; no linked collector lists nothing", async () => {
    const res = await service.list(2, { page: 1, pageSize: 50 }, own5);
    expect(res.items.map((i) => i.memberNo)).toEqual([101]);
    expect(res.summary.members).toBe(1);
    expect(repo.findAllMembers).toHaveBeenCalledWith(2, { collectorId: 5 });
    const none = await service.list(2, { page: 1, pageSize: 50 }, { kind: "own", collectorId: null });
    expect(none.items).toEqual([]);
  });

  it("cannot read another collector's member (404)", async () => {
    repo.findMemberByNo.mockResolvedValue(member({ memberNo: 102, collectorId: 6 }));
    await expect(service.detail(2, 102, own5)).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.statement(2, 102, own5)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("cannot collect for another collector's member", async () => {
    repo.findMemberByNo.mockResolvedValue(member({ memberNo: 102, collectorId: 6 }));
    const body = paymentBodySchema.parse({ amount: 100, fundName: "ফান্ড", categoryName: "খাত" });
    await expect(service.collect(2, 30, 102, body, { scope: own5 })).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.runTransaction).not.toHaveBeenCalled();
  });

  it("cannot reprint another collector's receipt", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...paymentRow(), member: member({ collectorId: 6 }) });
    await expect(service.receipt(2, 50, own5)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("collecting for an own member forces payment.collectorId", async () => {
    const body = paymentBodySchema.parse({ amount: 100, fundName: "ফান্ড", categoryName: "খাত", collectorId: 99 });
    await service.collect(2, 30, 101, body, { scope: own5 });
    expect(repo.createPayment).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ collectorId: 5, isCash: true }));
    expect(ops.findCollector).not.toHaveBeenCalled();
  });

  it("own scope without a linked collector cannot collect (403)", async () => {
    repo.findMemberByNo.mockResolvedValue(member({ collectorId: null }));
    // the member is not visible either → 404 first
    await expect(
      service.collect(2, 30, 101, paymentBodySchema.parse({ amount: 1, fundName: "f", categoryName: "c" }), { scope: { kind: "own", collectorId: null } }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("admin collect: collector + receipt book leaf", () => {
  const body = (o: Record<string, unknown> = {}) => paymentBodySchema.parse({ amount: 100, fundName: "ফান্ড", categoryName: "খাত", ...o });

  it("defaults to the member's collector; bKash is not cash", async () => {
    await service.collect(2, 1, 101, body({ method: "বিকাশ" }));
    expect(repo.createPayment).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ collectorId: 5, isCash: false, bookId: null }));
  });

  it("resolves the book from the leaf and stores it", async () => {
    await service.collect(2, 1, 101, body({ bookReceiptNo: 7 }));
    expect(repo.createPayment).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ bookId: 1, bookReceiptNo: 7 }));
    // re-checked inside the transaction
    expect(ops.leafTaken).toHaveBeenLastCalledWith(2, 1, 7, repo.tx);
  });

  it("rejects a leaf outside every book, a used or voided leaf", async () => {
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 77 }))).rejects.toMatchObject({ statusCode: 400 });
    ops.leafTaken.mockResolvedValueOnce("USED");
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 7 }))).rejects.toMatchObject({ statusCode: 409 });
    ops.leafTaken.mockResolvedValueOnce("VOID");
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 7 }))).rejects.toMatchObject({ statusCode: 409 });
  });

  it("a leaf taken in a race inside the transaction is a 409", async () => {
    ops.leafTaken.mockResolvedValueOnce(null).mockResolvedValueOnce("USED");
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 7 }))).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createPayment).not.toHaveBeenCalled();
  });

  it("another collector's book: 409 unless a manager forces it", async () => {
    const other = body({ bookReceiptNo: 7, collectorId: 6 });
    await expect(service.collect(2, 1, 101, other, { canManage: true })).rejects.toMatchObject({ statusCode: 409, details: expect.objectContaining({ code: "BOOK_OTHER_COLLECTOR", canForce: true }) });
    await expect(service.collect(2, 1, 101, { ...other, force: true }, { canManage: false })).rejects.toMatchObject({ statusCode: 409 });
    await service.collect(2, 1, 101, { ...other, force: true }, { canManage: true });
    expect(repo.createPayment).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ collectorId: 6, bookId: 1, bookReceiptNo: 7 }));
  });

  it("an inactive book refuses new receipts", async () => {
    ops.bookRanges.mockResolvedValueOnce([{ id: 1, bookNo: "A", startNo: 1, endNo: 50, status: "RETURNED", collectorId: 5 }]);
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 7 }))).rejects.toMatchObject({ statusCode: 400 });
  });

  it("retries the receipt number after a unique race (e.g. the leaf index) and then reports the taken leaf", async () => {
    repo.createPayment.mockRejectedValueOnce(uniqueError());
    ops.leafTaken.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce("USED");
    await expect(service.collect(2, 1, 101, body({ bookReceiptNo: 7 }))).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.runTransaction).toHaveBeenCalledTimes(2);
  });

  it("refuses deleting a payment whose cash was handed over", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...paymentRow({ handoverId: 3 }), member: member() });
    await expect(service.deletePayment(2, 1, 50)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.softDeletePayment).not.toHaveBeenCalled();
  });
});

describe("member area / collector placement", () => {
  it("unknown area text auto-creates the area; collector defaults from the area", async () => {
    await service.create(2, 1, createMemberSchema.parse({ name: "নতুন", area: "নতুন এলাকা", pledge: null }));
    expect(ops.ensureArea).toHaveBeenCalledWith(2, "নতুন এলাকা");
    expect(repo.createMember).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ area: "নতুন এলাকা", areaId: 4, collectorId: null }));
  });

  it("areaId wins and sets the denormalized name + the area's default collector", async () => {
    await service.create(2, 1, createMemberSchema.parse({ name: "নতুন", areaId: 3, area: "ভুল", pledge: null }));
    expect(ops.ensureArea).not.toHaveBeenCalled();
    expect(repo.createMember).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ area: "উত্তরা", areaId: 3, collectorId: 8 }));
  });

  it("explicit collector wins over the area default; update keeps omitted placement", async () => {
    await service.create(2, 1, createMemberSchema.parse({ name: "নতুন", areaId: 3, collectorId: 6, pledge: null }));
    expect(repo.createMember).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ collectorId: 6 }));
    await service.update(2, 1, 101, { name: "আব্দুল করিম" });
    expect(repo.updateMember).toHaveBeenCalledWith(repo.tx, 9, expect.objectContaining({ areaId: 3, area: "মিরপুর", collectorId: 5 }));
  });

  it("list/detail expose area and collector objects", async () => {
    const res = await service.list(2, { page: 1, pageSize: 50, collectorId: 6 });
    expect(res.items).toEqual([expect.objectContaining({ memberNo: 102, collector: { id: 6, name: "করিম" }, area: { id: 3, name: "মিরপুর" }, areaName: "মিরপুর" })]);
    const detail = await service.detail(2, 101);
    expect(detail).toMatchObject({ areaId: 3, area: { id: 3, name: "মিরপুর" }, collector: { id: 5, name: "রহিম" } });
  });
});
