import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
const envMock = vi.hoisted(() => ({ nodeEnv: "production" }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));

import { logActivity } from "../../../shared/utils/activity.util";
import { coveredText, DonorMemberService } from "../donor-member.service";
import type { DonorMemberRepository } from "../donor-member.repository";
import { paymentBodySchema, createMemberSchema } from "../donor-member.dto";

const NOW = new Date("2026-06-15T04:00:00.000Z"); // 15 Jun 2026, Dhaka
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const type = (o: Record<string, unknown> = {}) => ({
  id: 4,
  name: "মাসিক দাতা",
  frequency: "MONTHLY",
  defaultAmount: new Prisma.Decimal(200),
  fundName: "সাধারণ ফান্ড",
  categoryName: "দান",
  sortOrder: 1,
  isActive: true,
  ...o,
});

const pledge = (o: Record<string, unknown> = {}) => ({
  id: 11,
  amount: new Prisma.Decimal(100),
  frequency: "MONTHLY",
  startMonth: d("2026-01-01"),
  endMonth: null as Date | null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  ...o,
});

const member = (o: Record<string, unknown> = {}) => ({
  id: 9,
  madrasaId: 2,
  memberNo: 101,
  typeId: 4,
  name: "আব্দুল করিম",
  phone: "01711000000",
  altPhone: null,
  address: "মিরপুর",
  area: "মিরপুর",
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
  type: type(),
  pledges: [pledge()],
  waivers: [] as { id: number; periodStart: Date; reason: string }[],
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
  deletedAt: null,
  createdAt: NOW,
  account: { fund: "সাধারণ ফান্ড", category: "দান" },
  ...o,
});

const uniqueError = () => new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6" });

const makeRepo = () => {
  const tx = { tag: "tx" };
  return {
    tx,
    runTransaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    listTypes: vi.fn(async () => [{ ...type(), memberCount: 0 }]),
    findType: vi.fn(async () => type()),
    findTypeByName: vi.fn(async () => null),
    maxTypeSortOrder: vi.fn(async () => 3),
    createType: vi.fn(async (data: Record<string, unknown>) => type({ id: 5, ...data, defaultAmount: new Prisma.Decimal(Number(data.defaultAmount)) })),
    updateType: vi.fn(),
    deleteType: vi.fn(),
    countMembersOfType: vi.fn(async () => 0),
    reorderTypes: vi.fn(),
    maxMemberNo: vi.fn(async () => null as number | null),
    memberNoTaken: vi.fn(async () => null as unknown),
    findMemberByNo: vi.fn(async () => member() as unknown),
    findMemberById: vi.fn(async () => member() as unknown),
    findAllMembers: vi.fn(async () => [member()] as unknown[]),
    distinctAreas: vi.fn(async () => ["মিরপুর"]),
    createMember: vi.fn(async (_tx: unknown, data: { memberNo: number }) => ({ id: 9, memberNo: data.memberNo })),
    updateMember: vi.fn(async () => ({ id: 9, memberNo: 101 })),
    softDeleteMember: vi.fn(async () => ({ count: 1 })),
    createPledge: vi.fn(async () => ({ id: 12 })),
    updatePledge: vi.fn(async () => ({ id: 11 })),
    createWaiver: vi.fn(async () => ({ id: 1 })),
    findWaiver: vi.fn(),
    deleteWaiver: vi.fn(),
    paymentAggregates: vi.fn(async () => new Map()),
    listMemberPayments: vi.fn(async () => []),
    findPayment: vi.fn(),
    sumPaymentsBefore: vi.fn(async () => 0),
    maxReceiptNo: vi.fn(async () => 0),
    createAccount: vi.fn(async () => ({ id: 77 })),
    createPayment: vi.fn(async (_tx: unknown, data: Record<string, unknown>) =>
      paymentRow({ receiptNo: data.receiptNo, amount: new Prisma.Decimal(Number(data.amount)), paidOn: data.paidOn })),
    softDeletePayment: vi.fn(async () => undefined),
    findPaymentsInRange: vi.fn(async () => []),
    sumPaymentsInRange: vi.fn(async () => 0),
    countMembersCreatedSince: vi.fn(async () => 0),
    userNames: vi.fn(async () => new Map([[1, "হিসাবরক্ষক"]])),
    findMadrasaForSms: vi.fn(async () => ({ name: "দারুল উলুম", institutionType: "MADRASA", defaultLanguage: "bn" })),
  };
};

