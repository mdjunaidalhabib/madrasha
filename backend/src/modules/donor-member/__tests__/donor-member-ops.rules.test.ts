import { describe, expect, it } from "vitest";
import {
  checkHandoverPayments,
  checkLeaf,
  defaultReminderTemplate,
  findOverlappingBook,
  isAutoReminderDue,
  isCashMethod,
  leafStates,
  memberInScope,
  reminderSkipReason,
  renderReminderTemplate,
  resolveBookForLeaf,
  scopeFromPermissions,
  smsSegments,
  summarizeLeaves,
} from "../donor-member-ops.rules";

describe("scope", () => {
  it("read wins; own without read is scoped to the linked collector", () => {
    expect(scopeFromPermissions({ hasRead: true, hasOwn: true }, 5)).toEqual({ kind: "full" });
    expect(scopeFromPermissions({ hasRead: false, hasOwn: false }, null)).toEqual({ kind: "full" });
    expect(scopeFromPermissions({ hasRead: false, hasOwn: true }, 5)).toEqual({ kind: "own", collectorId: 5 });
    expect(scopeFromPermissions({ hasRead: false, hasOwn: true }, null)).toEqual({ kind: "own", collectorId: null });
  });

  it("an own scope only sees its own collector's members; no linked collector sees nothing", () => {
    expect(memberInScope({ kind: "full" }, null)).toBe(true);
    expect(memberInScope({ kind: "own", collectorId: 5 }, 5)).toBe(true);
    expect(memberInScope({ kind: "own", collectorId: 5 }, 6)).toBe(false);
    expect(memberInScope({ kind: "own", collectorId: 5 }, null)).toBe(false);
    expect(memberInScope({ kind: "own", collectorId: null }, null)).toBe(false);
  });
});

describe("isCashMethod", () => {
  it("empty / নগদ / cash are cash; mobile banking is not", () => {
    expect(isCashMethod(null)).toBe(true);
    expect(isCashMethod("")).toBe(true);
    expect(isCashMethod(" নগদ ")).toBe(true);
    expect(isCashMethod("Cash")).toBe(true);
    expect(isCashMethod("বিকাশ")).toBe(false);
    expect(isCashMethod("Bank")).toBe(false);
  });
});

describe("receipt books", () => {
  const books = [
    { id: 1, bookNo: "A", startNo: 1, endNo: 50, status: "ACTIVE" as const, collectorId: 7 },
    { id: 2, bookNo: "B", startNo: 51, endNo: 100, status: "RETURNED" as const, collectorId: null },
    { id: 3, bookNo: "C", startNo: 101, endNo: 150, status: "CLOSED" as const, collectorId: null },
  ];

  it("ACTIVE/RETURNED ranges must not overlap; CLOSED books never clash", () => {
    expect(findOverlappingBook({ startNo: 40, endNo: 60, status: "ACTIVE" }, books)?.bookNo).toBe("A");
    expect(findOverlappingBook({ startNo: 90, endNo: 95, status: "ACTIVE" }, books)?.bookNo).toBe("B");
    expect(findOverlappingBook({ startNo: 120, endNo: 130, status: "ACTIVE" }, books)).toBeNull();
    expect(findOverlappingBook({ startNo: 1, endNo: 10, status: "CLOSED" }, books)).toBeNull();
    // editing a book never clashes with itself
    expect(findOverlappingBook({ id: 1, startNo: 1, endNo: 50, status: "ACTIVE" }, books)).toBeNull();
  });

  it("resolves the book of a leaf, preferring the collector's own book", () => {
    const two = [
      { id: 1, bookNo: "A", startNo: 1, endNo: 50, status: "ACTIVE" as const, collectorId: 7 },
      { id: 4, bookNo: "D", startNo: 1, endNo: 50, status: "ACTIVE" as const, collectorId: 8 },
    ];
    expect(resolveBookForLeaf(10, two, 8)?.id).toBe(4);
    expect(resolveBookForLeaf(10, two, 9)?.id).toBe(1);
    expect(resolveBookForLeaf(60, books, null)?.bookNo).toBe("B"); // non-active still resolves (→ "not active")
    expect(resolveBookForLeaf(999, books, null)).toBeNull();
  });

  it("checkLeaf reports range, status, collector, used and void problems", () => {
    const base = { usedLeaves: new Set<number>(), voidLeaves: new Set<number>() };
    expect(checkLeaf({ ...base, leafNo: 5, book: books[0], paymentCollectorId: 7 })).toEqual([]);
    expect(checkLeaf({ ...base, leafNo: 55, book: books[0], paymentCollectorId: 7 })).toEqual([{ code: "OUT_OF_RANGE" }]);
    expect(checkLeaf({ ...base, leafNo: 60, book: books[1], paymentCollectorId: null })).toEqual([{ code: "BOOK_NOT_ACTIVE", status: "RETURNED" }]);
    expect(checkLeaf({ ...base, leafNo: 5, book: books[0], paymentCollectorId: 9 })).toEqual([{ code: "OTHER_COLLECTOR", bookCollectorId: 7 }]);
    expect(checkLeaf({ ...base, leafNo: 5, book: books[0], paymentCollectorId: 7, usedLeaves: new Set([5]) })).toEqual([{ code: "USED" }]);
    expect(checkLeaf({ ...base, leafNo: 5, book: books[0], paymentCollectorId: 7, voidLeaves: new Set([5]) })).toEqual([{ code: "VOID" }]);
  });

  it("summarizes leaves: gaps below the highest used, next leaf, duplicates", () => {
    const s = summarizeLeaves({ startNo: 1, endNo: 10 }, [1, 2, 5, 5, 7], [3]);
    expect(s).toEqual({ used: 4, voided: 1, remaining: 5, nextLeaf: 8, gaps: [4, 6], duplicates: [5] });
    expect(summarizeLeaves({ startNo: 1, endNo: 3 }, [], [])).toMatchObject({ used: 0, nextLeaf: 1, gaps: [] });
    expect(summarizeLeaves({ startNo: 1, endNo: 2 }, [1, 2], [])).toMatchObject({ remaining: 0, nextLeaf: null });
    // a voided leaf that also backs a payment is a duplicate
    expect(summarizeLeaves({ startNo: 1, endNo: 5 }, [2], [2]).duplicates).toEqual([2]);
  });

  it("leaf states cover the whole range", () => {
    expect(leafStates({ startNo: 1, endNo: 3 }, new Set([1]), new Set([2]))).toEqual([
      { leafNo: 1, state: "USED" },
      { leafNo: 2, state: "VOID" },
      { leafNo: 3, state: "UNUSED" },
    ]);
  });
});

