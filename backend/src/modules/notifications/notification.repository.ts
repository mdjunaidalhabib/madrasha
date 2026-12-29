import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";

export class NotificationRepository {
  create(data: Prisma.NotificationLogUncheckedCreateInput) {
    return prisma.notificationLog.create({ data });
  }

  markSent(id: number, provider: string) {
    return prisma.notificationLog.update({
      where: { id },
      data: { status: "SENT", provider, sentAt: new Date() },
    });
  }

  markFailed(id: number, provider: string | null, errorMessage: string) {
    return prisma.notificationLog.update({
      where: { id },
      data: { status: "FAILED", provider, errorMessage },
    });
  }

  findMany(madrasaId: number, where: Prisma.NotificationLogWhereInput, limit: number) {
    return prisma.notificationLog.findMany({
      where: { madrasaId, ...where },
      orderBy: { id: "desc" },
      take: limit,
    });
  }

  /**
   * Atomically takes a FAILED row for a manual resend (FAILED -> PENDING), so
   * a double click or two admins never send it twice. "ALREADY_SENT" when the
   * same text reached the same recipient after this failure, or the SMS queue
   * is still going to send it by itself.
   */
  claimFailedForResend(madrasaId: number, id: number) {
    return prisma.$transaction(async (tx) => {
      const log = await tx.notificationLog.findFirst({ where: { id, madrasaId } });
      if (!log) return "NOT_FOUND" as const;
      const { channel, recipient, message } = log;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sms:${madrasaId}:${recipient}:${message}`}))`;

      const sent = await tx.notificationLog.findFirst({
        where: { madrasaId, channel, recipient, message, status: "SENT", sentAt: { gte: log.createdAt } },
        select: { id: true },
      });
      if (sent) return "ALREADY_SENT" as const;
      if (channel === "SMS") {
        const queued = await tx.smsQueue.findFirst({
          where: { madrasaId, recipient, message, status: { in: ["PENDING", "PROCESSING"] } },
          select: { id: true },
        });
        if (queued) return "ALREADY_SENT" as const;
      }

      const { count } = await tx.notificationLog.updateMany({
        where: { id, madrasaId, status: "FAILED" },
        data: { status: "PENDING", errorMessage: null },
      });
      return count ? log : ("NOT_FAILED" as const);
    });
  }

  /** Failed SMS since `since` (newest first) that a resend would still accept:
   * same rules as claimFailedForResend, and one row per number + text (a
   * retried SMS leaves a FAILED row per attempt). */
  async findResendableSms(madrasaId: number, since: Date, limit: number) {
    const failed = await prisma.notificationLog.findMany({
      where: { madrasaId, channel: "SMS", status: "FAILED", createdAt: { gte: since } },
      orderBy: { id: "desc" },
      take: limit,
      select: { id: true, recipient: true, message: true, createdAt: true },
    });
    if (!failed.length) return { rows: [], hasMore: false };

    const recipients = [...new Set(failed.map((row) => row.recipient))];
    const [sent, queued] = await Promise.all([
      prisma.notificationLog.findMany({
        where: { madrasaId, channel: "SMS", status: "SENT", recipient: { in: recipients }, sentAt: { gte: since } },
        select: { recipient: true, message: true, sentAt: true },
      }),
      prisma.smsQueue.findMany({
        where: { madrasaId, recipient: { in: recipients }, status: { in: ["PENDING", "PROCESSING"] } },
        select: { recipient: true, message: true },
      }),
    ]);
    const key = (row: { recipient: string; message: string }) => `${row.recipient}\n${row.message}`;
    const lastSent = new Map<string, number>();
    for (const row of sent) lastSent.set(key(row), Math.max(lastSent.get(key(row)) ?? 0, row.sentAt!.getTime()));
    const taken = new Set(queued.map(key));

    const rows = failed.filter((row) => {
      const k = key(row);
      if (taken.has(k) || (lastSent.get(k) ?? -1) >= row.createdAt.getTime()) return false;
      taken.add(k);
      return true;
    });
    return { rows, hasMore: failed.length === limit };
  }

  private failedSmsWhere(madrasaId: number, since: Date | null, upToId?: number): Prisma.NotificationLogWhereInput {
    return {
      madrasaId,
      channel: "SMS",
      status: "FAILED",
      ...(since && { createdAt: { gte: since } }),
      ...(upToId && { id: { lte: upToId } }),
    };
  }

  countFailedSms(madrasaId: number, since: Date | null) {
    return prisma.notificationLog.aggregate({
      where: this.failedSmsWhere(madrasaId, since),
      _count: { _all: true },
      _max: { id: true },
    });
  }

  deleteFailedSms(madrasaId: number, since: Date | null, upToId: number) {
    return prisma.notificationLog.deleteMany({ where: this.failedSmsWhere(madrasaId, since, upToId) });
  }

  /** After a resend from the history: the failed queue row of the same SMS is
   * done too, so it can't be sent once more from the একক পাঠান page. */
  settleFailedQueueRows(madrasaId: number, recipient: string, message: string) {
    return prisma.smsQueue.updateMany({
      where: { madrasaId, recipient, message, status: "FAILED" },
      data: { status: "SENT", sentAt: new Date(), lastError: null },
    });
  }

  findSetting(madrasaId: number, eventKey: string) {
    return prisma.notificationSetting.findUnique({
      where: { madrasaId_eventKey: { madrasaId, eventKey } },
    });
  }

  findAllSettings(madrasaId: number) {
    return prisma.notificationSetting.findMany({ where: { madrasaId } });
  }

  upsertSetting(
    madrasaId: number,
    eventKey: string,
    data: { isEnabled: number; template: string },
  ) {
    return prisma.notificationSetting.upsert({
      where: { madrasaId_eventKey: { madrasaId, eventKey } },
      update: data,
      create: { madrasaId, eventKey, ...data },
    });
  }

  async findMasterEnabled(madrasaId: number) {
    const madrasa = await prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { autoNotificationsEnabled: true },
    });
    return madrasa ? !!madrasa.autoNotificationsEnabled : true;
  }

  setMasterEnabled(madrasaId: number, enabled: boolean) {
    return prisma.madrasa.update({
      where: { id: madrasaId },
      data: { autoNotificationsEnabled: enabled ? 1 : 0 },
      select: { autoNotificationsEnabled: true },
    });
  }

  /* ================= DASHBOARD SUMMARY ================= */

  groupByChannelAndStatus(madrasaId: number) {
    return prisma.notificationLog.groupBy({
      by: ["channel", "status"],
      where: { madrasaId },
      _count: { _all: true },
    });
  }

  /** Daily sent/failed counts for the last `limit` days with at least one
   * notification, oldest first - feeds the SMS/ইমেইল dashboard's sending
   * trend chart. Raw SQL since GROUP BY on a formatted date has no clean
   * Prisma equivalent (same reasoning as dashboard.repository.ts's
   * period-based queries). */
  findDailyTrend(madrasaId: number, days: number) {
    return prisma.$queryRaw<{ period: string; sent: bigint; failed: bigint }[]>`
      SELECT to_char(created_at, 'YYYY-MM-DD') AS period,
        COUNT(*) FILTER (WHERE status = 'SENT') AS sent,
        COUNT(*) FILTER (WHERE status = 'FAILED') AS failed
      FROM notification_logs
      WHERE madrasa_id = ${madrasaId} AND created_at >= NOW() - (${days} || ' days')::interval
      GROUP BY 1
      ORDER BY 1 ASC
    `;
  }
}

export const notificationRepository = new NotificationRepository();
