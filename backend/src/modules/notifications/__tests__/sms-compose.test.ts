import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../attendance-device/sms-queue.service", () => ({ smsQueueService: { sendNow: vi.fn() } }));

import { DUPLICATE_WINDOW_MS, MAX_SMS_CONTACTS, SmsComposeService } from "../sms-compose.service";
import { normalizeSmsPhone } from "../sms-compose.utils";

const NOW = new Date("2026-12-28T05:00:00.000Z");
const row = (over = {}) => ({ id: 5, recipient: "01712345678", message: "hello", status: "PENDING", ...over });
const dto = { recipient: "+880 1712-345678", message: " hello ", clientRequestId: "request-0001" };

const build = (over: Record<string, unknown> = {}) => {
  const repo: any = {
    transaction: vi.fn((fn: any) => fn({})),
    lockMessage: vi.fn().mockResolvedValue(1),
    findByDedupeKey: vi.fn().mockResolvedValue(null),
    findActiveDuplicate: vi.fn().mockResolvedValue(null),
    createQueued: vi.fn().mockResolvedValue(row()),
    findManual: vi.fn().mockResolvedValue(row({ status: "FAILED" })),
    requeueFailed: vi.fn().mockResolvedValue({ count: 1 }),
    lockContacts: vi.fn().mockResolvedValue(1),
    countContacts: vi.fn().mockResolvedValue(0),
    createContact: vi.fn(),
    ...over,
  };
  const queue: any = { sendNow: vi.fn().mockResolvedValue("sent") };
  return { repo, queue, service: new SmsComposeService(repo, queue, () => NOW) };
};

describe("normalizeSmsPhone", () => {
  it.each(["01712345678", "8801712345678", "+880 1712-345678", "০১৭১২৩৪৫৬৭৮", "008801712345678"])("%s", (raw) => {
    expect(normalizeSmsPhone(raw)).toBe("01712345678");
  });
  it("keeps foreign numbers as digits", () => expect(normalizeSmsPhone("+966 50 123 4567")).toBe("966501234567"));
  it.each(["", null, "0171234567", "01212345678", "88017123456789", "12345", "017abc45678"])("rejects %s", (raw) => {
    expect(() => normalizeSmsPhone(raw)).toThrow();
  });
});

describe("enqueue", () => {
  it("locks, checks the last 10 minutes, queues and sends at once", async () => {
    const { repo, queue, service } = build();
    await service.enqueue(10, 7, dto);
    expect(repo.findActiveDuplicate).toHaveBeenCalledWith(
      {}, 10, "01712345678", "hello", new Date(NOW.getTime() - DUPLICATE_WINDOW_MS),
    );
    expect(repo.lockMessage.mock.invocationCallOrder[0]).toBeLessThan(
      repo.findActiveDuplicate.mock.invocationCallOrder[0],
    );
    expect(repo.createQueued.mock.calls[0][1]).toMatchObject({
      madrasaId: 10, createdById: 7, dedupeKey: "manual:10:request-0001",
    });
    expect(queue.sendNow).toHaveBeenCalledWith(5);
  });

  it("refuses a duplicate with 409 and sends nothing", async () => {
    const { repo, queue, service } = build({ findActiveDuplicate: vi.fn().mockResolvedValue({ id: 4 }) });
    await expect(service.enqueue(10, 7, dto)).rejects.toMatchObject({
      statusCode: 409, details: { code: "DUPLICATE_SMS" },
    });
    expect(repo.createQueued).not.toHaveBeenCalled();
    expect(queue.sendNow).not.toHaveBeenCalled();
  });

  it("returns the existing row for a repeated request id without resending", async () => {
    const { repo, queue, service } = build({ findByDedupeKey: vi.fn().mockResolvedValue(row({ status: "SENT" })) });
    await expect(service.enqueue(10, 7, dto)).resolves.toMatchObject({ id: 5, status: "SENT" });
    expect(repo.createQueued).not.toHaveBeenCalled();
    expect(queue.sendNow).not.toHaveBeenCalled();
  });

  it("refuses a request id reused for another message", async () => {
    const { service } = build({ findByDedupeKey: vi.fn().mockResolvedValue(row({ message: "other" })) });
    await expect(service.enqueue(10, 7, dto)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("retry", () => {
  it("requeues a FAILED row and sends it", async () => {
    const { queue, service } = build();
    await service.retry(10, 5);
    expect(queue.sendNow).toHaveBeenCalledTimes(1);
  });
  it("refuses any other status", async () => {
    const { queue, service } = build({ requeueFailed: vi.fn().mockResolvedValue({ count: 0 }) });
    await expect(service.retry(10, 5)).rejects.toMatchObject({ statusCode: 409 });
    expect(queue.sendNow).not.toHaveBeenCalled();
  });
  it("refuses when the same SMS already went out", async () => {
    const { repo, service } = build({ findActiveDuplicate: vi.fn().mockResolvedValue({ id: 9 }) });
    await expect(service.retry(10, 5)).rejects.toMatchObject({ details: { code: "DUPLICATE_SMS" } });
    expect(repo.requeueFailed).not.toHaveBeenCalled();
  });
});

describe("saved number limit", () => {
  const body = { name: "A", phone: "01712345678" };
  it("allows the 5th number, counting only after the lock", async () => {
    const { repo, service } = build({ countContacts: vi.fn().mockResolvedValue(MAX_SMS_CONTACTS - 1) });
    await service.createContact(10, body);
    expect(repo.createContact).toHaveBeenCalledWith({}, 10, body);
    expect(repo.lockContacts.mock.invocationCallOrder[0]).toBeLessThan(repo.countContacts.mock.invocationCallOrder[0]);
  });
  it("refuses the 6th with 409", async () => {
    const { repo, service } = build({ countContacts: vi.fn().mockResolvedValue(MAX_SMS_CONTACTS) });
    await expect(service.createContact(10, body)).rejects.toMatchObject({
      statusCode: 409, details: { code: "SMS_CONTACT_LIMIT" },
    });
    expect(repo.createContact).not.toHaveBeenCalled();
  });
});

it("a contact with an already saved number is a friendly 409", async () => {
  const { service } = build({ createContact: vi.fn().mockRejectedValue({ code: "P2002" }) });
  await expect(service.createContact(10, { name: "A", phone: "01712345678" })).rejects.toMatchObject({ statusCode: 409 });
});
