import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));
// Never reach a real SMS provider / billing from these tests.
vi.mock("../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));

import { composeTeacherSms, maskPhone, TeacherPortalMessageService } from "../teacher-portal-message.service";
import { DEFAULT_TEACHER_PORTAL_SETTINGS } from "../../teacher-messages/teacher-portal-setting.service";

const NOW = new Date("2026-12-10T04:00:00.000Z");
const actor = { teacherId: 9, madrasaId: 2, name: "উস্তাদ" };
const myClass = { classId: 5, className: "মিজান", divisionId: 3, divisionName: null, isClassTeacher: true, assignedBookIds: [] };

const roster = [
  { id: 100, roll: 1, nameBn: "ক", image: null, guardianPhone: "01711111111" },
  // Siblings: one guardian phone.
  { id: 101, roll: 2, nameBn: "খ", image: null, guardianPhone: "01722222222" },
  { id: 102, roll: 3, nameBn: "গ", image: null, guardianPhone: "01722222222" },
  { id: 103, roll: 4, nameBn: "ঘ", image: null, guardianPhone: null },
];

function setup(over: { settings?: Partial<typeof DEFAULT_TEACHER_PORTAL_SETTINGS>; used?: number; myClass?: any; sendResults?: any } = {}) {
  const classes = {
    myClasses: vi.fn(async () => [myClass]),
    findMyClass: vi.fn(async (_a: unknown, classId: number) => (classId === 5 ? (over.myClass === undefined ? myClass : over.myClass) : null)),
    sessionIdFor: vi.fn(async () => 7),
  };
  const repository = {
    findRosterContacts: vi.fn(async () => roster),
    smsUsedSince: vi.fn(async () => over.used ?? 0),
    guardianLinks: vi.fn(async () => new Map([[100, 70], [101, 71], [102, 71]])),
    createWithRecipients: vi.fn(async () => 500),
    saveSmsOutcome: vi.fn(async () => undefined),
    findMadrasaForSms: vi.fn(async () => ({ name: "দারুল উলূম", institutionType: "MADRASA", defaultLanguage: null })),
    findForTeacher: vi.fn(async () => ({
      id: 500, madrasaId: 2, teacherId: 9, classId: 5, audience: "CLASS", title: null, body: "আগামীকাল ছুটি", sendSms: true,
      recipientCount: 4, smsSent: 1, smsFailed: 1, deletedAt: null, createdAt: NOW, teacher: { id: 9, nameBn: "উস্তাদ" }, _count: { recipients: 0 },
    })),
    classNames: vi.fn(async () => new Map([[5, "মিজান"]])),
  };
  const settings = { get: vi.fn(async () => ({ ...DEFAULT_TEACHER_PORTAL_SETTINGS, teacherSms: true, ...over.settings })) };
  const sms = {
    send: vi.fn(async (_m: number, _text: string, phones: string[]) =>
      over.sendResults ?? { results: phones.map((p) => ({ recipient: p, status: "SENT" })) },
    ),
    balance: vi.fn(async () => 250),
  };
  const portal = { logPortalActivity: vi.fn(async () => undefined) };
  const service = new TeacherPortalMessageService(classes as any, repository as any, settings as any, sms, portal as any, () => NOW);
  return { service, classes, repository, settings, sms, portal };
}

const body = (o: Record<string, unknown> = {}) => ({ class_id: 5, audience: "CLASS" as const, body: "আগামীকাল ছুটি", send_sms: false, ...o }) as any;

beforeEach(() => vi.clearAllMocks());

describe("teacher → guardian messages: rules", () => {
  it("403 MESSAGING_DISABLED when the institution turned it off", async () => {
    const { service, repository } = setup({ settings: { guardianMessaging: false } });
    await expect(service.send(actor, body())).rejects.toMatchObject({ statusCode: 403, details: { code: "MESSAGING_DISABLED" } });
    expect(repository.createWithRecipients).not.toHaveBeenCalled();
  });

  it("403 NOT_MY_CLASS for a class that is not mine", async () => {
    const { service, repository } = setup();
    await expect(service.send(actor, body({ class_id: 6 }))).rejects.toMatchObject({ statusCode: 403, details: { code: "NOT_MY_CLASS" } });
    expect(repository.createWithRecipients).not.toHaveBeenCalled();
  });

  it("400 STUDENT_NOT_IN_CLASS for a selected student outside the class roster", async () => {
    const { service, repository } = setup();
    await expect(service.send(actor, body({ audience: "STUDENTS", student_ids: [100, 999] }))).rejects.toMatchObject({
      statusCode: 400,
      details: { code: "STUDENT_NOT_IN_CLASS", student_ids: [999] },
    });
    expect(repository.createWithRecipients).not.toHaveBeenCalled();
  });

  it("403 SMS_DISABLED when SMS is requested but teacher SMS is off", async () => {
    const { service, sms } = setup({ settings: { teacherSms: false } });
    await expect(service.send(actor, body({ send_sms: true }))).rejects.toMatchObject({ statusCode: 403, details: { code: "SMS_DISABLED" } });
    expect(sms.send).not.toHaveBeenCalled();
  });

  it("400 SMS_DAILY_LIMIT with remaining when today's SMS would exceed the limit", async () => {
    const { service, sms, repository } = setup({ settings: { smsDailyLimit: 10 }, used: 9 });
    await expect(service.send(actor, body({ send_sms: true }))).rejects.toMatchObject({
      statusCode: 400,
      details: { code: "SMS_DAILY_LIMIT", remaining: 1, limit: 10, used: 9, required: 2 },
    });
    expect(sms.send).not.toHaveBeenCalled();
    expect(repository.createWithRecipients).not.toHaveBeenCalled();
  });

  it("limit 0 = no limit", async () => {
    const { service, sms } = setup({ settings: { smsDailyLimit: 0 }, used: 9999 });
    await service.send(actor, body({ send_sms: true }));
    expect(sms.send).toHaveBeenCalled();
  });
});

describe("teacher → guardian messages: delivery", () => {
  it("inbox only: every roster student is a recipient with its guardian, no SMS", async () => {
    const { service, repository, sms, portal } = setup();
    await service.send(actor, body());
    const [data, recipients] = repository.createWithRecipients.mock.calls[0] as any[];
    expect(data).toMatchObject({ madrasaId: 2, teacherId: 9, classId: 5, audience: "CLASS", sendSms: false });
    expect(recipients).toEqual([
      { studentId: 100, guardianId: 70, smsStatus: null },
      { studentId: 101, guardianId: 71, smsStatus: null },
      { studentId: 102, guardianId: 71, smsStatus: null },
      { studentId: 103, guardianId: null, smsStatus: null },
    ]);
    expect(sms.send).not.toHaveBeenCalled();
    expect(portal.logPortalActivity).toHaveBeenCalledWith(
      expect.objectContaining({ entity: "teacher-portal/message/send", entityId: 500, details: expect.objectContaining({ teacherId: 9, teacherName: "উস্তাদ" }) }),
    );
  });

  it("one SMS per guardian phone (siblings deduped), no-phone student SKIPPED, billing failures counted", async () => {
    const { service, repository, sms } = setup({
      sendResults: {
        results: [
          { recipient: "01711111111", status: "SENT" },
          { recipient: "01722222222", status: "FAILED", error: "credit exhausted" },
        ],
      },
    });
    await service.send(actor, body({ send_sms: true, title: "নোটিশ" }));
    expect(sms.send).toHaveBeenCalledTimes(1);
    const [madrasaId, text, phones] = sms.send.mock.calls[0];
    expect(madrasaId).toBe(2);
    expect(phones).toEqual(["01711111111", "01722222222"]);
    expect(text).toBe("দারুল উলূম: উস্তাদ (শিক্ষক) - নোটিশ: আগামীকাল ছুটি");
    const [messageId, sent, failed, statuses] = repository.saveSmsOutcome.mock.calls[0] as any[];
    expect([messageId, sent, failed]).toEqual([500, 1, 1]);
    expect(Object.fromEntries(statuses)).toEqual({ 100: "SENT", 101: "FAILED", 102: "FAILED", 103: "SKIPPED" });
  });

  it("a gateway error marks every phone failed instead of failing the message", async () => {
    const { service, repository, sms } = setup();
    sms.send.mockRejectedValueOnce(new Error("provider down"));
    await service.send(actor, body({ send_sms: true }));
    const [, sent, failed] = repository.saveSmsOutcome.mock.calls[0] as any[];
    expect([sent, failed]).toEqual([0, 2]);
  });

  it("STUDENTS audience only reaches the selected students", async () => {
    const { service, repository } = setup();
    await service.send(actor, body({ audience: "STUDENTS", student_ids: [101] }));
    const [, recipients] = repository.createWithRecipients.mock.calls[0] as any[];
    expect(recipients.map((r: any) => r.studentId)).toEqual([101]);
  });
});

describe("helpers / options", () => {
  it("masks guardian phones", () => {
    expect(maskPhone("01712345678")).toBe("01XXX-XXX678");
    expect(maskPhone(null)).toBeNull();
    expect(composeTeacherSms("en", { madrasaName: "X", teacherName: "T", title: null, body: "B" })).toBe("X: T (Teacher) - B");
  });

  it("students list masks phones and flags portal accounts; 403 for not-my class", async () => {
    const { service } = setup();
    const list = await service.students(actor, 5);
    expect(list[0]).toMatchObject({ studentId: 100, guardianPhone: "01XXX-XXX111", hasPortal: true });
    expect(list[3]).toMatchObject({ studentId: 103, guardianPhone: null, hasPortal: false });
    await expect(service.students(actor, 6)).rejects.toMatchObject({ statusCode: 403 });
  });

  it("options report SMS usage, limit and balance", async () => {
    const { service } = setup({ used: 3 });
    expect(await service.options(actor)).toMatchObject({
      enabled: true,
      smsEnabled: true,
      smsDailyLimit: 100,
      smsUsedToday: 3,
      smsBalance: 250,
      classes: [{ classId: 5, className: "মিজান", studentCount: 4 }],
    });
  });
});
