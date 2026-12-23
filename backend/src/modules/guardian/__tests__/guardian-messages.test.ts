import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));

import { logActivity } from "../../../shared/utils/activity.util";
import { GuardianService } from "../guardian.service";
import { TeacherMessageService, teacherMessageService } from "../../teacher-messages/teacher-message.service";

const NOW = new Date("2026-12-10T04:00:00.000Z");

const inboxRow = (messageId: number, studentId: number, readAt: Date | null = null) => ({
  messageId,
  studentId,
  readAt,
  student: { nameBn: `ছাত্র ${studentId}` },
  message: { id: messageId, classId: 5, title: "নোটিশ", body: "বার্তা", createdAt: NOW, teacher: { nameBn: "উস্তাদ", image: "t.jpg" } },
});

const makeRepo = () => ({
  findInbox: vi.fn(async () => [] as any[]),
  unreadMessageCount: vi.fn(async () => 0),
  unreadByStudent: vi.fn(async () => new Map()),
  isDeliveredTo: vi.fn(async () => true),
  markRead: vi.fn(async () => ({ count: 1 })),
  classNames: vi.fn(async () => new Map([[5, "মিজান"]])),
  findForAdmin: vi.fn(async () => null as any),
  softDelete: vi.fn(async () => ({ count: 1 })),
  listForAdmin: vi.fn(async () => [[], 0] as any),
  findRecipients: vi.fn(async () => [] as any[]),
});

let repo: ReturnType<typeof makeRepo>;
let service: TeacherMessageService;

beforeEach(() => {
  repo = makeRepo();
  service = new TeacherMessageService(repo as any, () => NOW);
});
afterEach(() => vi.restoreAllMocks());

describe("guardian inbox", () => {
  it("queries only the guardian's own students and folds siblings into one item", async () => {
    repo.findInbox.mockResolvedValue([inboxRow(9, 100), inboxRow(9, 101, NOW), inboxRow(8, 100, NOW)]);
    repo.unreadMessageCount.mockResolvedValue(1);
    const res = await service.inbox(2, [100, 101]);
    expect(repo.findInbox).toHaveBeenCalledWith(2, [100, 101], 0, expect.any(Number));
    expect(res.unread).toBe(1);
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({
      id: 9,
      teacherName: "উস্তাদ",
      teacherPhoto: "t.jpg",
      className: "মিজান",
      title: "নোটিশ",
      readAt: null, // one sibling still unread
      studentId: 100,
      studentName: "ছাত্র 100, ছাত্র 101",
    });
    expect(res.items[1]).toMatchObject({ id: 8, readAt: NOW.toISOString() });
  });

  it("mark read touches only my students' rows; 404 when it never reached them (or was deleted)", async () => {
    await service.markRead(2, [100, 101], 9);
    expect(repo.markRead).toHaveBeenCalledWith(2, 9, [100, 101], NOW);
    repo.isDeliveredTo.mockResolvedValue(false);
    await expect(service.markRead(2, [100], 77)).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.markRead).toHaveBeenCalledTimes(1);
  });

  it("GuardianService resolves ownership: a student_id that is not mine is 403; no filter = all my children", async () => {
    const guardian = new GuardianService({
      findOwnership: vi.fn(async (_g: number, studentId: number) => (studentId === 100 ? { id: 1 } : null)),
      findChildrenForGuardian: vi.fn(async () => [{ student: { id: 100 } }, { student: { id: 101 } }]),
    } as any);
    const inbox = vi.spyOn(teacherMessageService, "inbox").mockResolvedValue({ items: [], unread: 0, total: 0, page: 1, limit: 50 });
    await expect(guardian.listMessages(7, 2, { studentId: 555 })).rejects.toMatchObject({ statusCode: 403 });
    await guardian.listMessages(7, 2, { studentId: 100 });
    expect(inbox).toHaveBeenLastCalledWith(2, [100], { page: undefined, limit: undefined });
    await guardian.listMessages(7, 2);
    expect(inbox).toHaveBeenLastCalledWith(2, [100, 101], { page: undefined, limit: undefined });
    const mark = vi.spyOn(teacherMessageService, "markRead").mockResolvedValue({ id: 9, marked: 2 });
    await guardian.markMessageRead(7, 2, 9);
    expect(mark).toHaveBeenCalledWith(2, [100, 101], 9);
  });
});

describe("admin moderation", () => {
  const message = {
    id: 9, madrasaId: 2, teacherId: 4, classId: 5, audience: "CLASS", title: null, body: "বার্তা", sendSms: false,
    recipientCount: 3, smsSent: 0, smsFailed: 0, deletedAt: null as Date | null, createdAt: NOW,
    teacher: { id: 4, nameBn: "উস্তাদ" }, _count: { recipients: 1 },
  };

  it("soft delete sets deletedAt/deletedById and logs teacher-messages/delete", async () => {
    repo.findForAdmin.mockResolvedValue(message);
    expect(await service.adminDelete(2, 11, 9)).toEqual({ deleted: true });
    expect(repo.softDelete).toHaveBeenCalledWith(2, 9, 11);
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ user_id: 11, action: "DELETE", entity: "teacher-messages/delete", entity_id: 9 }));
  });

  it("deleted messages are hidden from guardians (inbox query filters message.deletedAt)", async () => {
    // The repository filter is the contract; assert it on the real query builder.
    const { TeacherMessageRepository } = await import("../../teacher-messages/teacher-message.repository");
    const { prisma } = await import("../../../shared/database/prisma");
    const findMany = vi.spyOn(prisma.teacherMessageRecipient, "findMany").mockResolvedValue([]);
    await new TeacherMessageRepository().findInbox(2, [100], 0, 10);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { madrasaId: 2, studentId: { in: [100] }, message: { deletedAt: null } } }));
  });

  it("admin list includes teacher + deletedAt; detail adds recipients", async () => {
    repo.listForAdmin.mockResolvedValue([[{ ...message, deletedAt: NOW }], 1] as any);
    const list = await service.adminList(2, { teacher_id: 4 });
    expect(list.items[0]).toMatchObject({ id: 9, className: "মিজান", readCount: 1, teacher: { id: 4, name: "উস্তাদ" }, deletedAt: NOW.toISOString() });
    repo.findForAdmin.mockResolvedValue(message);
    repo.findRecipients.mockResolvedValue([{ studentId: 100, readAt: null, smsStatus: null, student: { roll: 1, nameBn: "ক" } }]);
    const detail = await service.adminDetail(2, 9);
    expect(detail.recipients).toEqual([{ studentId: 100, roll: 1, nameBn: "ক", readAt: null, smsStatus: null }]);
  });
});
