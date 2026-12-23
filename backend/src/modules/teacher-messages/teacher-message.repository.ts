import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { tenantClassName, tenantClassNameSelect } from "../../shared/utils/tenant-name.util";

/** List row of a message (teacher, admin): counts + read count in one query. */
const messageListSelect = Prisma.validator<Prisma.TeacherMessageSelect>()({
  id: true,
  madrasaId: true,
  teacherId: true,
  classId: true,
  audience: true,
  title: true,
  body: true,
  sendSms: true,
  recipientCount: true,
  smsSent: true,
  smsFailed: true,
  deletedAt: true,
  createdAt: true,
  teacher: { select: { id: true, nameBn: true } },
  _count: { select: { recipients: { where: { readAt: { not: null } } } } },
});
export type MessageListRow = Prisma.TeacherMessageGetPayload<{ select: typeof messageListSelect }>;

const recipientSelect = Prisma.validator<Prisma.TeacherMessageRecipientSelect>()({
  studentId: true,
  readAt: true,
  smsStatus: true,
  student: { select: { roll: true, nameBn: true } },
});
export type RecipientRow = Prisma.TeacherMessageRecipientGetPayload<{ select: typeof recipientSelect }>;

const inboxSelect = Prisma.validator<Prisma.TeacherMessageRecipientSelect>()({
  messageId: true,
  studentId: true,
  readAt: true,
  student: { select: { nameBn: true } },
  message: {
    select: {
      id: true,
      classId: true,
      title: true,
      body: true,
      createdAt: true,
      teacher: { select: { nameBn: true, image: true } },
    },
  },
});
export type InboxRow = Prisma.TeacherMessageRecipientGetPayload<{ select: typeof inboxSelect }>;

export interface MessageRecipientInput {
  studentId: number;
  guardianId: number | null;
  smsStatus: string | null;
}

export interface AdminMessageFilters {
  teacherId?: number;
  classId?: number;
}

export class TeacherMessageRepository {
  /* ================= teacher side ================= */

  /** SMS this teacher used since `from` (sent + attempted-but-failed). */
  async smsUsedSince(madrasaId: number, teacherId: number, from: Date): Promise<number> {
    const agg = await prisma.teacherMessage.aggregate({
      where: { madrasaId, teacherId, createdAt: { gte: from } },
      _sum: { smsSent: true, smsFailed: true },
    });
    return (agg._sum.smsSent ?? 0) + (agg._sum.smsFailed ?? 0);
  }

  /** Message + every recipient row in one transaction. */
  async createWithRecipients(
    data: { madrasaId: number; teacherId: number; classId: number; audience: string; title: string | null; body: string; sendSms: boolean },
    recipients: MessageRecipientInput[],
  ): Promise<number> {
    return prisma.$transaction(async (tx) => {
      const message = await tx.teacherMessage.create({
        data: { ...data, recipientCount: recipients.length },
        select: { id: true },
      });
      if (recipients.length) {
        await tx.teacherMessageRecipient.createMany({
          data: recipients.map((r) => ({ madrasaId: data.madrasaId, messageId: message.id, ...r })),
          skipDuplicates: true,
        });
      }
      return message.id;
    });
  }

  /** Final SMS outcome: totals on the message + per-recipient status. */
  async saveSmsOutcome(messageId: number, smsSent: number, smsFailed: number, statuses: Map<number, string>) {
    const byStatus = new Map<string, number[]>();
    for (const [studentId, status] of statuses) byStatus.set(status, [...(byStatus.get(status) ?? []), studentId]);
    await prisma.$transaction([
      prisma.teacherMessage.update({ where: { id: messageId }, data: { smsSent, smsFailed } }),
      ...[...byStatus.entries()].map(([status, studentIds]) =>
        prisma.teacherMessageRecipient.updateMany({ where: { messageId, studentId: { in: studentIds } }, data: { smsStatus: status } }),
      ),
    ]);
  }

  findForTeacher(madrasaId: number, teacherId: number, id: number) {
    return prisma.teacherMessage.findFirst({ where: { id, madrasaId, teacherId, deletedAt: null }, select: messageListSelect });
  }

  listForTeacher(madrasaId: number, teacherId: number, skip: number, take: number) {
    const where: Prisma.TeacherMessageWhereInput = { madrasaId, teacherId, deletedAt: null };
    return prisma.$transaction([
      prisma.teacherMessage.findMany({ where, select: messageListSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take }),
      prisma.teacherMessage.count({ where }),
    ]);
  }