let repo: ReturnType<typeof makeRepo>;
let sms: ReturnType<typeof vi.fn>;
let service: DonorMemberService;

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  repo = makeRepo();
  sms = vi.fn(async () => undefined);
  service = new DonorMemberService(repo as unknown as DonorMemberRepository, () => NOW, sms);
});

describe("types", () => {
  it("creates a type at the end of the order", async () => {
    await service.createType(2, 1, { name: "বাৎসরিক", frequency: "YEARLY", defaultAmount: 1200, fundName: null, categoryName: null });
    expect(repo.createType).toHaveBeenCalledWith(expect.objectContaining({ madrasaId: 2, sortOrder: 4, defaultAmount: 1200 }));
  });

  it("refuses a duplicate type name", async () => {
    repo.findTypeByName.mockResolvedValueOnce({ id: 8 } as never);
    await expect(service.createType(2, 1, { name: "x", frequency: "MONTHLY", defaultAmount: 0 } as never)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("refuses to delete a type in use (409)", async () => {
    repo.countMembersOfType.mockResolvedValueOnce(3);
    await expect(service.deleteType(2, 1, 4)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.deleteType).not.toHaveBeenCalled();
  });
});

describe("members", () => {
  it("next memberNo starts at 101 and continues from max", async () => {
    expect(await service.nextMemberNo(2)).toEqual({ memberNo: 101 });
    repo.maxMemberNo.mockResolvedValueOnce(140);
    expect(await service.nextMemberNo(2)).toEqual({ memberNo: 141 });
  });

  it("creates with the next memberNo and a pledge from the type defaults", async () => {
    repo.maxMemberNo.mockResolvedValue(120);
    const body = createMemberSchema.parse({ name: "নতুন দাতা", typeId: 4, joinDate: "2026-03-10" });
    await service.create(2, 1, body);
    expect(repo.createMember).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ memberNo: 121, status: "ACTIVE", smsOptIn: true }));
    expect(repo.createPledge).toHaveBeenCalledWith(
      repo.tx,
      expect.objectContaining({ amount: 200, frequency: "MONTHLY", startMonth: d("2026-03-01"), endMonth: null }),
    );
  });

  it("explicit pledge fields win; pledge null means none", async () => {
    await service.create(2, 1, createMemberSchema.parse({ name: "ক", typeId: 4, pledge: { amount: 500, frequency: "QUARTERLY" } }));
    expect(repo.createPledge).toHaveBeenCalledWith(
      repo.tx,
      expect.objectContaining({ amount: 500, frequency: "QUARTERLY", startMonth: d("2026-06-01") }),
    );
    repo.createPledge.mockClear();
    await service.create(2, 1, createMemberSchema.parse({ name: "খ", typeId: 4, pledge: null }));
    expect(repo.createPledge).not.toHaveBeenCalled();
  });

  it("retries the memberNo after a unique race", async () => {
    repo.maxMemberNo.mockResolvedValueOnce(101).mockResolvedValueOnce(102);
    repo.createMember.mockRejectedValueOnce(uniqueError());
    await service.create(2, 1, createMemberSchema.parse({ name: "গ", pledge: null }));
    expect(repo.createMember).toHaveBeenCalledTimes(2);
    expect(repo.createMember.mock.calls[1][1]).toMatchObject({ memberNo: 103 });
  });

  it("refuses a taken memberNo", async () => {
    repo.memberNoTaken.mockResolvedValueOnce({ id: 3, deletedAt: null });
    await expect(service.create(2, 1, createMemberSchema.parse({ name: "ঘ", memberNo: 105 }))).rejects.toMatchObject({ statusCode: 409 });
  });

  it("leaving ACTIVE closes the open pledge at the current month", async () => {
    await service.update(2, 1, 101, { name: "আব্দুল করিম", status: "DECEASED" });
    expect(repo.updatePledge).toHaveBeenCalledWith(repo.tx, 11, { endMonth: d("2026-06-01") });
    expect(repo.updateMember).toHaveBeenCalledWith(repo.tx, 9, expect.objectContaining({ status: "DECEASED", phone: "01711000000" }));
    expect(vi.mocked(logActivity).mock.calls[0][0].details).toContain("অবস্থা: সক্রিয় → মৃত");
  });

  it("detail returns totals from the pledge history and payments", async () => {
    repo.paymentAggregates.mockResolvedValueOnce(new Map([[9, { memberId: 9, total: 250, lastPaidOn: d("2026-05-02") }]]));
    const res = await service.detail(2, 101);
    expect(res.totals).toEqual({ pledged: 600, paid: 250, waived: 0, totalDue: 350, advanceBalance: 0, legacyPaid: 0 });
    expect(res.currentPledge).toMatchObject({ id: 11, amount: 100, startMonth: "2026-01", endMonth: null });
    expect(res.lastPaidOn).toBe("2026-05-02");
  });

  it("404s for an unknown memberNo", async () => {
    repo.findMemberByNo.mockResolvedValueOnce(null);
    await expect(service.detail(2, 999)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("list filters by due and searches name / memberNo / phone only", async () => {
    repo.findAllMembers.mockResolvedValue([
      member(),
      member({ id: 10, memberNo: 102, name: "রহিম", phone: "01822", address: "করিমগঞ্জ", pledges: [] }),
    ]);
    const due = await service.list(2, { page: 1, pageSize: 50, due: "only" });
    expect(due.items.map((i) => i.memberNo)).toEqual([101]);
    expect(due.summary).toEqual({ members: 2, active: 2, totalDue: 600 });

    const byNo = await service.list(2, { page: 1, pageSize: 50, search: "১০২" });
    expect(byNo.items.map((i) => i.memberNo)).toEqual([102]);
    const byPhone = await service.list(2, { page: 1, pageSize: 50, search: "01711" });
    expect(byPhone.items.map((i) => i.memberNo)).toEqual([101]);
    // address is not searched
    const byAddress = await service.list(2, { page: 1, pageSize: 50, search: "করিমগঞ্জ" });
    expect(byAddress.total).toBe(0);
  });
});

describe("pledge change", () => {
  it("closes the open pledge and inserts the new one", async () => {
    await service.changePledge(2, 1, 101, { amount: 150, frequency: "MONTHLY", startMonth: "2026-07" });
    expect(repo.updatePledge).toHaveBeenCalledWith(repo.tx, 11, { endMonth: d("2026-06-01") });
    expect(repo.createPledge).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ amount: 150, startMonth: d("2026-07-01"), endMonth: null }));
  });

  it("replaces the open pledge when the new one starts on/before it", async () => {
    await service.changePledge(2, 1, 101, { amount: 150, frequency: "YEARLY", startMonth: "2025-12" });
    expect(repo.updatePledge).toHaveBeenCalledWith(repo.tx, 11, expect.objectContaining({ amount: 150, frequency: "YEARLY", startMonth: d("2025-12-01") }));
    expect(repo.createPledge).not.toHaveBeenCalled();
  });

  it("refuses for a non-active member", async () => {
    repo.findMemberByNo.mockResolvedValueOnce(member({ status: "INACTIVE" }));
    await expect(service.changePledge(2, 1, 101, { amount: 1, frequency: "MONTHLY", startMonth: "2026-07" })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("waivers", () => {
  it("only waives an accrued period", async () => {
    await expect(service.addWaiver(2, 1, 101, { periodStart: "2026-09", reason: "x" })).rejects.toMatchObject({ statusCode: 400 });
    await service.addWaiver(2, 1, 101, { periodStart: "2026-02", reason: "অসুস্থতা" });
    expect(repo.createWaiver).toHaveBeenCalledWith(expect.objectContaining({ memberId: 9, periodStart: d("2026-02-01"), reason: "অসুস্থতা" }));
  });

  it("409 when already waived", async () => {
    repo.createWaiver.mockRejectedValueOnce(uniqueError());
    await expect(service.addWaiver(2, 1, 101, { periodStart: "2026-02", reason: "x" })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("payments", () => {
  it("creates the accounts income row in the same transaction and returns the receipt", async () => {
    repo.paymentAggregates.mockResolvedValue(new Map([[9, { memberId: 9, total: 250, lastPaidOn: null }]]));
    repo.maxReceiptNo.mockResolvedValueOnce(41);
    const body = paymentBodySchema.parse({ amount: 300, method: "নগদ", sendSms: true });
    const res = await service.collect(2, 1, 101, body);

    expect(repo.createAccount).toHaveBeenCalledWith(
      repo.tx,
      expect.objectContaining({
        madrasaId: 2,
        type: "income",
        amount: 300,
        fund: "সাধারণ ফান্ড",
        category: "দান",
        donorName: "আব্দুল করিম",
        mobile: "01711000000",
        address: "মিরপুর",
        receiptNo: "DM-42",
        paymentMethod: "নগদ",
        entryDate: d("2026-06-15"),
      }),
    );
    expect(repo.createAccount.mock.calls[0][1].description).toMatch(/^দাতা সদস্য চাঁদা — সদস্য নং 101 \(/);
    expect(repo.createPayment).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ receiptNo: "42", accountId: 77, memberId: 9 }));
    // 250 paid before covers Jan, Feb, half Mar; 300 more → rest of Mar, Apr, May, half Jun.
    expect(res.receipt.periodsCovered).toEqual(["2026-03", "2026-04", "2026-05", "2026-06"]);
    expect(res.receipt).toMatchObject({ receiptNo: "42", amount: 300, totalDueAfter: 50, advanceAfter: 0, fundName: "সাধারণ ফান্ড" });
    expect(res.receipt.member).toEqual({ memberNo: 101, name: "আব্দুল করিম", phone: "01711000000", address: "মিরপুর" });
    expect(res.smsQueued).toBe(true);
    await vi.waitFor(() => expect(sms).toHaveBeenCalledTimes(1));
    expect(sms.mock.calls[0][2]).toBe("01711000000");
    expect(sms.mock.calls[0][3]).toContain("300 টাকা");
    expect(sms.mock.calls[0][3]).toContain("রসিদ নং 42");
  });

  it("requires a fund and category when the type has none", async () => {
    repo.findMemberByNo.mockResolvedValueOnce(member({ type: type({ fundName: null, categoryName: null }) }));
    await expect(service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100 }))).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.runTransaction).not.toHaveBeenCalled();
  });

  it("body fund/category override the type", async () => {
    await service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100, fundName: "মসজিদ ফান্ড", categoryName: "নির্মাণ" }));
    expect(repo.createAccount).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ fund: "মসজিদ ফান্ড", category: "নির্মাণ" }));
  });

  it("retries the receipt number after a unique race", async () => {
    repo.maxReceiptNo.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    repo.createPayment.mockRejectedValueOnce(uniqueError());
    const res = await service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100 }));
    expect(repo.runTransaction).toHaveBeenCalledTimes(2);
    expect(res.payment.receiptNo).toBe("2");
  });

  it("no SMS unless asked, opted in and with a phone; never outside production", async () => {
    await service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100 }));
    repo.findMemberByNo.mockResolvedValueOnce(member({ smsOptIn: false }));
    await service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100, sendSms: true }));
    envMock.nodeEnv = "development";
    const res = await service.collect(2, 1, 101, paymentBodySchema.parse({ amount: 100, sendSms: true }));
    expect(res.smsQueued).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(sms).not.toHaveBeenCalled();
  });

  it("reprints a receipt as of the original payment", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...paymentRow(), member: member() });
    repo.sumPaymentsBefore.mockResolvedValueOnce(250);
    const receipt = await service.receipt(2, 50);
    expect(repo.sumPaymentsBefore).toHaveBeenCalledWith(2, 9, expect.objectContaining({ id: 50 }));
    expect(receipt.periodsCovered).toEqual(["2026-03", "2026-04", "2026-05", "2026-06"]);
    expect(receipt.collectedByName).toBe("হিসাবরক্ষক");
  });

  it("deleting a payment soft-deletes its ledger row too", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...paymentRow(), member: member() });
    await service.deletePayment(2, 1, 50);
    expect(repo.softDeletePayment).toHaveBeenCalledWith(2, 50, 77);
  });
});

