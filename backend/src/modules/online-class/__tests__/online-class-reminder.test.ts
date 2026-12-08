import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnlineClassReminderJob, parseReminderMinutes } from "../online-class-reminder.job";
import { composeMessage, dedupeKeyFor, groupByPhone, OnlineClassNotifier } from "../online-class.notify";

const NOW = new Date("2026-12-10T04:00:00.000Z");
const inMinutes = (m: number) => new Date(NOW.getTime() + m * 60_000);

describe("reminder job", () => {
  const repo = {
    findReminderCandidates: vi.fn(),
    findReminderMinutes: vi.fn(),
    claimReminder: vi.fn(),
    findById: vi.fn(),
    findRoster: vi.fn(),
  };
  const notifier = { hasSmsCredit: vi.fn(), notify: vi.fn() };
  let job: OnlineClassReminderJob;

  beforeEach(() => {
    vi.clearAllMocks();
    repo.findReminderMinutes.mockResolvedValue(new Map([[3, "30"]]));
    repo.claimReminder.mockResolvedValue({ count: 1 });
    repo.findById.mockImplementation(async (madrasaId: number, id: number) => ({
      id,
      madrasaId,
      classId: 5,
      sessionId: 7,
      smsReminder: true,
      startsAt: inMinutes(10),
      title: null,
      book: { nameBn: "নাহু", name: null },
    }));
    repo.findRoster.mockResolvedValue([{ id: 1, nameBn: "ক", guardianPhone: "01700000000" }]);
    notifier.hasSmsCredit.mockResolvedValue(true);
    notifier.notify.mockResolvedValue({ sent: 1, skipped: 0 });
    job = new OnlineClassReminderJob(repo as any, notifier as any, () => NOW);
  });

  it("uses each madrasa's window (default 15, setting override)", async () => {
    repo.findReminderCandidates.mockResolvedValue([
      { id: 1, madrasaId: 2, startsAt: inMinutes(14) }, // default 15 → due
      { id: 2, madrasaId: 2, startsAt: inMinutes(20) }, // default 15 → not yet
      { id: 3, madrasaId: 3, startsAt: inMinutes(25) }, // setting 30 → due
    ]);
    const res = await job.runOnce();
    expect(repo.claimReminder.mock.calls.map((c) => c[0])).toEqual([1, 3]);
    expect(res).toEqual({ claimed: 2, sent: 2 });
  });

  it("skips a class another instance already claimed", async () => {
    repo.findReminderCandidates.mockResolvedValue([{ id: 1, madrasaId: 2, startsAt: inMinutes(5) }]);
    repo.claimReminder.mockResolvedValue({ count: 0 });
    expect(await job.runOnce()).toEqual({ claimed: 0, sent: 0 });
    expect(notifier.notify).not.toHaveBeenCalled();
  });

  it("claims but queues nothing without SMS credit (no retry storm)", async () => {
    repo.findReminderCandidates.mockResolvedValue([{ id: 1, madrasaId: 2, startsAt: inMinutes(5) }]);
    notifier.hasSmsCredit.mockResolvedValue(false);
    expect(await job.runOnce()).toEqual({ claimed: 1, sent: 0 });
    expect(notifier.notify).not.toHaveBeenCalled();
  });

  it("parses the setting defensively", () => {
    expect(parseReminderMinutes(undefined)).toBe(15);
    expect(parseReminderMinutes("abc")).toBe(15);
    expect(parseReminderMinutes("1")).toBe(5);
    expect(parseReminderMinutes("999")).toBe(120);
    expect(parseReminderMinutes("30")).toBe(30);
  });
});

describe("notifier", () => {
  const cls = { id: 9, madrasaId: 2, startsAt: new Date("2026-12-10T14:00:00.000Z"), bookName: "নাহু", title: null };

  it("one SMS per guardian phone; siblings share it", () => {
    const { byPhone, noPhone } = groupByPhone([
      { id: 1, nameBn: "ক", guardianPhone: "017 1111-1111" },
      { id: 2, nameBn: "খ", guardianPhone: "01711111111" },
      { id: 3, nameBn: "গ", guardianPhone: null },
    ]);
    expect(noPhone).toBe(1);
    expect([...byPhone.keys()]).toEqual(["01711111111"]);
    expect(byPhone.get("01711111111")!.map((s) => s.id)).toEqual([1, 2]);
  });

  it("dedupe keys change when the class is rescheduled / re-cancelled", () => {
    expect(dedupeKeyFor("reminder", cls, "017")).toBe(`oc:rem:9:${cls.startsAt.getTime()}:017`);
    expect(dedupeKeyFor("cancel", { ...cls, cancelledAt: new Date(5) }, "017")).toBe("oc:cxl:9:5:017");
    expect(dedupeKeyFor("absent", cls, "017")).toBe("oc:abs:9:017");
  });

  it("composes Dhaka-time Bangla text", () => {
    const text = composeMessage("reminder", "bn", { madrasaName: "দারুল উলুম", names: "ক", cls, now: NOW });
    expect(text).toBe("দারুল উলুম: ক-এর অনলাইন ক্লাস (নাহু) আজ 08:00 PM-এ শুরু হবে। অভিভাবক পোর্টাল থেকে যোগ দিন।");
  });

  it("counts already-queued SMS as skipped", async () => {
    const enqueue = vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const notifier = new OnlineClassNotifier(
      { findMadrasaForSms: vi.fn(async () => ({ name: "M", institutionType: "MADRASA", defaultLanguage: null })) } as any,
      enqueue,
      () => NOW,
    );
    const res = await notifier.notify("absent", cls, [
      { id: 1, nameBn: "ক", guardianPhone: "017" },
      { id: 2, nameBn: "খ", guardianPhone: "018" },
      { id: 3, nameBn: "গ", guardianPhone: "" },
    ]);
    expect(res).toEqual({ sent: 1, skipped: 2 });
    expect(enqueue.mock.calls[0][0]).toMatchObject({ madrasaId: 2, recipient: "017", source: "online_class", dedupeKey: "oc:abs:9:017" });
  });
});