  async dashboardStats(madrasaId: number, teacherId: number, todayStart: Date) {
    const [sentToday, last] = await Promise.all([
      prisma.teacherMessage.count({ where: { madrasaId, teacherId, deletedAt: null, createdAt: { gte: todayStart } } }),
      prisma.teacherMessage.findFirst({
        where: { madrasaId, teacherId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);
    return { sentToday, lastSentAt: last?.createdAt ?? null };
  }

  /* ================= admin side (deleted rows included) ================= */

  listForAdmin(madrasaId: number, filters: AdminMessageFilters, skip: number, take: number) {
    const where: Prisma.TeacherMessageWhereInput = {
      madrasaId,
      ...(filters.teacherId ? { teacherId: filters.teacherId } : {}),
      ...(filters.classId ? { classId: filters.classId } : {}),
    };
    return prisma.$transaction([
      prisma.teacherMessage.findMany({ where, select: messageListSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take }),
      prisma.teacherMessage.count({ where }),
    ]);
  }

  findForAdmin(madrasaId: number, id: number) {
    return prisma.teacherMessage.findFirst({ where: { id, madrasaId }, select: messageListSelect });
  }

  softDelete(madrasaId: number, id: number, userId: number | null) {
    return prisma.teacherMessage.updateMany({
      where: { id, madrasaId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: userId },
    });
  }

  findRecipients(madrasaId: number, messageId: number): Promise<RecipientRow[]> {
    return prisma.teacherMessageRecipient.findMany({
      where: { madrasaId, messageId },
      select: recipientSelect,
      orderBy: [{ student: { roll: { sort: "asc", nulls: "last" } } }, { studentId: "asc" }],
    });
  }

  /* ================= guardian inbox ================= */

  findInbox(madrasaId: number, studentIds: number[], skip: number, take: number): Promise<InboxRow[]> {
    if (!studentIds.length) return Promise.resolve([]);
    return prisma.teacherMessageRecipient.findMany({
      where: { madrasaId, studentId: { in: studentIds }, message: { deletedAt: null } },
      select: inboxSelect,
      orderBy: [{ messageId: "desc" }, { studentId: "asc" }],
      skip,
      take,
    });
  }

  /** Unread recipient rows per student (message not deleted). */
  async unreadByStudent(madrasaId: number, studentIds: number[]): Promise<Map<number, number>> {
    if (!studentIds.length) return new Map();
    const rows = await prisma.teacherMessageRecipient.groupBy({
      by: ["studentId"],
      where: { madrasaId, studentId: { in: studentIds }, readAt: null, message: { deletedAt: null } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.studentId, r._count._all]));
  }

  /** Distinct messages with at least one unread row for these students. */
  async unreadMessageCount(madrasaId: number, studentIds: number[]): Promise<number> {
    if (!studentIds.length) return 0;
    const rows = await prisma.teacherMessageRecipient.groupBy({
      by: ["messageId"],
      where: { madrasaId, studentId: { in: studentIds }, readAt: null, message: { deletedAt: null } },
    });
    return rows.length;
  }

  /** True when the (non-deleted) message reached one of these students. */
  async isDeliveredTo(madrasaId: number, messageId: number, studentIds: number[]): Promise<boolean> {
    if (!studentIds.length) return false;
    const row = await prisma.teacherMessageRecipient.findFirst({
      where: { madrasaId, messageId, studentId: { in: studentIds }, message: { deletedAt: null } },
      select: { id: true },
    });
    return !!row;
  }

  markRead(madrasaId: number, messageId: number, studentIds: number[], at: Date) {
    return prisma.teacherMessageRecipient.updateMany({
      where: { madrasaId, messageId, studentId: { in: studentIds }, readAt: null },
      data: { readAt: at },
    });
  }

  /* ================= shared lookups ================= */

  /** Roster with guardian contact (same filter as the class-attendance roster). */
  findRosterContacts(madrasaId: number, classId: number, sessionId: number | null) {
    return prisma.student.findMany({
      where: {
        madrasaId,
        classId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...(sessionId ? { sessionId } : {}),
      },
      select: { id: true, roll: true, nameBn: true, image: true, guardianPhone: true },
      orderBy: [{ roll: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    });
  }

  /** student → active guardian account whose phone is still the student's guardian phone. */
  async guardianLinks(madrasaId: number, studentIds: number[]): Promise<Map<number, number>> {
    if (!studentIds.length) return new Map();
    const rows = await prisma.guardianStudent.findMany({
      where: { studentId: { in: studentIds }, guardian: { madrasaId, isActive: 1 } },
      select: { studentId: true, guardianId: true, guardian: { select: { phone: true } }, student: { select: { guardianPhone: true } } },
      orderBy: { guardianId: "asc" },
    });
    const out = new Map<number, number>();
    for (const r of rows) {
      if (r.guardian.phone !== r.student.guardianPhone || out.has(r.studentId)) continue;
      out.set(r.studentId, r.guardianId);
    }
    return out;
  }

  async classNames(madrasaId: number, classIds: number[]): Promise<Map<number, string>> {
    if (!classIds.length) return new Map();
    const rows = await prisma.class.findMany({ where: { id: { in: classIds } }, select: { id: true, ...tenantClassNameSelect(madrasaId) } });
    return new Map(rows.map((r) => [r.id, tenantClassName(r) || ""]));
  }

  findMadrasaForSms(madrasaId: number) {
    return prisma.madrasa.findUnique({ where: { id: madrasaId }, select: { name: true, institutionType: true, defaultLanguage: true } });
  }
}

export const teacherMessageRepository = new TeacherMessageRepository();
