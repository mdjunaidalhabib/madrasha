import { NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logActivity } from "../../shared/utils/activity.util";
import { MessageListRow, RecipientRow, teacherMessageRepository, TeacherMessageRepository } from "./teacher-message.repository";

export const TEACHER_MESSAGES_ACTIVITY = { DELETE: "teacher-messages/delete" } as const;

export interface TeacherMessageItem {
  id: number;
  classId: number | null;
  className: string | null;
  audience: string;
  title: string | null;
  body: string;
  sendSms: boolean;
  recipientCount: number;
  readCount: number;
  smsSent: number;
  smsFailed: number;
  createdAt: string;
}

export interface TeacherMessageRecipientItem {
  studentId: number;
  roll: number | null;
  nameBn: string;
  readAt: string | null;
  smsStatus: string | null;
}

export const toMessageItem = (row: MessageListRow, classNames: Map<number, string>): TeacherMessageItem => ({
  id: row.id,
  classId: row.classId,
  className: row.classId != null ? classNames.get(row.classId) || null : null,
  audience: row.audience,
  title: row.title,
  body: row.body,
  sendSms: row.sendSms,
  recipientCount: row.recipientCount,
  readCount: row._count.recipients,
  smsSent: row.smsSent,
  smsFailed: row.smsFailed,
  createdAt: row.createdAt.toISOString(),
});

export const toRecipientItem = (r: RecipientRow): TeacherMessageRecipientItem => ({
  studentId: r.studentId,
  roll: r.student.roll,
  nameBn: r.student.nameBn,
  readAt: r.readAt ? r.readAt.toISOString() : null,
  smsStatus: r.smsStatus,
});

const notFound = () => new NotFoundError(t({ bn: "বার্তাটি পাওয়া যায়নি", en: "Message not found" }));

const classIdsOf = (rows: Array<{ classId: number | null }>) => [...new Set(rows.map((r) => r.classId).filter((v): v is number => v != null))];

const pageArgs = (page?: number, limit?: number, max = 100, fallback = 20) => {
  const take = Math.min(Math.max(1, Math.floor(limit || fallback)), max);
  const p = Math.max(1, Math.floor(page || 1));
  return { skip: (p - 1) * take, take, page: p };
};

/**
 * অভিভাবককে বার্তা - admin moderation + guardian inbox. Sending lives in the
 * teacher portal (teacher-portal-message.service.ts).
 */
export class TeacherMessageService {
  constructor(
    private readonly repository: TeacherMessageRepository = teacherMessageRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /* ================= admin ================= */

  private withAdminFields(row: MessageListRow, classNames: Map<number, string>) {
    return {
      ...toMessageItem(row, classNames),
      teacher: { id: row.teacher.id, name: row.teacher.nameBn },
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    };
  }

  async adminList(madrasaId: number, query: { teacher_id?: number; class_id?: number; page?: number; limit?: number }) {
    const { skip, take, page } = pageArgs(query.page, query.limit);
    const [rows, total] = await this.repository.listForAdmin(madrasaId, { teacherId: query.teacher_id, classId: query.class_id }, skip, take);
    const classNames = await this.repository.classNames(madrasaId, classIdsOf(rows));
    return { items: rows.map((r) => this.withAdminFields(r, classNames)), total, page, limit: take };
  }

  async adminDetail(madrasaId: number, id: number) {
    const row = await this.repository.findForAdmin(madrasaId, id);
    if (!row) throw notFound();
    const [classNames, recipients] = await Promise.all([
      this.repository.classNames(madrasaId, classIdsOf([row])),
      this.repository.findRecipients(madrasaId, row.id),
    ]);
    return { ...this.withAdminFields(row, classNames), recipients: recipients.map(toRecipientItem) };
  }

  /** Soft delete (moderation): guardians stop seeing it; the record stays for audit. */
  async adminDelete(madrasaId: number, userId: number | null, id: number) {
    const row = await this.repository.findForAdmin(madrasaId, id);
    if (!row) throw notFound();
    if (row.deletedAt) return { deleted: false, alreadyDeleted: true };
    await this.repository.softDelete(madrasaId, id, userId);
    const classNames = await this.repository.classNames(madrasaId, classIdsOf([row]));
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: TEACHER_MESSAGES_ACTIVITY.DELETE,
      entity_id: id,
      details: [
        `শিক্ষকের বার্তা: ${row.title || row.body.slice(0, 60)}`,
        `শিক্ষক: ${row.teacher.nameBn}`,
        ...(row.classId != null ? [`শ্রেণি: ${classNames.get(row.classId) || "—"}`] : []),
        "কাজ: বার্তাটি অভিভাবকদের কাছ থেকে সরিয়ে দেওয়া হয়েছে",
      ].join("\n"),
    });
    return { deleted: true };
  }

  /* ================= guardian inbox ================= */

  /**
   * Messages to the guardian's own children (`ownStudentIds` comes from the
   * GuardianStudent ownership check). One item per message: siblings who got
   * the same message share it (studentName lists them; readAt null while any
   * of their rows is unread).
   */
  async inbox(madrasaId: number, ownStudentIds: number[], opts: { page?: number; limit?: number } = {}) {
    const { skip, take, page } = pageArgs(opts.page, opts.limit, 100, 50);
    // Fetch recipient rows generously, then fold siblings into one item.
    const rows = await this.repository.findInbox(madrasaId, ownStudentIds, 0, (skip + take) * 4 + 50);
    const byMessage = new Map<number, typeof rows>();
    for (const r of rows) byMessage.set(r.messageId, [...(byMessage.get(r.messageId) ?? []), r]);
    const grouped = [...byMessage.values()];
    const slice = grouped.slice(skip, skip + take);
    const [classNames, unread] = await Promise.all([
      this.repository.classNames(madrasaId, classIdsOf(slice.map((g) => g[0].message))),
      this.repository.unreadMessageCount(madrasaId, ownStudentIds),
    ]);
    const items = slice.map((group) => {
      const m = group[0].message;
      const anyUnread = group.some((r) => !r.readAt);
      const readAt = anyUnread ? null : group.map((r) => r.readAt!).sort((a, b) => a.getTime() - b.getTime())[0];
      return {
        id: m.id,
        teacherName: m.teacher.nameBn,
        teacherPhoto: m.teacher.image ?? null,
        className: m.classId != null ? classNames.get(m.classId) || null : null,
        title: m.title,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        readAt: readAt ? readAt.toISOString() : null,
        studentId: group[0].studentId,
        studentName: group.map((r) => r.student.nameBn).join(", "),
        studentIds: group.map((r) => r.studentId),
      };
    });
    return { items, unread, total: grouped.length, page, limit: take };
  }

  async markRead(madrasaId: number, ownStudentIds: number[], messageId: number) {
    if (!(await this.repository.isDeliveredTo(madrasaId, messageId, ownStudentIds))) throw notFound();
    const result = await this.repository.markRead(madrasaId, messageId, ownStudentIds, this.now());
    return { id: messageId, marked: result.count };
  }

  unreadMessageCount(madrasaId: number, ownStudentIds: number[]) {
    return this.repository.unreadMessageCount(madrasaId, ownStudentIds);
  }

  unreadByStudent(madrasaId: number, ownStudentIds: number[]) {
    return this.repository.unreadByStudent(madrasaId, ownStudentIds);
  }
}

export const teacherMessageService = new TeacherMessageService();
