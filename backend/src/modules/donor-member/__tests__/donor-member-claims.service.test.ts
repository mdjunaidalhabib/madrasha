import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
const envMock = vi.hoisted(() => ({ nodeEnv: "production" }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));

import { logActivity } from "../../../shared/utils/activity.util";
import { claimNote, DonorMemberClaimsService } from "../donor-member-claims.service";
import type { DonorMemberClaimsRepository } from "../donor-member-claims.repository";
import { approveClaimSchema, rejectClaimSchema } from "../donor-member-claims.dto";
import { DonorMemberService } from "../donor-member.service";
import type { DonorMemberRepository } from "../donor-member.repository";

const NOW = new Date("2026-06-15T04:00:00.000Z");
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const claim = (o: Record<string, unknown> = {}) => ({
  id: 3,
  memberId: 9,
  amount: new Prisma.Decimal(500),
  method: "bkash",
  senderNumber: "01800000000",
  trxId: "ABC123",
  paidOn: d("2026-06-14"),
  note: null,
  status: "PENDING",
  reviewedById: null as number | null,
  reviewedAt: null as Date | null,
  rejectReason: null as string | null,
  paymentId: null as number | null,
  submittedPhone: "01711223344",
  createdAt: NOW,
  member: { id: 9, memberNo: 101, name: "করিম", phone: "01711223344", altPhone: null, smsOptIn: true, deletedAt: null, status: "ACTIVE" },
  payment: null as null | { id: number; receiptNo: string; deletedAt: Date | null },
  ...o,
});

const makeRepo = () => {
  const tx = { tag: "tx" };
  return {
    tx,
    list: vi.fn(async () => ({ rows: [claim({ status: "APPROVED", reviewedById: 1, paymentId: 50, payment: { id: 50, receiptNo: "42", deletedAt: null } })], total: 1 })),
    counts: vi.fn(async () => ({ PENDING: 2, APPROVED: 1, REJECTED: 0 })),
    pendingCount: vi.fn(async () => 2),
    find: vi.fn(async () => claim() as any),
    markApproved: vi.fn(async () => true),
    markRejected: vi.fn(async () => true),
    userNames: vi.fn(async () => new Map([[1, "হিসাবরক্ষক"]])),
    findMadrasaForSms: vi.fn(async () => ({ name: "দারুল উলুম", institutionType: "MADRASA", defaultLanguage: "bn" })),
  };
};

const collectResult = { payment: { id: 50, receiptNo: "42" }, receipt: { receiptNo: "42", amount: 500 }, smsQueued: false };

let repo: ReturnType<typeof makeRepo>;
let collect: ReturnType<typeof vi.fn>;
let sms: ReturnType<typeof vi.fn>;
let prod: boolean;
let service: DonorMemberClaimsService;

beforeEach(() => {
  vi.clearAllMocks();
  repo = makeRepo();
  collect = vi.fn(async (_m, _u, _n, _b, _a, options: { onCreated?: (tx: unknown, p: unknown) => Promise<void> }) => {
    await options.onCreated?.(repo.tx, { id: 50 });
    return collectResult;
  });
  sms = vi.fn(async () => undefined);
  prod = true;
  service = new DonorMemberClaimsService(repo as unknown as DonorMemberClaimsRepository, { collect } as any, sms, () => prod);
});

describe("claims list", () => {
  it("maps member, reviewer, receipt and counts", async () => {
    const res = await service.list(2, { status: "APPROVED", page: 1, pageSize: 50 });
    expect(repo.list).toHaveBeenCalledWith(2, "APPROVED", 0, 50);
    expect(res).toMatchObject({ total: 1, pendingCount: 2, counts: { PENDING: 2, APPROVED: 1, REJECTED: 0 } });
    expect(res.items[0]).toMatchObject({
      id: 3,
      member: { memberNo: 101, name: "করিম", phone: "01711223344" },
      amount: 500,
      paidOn: "2026-06-14",
      reviewedByName: "হিসাবরক্ষক",
      receiptNo: "42",
      paymentId: 50,
    });
  });
});