describe("handover selection", () => {
  const row = (o: Record<string, unknown>) => ({ id: 1, collectorId: 5, isCash: true, handoverId: null, deletedAt: null, amount: 100, ...o });

  it("sums only valid pending cash of the collector", () => {
    expect(checkHandoverPayments(5, [1, 2, 2], [row({}), row({ id: 2, amount: 50.5 })])).toEqual({ ok: true, amountCents: 15050 });
  });

  it("rejects foreign, non-cash, deleted, missing and already handed payments", () => {
    const res = checkHandoverPayments(
      5,
      [1, 2, 3, 4, 5],
      [row({ collectorId: 6 }), row({ id: 2, isCash: false }), row({ id: 3, handoverId: 9 }), row({ id: 4, deletedAt: new Date() })],
    );
    expect(res).toEqual({
      ok: false,
      problems: [
        { id: 1, problem: "OTHER_COLLECTOR" },
        { id: 2, problem: "NOT_CASH" },
        { id: 3, problem: "ALREADY_HANDED" },
        { id: 4, problem: "DELETED" },
        { id: 5, problem: "NOT_FOUND" },
      ],
    });
  });
});

describe("reminders", () => {
  it("renders every placeholder", () => {
    const text = renderReminderTemplate(defaultReminderTemplate("bn", true), { name: "করিম", memberNo: 101, due: 600, months: 3, madrasa: "দারুল উলুম" });
    expect(text).toBe("সম্মানিত করিম, দারুল উলুম-এ আপনার 3 মাসের চাঁদা ৳600 বকেয়া আছে। জাযাকাল্লাহ।");
    expect(renderReminderTemplate("{memberNo} {due} {unknown}", { name: "", memberNo: 7, due: 12.5, months: 1, madrasa: "" })).toBe("7 12.50 {unknown}");
  });

  it("non-madrasa / english defaults", () => {
    expect(defaultReminderTemplate("bn", false)).toContain("ধন্যবাদ");
    expect(defaultReminderTemplate("en", true)).toContain("Dear {name}");
  });

  it("eligibility: active, opted in, phone, enough due", () => {
    const m = { status: "ACTIVE", smsOptIn: true, phone: "017", totalDue: 200, dueCount: 2 };
    expect(reminderSkipReason(m, 1)).toBeNull();
    expect(reminderSkipReason({ ...m, status: "INACTIVE" }, 1)).toBe("INACTIVE");
    expect(reminderSkipReason({ ...m, smsOptIn: false }, 1)).toBe("SMS_OFF");
    expect(reminderSkipReason({ ...m, phone: " " }, 1)).toBe("NO_PHONE");
    expect(reminderSkipReason({ ...m, totalDue: 0, dueCount: 0 }, 1)).toBe("NO_DUE");
    expect(reminderSkipReason(m, 3)).toBe("NO_DUE");
  });

  it("segments: Bangla is unicode (70 per single SMS)", () => {
    expect(smsSegments("ক".repeat(70))).toBe(1);
    expect(smsSegments("ক".repeat(71))).toBe(2);
  });

  it("auto window: on/after the Dhaka day, 09:00-20:00 Dhaka", () => {
    const s = { autoEnabled: true, dayOfMonth: 5 };
    // 2026-06-05 10:00 Dhaka = 04:00 UTC
    expect(isAutoReminderDue(new Date("2026-06-05T04:00:00Z"), s)).toBe(true);
    // 2026-06-04 (day 4) → not yet
    expect(isAutoReminderDue(new Date("2026-06-04T04:00:00Z"), s)).toBe(false);
    // 08:30 Dhaka → too early; 20:00 Dhaka → too late
    expect(isAutoReminderDue(new Date("2026-06-10T02:30:00Z"), s)).toBe(false);
    expect(isAutoReminderDue(new Date("2026-06-10T14:00:00Z"), s)).toBe(false);
    // 19:59 Dhaka on the 6th → ok; UTC still the 5th at 23:00 Dhaka-next-day edge
    expect(isAutoReminderDue(new Date("2026-06-06T13:59:00Z"), s)).toBe(true);
    expect(isAutoReminderDue(new Date("2026-06-10T04:00:00Z"), { ...s, autoEnabled: false })).toBe(false);
  });
});
