import { beforeEach, describe, expect, it, vi } from "vitest";

// Payments/waivers go through the normal fee paths - mocked so no DB is touched.
vi.mock("../fee.service", () => ({
  feeService: {
    recordPayment: vi.fn(async (invoiceId: number) => ({ paymentId: 1000 + invoiceId })),
    waiveInvoice: vi.fn().mockResolvedValue({}),
  },
}));
vi.mock("../../notifications/notification.service", () => ({
  notificationService: { triggerEvent: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn().mockResolvedValue(undefined) }));

import { CarryForwardService } from "../carry-forward.service";
import { feeService } from "../fee.service";
import { notificationService } from "../../notifications/notification.service";

const MADRASA = 7;
const S2025 = { id: 1, name: "2025", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") };
const S2026 = { id: 2, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };
const S2027 = { id: 3, name: "2027", startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") };
const SESSIONS = [S2025, S2026, S2027];

let nextId = 1;
const inv = (o: Record<string, unknown>) => ({
  id: nextId++,
  studentId: 50,
  title: "মাসিক বেতন",
  amount: 500,
  paidAmount: 0,
  waivedAmount: 0,
  dueDate: new Date("2026-05-10"),
  month: null,
  status: "UNPAID",
  carryForwardId: null,
  feeStructure: { sessionId: 2 },
  carryForward: null,
  ...o,
});

function setup({ sessionId = 3, invoices = [] as any[], existing = null as any, records = [] as any[] } = {}) {
  const tx = {};
  const repository = {
    runTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    reader: vi.fn(() => ({})),
    lockStudentOnTx: vi.fn().mockResolvedValue(1),
    findStudentOnTx: vi.fn().mockResolvedValue({ id: 50, sessionId, nameBn: "ছাত্র", guardianPhone: "01700000000" }),
    findSessions: vi.fn().mockResolvedValue(SESSIONS),
    findOpenInvoicesOnTx: vi.fn().mockResolvedValue(invoices),
    findInvoicesForStudent: vi.fn().mockResolvedValue(invoices),
    findOpenCarriedInvoices: vi.fn().mockResolvedValue(invoices),
    findCarryForwardsInto: vi.fn().mockResolvedValue(records),
    findCarryForwardOnTx: vi.fn().mockResolvedValue(existing),
    createCarryForwardOnTx: vi.fn(async (_tx: unknown, data: any) => ({ id: 900 + data.fromSessionId, ...data })),
    incrementCarryForwardOnTx: vi.fn(async (_tx: unknown, id: number) => ({ id })),
    pointInvoicesOnTx: vi.fn().mockResolvedValue({ count: 1 }),
    findStudentIdsInSession: vi.fn().mockResolvedValue([{ id: 50 }]),
  };
  return { repository, tx, service: new CarryForwardService(repository as any) };
}

beforeEach(() => {
  nextId = 1;
  vi.mocked(feeService.recordPayment).mockClear();
  vi.mocked(feeService.waiveInvoice).mockClear();
  vi.mocked(notificationService.triggerEvent).mockClear();
});

describe("CarryForwardService.carryForStudent", () => {
  it("groups open earlier-session dues per source session and only points the invoices at them", async () => {
    const a = inv({ amount: 500, paidAmount: 200 }); // 2026, 300 left
    const b = inv({ amount: 400, feeStructure: { sessionId: 1 }, dueDate: new Date("2025-03-01") }); // 2025
    const { repository, tx, service } = setup({ invoices: [a, b] });

    await expect(service.carryForStudent(MADRASA, 50, { source: "PROMOTION", userId: 9 })).resolves.toEqual({
      invoices: 2,
      amount: 700,
      carryForwards: 2,
    });
    expect(repository.lockStudentOnTx).toHaveBeenCalledWith(tx, MADRASA, 50);
    expect(repository.createCarryForwardOnTx).toHaveBeenCalledWith(tx, {
      madrasaId: MADRASA,
      studentId: 50,
      fromSessionId: 2,
      toSessionId: 3,
      amount: 300,
      invoiceCount: 1,
      source: "PROMOTION",
      createdById: 9,
    });
    expect(repository.pointInvoicesOnTx).toHaveBeenCalledWith(tx, MADRASA, [a.id], 902);
    expect(repository.pointInvoicesOnTx).toHaveBeenCalledWith(tx, MADRASA, [b.id], 901);
  });

  it("skips the current session's own fees, later sessions, settled invoices and dues already carried here", async () => {
    const current = inv({ feeStructure: { sessionId: 3 }, dueDate: new Date("2027-02-10") });
    const settled = inv({ amount: 500, paidAmount: 300, waivedAmount: 200 });
    const already = inv({ carryForward: { id: 5, fromSessionId: 2, toSessionId: 3 } });
    const { repository, service } = setup({ sessionId: 2, invoices: [current, settled, already] });
    // Student sits in 2026: a 2027 (later) invoice must never be carried back.
    await expect(service.carryForStudent(MADRASA, 50, { source: "MANUAL" })).resolves.toEqual({
      invoices: 0,
      amount: 0,
      carryForwards: 0,
    });
    expect(repository.createCarryForwardOnTx).not.toHaveBeenCalled();
    expect(repository.pointInvoicesOnTx).not.toHaveBeenCalled();
  });

  it("is idempotent: a second run finds everything carried and changes nothing", async () => {
    const carried = inv({ carryForward: { id: 902, fromSessionId: 2, toSessionId: 3 } });
    const { repository, service } = setup({ invoices: [carried] });
    await service.carryForStudent(MADRASA, 50, { source: "SESSION_CHANGE" });
    expect(repository.createCarryForwardOnTx).not.toHaveBeenCalled();
    expect(repository.incrementCarryForwardOnTx).not.toHaveBeenCalled();
  });

  it("adds late-billed dues to the existing record instead of creating a second one", async () => {
    const late = inv({ amount: 250 });
    const { repository, tx, service } = setup({ invoices: [late], existing: { id: 77 } });
    await service.carryForStudent(MADRASA, 50, { source: "MANUAL" });
    expect(repository.createCarryForwardOnTx).not.toHaveBeenCalled();
    expect(repository.incrementCarryForwardOnTx).toHaveBeenCalledWith(tx, 77, 250, 1);
    expect(repository.pointInvoicesOnTx).toHaveBeenCalledWith(tx, MADRASA, [late.id], 77);
  });

  it("moves a due carried into an older session on again (re-pointed, never duplicated)", async () => {
    const rolled = inv({ feeStructure: { sessionId: 1 }, carryForward: { id: 11, fromSessionId: 1, toSessionId: 2 } });
    const { repository, tx, service } = setup({ invoices: [rolled] });
    await service.carryForStudent(MADRASA, 50, { source: "PROMOTION" });
    expect(repository.pointInvoicesOnTx).toHaveBeenCalledWith(tx, MADRASA, [rolled.id], 901);
  });

  it("attributes an ad-hoc invoice by its due date, or to the session just left", async () => {
    const dated = inv({ feeStructure: null, dueDate: new Date("2026-08-01") });
    const undated = inv({ feeStructure: null, dueDate: new Date("2020-01-01") });
    const { repository, service } = setup({ invoices: [dated, undated] });
    await service.carryForStudent(MADRASA, 50, { source: "SESSION_TRANSFER", fallbackFromSessionId: 1 });
    const calls = repository.createCarryForwardOnTx.mock.calls.map((c: any[]) => c[1].fromSessionId).sort();
    expect(calls).toEqual([1, 2]);
  });
});

describe("CarryForwardService.getStudentDues", () => {
  it("keeps current-session due, carried previous due and not-yet-carried due apart; total adds them", async () => {
    const current = inv({ feeStructure: { sessionId: 3 }, dueDate: new Date("2027-02-10"), amount: 600 });
    const carried = inv({ amount: 500, paidAmount: 100, carryForward: { id: 902, fromSessionId: 2, toSessionId: 3 } });
    const uncarried = inv({ feeStructure: { sessionId: 1 }, dueDate: new Date("2025-05-01"), amount: 200 });
    const paid = inv({ status: "PAID", amount: 900, paidAmount: 900 });
    const records = [
      { id: 902, fromSessionId: 2, fromSession: { name: "2026" }, amount: 500, invoiceCount: 1, source: "PROMOTION", createdAt: new Date() },
    ];
    const { service } = setup({ invoices: [current, carried, uncarried, paid], records });
    const dues = await service.getStudentDues(MADRASA, 50);
    expect(dues).toMatchObject({
      session: { id: 3, name: "2027" },
      current_due: 600,
      previous_due: 400,
      uncarried_previous_due: 200,
      total_outstanding: 1200,
    });
    expect(dues.carry_forwards[0]).toMatchObject({ from_session_name: "2026", carried_amount: 500, outstanding: 400 });
    expect(dues.uncarried_sessions).toEqual([{ session_id: 1, session_name: "2025", due: 200 }]);
  });
});

describe("CarryForwardService.payPreviousDues / waivePreviousDues", () => {
  const carriedPair = () => [
    inv({ amount: 300, paidAmount: 100, dueDate: new Date("2026-02-10"), carryForward: { id: 902, fromSessionId: 2, toSessionId: 3 } }),
    inv({ amount: 500, dueDate: new Date("2026-03-10"), carryForward: { id: 902, fromSessionId: 2, toSessionId: 3 } }),
  ];

  it("applies a partial payment oldest-first across the old invoices, with one guardian SMS", async () => {
    const [a, b] = carriedPair();
    const { service } = setup({ invoices: [a, b] });
    const result = await service.payPreviousDues(MADRASA, 50, 9, { amount: 350.5, method: "CASH" });

    expect(feeService.recordPayment).toHaveBeenNthCalledWith(
      1, a.id, MADRASA, 9, expect.objectContaining({ amount: 200, method: "CASH" }),
      { notifyGuardian: false, skipActivityLog: true },
    );
    expect(feeService.recordPayment).toHaveBeenNthCalledWith(
      2, b.id, MADRASA, 9, expect.objectContaining({ amount: 150.5 }),
      { notifyGuardian: false, skipActivityLog: true },
    );
    expect(result).toMatchObject({ paid: 350.5, remaining_previous_due: 349.5, failed: null });
    expect(notificationService.triggerEvent).toHaveBeenCalledTimes(1);
  });

  it("rejects more than the previous due, and a student with nothing carried", async () => {
    const { service } = setup({ invoices: carriedPair() });
    await expect(service.payPreviousDues(MADRASA, 50, 9, { amount: 701, method: "CASH" })).rejects.toThrow();
    const empty = setup({ invoices: [] }).service;
    await expect(empty.payPreviousDues(MADRASA, 50, 9, { amount: 10, method: "CASH" })).rejects.toThrow();
    expect(feeService.recordPayment).not.toHaveBeenCalled();
  });

  it("keeps what already committed and reports where a payment stopped", async () => {
    const [a, b] = carriedPair();
    vi.mocked(feeService.recordPayment)
      .mockResolvedValueOnce({ paymentId: 1 } as any)
      .mockRejectedValueOnce(new Error("locked"));
    const { service } = setup({ invoices: [a, b] });
    const result = await service.payPreviousDues(MADRASA, 50, 9, { amount: 700, method: "CASH" });
    expect(result).toMatchObject({ paid: 200, remaining_previous_due: 500, failed: { invoice_id: b.id } });
  });

  it("waives oldest-first with the reason on every slice", async () => {
    const [a, b] = carriedPair();
    const { service } = setup({ invoices: [a, b] });
    const result = await service.waivePreviousDues(MADRASA, 50, 9, { amount: 250, reason: "দরিদ্র" });
    expect(feeService.waiveInvoice).toHaveBeenNthCalledWith(1, a.id, MADRASA, 9, { amount: 200, reason: "দরিদ্র", mode: "add" });
    expect(feeService.waiveInvoice).toHaveBeenNthCalledWith(2, b.id, MADRASA, 9, { amount: 50, reason: "দরিদ্র", mode: "add" });
    expect(result).toMatchObject({ waived: 250, remaining_previous_due: 450 });
  });

  it("needs a reason to waive", async () => {
    const { service } = setup({ invoices: carriedPair() });
    await expect(service.waivePreviousDues(MADRASA, 50, 9, { amount: 10, reason: " " })).rejects.toThrow();
  });
});