describe("approve", () => {
  it("collects through the normal logic as PORTAL and flips the claim in the same transaction", async () => {
    const res = await service.approve(2, 1, 3, approveClaimSchema.parse({ sendSms: true, fundName: "সাধারণ ফান্ড", categoryName: "দান" }));
    const [madrasaId, userId, memberNo, body, actor, options] = collect.mock.calls[0];
    expect([madrasaId, userId, memberNo]).toEqual([2, 1, 101]);
    expect(body).toMatchObject({ amount: 500, paidOn: "2026-06-14", method: "bkash", collectorId: null, bookReceiptNo: null, sendSms: true, fundName: "সাধারণ ফান্ড" });
    expect(body.note).toBe("অনলাইন আবেদন — বিকাশ, TrxID ABC123, প্রেরক 01800000000");
    expect(actor).toEqual({ scope: { kind: "full" }, canManage: false });
    expect(options.source).toBe("PORTAL");
    expect(repo.markApproved).toHaveBeenCalledWith(repo.tx, 2, 3, 50, 1);
    expect(res.receipt).toEqual(collectResult.receipt);
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ entity: "donor-members/claims/approve", entity_id: 3 }));
  });

  it("admin may correct amount/date", async () => {
    await service.approve(2, 1, 3, approveClaimSchema.parse({ amount: 450, paidOn: "2026-06-13" }));
    expect(collect.mock.calls[0][3]).toMatchObject({ amount: 450, paidOn: "2026-06-13" });
  });

  it("only PENDING claims; a lost race rolls the payment back (409)", async () => {
    repo.find.mockResolvedValueOnce(claim({ status: "APPROVED" }));
    await expect(service.approve(2, 1, 3, approveClaimSchema.parse({}))).rejects.toMatchObject({ statusCode: 409 });
    expect(collect).not.toHaveBeenCalled();

    repo.markApproved.mockResolvedValueOnce(false);
    await expect(service.approve(2, 1, 3, approveClaimSchema.parse({}))).rejects.toMatchObject({ statusCode: 409, details: { code: "CLAIM_NOT_PENDING" } });
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("404 for a missing claim or a deleted member", async () => {
    repo.find.mockResolvedValueOnce(null);
    await expect(service.approve(2, 1, 3, approveClaimSchema.parse({}))).rejects.toMatchObject({ statusCode: 404 });
    repo.find.mockResolvedValueOnce(claim({ member: { ...claim().member, deletedAt: NOW } }));
    await expect(service.approve(2, 1, 3, approveClaimSchema.parse({}))).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("reject", () => {
  it("rejects with a reason and optional SMS (production only)", async () => {
    const res = await service.reject(2, 1, 3, rejectClaimSchema.parse({ reason: "TrxID মেলেনি", sendSms: true }));
    expect(repo.markRejected).toHaveBeenCalledWith(2, 3, "TrxID মেলেনি", 1);
    expect(res.smsQueued).toBe(true);
    await vi.waitFor(() => expect(sms).toHaveBeenCalled());
    expect(sms.mock.calls[0][2]).toBe("01711223344");
    expect(sms.mock.calls[0][3]).toMatch(/^দারুল উলুম: .*TrxID মেলেনি/);

    prod = false;
    sms.mockClear();
    await service.reject(2, 1, 3, rejectClaimSchema.parse({ reason: "ভুল", sendSms: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(sms).not.toHaveBeenCalled();
  });

  it("no SMS when the member opted out; 409 when already reviewed", async () => {
    repo.find.mockResolvedValueOnce(claim({ member: { ...claim().member, smsOptIn: false } }));
    expect((await service.reject(2, 1, 3, rejectClaimSchema.parse({ reason: "x", sendSms: true }))).smsQueued).toBe(false);
    repo.markRejected.mockResolvedValueOnce(false);
    await expect(service.reject(2, 1, 3, rejectClaimSchema.parse({ reason: "x" }))).rejects.toMatchObject({ statusCode: 409 });
    expect(rejectClaimSchema.safeParse({ reason: "  " }).success).toBe(false);
  });
});

describe("claimNote", () => {
  it("method / TrxID / sender / member note", () => {
    expect(claimNote({ method: "other", trxId: null, senderNumber: null, note: "হাতে দিয়েছি" })).toBe("অনলাইন আবেদন — অন্যান্য, সদস্যের নোট: হাতে দিয়েছি");
  });
});

/* ================= the collect `source` option (DonorMemberService) ================= */

describe("DonorMemberService.collect with source PORTAL", () => {
  const member = {
    id: 9,
    madrasaId: 2,
    memberNo: 101,
    typeId: 4,
    name: "করিম",
    phone: "01711223344",
    altPhone: null,
    address: null,
    area: null,
    areaId: null,
    areaRef: null,
    collectorId: 5,
    collector: { id: 5, name: "রহিম" },
    photoUrl: null,
    referenceName: null,
    joinDate: null,
    status: "ACTIVE",
    smsOptIn: true,
    note: null,
    createdAt: NOW,
    updatedAt: NOW,
    type: { id: 4, name: "মাসিক", frequency: "MONTHLY", defaultAmount: new Prisma.Decimal(100), fundName: "সাধারণ ফান্ড", categoryName: "দান", sortOrder: 1, isActive: true },
    pledges: [{ id: 1, amount: new Prisma.Decimal(100), frequency: "MONTHLY", startMonth: d("2026-01-01"), endMonth: null, createdAt: NOW }],
    waivers: [],
  };
  const makeMemberRepo = () => {
    const tx = { tag: "tx" };
    return {
      tx,
      runTransaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
      findMemberByNo: vi.fn(async () => member),
      paymentAggregates: vi.fn(async () => new Map()),
      maxReceiptNo: vi.fn(async () => 0),
      createAccount: vi.fn(async () => ({ id: 77 })),
      createPayment: vi.fn(async (_tx: unknown, data: Record<string, unknown>) => ({
        id: 50,
        memberId: 9,
        amount: new Prisma.Decimal(Number(data.amount)),
        paidOn: data.paidOn,
        method: data.method,
        receiptNo: data.receiptNo,
        accountId: 77,
        note: data.note,
        collectedById: 1,
        collectorId: data.collectorId,
        bookId: null,
        bookReceiptNo: null,
        handoverId: null,
        isCash: data.isCash,
        source: data.source,
        isLegacy: false,
        deletedAt: null,
        createdAt: NOW,
        account: { fund: "সাধারণ ফান্ড", category: "দান" },
        collector: null,
        book: null,
      })),
      userNames: vi.fn(async () => new Map([[1, "হিসাবরক্ষক"]])),
      findMadrasaForSms: vi.fn(async () => null),
    };
  };

  it("stores source PORTAL, never cash, no collector, and runs onCreated inside the transaction", async () => {
    const memberRepo = makeMemberRepo();
    const svc = new DonorMemberService(memberRepo as unknown as DonorMemberRepository, () => NOW, vi.fn());
    const onCreated = vi.fn(async () => undefined);
    await svc.collect(
      2,
      1,
      101,
      { amount: 500, paidOn: "2026-06-14", method: "nagad", note: "অনলাইন আবেদন", fundName: null, categoryName: null, sendSms: false, collectorId: null, bookId: null, bookReceiptNo: null, force: false },
      {},
      { source: "PORTAL", onCreated },
    );
    expect(memberRepo.createPayment).toHaveBeenCalledWith(memberRepo.tx, expect.objectContaining({ source: "PORTAL", isCash: false, collectorId: null, method: "nagad" }));
    expect(onCreated).toHaveBeenCalledWith(memberRepo.tx, expect.objectContaining({ id: 50 }));
  });

  it("defaults to OFFICE (cash detection unchanged)", async () => {
    const memberRepo = makeMemberRepo();
    const svc = new DonorMemberService(memberRepo as unknown as DonorMemberRepository, () => NOW, vi.fn());
    await svc.collect(2, 1, 101, { amount: 100, method: "নগদ", note: null, fundName: null, categoryName: null, sendSms: false, collectorId: null, bookId: null, bookReceiptNo: null, force: false });
    expect(memberRepo.createPayment).toHaveBeenCalledWith(memberRepo.tx, expect.objectContaining({ source: "OFFICE", isCash: true }));
  });

  it("an onCreated failure aborts the collect", async () => {
    const memberRepo = makeMemberRepo();
    const svc = new DonorMemberService(memberRepo as unknown as DonorMemberRepository, () => NOW, vi.fn());
    await expect(
      svc.collect(2, 1, 101, { amount: 100, method: "bkash", note: null, fundName: null, categoryName: null, sendSms: false, collectorId: null, bookId: null, bookReceiptNo: null, force: false }, {}, {
        source: "PORTAL",
        onCreated: async () => {
          throw new Error("race");
        },
      }),
    ).rejects.toThrow("race");
  });
});