describe("reports", () => {
  it("dues report honours minMonths", async () => {
    repo.paymentAggregates.mockResolvedValue(new Map([[9, { memberId: 9, total: 400, lastPaidOn: d("2026-04-01") }]]));
    const res = await service.duesReport(2, {});
    expect(res.rows).toEqual([expect.objectContaining({ memberNo: 101, dueMonths: 2, totalDue: 200, lastPaidOn: "2026-04-01" })]);
    expect((await service.duesReport(2, { minMonths: 3 })).rows).toEqual([]);
  });

  it("collection report groups by month", async () => {
    repo.findPaymentsInRange.mockResolvedValueOnce([
      { id: 1, amount: new Prisma.Decimal(100), paidOn: d("2026-05-03"), method: null, receiptNo: "1", member: { memberNo: 101, name: "ক", area: null, typeId: null, type: null } },
      { id: 2, amount: new Prisma.Decimal(50), paidOn: d("2026-05-20"), method: null, receiptNo: "2", member: { memberNo: 101, name: "ক", area: null, typeId: null, type: null } },
      { id: 3, amount: new Prisma.Decimal(70), paidOn: d("2026-06-01"), method: null, receiptNo: "3", member: { memberNo: 102, name: "খ", area: "x", typeId: 4, type: { name: "t" } } },
    ] as never);
    repo.sumPaymentsInRange.mockResolvedValueOnce(220);
    const res = await service.collectionReport(2, { from: "2026-05-01", to: "2026-06-30", groupBy: "month" });
    expect(res.rows).toEqual([
      { key: "2026-05", label: "মে ২০২৬", count: 2, amount: 150 },
      { key: "2026-06", label: "জুন ২০২৬", count: 1, amount: 70 },
    ]);
    expect(res.total).toBe(220);
    expect(res.payments).toHaveLength(3);
  });

  it("summary: this month's target from active open pledges", async () => {
    repo.findAllMembers.mockResolvedValueOnce([member(), member({ id: 10, memberNo: 102, status: "INACTIVE" })]);
    repo.sumPaymentsInRange.mockResolvedValueOnce(80);
    const res = await service.summary(2);
    expect(res).toMatchObject({ month: "2026-06", activeMembers: 1, monthTarget: 100, monthCollected: 80, totalDue: 1200 });
  });
});

describe("coveredText", () => {
  it("lists up to three periods, else a range", () => {
    expect(coveredText([])).toBe("অগ্রিম");
    expect(coveredText([{ label: "ক" }, { label: "খ" }])).toBe("ক, খ");
    expect(coveredText([{ label: "ক" }, { label: "খ" }, { label: "গ" }, { label: "ঘ" }])).toBe("ক – ঘ (৪টি)");
  });
});
