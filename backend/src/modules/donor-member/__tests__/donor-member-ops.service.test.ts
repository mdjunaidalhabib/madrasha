import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
vi.mock("../../billing/billing.service", () => ({ billingService: { getSubscriptionSummary: vi.fn() } }));
const envMock = vi.hoisted(() => ({ nodeEnv: "production" }));
vi.mock("../../../shared/config/env", () => ({ env: envMock }));

import { logActivity } from "../../../shared/utils/activity.util";
import { DonorMemberOpsService } from "../donor-member-ops.service";
import type { DonorMemberOpsRepository } from "../donor-member-ops.repository";
import type { DonorMemberService } from "../donor-member.service";
import { DonorMemberReminderJob } from "../donor-member-reminder.job";
import { receiptBookBodySchema } from "../donor-member-ops.dto";

const NOW = new Date("2026-06-15T04:00:00.000Z"); // 15 Jun 2026 10:00 Dhaka
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const collector = (o: Record<string, unknown> = {}) => ({
  id: 5,
  name: "রহিম",
  phone: "018",
  userId: null,
  isActive: true,
  note: null,
  createdAt: NOW,
  user: null,
  ...o,
});

const book = (o: Record<string, unknown> = {}) => ({
  id: 1,
  bookNo: "A",
  startNo: 1,
  endNo: 50,
  collectorId: 5,
  issuedOn: null,
  status: "ACTIVE",
  note: null,
  createdAt: NOW,
  collector: { id: 5, name: "রহিম" },
  ...o,
});

const computed = (o: Record<string, unknown> = {}, statement: Record<string, unknown> = {}) => ({
  member: { id: 9, memberNo: 101, name: "করিম", phone: "01711", status: "ACTIVE", smsOptIn: true, collectorId: 5, ...o },
  agg: undefined,
  statement: { totals: { totalDue: 300, advanceBalance: 0 }, dueCount: 3, periods: [], ...statement },
});

const makeRepo = () => {
  const tx = { tag: "tx" };
  return {
    tx,
    runTransaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    listAreas: vi.fn(async () => []),
    findArea: vi.fn(async () => ({ id: 3, name: "মিরপুর", defaultCollectorId: null, sortOrder: 1, isActive: true, defaultCollector: null })),
    findAreaByName: vi.fn(async () => null as unknown),
    maxAreaSortOrder: vi.fn(async () => 2),
    createArea: vi.fn(async (data: Record<string, unknown>) => ({ id: 4, defaultCollector: null, isActive: true, ...data })),
    updateArea: vi.fn(async (_m: number, id: number, data: Record<string, unknown>) => ({
      row: { id, defaultCollectorId: null, sortOrder: 1, isActive: true, defaultCollector: null, ...data },
      renamedMembers: 4,
    })),
    deleteArea: vi.fn(),
    countMembersOfArea: vi.fn(async () => 0),
    findCollector: vi.fn(async () => collector() as unknown),
    findCollectorByUser: vi.fn(async () => null as unknown),
    findUser: vi.fn(async () => ({ id: 30, name: "আদায়কারী ইউজার" })),
    createCollector: vi.fn(async (data: Record<string, unknown>) => collector({ id: 7, ...data })),
    countPaymentsOfCollector: vi.fn(async () => 0),
    deleteCollector: vi.fn(),
    collectorCash: vi.fn(async () => ({ amount: 0, count: 0 })),
    findPaymentsForHandover: vi.fn(async () => [] as unknown[]),
    maxHandoverNo: vi.fn(async () => 4),
    createHandover: vi.fn(async (_tx: unknown, data: { handoverNo: number }) => ({ id: 40, handoverNo: data.handoverNo })),
    markPaymentsHanded: vi.fn(async (_tx: unknown, _m: number, _c: number, ids: number[]) => ({ count: ids.length })),
    findHandover: vi.fn(async () => ({
      id: 40, handoverNo: 5, collectorId: 5, amount: new Prisma.Decimal(150), handedOn: d("2026-06-15"), receivedById: 1, note: null,
      createdAt: NOW, deletedAt: null, collector: { id: 5, name: "রহিম", phone: "018" }, _count: { payments: 2 },
    })),
    findHandoverPayments: vi.fn(async () => []),
    softDeleteHandover: vi.fn(async () => 2 as number | null),
    bookRanges: vi.fn(async () => [book()]),
    findBookByNo: vi.fn(async () => null as unknown),
    findBook: vi.fn(async () => book() as unknown),
    createBook: vi.fn(async (data: Record<string, unknown>) => book({ id: 2, collector: null, ...data })),
    updateBook: vi.fn(),
    countLivePaymentsOfBook: vi.fn(async () => 0),
    deleteBook: vi.fn(),
    leafUsage: vi.fn(async () => ({ payments: new Map<number, number[]>(), voids: new Map<number, number[]>() })),
    leafTaken: vi.fn(async () => null as "USED" | "VOID" | null),
    createVoid: vi.fn(async (data: Record<string, unknown>) => ({ id: 1, leafNo: data.leafNo, reason: data.reason })),
    findReminderSetting: vi.fn(async () => null as unknown),
    upsertReminderSetting: vi.fn(),
    upsertManualReminder: vi.fn(),
    claimAutoReminder: vi.fn(async () => 77 as number | null),
    finishReminderLog: vi.fn(),
    autoRemindedMemberIds: vi.fn(async () => new Set<number>()),
    findAutoReminderSettings: vi.fn(async () => [] as unknown[]),
  };
};

