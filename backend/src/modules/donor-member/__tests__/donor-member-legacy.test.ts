import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
vi.mock("../../../shared/config/env", () => ({ env: { nodeEnv: "test" } }));

import { logActivity } from "../../../shared/utils/activity.util";
import { DonorMemberService } from "../donor-member.service";
import type { DonorMemberRepository } from "../donor-member.repository";
import { buildStatement, splitPaymentTotals } from "../donor-member.rules";

const NOW = new Date("2026-06-15T04:00:00.000Z");
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const member = () => ({
  id: 9,
  madrasaId: 2,
  memberNo: 101,
  typeId: null,
  name: "আব্দুল করিম",
  phone: "01711000000",
  altPhone: null,
  address: null,
  area: null,
  areaId: null,
  collectorId: null,
  photoUrl: null,
  referenceName: null,
  joinDate: d("2026-01-05"),
  status: "ACTIVE",
  smsOptIn: true,
  note: null,
  createdById: 1,
  deletedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  type: null,
  areaRef: null,
  collector: null,
  pledges: [{ id: 11, amount: new Prisma.Decimal(100), frequency: "MONTHLY", startMonth: d("2026-01-01"), endMonth: null, createdAt: NOW }],
  waivers: [],
});

const payment = (o: Record<string, unknown> = {}) => ({
  id: 70,
  memberId: 9,
  amount: new Prisma.Decimal(500),
  paidOn: d("2025-03-10"),
  method: "নগদ",
  receiptNo: "I-321",
  accountId: 321,
  note: "পুরনো দান",
  collectedById: null,
  collectorId: null,
  bookId: null,
  bookReceiptNo: null,
  handoverId: null,
  isCash: false,
  source: "IMPORT",
  isLegacy: true,
  deletedAt: null,
  createdAt: NOW,
  account: { fund: "সাধারণ ফান্ড", category: "দান" },
  collector: null,
  book: null,
  ...o,
});

const makeRepo = () => ({
  findMemberByNo: vi.fn(async () => member() as unknown),
  paymentAggregates: vi.fn(async () => new Map([[9, { memberId: 9, total: 250, legacyTotal: 500, lastPaidOn: d("2026-05-02") }]])),
  listMemberPayments: vi.fn(async () => [payment(), payment({ id: 71, receiptNo: "5", accountId: 400, isLegacy: false, source: "OFFICE", amount: new Prisma.Decimal(250) })]),
  findPayment: vi.fn(),
  sumPaymentsBefore: vi.fn(async () => 0),
  softDeletePayment: vi.fn(async () => undefined),
  unlinkLegacyPayment: vi.fn(async () => 1),
  userNames: vi.fn(async () => new Map()),
});

let repo: ReturnType<typeof makeRepo>;
let service: DonorMemberService;

beforeEach(() => {
  vi.clearAllMocks();
  repo = makeRepo();
  service = new DonorMemberService(repo as unknown as DonorMemberRepository, () => NOW, vi.fn());
});

describe("legacy (IMPORT) payments - rules", () => {
  it("splitPaymentTotals separates allocatable money from legacy history", () => {
    expect(
      splitPaymentTotals([
        { isLegacy: false, amount: 100.1 },
        { isLegacy: true, amount: 0.2 },
        { isLegacy: false, amount: 0.2 },
        { isLegacy: true, amount: 49.8 },
      ]),
    ).toEqual({ total: 100.3, legacyTotal: 50 });
  });

  it("legacyPaid is reported but never allocated to periods", () => {
    const pledges = [{ amount: 100, frequency: "MONTHLY" as const, startMonth: "2026-01", endMonth: null }];
    const without = buildStatement({ pledges, waivedPeriods: [], totalPaid: 250, currentMonth: "2026-06" });
    const withLegacy = buildStatement({ pledges, waivedPeriods: [], totalPaid: 250, legacyPaid: 5000, currentMonth: "2026-06" });
    expect(withLegacy.periods).toEqual(without.periods);
    expect(withLegacy.totals).toEqual({ ...without.totals, legacyPaid: 5000 });
    expect(withLegacy.totals.totalDue).toBe(350);
    expect(withLegacy.totals.advanceBalance).toBe(0);
  });
});

describe("legacy (IMPORT) payments - service", () => {
  it("statement: legacy rows carry source + legacy, totals gain legacyPaid, dues unaffected", async () => {
    const res = await service.statement(2, 101);
    expect(res.totals).toMatchObject({ paid: 250, totalDue: 350, advanceBalance: 0, legacyPaid: 500 });
    expect(res.member.totals.legacyPaid).toBe(500);
    expect(res.payments[0]).toMatchObject({ id: 70, receiptNo: "I-321", legacy: true, source: "IMPORT", collectorId: null, handoverId: null });
    expect(res.payments[1]).toMatchObject({ id: 71, legacy: false, source: "OFFICE" });
    // Only the allocatable 250 is spread over periods (Jan + half of Feb paid).
    expect(res.periods.filter((p) => p.status === "PAID").map((p) => p.periodStart)).toEqual(["2026-01", "2026-02"]);
  });

  it("deleting a legacy payment unlinks it (hard delete) and never touches the Account row", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...payment(), member: member() });
    const res = await service.deletePayment(2, 1, 70);
    expect(repo.unlinkLegacyPayment).toHaveBeenCalledWith(2, 70);
    expect(repo.softDeletePayment).not.toHaveBeenCalled();
    expect(res).toMatchObject({ id: 70, memberNo: 101, unlinked: true });
    const details = vi.mocked(logActivity).mock.calls[0][0].details as string;
    expect(details).toContain("সংযোগ বিচ্ছিন্ন");
    expect(details).toContain("অপরিবর্তিত");
  });

  it("a normal payment is still soft-deleted together with its Account row", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...payment({ isLegacy: false, source: "OFFICE", receiptNo: "5", accountId: 400 }), member: member() });
    await service.deletePayment(2, 1, 70);
    expect(repo.softDeletePayment).toHaveBeenCalledWith(2, 70, 400);
    expect(repo.unlinkLegacyPayment).not.toHaveBeenCalled();
  });

  it("a legacy receipt covers no period", async () => {
    repo.findPayment.mockResolvedValueOnce({ ...payment(), member: member() });
    const receipt = await service.receipt(2, 70);
    expect(receipt.periodsCovered).toEqual([]);
    expect(receipt.receiptNo).toBe("I-321");
  });
});