const makeMembers = () => ({
  computeAll: vi.fn(async () => [computed()] as unknown[]),
  userNames: vi.fn(async () => new Map([[1, "অ্যাডমিন"]])),
  madrasaForSms: vi.fn(async () => ({ name: "দারুল উলুম", institutionType: "MADRASA", defaultLanguage: "bn" })),
});

let repo: ReturnType<typeof makeRepo>;
let members: ReturnType<typeof makeMembers>;
let sender: ReturnType<typeof vi.fn>;
let service: DonorMemberOpsService;

beforeEach(() => {
  vi.clearAllMocks();
  envMock.nodeEnv = "production";
  repo = makeRepo();
  members = makeMembers();
  sender = vi.fn(async () => ({ ok: true }));
  service = new DonorMemberOpsService(repo as unknown as DonorMemberOpsRepository, members as unknown as DonorMemberService, () => NOW, sender);
});

describe("areas", () => {
  it("creates at the end of the order; duplicate name is a 409", async () => {
    await service.createArea(2, 1, { name: "উত্তরা" });
    expect(repo.createArea).toHaveBeenCalledWith(expect.objectContaining({ name: "উত্তরা", sortOrder: 3 }));
    repo.findAreaByName.mockResolvedValueOnce({ id: 9 });
    await expect(service.createArea(2, 1, { name: "উত্তরা" })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rename syncs the members' area text and logs old → new", async () => {
    await service.updateArea(2, 1, 3, { name: "মিরপুর-১০" });
    expect(repo.updateArea).toHaveBeenCalledWith(2, 3, expect.objectContaining({ name: "মিরপুর-১০" }), "মিরপুর-১০");
    const details = vi.mocked(logActivity).mock.calls[0][0].details as string;
    expect(details).toContain("নাম: মিরপুর → মিরপুর-১০");
    expect(details).toContain("৪ জন সদস্যের এলাকার নাম আপডেট");
  });

  it("refuses to delete an area with members", async () => {
    repo.countMembersOfArea.mockResolvedValueOnce(2);
    await expect(service.deleteArea(2, 1, 3)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.deleteArea).not.toHaveBeenCalled();
  });
});

describe("collectors", () => {
  it("a user can be linked to only one collector", async () => {
    repo.findCollectorByUser.mockResolvedValueOnce(collector({ id: 6, name: "অন্য" }));
    await expect(service.createCollector(2, 1, { name: "নতুন", userId: 30 })).rejects.toMatchObject({ statusCode: 409 });
    await service.createCollector(2, 1, { name: "নতুন", userId: 30 });
    expect(repo.createCollector).toHaveBeenCalledWith(expect.objectContaining({ userId: 30 }));
  });

  it("a collector with payments cannot be deleted", async () => {
    repo.countPaymentsOfCollector.mockResolvedValueOnce(3);
    await expect(service.deleteCollector(2, 1, 5)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.deleteCollector).not.toHaveBeenCalled();
  });

  it("my collector card is empty for an unlinked user", async () => {
    expect(await service.myCollector(2, 30)).toMatchObject({ collector: null, memberCount: 0, cashInHand: 0 });
  });
});

describe("handover", () => {
  const pay = (o: Record<string, unknown>) => ({ id: 1, collectorId: 5, isCash: true, handoverId: null, deletedAt: null, amount: new Prisma.Decimal(100), ...o });

  it("marks exactly the chosen pending cash payments and sums them", async () => {
    repo.findPaymentsForHandover.mockResolvedValueOnce([pay({}), pay({ id: 2, amount: new Prisma.Decimal(50) })]);
    await service.createHandover(2, 1, 5, { paymentIds: [1, 2], handedOn: "2026-06-15" });
    expect(repo.createHandover).toHaveBeenCalledWith(repo.tx, expect.objectContaining({ collectorId: 5, handoverNo: 5, amount: 150, receivedById: 1 }));
    expect(repo.markPaymentsHanded).toHaveBeenCalledWith(repo.tx, 2, 5, [1, 2], 40);
  });

  it("409 when a payment is foreign / already handed over", async () => {
    repo.findPaymentsForHandover.mockResolvedValueOnce([pay({ handoverId: 3 })]);
    await expect(service.createHandover(2, 1, 5, { paymentIds: [1] })).rejects.toMatchObject({ statusCode: 409 });
    repo.findPaymentsForHandover.mockResolvedValueOnce([pay({ collectorId: 6 })]);
    await expect(service.createHandover(2, 1, 5, { paymentIds: [1] })).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createHandover).not.toHaveBeenCalled();
  });

  it("a concurrent hand-over (conditional update short) rolls back with 409", async () => {
    repo.findPaymentsForHandover.mockResolvedValueOnce([pay({}), pay({ id: 2 })]);
    repo.markPaymentsHanded.mockResolvedValueOnce({ count: 1 });
    await expect(service.createHandover(2, 1, 5, { paymentIds: [1, 2] })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("cancel releases the payments", async () => {
    await service.deleteHandover(2, 1, 40);
    expect(repo.softDeleteHandover).toHaveBeenCalledWith(2, 40);
    expect(vi.mocked(logActivity).mock.calls[0][0].details).toContain("২টি রসিদ");
  });
});

describe("receipt books", () => {
  it("overlapping active ranges are refused", async () => {
    await expect(service.createBook(2, 1, receiptBookBodySchema.parse({ bookNo: "B", startNo: 40, endNo: 90 }))).rejects.toMatchObject({ statusCode: 400 });
    await service.createBook(2, 1, receiptBookBodySchema.parse({ bookNo: "B", startNo: 51, endNo: 100 }));
    expect(repo.createBook).toHaveBeenCalled();
  });

  it("end below start fails validation", () => {
    expect(receiptBookBodySchema.safeParse({ bookNo: "B", startNo: 10, endNo: 5 }).success).toBe(false);
  });

  it("a book with used leaves cannot be deleted", async () => {
    repo.countLivePaymentsOfBook.mockResolvedValueOnce(1);
    await expect(service.deleteBook(2, 1, 1)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("used leaf cannot be voided; out of range is 400", async () => {
    repo.leafTaken.mockResolvedValueOnce("USED");
    await expect(service.addVoid(2, 1, 1, { leafNo: 3, reason: "ছিঁড়ে গেছে" })).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.addVoid(2, 1, 1, { leafNo: 300, reason: "x" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("own scope lists only the collector's books", async () => {
    const listBooks = vi.fn(async () => [book()]);
    (repo as unknown as { listBooks: typeof listBooks }).listBooks = listBooks;
    await service.listBooks(2, { kind: "own", collectorId: 5 });
    expect(listBooks).toHaveBeenCalledWith(2, { collectorId: 5 });
    expect(await service.listBooks(2, { kind: "own", collectorId: null })).toEqual([]);
  });
});

describe("reminders", () => {
  it("preview renders eligible members and reports skips", async () => {
    members.computeAll.mockResolvedValueOnce([
      computed(),
      computed({ id: 10, memberNo: 102, phone: null }),
      computed({ id: 11, memberNo: 103, smsOptIn: false }),
      computed({ id: 12, memberNo: 104 }, { totals: { totalDue: 0 }, dueCount: 0 }),
    ]);
    const res = await service.previewReminders(2, {});
    expect(res.recipients).toEqual([expect.objectContaining({ memberNo: 101, due: 300, months: 3, text: expect.stringContaining("৳300") })]);
    expect(res.skipped.map((s) => [s.memberNo, s.reason])).toEqual([
      [102, "NO_PHONE"],
      [103, "SMS_OFF"],
    ]); // NO_DUE members are not listed unless explicitly picked
    expect(res.smsCount).toBeGreaterThan(0);
  });

  it("send: production sends + logs; elsewhere SKIPPED non-production", async () => {
    const r1 = await service.sendReminders(2, 1, {});
    expect(sender).toHaveBeenCalledWith(2, 1, "01711", expect.any(String));
    expect(repo.upsertManualReminder).toHaveBeenCalledWith(2, 9, d("2026-06-01"), "SENT", null, 1);
    expect(r1).toEqual({ total: 1, sent: 1, failed: 0, skipped: 0 });

    envMock.nodeEnv = "development";
    sender.mockClear();
    const r2 = await service.sendReminders(2, 1, {});
    expect(sender).not.toHaveBeenCalled();
    expect(repo.upsertManualReminder).toHaveBeenLastCalledWith(2, 9, d("2026-06-01"), "SKIPPED", "non-production", 1);
    expect(r2.skipped).toBe(1);
  });

  it("auto: claims via the unique log insert; a lost claim is never sent", async () => {
    members.computeAll.mockResolvedValue([computed(), computed({ id: 10, memberNo: 102 })]);
    repo.claimAutoReminder.mockResolvedValueOnce(77).mockResolvedValueOnce(null);
    const res = await service.runAutoReminders(2, { autoEnabled: true, dayOfMonth: 5, minDueMonths: 1, template: null });
    expect(res).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(repo.finishReminderLog).toHaveBeenCalledWith(77, "SENT", null);
  });

  it("auto: already-logged members and out-of-window runs do nothing", async () => {
    repo.autoRemindedMemberIds.mockResolvedValueOnce(new Set([9]));
    const done = await service.runAutoReminders(2, { autoEnabled: true, dayOfMonth: 5, minDueMonths: 1, template: null });
    expect(done.claimed).toBe(0);
    const early = await service.runAutoReminders(2, { autoEnabled: true, dayOfMonth: 20, minDueMonths: 1, template: null });
    expect(early.claimed).toBe(0);
    expect(repo.claimAutoReminder).not.toHaveBeenCalled();
  });

  it("job skips a madrasa without SMS credit (nothing claimed, retried next hour)", async () => {
    repo.findAutoReminderSettings.mockResolvedValueOnce([{ madrasaId: 2, autoEnabled: true, dayOfMonth: 5, minDueMonths: 1, template: null }]);
    const run = vi.spyOn(service, "runAutoReminders");
    const job = new DonorMemberReminderJob(repo as unknown as DonorMemberOpsRepository, service, () => NOW, async () => false);
    expect(await job.runOnce()).toMatchObject({ madrasas: 0, claimed: 0 });
    expect(run).not.toHaveBeenCalled();
  });
});
