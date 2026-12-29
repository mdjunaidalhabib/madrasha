/**
 * দাতা সদস্য Phase 2 service: এলাকা, আদায়কারী (+ জমা মেলানো), রসিদ বই,
 * রিমাইন্ডার SMS, আদায়কারী/রসিদ অডিট reports and the caller's own
 * collector card. Member/payment logic stays in donor-member.service.ts.
 */
import { publicSendError } from "../../shared/notifications/send-error.util";
import { Prisma } from "@prisma/client";
import { env } from "../../shared/config/env";
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { resolveDefaultLanguage } from "../../shared/utils/institution.util";
import { notificationService } from "../notifications/notification.service";
import { DONOR_ACTIVITY, MAX_MANUAL_REMINDERS, MAX_REPORT_RANGE_DAYS, SERIAL_RETRY_LIMIT } from "./donor-member.constants";
import type {
  AreaBody,
  AssignAreaCollectorBody,
  CollectorBody,
  CollectorsReportQuery,
  HandoverBody,
  ReceiptBookBody,
  ReminderLogsQuery,
  ReminderSettingsBody,
  ReminderTargetBody,
  VoidBody,
} from "./donor-member-ops.dto";
import {
  AreaRow,
  BookRow,
  CollectorRow,
  donorMemberOpsRepository,
  DonorMemberOpsRepository,
  HandoverRow,
  PendingPaymentRow,
} from "./donor-member-ops.repository";
import {
  checkHandoverPayments,
  defaultReminderTemplate,
  DonorScope,
  findOverlappingBook,
  FULL_SCOPE,
  isAutoReminderDue,
  isOwnScope,
  leafStates,
  REMINDER_PLACEHOLDERS,
  reminderSkipReason,
  ReminderSkipReason,
  renderReminderTemplate,
  smsSegments,
  summarizeLeaves,
} from "./donor-member-ops.rules";
import { dateToDay, dayToDate, dhakaMonth, dhakaToday, monthToDate, toBnDigits } from "./donor-member.rules";
import { donorMemberService, DonorMemberService } from "./donor-member.service";

/* ================= helpers ================= */

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const taka = (n: number) => `${n} টাকা`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const areaNotFound = () => new NotFoundError(t({ bn: "এলাকা পাওয়া যায়নি", en: "Area not found" }));
const collectorNotFound = () => new NotFoundError(t({ bn: "আদায়কারী পাওয়া যায়নি", en: "Collector not found" }));
const bookNotFound = () => new NotFoundError(t({ bn: "রসিদ বই পাওয়া যায়নি", en: "Receipt book not found" }));
const handoverNotFound = () => new NotFoundError(t({ bn: "জমার তথ্য পাওয়া যায়নি", en: "Hand-over not found" }));

const BOOK_STATUS_BN: Record<string, string> = { ACTIVE: "সক্রিয়", RETURNED: "ফেরত দেওয়া", CLOSED: "বন্ধ" };
const SKIP_REASON_BN: Record<ReminderSkipReason, string> = {
  NO_PHONE: "ফোন নেই",
  SMS_OFF: "SMS বন্ধ",
  NO_DUE: "বকেয়া নেই",
  INACTIVE: "সক্রিয় নয়",
};

const areaDTO = (a: AreaRow & { memberCount?: number }) => ({
  id: a.id,
  name: a.name,
  defaultCollectorId: a.defaultCollectorId,
  defaultCollector: a.defaultCollector ? { id: a.defaultCollector.id, name: a.defaultCollector.name } : null,
  memberCount: a.memberCount ?? 0,
  sortOrder: a.sortOrder,
  isActive: a.isActive,
});

const collectorDTO = (c: CollectorRow, stats: { memberCount?: number; cashInHand?: number; pendingCount?: number } = {}) => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  userId: c.userId,
  user: c.user ? { id: c.user.id, name: c.user.name } : null,
  isActive: c.isActive,
  note: c.note,
  memberCount: stats.memberCount ?? 0,
  cashInHand: round2(stats.cashInHand ?? 0),
  pendingCount: stats.pendingCount ?? 0,
});

const pendingDTO = (p: PendingPaymentRow) => ({
  id: p.id,
  receiptNo: p.receiptNo,
  bookReceiptNo: p.bookReceiptNo,
  bookNo: p.book?.bookNo ?? null,
  member: { memberNo: p.member.memberNo, name: p.member.name },
  amount: Number(p.amount),
  paidOn: dateToDay(p.paidOn) as string,
  method: p.method,
});

/** One reminder SMS; resolves to the gateway outcome (never throws). */
export type ReminderSender = (
  madrasaId: number,
  userId: number | null,
  phone: string,
  message: string,
) => Promise<{ ok: boolean; error?: string | null }>;

const defaultSender: ReminderSender = async (madrasaId, userId, phone, message) => {
  try {
    const res = await notificationService.send(madrasaId, userId ?? undefined, { channel: "SMS", recipients: [phone], message });
    const first = res.results[0] as { status?: string; error?: string } | undefined;
    return first?.status === "SENT" ? { ok: true } : { ok: false, error: first?.error ?? "failed" };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "failed" };
  }
};

export class DonorMemberOpsService {
  constructor(
    private readonly repository: DonorMemberOpsRepository = donorMemberOpsRepository,
    private readonly members: DonorMemberService = donorMemberService,
    private readonly now: () => Date = () => new Date(),
    private readonly sender: ReminderSender = defaultSender,
  ) {}

  /* ================= areas ================= */

  async listAreas(madrasaId: number) {
    return (await this.repository.listAreas(madrasaId)).map(areaDTO);
  }

  private async requireArea(madrasaId: number, id: number) {
    const row = await this.repository.findArea(madrasaId, id);
    if (!row) throw areaNotFound();
    return row;
  }

  private async requireCollector(madrasaId: number, id: number) {
    const row = await this.repository.findCollector(madrasaId, id);
    if (!row) throw collectorNotFound();
    return row;
  }

  private async optionalCollector(madrasaId: number, id: number | null | undefined) {
    return id ? this.requireCollector(madrasaId, id) : null;
  }

  private async assertAreaNameFree(madrasaId: number, name: string, exceptId?: number) {
    const clash = await this.repository.findAreaByName(madrasaId, name);
    if (clash && clash.id !== exceptId) {
      throw new ConflictError(t({ bn: "এই নামে একটি এলাকা আগে থেকেই আছে", en: "An area with this name already exists" }));
    }
  }

  async createArea(madrasaId: number, userId: number | null, body: AreaBody) {
    await this.assertAreaNameFree(madrasaId, body.name);
    const collector = await this.optionalCollector(madrasaId, body.defaultCollectorId);
    let row: AreaRow;
    try {
      row = await this.repository.createArea({
        madrasaId,
        name: body.name,
        defaultCollectorId: collector?.id ?? null,
        isActive: body.isActive ?? true,
        sortOrder: (await this.repository.maxAreaSortOrder(madrasaId)) + 1,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই নামে একটি এলাকা আগে থেকেই আছে", en: "An area with this name already exists" }));
      throw err;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.AREA,
      entity_id: row.id,
      details: `দাতা সদস্যের এলাকা যোগ করা হয়েছে — ${row.name}, ডিফল্ট আদায়কারী: ${show(collector?.name)}`,
    });
    return areaDTO({ ...row, memberCount: 0 });
  }

  async updateArea(madrasaId: number, userId: number | null, id: number, body: AreaBody) {
    const existing = await this.requireArea(madrasaId, id);
    await this.assertAreaNameFree(madrasaId, body.name, id);
    const collector =
      body.defaultCollectorId !== undefined ? await this.optionalCollector(madrasaId, body.defaultCollectorId) : existing.defaultCollector;
    const renamed = body.name !== existing.name ? body.name : null;
    let result: { row: AreaRow; renamedMembers: number };
    try {
      result = await this.repository.updateArea(
        madrasaId,
        id,
        {
          name: body.name,
          defaultCollectorId: collector?.id ?? null,
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
        renamed,
      );
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই নামে একটি এলাকা আগে থেকেই আছে", en: "An area with this name already exists" }));
      throw err;
    }
    const changes = [
      ["নাম", existing.name, result.row.name],
      ["ডিফল্ট আদায়কারী", show(existing.defaultCollector?.name), show(collector?.name)],
      ["অবস্থা", existing.isActive ? "সক্রিয়" : "নিষ্ক্রিয়", result.row.isActive ? "সক্রিয়" : "নিষ্ক্রিয়"],
    ]
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b]) => `${label}: ${a} → ${b}`);
    if (renamed && result.renamedMembers) changes.push(`${toBnDigits(result.renamedMembers)} জন সদস্যের এলাকার নাম আপডেট করা হয়েছে`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.AREA,
      entity_id: id,
      details: [`দাতা সদস্যের এলাকা আপডেট করা হয়েছে — ${existing.name}`, ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n"),
    });
    return areaDTO({ ...result.row, memberCount: await this.repository.countMembersOfArea(madrasaId, id) });
  }

  async deleteArea(madrasaId: number, userId: number | null, id: number) {
    const existing = await this.requireArea(madrasaId, id);
    const used = await this.repository.countMembersOfArea(madrasaId, id);
    if (used > 0) {
      throw new ConflictError(
        t({
          bn: `এই এলাকায় ${toBnDigits(used)} জন সদস্য আছেন — আগে তাদের এলাকা পরিবর্তন করুন অথবা এলাকাটি নিষ্ক্রিয় করুন`,
          en: `${used} member(s) are in this area — move them first or deactivate the area`,
        }),
      );
    }
    await this.repository.deleteArea(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.AREA,
      entity_id: id,
      details: `দাতা সদস্যের এলাকা মুছে ফেলা হয়েছে — ${existing.name}`,
    });
    return { id };
  }

  async reorderAreas(madrasaId: number, userId: number | null, ids: number[]) {
    const unique = [...new Set(ids)];
    const areas = await this.repository.listAreas(madrasaId);
    const known = new Set(areas.map((a) => a.id));
    if (unique.some((id) => !known.has(id))) throw areaNotFound();
    const order = [...unique, ...areas.map((a) => a.id).filter((id) => !unique.includes(id))];
    await this.repository.reorderAreas(madrasaId, order);
    const byId = new Map(areas.map((a) => [a.id, a.name]));
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.AREA,
      details: `দাতা সদস্যের এলাকার ক্রম পরিবর্তন করা হয়েছে\n${order.map((id, i) => `${i + 1}. ${byId.get(id)}`).join("\n")}`,
    });
    return this.listAreas(madrasaId);
  }

  async assignAreaCollector(madrasaId: number, userId: number | null, areaId: number, body: AssignAreaCollectorBody) {
    const area = await this.requireArea(madrasaId, areaId);
    const collector = await this.optionalCollector(madrasaId, body.collectorId);
    const res = await this.repository.assignAreaCollector(madrasaId, areaId, collector?.id ?? null, body.onlyUnassigned);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.AREA,
      entity_id: areaId,
      details: [
        `এলাকার সদস্যদের আদায়কারী নির্ধারণ করা হয়েছে — ${area.name}`,
        `আদায়কারী: ${show(collector?.name)}${body.onlyUnassigned ? " (শুধু আদায়কারী ছাড়া সদস্যরা)" : " (এলাকার সব সদস্য)"}`,
        `সদস্য সংখ্যা: ${toBnDigits(res.count)} জন`,
      ].join("\n"),
    });
    return { updated: res.count };
  }

  /* ================= collectors ================= */

  async listCollectors(madrasaId: number) {
    return (await this.repository.listCollectors(madrasaId)).map((c) => collectorDTO(c, c));
  }

  async getCollector(madrasaId: number, id: number) {
    const row = await this.requireCollector(madrasaId, id);
    const [cash, members] = await Promise.all([
      this.repository.collectorCash(madrasaId, id),
      this.members.computeAll(madrasaId, FULL_SCOPE, { collectorId: id }),
    ]);
    return {
      ...collectorDTO(row, { memberCount: members.length, cashInHand: cash.amount, pendingCount: cash.count }),
      totalDue: round2(members.reduce((sum, m) => sum + m.statement.totals.totalDue, 0)),
    };
  }

  async linkableUsers(madrasaId: number) {
    const rows = await this.repository.listLinkableUsers(madrasaId);
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.mobile,
      collector: u.donorCollectors[0] ? { id: u.donorCollectors[0].id, name: u.donorCollectors[0].name } : null,
    }));
  }

  private async assertUserLinkable(madrasaId: number, userId: number | null | undefined, exceptCollectorId?: number) {
    if (!userId) return null;
    const user = await this.repository.findUser(madrasaId, userId);
    if (!user) throw new NotFoundError(t({ bn: "ব্যবহারকারী পাওয়া যায়নি", en: "User not found" }));
    const linked = await this.repository.findCollectorByUser(madrasaId, userId);
    if (linked && linked.id !== exceptCollectorId) {
      throw new ConflictError(
        t({
          bn: `এই ব্যবহারকারী আগে থেকেই আদায়কারী "${linked.name}"-এর সাথে যুক্ত`,
          en: `This user is already linked to collector "${linked.name}"`,
        }),
      );
    }
    return user;
  }

  async createCollector(madrasaId: number, userId: number | null, body: CollectorBody) {
    const user = await this.assertUserLinkable(madrasaId, body.userId);
    let row: CollectorRow;
    try {
      row = await this.repository.createCollector({
        madrasaId,
        name: body.name,
        phone: body.phone ?? null,
        userId: user?.id ?? null,
        isActive: body.isActive ?? true,
        note: body.note ?? null,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই ব্যবহারকারী আগে থেকেই একজন আদায়কারীর সাথে যুক্ত", en: "This user is already linked to a collector" }));
      throw err;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.COLLECTOR,
      entity_id: row.id,
      details: `আদায়কারী যোগ করা হয়েছে — ${row.name}, ফোন: ${show(row.phone)}, লগইন: ${show(user?.name)}`,
    });
    return collectorDTO(row);
  }

  async updateCollector(madrasaId: number, userId: number | null, id: number, body: CollectorBody) {
    const existing = await this.requireCollector(madrasaId, id);
    const user = body.userId !== undefined ? await this.assertUserLinkable(madrasaId, body.userId, id) : existing.user;
    let row: CollectorRow;
    try {
      row = await this.repository.updateCollector(id, {
        name: body.name,
        phone: body.phone !== undefined ? (body.phone ?? null) : existing.phone,
        userId: user?.id ?? null,
        note: body.note !== undefined ? (body.note ?? null) : existing.note,
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই ব্যবহারকারী আগে থেকেই একজন আদায়কারীর সাথে যুক্ত", en: "This user is already linked to a collector" }));
      throw err;
    }
    const changes = [
      ["নাম", existing.name, row.name],
      ["ফোন", show(existing.phone), show(row.phone)],
      ["লগইন", show(existing.user?.name), show(row.user?.name)],
      ["অবস্থা", existing.isActive ? "সক্রিয়" : "নিষ্ক্রিয়", row.isActive ? "সক্রিয়" : "নিষ্ক্রিয়"],
      ["নোট", show(existing.note), show(row.note)],
    ]
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b]) => `${label}: ${a} → ${b}`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.COLLECTOR,
      entity_id: id,
      details: [`আদায়কারীর তথ্য আপডেট করা হয়েছে — ${existing.name}`, ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n"),
    });
    const [cash, memberCount] = await Promise.all([
      this.repository.collectorCash(madrasaId, id),
      this.repository.countMembersOfCollector(madrasaId, id),
    ]);
    return collectorDTO(row, { memberCount, cashInHand: cash.amount, pendingCount: cash.count });
  }

  async deleteCollector(madrasaId: number, userId: number | null, id: number) {
    const existing = await this.requireCollector(madrasaId, id);
    const payments = await this.repository.countPaymentsOfCollector(madrasaId, id);
    if (payments > 0) {
      throw new ConflictError(
        t({
          bn: `এই আদায়কারীর ${toBnDigits(payments)}টি আদায়ের রেকর্ড আছে — মুছে ফেলা যাবে না, নিষ্ক্রিয় করুন`,
          en: `This collector has ${payments} payment(s) — deactivate instead of deleting`,
        }),
      );
    }
    await this.repository.deleteCollector(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.COLLECTOR,
      entity_id: id,
      details: `আদায়কারী মুছে ফেলা হয়েছে — ${existing.name}\nতার সদস্য, এলাকা ও রসিদ বই থেকে আদায়কারী সরিয়ে দেওয়া হয়েছে`,
    });
    return { id };
  }

  async assignMembers(madrasaId: number, userId: number | null, collectorId: number, memberNos: number[]) {
    const collector = await this.requireCollector(madrasaId, collectorId);
    const unique = [...new Set(memberNos)];
    const rows = await this.repository.findMembersByNos(madrasaId, unique);
    const found = new Set(rows.map((r) => r.memberNo));
    const missing = unique.filter((n) => !found.has(n));
    if (missing.length) {
      throw new NotFoundError(t({ bn: `সদস্য নং ${missing.join(", ")} পাওয়া যায়নি`, en: `Member no ${missing.join(", ")} not found` }));
    }
    const changed = rows.filter((r) => r.collectorId !== collectorId);
    const res = changed.length ? await this.repository.setMembersCollector(madrasaId, changed.map((r) => r.id), collectorId) : { count: 0 };
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.COLLECTOR,
      entity_id: collectorId,
      details: [
        `সদস্যদের আদায়কারী পরিবর্তন করা হয়েছে — নতুন আদায়কারী: ${collector.name}, ${toBnDigits(res.count)} জন সদস্য`,
        ...changed.slice(0, 200).map((r) => `সদস্য নং ${r.memberNo} (${r.name}): ${show(r.collector?.name)} → ${collector.name}`),
        ...(changed.length > 200 ? [`... আরও ${toBnDigits(changed.length - 200)} জন`] : []),
      ].join("\n"),
    });
    return { updated: res.count };
  }

  /* ================= handovers ================= */

  async pending(madrasaId: number, collectorId: number) {
    await this.requireCollector(madrasaId, collectorId);
    const rows = await this.repository.findPendingPayments(madrasaId, collectorId);
    return rows.map(pendingDTO);
  }

  private handoverDTO(h: HandoverRow, names: Map<number, string>) {
    return {
      id: h.id,
      handoverNo: h.handoverNo,
      collectorId: h.collectorId,
      amount: Number(h.amount),
      handedOn: dateToDay(h.handedOn) as string,
      note: h.note,
      receivedById: h.receivedById,
      receivedByName: h.receivedById ? names.get(h.receivedById) ?? null : null,
      paymentCount: h._count.payments,
      createdAt: h.createdAt.toISOString(),
    };
  }

  private async userNames(ids: (number | null)[]): Promise<Map<number, string>> {
    return this.members.userNames(ids.filter((id): id is number => !!id));
  }

  async createHandover(madrasaId: number, userId: number | null, collectorId: number, body: HandoverBody) {
    const collector = await this.requireCollector(madrasaId, collectorId);
    const ids = [...new Set(body.paymentIds)];
    const handedOn = body.handedOn ?? dhakaToday(this.now());

    let created: { id: number; handoverNo: number; amount: number } | null = null;
    for (let attempt = 0; attempt < SERIAL_RETRY_LIMIT && !created; attempt++) {
      try {
        created = await this.repository.runTransaction(async (tx) => {
          const rows = await this.repository.findPaymentsForHandover(tx, madrasaId, ids);
          const check = checkHandoverPayments(
            collectorId,
            ids,
            rows.map((r) => ({ ...r, amount: Number(r.amount) })),
          );
          if (!check.ok) {
            throw new ConflictError(
              check.problems.some((p) => p.problem === "ALREADY_HANDED")
                ? t({ bn: "কিছু রসিদের টাকা আগেই জমা নেওয়া হয়েছে — তালিকাটি আবার লোড করুন", en: "Some payments were already handed over — reload the list" })
                : t({ bn: "নির্বাচিত রসিদগুলো এই আদায়কারীর জমা না দেওয়া নগদ আদায় নয়", en: "The selected payments are not this collector's pending cash" }),
              { problems: check.problems },
            );
          }
          const handoverNo = (await this.repository.maxHandoverNo(tx, madrasaId)) + 1;
          const amount = check.amountCents / 100;
          const row = await this.repository.createHandover(tx, {
            madrasaId,
            collectorId,
            handoverNo,
            amount,
            handedOn: dayToDate(handedOn),
            receivedById: userId,
            note: body.note ?? null,
          });
          // Conditional claim (handoverId IS NULL): a concurrent hand-over of
          // the same payment makes the count short and rolls this one back.
          const marked = await this.repository.markPaymentsHanded(tx, madrasaId, collectorId, ids, row.id);
          if (marked.count !== ids.length) {
            throw new ConflictError(
              t({ bn: "কিছু রসিদের টাকা এইমাত্র অন্য জমায় নেওয়া হয়েছে — তালিকাটি আবার লোড করুন", en: "Some payments were just handed over elsewhere — reload the list" }),
            );
          }
          return { id: row.id, handoverNo: row.handoverNo, amount };
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    if (!created) throw new ConflictError(t({ bn: "জমা নং তৈরি করা যায়নি — আবার চেষ্টা করুন", en: "Could not assign a hand-over no — please retry" }));

    const cash = await this.repository.collectorCash(madrasaId, collectorId);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.HANDOVER,
      entity_id: created.id,
      details: [
        `আদায়কারীর জমা গ্রহণ করা হয়েছে — ${collector.name}, জমা নং ${created.handoverNo}`,
        `পরিমাণ: ${taka(created.amount)}, রসিদ: ${toBnDigits(ids.length)}টি, তারিখ: ${handedOn}`,
        `হাতে নগদ: ${taka(round2(cash.amount + created.amount))} → ${taka(round2(cash.amount))}`,
        ...(body.note ? [`নোট: ${body.note}`] : []),
      ].join("\n"),
    });
    return this.getHandover(madrasaId, created.id);
  }

  async listHandovers(madrasaId: number, collectorId: number) {
    await this.requireCollector(madrasaId, collectorId);
    const rows = await this.repository.listHandovers(madrasaId, collectorId);
    const names = await this.userNames(rows.map((r) => r.receivedById));
    return rows.map((r) => this.handoverDTO(r, names));
  }

  async getHandover(madrasaId: number, id: number) {
    const row = await this.repository.findHandover(madrasaId, id);
    if (!row) throw handoverNotFound();
    const [payments, names] = await Promise.all([
      this.repository.findHandoverPayments(madrasaId, id),
      this.userNames([row.receivedById]),
    ]);
    return {
      handover: this.handoverDTO(row, names),
      collector: { id: row.collector.id, name: row.collector.name, phone: row.collector.phone },
      payments: payments.map(pendingDTO),
    };
  }

  async deleteHandover(madrasaId: number, userId: number | null, id: number) {
    const row = await this.repository.findHandover(madrasaId, id);
    if (!row) throw handoverNotFound();
    const released = await this.repository.softDeleteHandover(madrasaId, id);
    if (released === null) throw handoverNotFound();
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.HANDOVER,
      entity_id: id,
      details: [
        `আদায়কারীর জমা বাতিল করা হয়েছে — ${row.collector.name}, জমা নং ${row.handoverNo}`,
        `পরিমাণ: ${taka(Number(row.amount))}, তারিখ: ${dateToDay(row.handedOn)}`,
        `কাজ: ${toBnDigits(released)}টি রসিদ আবার "জমা বাকি" তালিকায় ফিরেছে`,
      ].join("\n"),
    });
    return { id };
  }

  /* ================= receipt books ================= */

  private bookDTO(b: BookRow, payments: number[], voids: number[]) {
    const summary = summarizeLeaves(b, payments, voids);
    return {
      id: b.id,
      bookNo: b.bookNo,
      startNo: b.startNo,
      endNo: b.endNo,
      collectorId: b.collectorId,
      collector: b.collector ? { id: b.collector.id, name: b.collector.name } : null,
      issuedOn: dateToDay(b.issuedOn),
      status: b.status,
      note: b.note,
      total: b.endNo - b.startNo + 1,
      used: summary.used,
      voided: summary.voided,
      remaining: summary.remaining,
      nextLeaf: b.status === "ACTIVE" ? summary.nextLeaf : null,
      gapCount: summary.gaps.length,
    };
  }

  /** Own-scoped collectors only see the books assigned to them. */
  async listBooks(madrasaId: number, scope: DonorScope = FULL_SCOPE) {
    if (isOwnScope(scope) && scope.collectorId == null) return [];
    const books = await this.repository.listBooks(madrasaId, isOwnScope(scope) ? { collectorId: scope.collectorId } : {});
    const usage = await this.repository.leafUsage(madrasaId, books.map((b) => b.id));
    return books.map((b) => this.bookDTO(b, usage.payments.get(b.id) ?? [], usage.voids.get(b.id) ?? []));
  }

  private async requireBook(madrasaId: number, id: number) {
    const row = await this.repository.findBook(madrasaId, id);
    if (!row) throw bookNotFound();
    return row;
  }

  private async assertBookFits(madrasaId: number, body: ReceiptBookBody, exceptId?: number) {
    const clashNo = await this.repository.findBookByNo(madrasaId, body.bookNo);
    if (clashNo && clashNo.id !== exceptId) {
      throw new ConflictError(t({ bn: "এই নং-এর একটি রসিদ বই আগে থেকেই আছে", en: "A receipt book with this no already exists" }));
    }
    const status = body.status ?? "ACTIVE";
    const overlap = findOverlappingBook({ id: exceptId, startNo: body.startNo, endNo: body.endNo, status }, await this.repository.bookRanges(madrasaId));
    if (overlap) {
      throw new BadRequestError(
        t({
          bn: `পাতা নং ${body.startNo}–${body.endNo} রসিদ বই ${overlap.bookNo}-এর (${overlap.startNo}–${overlap.endNo}) সাথে মিলে যায় — চালু বইয়ের পাতা নং আলাদা হতে হবে`,
          en: `Leaves ${body.startNo}–${body.endNo} overlap book ${overlap.bookNo} (${overlap.startNo}–${overlap.endNo})`,
        }),
      );
    }
  }

  async createBook(madrasaId: number, userId: number | null, body: ReceiptBookBody) {
    await this.assertBookFits(madrasaId, body);
    const collector = await this.optionalCollector(madrasaId, body.collectorId);
    let row: BookRow;
    try {
      row = await this.repository.createBook({
        madrasaId,
        bookNo: body.bookNo,
        startNo: body.startNo,
        endNo: body.endNo,
        collectorId: collector?.id ?? null,
        issuedOn: body.issuedOn ? dayToDate(body.issuedOn) : null,
        status: body.status ?? "ACTIVE",
        note: body.note ?? null,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই নং-এর একটি রসিদ বই আগে থেকেই আছে", en: "A receipt book with this no already exists" }));
      throw err;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.BOOK,
      entity_id: row.id,
      details: `রসিদ বই যোগ করা হয়েছে — বই নং ${row.bookNo}, পাতা ${row.startNo}–${row.endNo}, আদায়কারী: ${show(collector?.name)}, অবস্থা: ${BOOK_STATUS_BN[row.status]}`,
    });
    return this.bookDTO(row, [], []);
  }

  async updateBook(madrasaId: number, userId: number | null, id: number, body: ReceiptBookBody) {
    const existing = await this.requireBook(madrasaId, id);
    await this.assertBookFits(madrasaId, body, id);
    const usage = await this.repository.leafUsage(madrasaId, [id]);
    const leaves = [...(usage.payments.get(id) ?? []), ...(usage.voids.get(id) ?? [])];
    const outside = leaves.filter((n) => n < body.startNo || n > body.endNo);
    if (outside.length) {
      throw new BadRequestError(
        t({
          bn: `পাতা নং ${[...new Set(outside)].sort((a, b) => a - b).slice(0, 10).join(", ")} ব্যবহৃত/বাতিল — নতুন সীমা এগুলো বাদ দিতে পারে না`,
          en: `Leaves ${[...new Set(outside)].slice(0, 10).join(", ")} are used/voided — the new range must include them`,
        }),
      );
    }
    const collector = body.collectorId !== undefined ? await this.optionalCollector(madrasaId, body.collectorId) : existing.collector;
    let row: BookRow;
    try {
      row = await this.repository.updateBook(id, {
        bookNo: body.bookNo,
        startNo: body.startNo,
        endNo: body.endNo,
        collectorId: collector?.id ?? null,
        issuedOn: body.issuedOn !== undefined ? (body.issuedOn ? dayToDate(body.issuedOn) : null) : existing.issuedOn,
        ...(body.status ? { status: body.status } : {}),
        note: body.note !== undefined ? (body.note ?? null) : existing.note,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই নং-এর একটি রসিদ বই আগে থেকেই আছে", en: "A receipt book with this no already exists" }));
      throw err;
    }
    const changes = [
      ["বই নং", existing.bookNo, row.bookNo],
      ["পাতা", `${existing.startNo}–${existing.endNo}`, `${row.startNo}–${row.endNo}`],
      ["আদায়কারী", show(existing.collector?.name), show(row.collector?.name)],
      ["দেওয়ার তারিখ", show(dateToDay(existing.issuedOn)), show(dateToDay(row.issuedOn))],
      ["অবস্থা", BOOK_STATUS_BN[existing.status], BOOK_STATUS_BN[row.status]],
      ["নোট", show(existing.note), show(row.note)],
    ]
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b]) => `${label}: ${a} → ${b}`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.BOOK,
      entity_id: id,
      details: [`রসিদ বই আপডেট করা হয়েছে — বই নং ${existing.bookNo}`, ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n"),
    });
    return this.bookDTO(row, usage.payments.get(id) ?? [], usage.voids.get(id) ?? []);
  }

  async deleteBook(madrasaId: number, userId: number | null, id: number) {
    const existing = await this.requireBook(madrasaId, id);
    const used = await this.repository.countLivePaymentsOfBook(madrasaId, id);
    if (used > 0) {
      throw new ConflictError(
        t({
          bn: `এই বইয়ের ${toBnDigits(used)}টি পাতা রসিদে ব্যবহৃত হয়েছে — মুছে ফেলা যাবে না, বন্ধ (CLOSED) করুন`,
          en: `${used} leaf/leaves of this book are used — close it instead of deleting`,
        }),
      );
    }
    await this.repository.deleteBook(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.BOOK,
      entity_id: id,
      details: `রসিদ বই মুছে ফেলা হয়েছে — বই নং ${existing.bookNo}, পাতা ${existing.startNo}–${existing.endNo}`,
    });
    return { id };
  }

  async leaves(madrasaId: number, id: number) {
    const book = await this.requireBook(madrasaId, id);
    const [payments, voids] = await Promise.all([this.repository.bookLeafPayments(madrasaId, id), this.repository.bookVoids(madrasaId, id)]);
    const paymentByLeaf = new Map<number, (typeof payments)[number]>();
    for (const p of payments) if (!paymentByLeaf.has(p.bookReceiptNo as number)) paymentByLeaf.set(p.bookReceiptNo as number, p);
    const voidByLeaf = new Map(voids.map((v) => [v.leafNo, v]));
    const leafNos = payments.map((p) => p.bookReceiptNo as number);
    const summary = summarizeLeaves(book, leafNos, voids.map((v) => v.leafNo));
    const states = leafStates(book, new Set(leafNos), new Set(voidByLeaf.keys()));
    return {
      book: this.bookDTO(book, leafNos, voids.map((v) => v.leafNo)),
      leaves: states.map(({ leafNo, state }) => {
        const p = paymentByLeaf.get(leafNo);
        const v = voidByLeaf.get(leafNo);
        return {
          leafNo,
          state,
          payment: p
            ? { id: p.id, receiptNo: p.receiptNo, member: { memberNo: p.member.memberNo, name: p.member.name }, amount: Number(p.amount), paidOn: dateToDay(p.paidOn) as string }
            : null,
          void: v ? { id: v.id, reason: v.reason } : null,
        };
      }),
      gaps: summary.gaps,
      duplicates: summary.duplicates,
    };
  }

  async addVoid(madrasaId: number, userId: number | null, bookId: number, body: VoidBody) {
    const book = await this.requireBook(madrasaId, bookId);
    if (body.leafNo < book.startNo || body.leafNo > book.endNo) {
      throw new BadRequestError(
        t({
          bn: `পাতা নং ${body.leafNo} বই ${book.bookNo}-এর সীমার (${book.startNo}–${book.endNo}) বাইরে`,
          en: `Leaf ${body.leafNo} is outside book ${book.bookNo} (${book.startNo}–${book.endNo})`,
        }),
      );
    }
    const taken = await this.repository.leafTaken(madrasaId, bookId, body.leafNo);
    if (taken === "USED") {
      throw new ConflictError(t({ bn: `পাতা নং ${body.leafNo} একটি রসিদে ব্যবহৃত — বাতিল করা যাবে না`, en: `Leaf ${body.leafNo} is used by a payment` }));
    }
    let row: { id: number; leafNo: number; reason: string };
    try {
      row = await this.repository.createVoid({ madrasaId, bookId, leafNo: body.leafNo, reason: body.reason, createdById: userId });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই পাতা আগেই বাতিল করা হয়েছে", en: "This leaf is already voided" }));
      throw err;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.VOID,
      entity_id: row.id,
      details: `রসিদ বইয়ের পাতা বাতিল করা হয়েছে — বই নং ${book.bookNo}, পাতা নং ${row.leafNo}\nকারণ: ${row.reason}`,
    });
    return { id: row.id, leafNo: row.leafNo, reason: row.reason };
  }

  async removeVoid(madrasaId: number, userId: number | null, id: number) {
    const row = await this.repository.findVoid(madrasaId, id);
    if (!row) throw new NotFoundError(t({ bn: "বাতিল পাতার তথ্য পাওয়া যায়নি", en: "Voided leaf not found" }));
    await this.repository.deleteVoid(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.VOID,
      entity_id: id,
      details: `রসিদ বইয়ের বাতিল পাতা ফিরিয়ে আনা হয়েছে — বই নং ${row.book.bookNo}, পাতা নং ${row.leafNo}\nবাতিলের কারণ ছিল: ${row.reason}`,
    });
    return { id, bookId: row.bookId };
  }

  async receiptAudit(madrasaId: number) {
    const books = await this.repository.listBooks(madrasaId);
    const usage = await this.repository.leafUsage(madrasaId, books.map((b) => b.id));
    const rows = books.map((b) => {
      const s = summarizeLeaves(b, usage.payments.get(b.id) ?? [], usage.voids.get(b.id) ?? []);
      return {
        bookId: b.id,
        bookNo: b.bookNo,
        startNo: b.startNo,
        endNo: b.endNo,
        status: b.status,
        collector: b.collector ? { id: b.collector.id, name: b.collector.name } : null,
        used: s.used,
        voided: s.voided,
        remaining: s.remaining,
        gaps: s.gaps,
        duplicates: s.duplicates,
      };
    });
    return {
      rows,
      totals: {
        books: rows.length,
        used: rows.reduce((sum, r) => sum + r.used, 0),
        voided: rows.reduce((sum, r) => sum + r.voided, 0),
        gaps: rows.reduce((sum, r) => sum + r.gaps.length, 0),
        duplicates: rows.reduce((sum, r) => sum + r.duplicates.length, 0),
      },
    };
  }

  /* ================= reports / me ================= */

  async collectorsReport(madrasaId: number, query: CollectorsReportQuery) {
    const today = dhakaToday(this.now());
    const from = query.from ?? `${today.slice(0, 7)}-01`;
    const to = query.to ?? today;
    if (from > to) throw new BadRequestError(t({ bn: "শুরুর তারিখ শেষের তারিখের পরে হতে পারে না", en: "From date must not be after to date" }));
    if ((dayToDate(to).getTime() - dayToDate(from).getTime()) / 86_400_000 > MAX_REPORT_RANGE_DAYS) {
      throw new BadRequestError(t({ bn: "তারিখের সীমা অনেক বড়", en: "Date range is too large" }));
    }
    const [collectors, collected, handed, all] = await Promise.all([
      this.repository.listCollectors(madrasaId),
      this.repository.collectedByCollector(madrasaId, dayToDate(from), dayToDate(to)),
      this.repository.handedOverByCollector(madrasaId, dayToDate(from), dayToDate(to)),
      this.members.computeAll(madrasaId),
    ]);
    const dueBy = new Map<number | null, { members: number; due: number }>();
    for (const { member, statement } of all) {
      const key = member.collectorId ?? null;
      const g = dueBy.get(key) ?? { members: 0, due: 0 };
      g.members++;
      g.due += statement.totals.totalDue;
      dueBy.set(key, g);
    }
    type Row = {
      collector: { id: number; name: string; isActive: boolean } | null;
      members: number;
      collected: number;
      collectedCount: number;
      handedOver: number;
      cashInHand: number;
      dueTotal: number;
    };
    const rows: Row[] = collectors.map((c) => ({
      collector: { id: c.id, name: c.name, isActive: c.isActive },
      members: dueBy.get(c.id)?.members ?? 0,
      collected: round2(collected.get(c.id)?.amount ?? 0),
      collectedCount: collected.get(c.id)?.count ?? 0,
      handedOver: round2(handed.get(c.id) ?? 0),
      cashInHand: round2(c.cashInHand),
      dueTotal: round2(dueBy.get(c.id)?.due ?? 0),
    }));
    const none = { members: dueBy.get(null)?.members ?? 0, collected: collected.get(null) };
    if (none.members || none.collected) {
      rows.push({
        collector: null,
        members: none.members,
        collected: round2(none.collected?.amount ?? 0),
        collectedCount: none.collected?.count ?? 0,
        handedOver: 0,
        cashInHand: 0,
        dueTotal: round2(dueBy.get(null)?.due ?? 0),
      });
    }
    const sum = (k: "members" | "collected" | "collectedCount" | "handedOver" | "cashInHand" | "dueTotal") =>
      round2(rows.reduce((s, r) => s + r[k], 0));
    return {
      from,
      to,
      rows,
      totals: {
        members: sum("members"),
        collected: sum("collected"),
        collectedCount: sum("collectedCount"),
        handedOver: sum("handedOver"),
        cashInHand: sum("cashInHand"),
        dueTotal: sum("dueTotal"),
      },
    };
  }

  /** The caller's own আদায়কারী card (null collector when the user is not linked). */
  async myCollector(madrasaId: number, userId: number | null) {
    const collector = userId ? await this.repository.findCollectorByUser(madrasaId, userId) : null;
    if (!collector) return { collector: null, memberCount: 0, totalDue: 0, cashInHand: 0, todayCollected: 0, pendingCount: 0 };
    const today = dhakaToday(this.now());
    const [members, cash, todayCollected] = await Promise.all([
      this.members.computeAll(madrasaId, { kind: "own", collectorId: collector.id }),
      this.repository.collectorCash(madrasaId, collector.id),
      this.repository.sumCollectedOn(madrasaId, collector.id, dayToDate(today)),
    ]);
    return {
      collector: { id: collector.id, name: collector.name, phone: collector.phone, isActive: collector.isActive },
      memberCount: members.length,
      totalDue: round2(members.reduce((s, m) => s + m.statement.totals.totalDue, 0)),
      cashInHand: round2(cash.amount),
      pendingCount: cash.count,
      todayCollected: round2(todayCollected),
    };
  }

  /* ================= reminders ================= */

  private async madrasaSmsContext(madrasaId: number) {
    const madrasa = await this.members.madrasaForSms(madrasaId);
    const lang = resolveDefaultLanguage(madrasa?.institutionType ?? "MADRASA", madrasa?.defaultLanguage);
    const isMadrasa = (madrasa?.institutionType ?? "MADRASA") === "MADRASA";
    return { name: madrasa?.name ?? "", defaultTemplate: defaultReminderTemplate(lang, isMadrasa) };
  }

  async getReminderSettings(madrasaId: number) {
    const [row, ctx] = await Promise.all([this.repository.findReminderSetting(madrasaId), this.madrasaSmsContext(madrasaId)]);
    return {
      autoEnabled: row?.autoEnabled ?? false,
      dayOfMonth: row?.dayOfMonth ?? 5,
      minDueMonths: row?.minDueMonths ?? 1,
      template: row?.template ?? null,
      defaultTemplate: ctx.defaultTemplate,
      placeholders: [...REMINDER_PLACEHOLDERS],
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }

  async updateReminderSettings(madrasaId: number, userId: number | null, body: ReminderSettingsBody) {
    const before = await this.getReminderSettings(madrasaId);
    await this.repository.upsertReminderSetting(madrasaId, {
      autoEnabled: body.autoEnabled,
      dayOfMonth: body.dayOfMonth,
      minDueMonths: body.minDueMonths,
      template: body.template ?? null,
    });
    const onOff = (v: boolean) => (v ? "চালু" : "বন্ধ");
    const changes = [
      ["অটো রিমাইন্ডার", onOff(before.autoEnabled), onOff(body.autoEnabled)],
      ["মাসের দিন", String(before.dayOfMonth), String(body.dayOfMonth)],
      ["ন্যূনতম বকেয়া মাস", String(before.minDueMonths), String(body.minDueMonths)],
      ["বার্তা", before.template ?? "ডিফল্ট", body.template ?? "ডিফল্ট"],
    ]
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b]) => `${label}: ${a} → ${b}`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.REMINDER,
      details: ["দাতা সদস্যের রিমাইন্ডার SMS সেটিংস আপডেট করা হয়েছে", ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n"),
    });
    return this.getReminderSettings(madrasaId);
  }

  /** Recipients/skipped for a manual send (or the auto job when memberIds/filters are omitted). */
  async previewReminders(madrasaId: number, body: ReminderTargetBody) {
    const [setting, ctx] = await Promise.all([this.repository.findReminderSetting(madrasaId), this.madrasaSmsContext(madrasaId)]);
    const minDueMonths = body.minDueMonths ?? setting?.minDueMonths ?? 1;
    const template = body.template ?? setting?.template ?? ctx.defaultTemplate;
    const where: Prisma.DonorMemberWhereInput = {
      ...(body.memberNos?.length ? { memberNo: { in: body.memberNos } } : {}),
      ...(body.areaId ? { areaId: body.areaId } : {}),
      ...(body.collectorId ? { collectorId: body.collectorId } : {}),
    };
    const all = await this.members.computeAll(madrasaId, FULL_SCOPE, where);
    const recipients: { memberId: number; memberNo: number; name: string; phone: string; due: number; months: number; text: string; segments: number }[] = [];
    const skipped: { memberNo: number; name: string; reason: ReminderSkipReason; reasonText: string }[] = [];
    for (const { member, statement } of all) {
      const reason = reminderSkipReason(
        { status: member.status, smsOptIn: member.smsOptIn, phone: member.phone, totalDue: statement.totals.totalDue, dueCount: statement.dueCount },
        minDueMonths,
      );
      if (reason) {
        // Without an explicit pick, members with nothing (enough) due are simply
        // not part of the run - only due members that cannot be reached are listed.
        const hasDue = statement.totals.totalDue > 0 && statement.dueCount >= Math.max(1, minDueMonths);
        if (body.memberNos?.length || hasDue) skipped.push({ memberNo: member.memberNo, name: member.name, reason, reasonText: SKIP_REASON_BN[reason] });
        continue;
      }
      const text = renderReminderTemplate(template, {
        name: member.name,
        memberNo: member.memberNo,
        due: statement.totals.totalDue,
        months: statement.dueCount,
        madrasa: ctx.name,
      });
      recipients.push({
        memberId: member.id,
        memberNo: member.memberNo,
        name: member.name,
        phone: (member.phone as string).trim(),
        due: statement.totals.totalDue,
        months: statement.dueCount,
        text,
        segments: smsSegments(text),
      });
    }
    return {
      minDueMonths,
      template,
      recipients,
      skipped,
      smsCount: recipients.reduce((s, r) => s + r.segments, 0),
    };
  }

  async sendReminders(madrasaId: number, userId: number | null, body: ReminderTargetBody) {
    const preview = await this.previewReminders(madrasaId, body);
    if (preview.recipients.length > MAX_MANUAL_REMINDERS) {
      throw new BadRequestError(
        t({ bn: `একবারে সর্বোচ্চ ${MAX_MANUAL_REMINDERS} জনকে পাঠানো যাবে — ফিল্টার ব্যবহার করুন`, en: `At most ${MAX_MANUAL_REMINDERS} recipients per send — use a filter` }),
      );
    }
    const month = monthToDate(dhakaMonth(this.now()));
    const production = env.nodeEnv === "production";
    let sent = 0;
    let failed = 0;
    let skipped = preview.skipped.length;
    for (const r of preview.recipients) {
      if (!production) {
        logger.info("[donor-member reminder SMS skipped outside production]", { madrasaId, to: r.phone, message: r.text });
        await this.repository.upsertManualReminder(madrasaId, r.memberId, month, "SKIPPED", "non-production", userId);
        skipped++;
        continue;
      }
      const res = await this.sender(madrasaId, userId, r.phone, r.text);
      await this.repository.upsertManualReminder(madrasaId, r.memberId, month, res.ok ? "SENT" : "FAILED", res.ok ? null : res.error ?? "failed", userId);
      if (res.ok) sent++;
      else failed++;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.REMINDER,
      details: [
        "দাতা সদস্যদের বকেয়া রিমাইন্ডার SMS পাঠানো হয়েছে",
        `প্রাপক: ${toBnDigits(preview.recipients.length)} জন, পাঠানো: ${toBnDigits(sent)}, ব্যর্থ: ${toBnDigits(failed)}, বাদ: ${toBnDigits(skipped)}`,
        `ন্যূনতম বকেয়া: ${toBnDigits(preview.minDueMonths)} মাস, SMS সংখ্যা (আনুমানিক): ${toBnDigits(preview.smsCount)}`,
        ...(production ? [] : ["(পরীক্ষামূলক সার্ভার — আসল SMS পাঠানো হয়নি)"]),
      ].join("\n"),
    });
    return { total: preview.recipients.length, sent, failed, skipped };
  }

  async reminderLogs(madrasaId: number, query: ReminderLogsQuery) {
    const rows = await this.repository.listReminderLogs(
      madrasaId,
      {
        ...(query.month ? { month: monthToDate(query.month) } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.kind ? { kind: query.kind } : {}),
      },
      query.limit,
    );
    const names = await this.userNames(rows.map((r) => r.createdById));
    return rows.map((r) => ({
      id: r.id,
      month: r.month.toISOString().slice(0, 7),
      channel: r.channel,
      kind: r.kind,
      status: r.status,
      error: r.status === "FAILED" ? publicSendError(r.error) : r.error,
      member: { memberNo: r.member.memberNo, name: r.member.name, phone: r.member.phone },
      createdByName: r.createdById ? names.get(r.createdById) ?? null : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /**
   * One auto pass for one madrasa (called by the hourly job). Each member is
   * claimed by inserting its AUTO log row first (unique per member+month),
   * so several backend instances never double-send.
   */
  async runAutoReminders(
    madrasaId: number,
    setting: { autoEnabled: boolean; dayOfMonth: number; minDueMonths: number; template: string | null },
  ): Promise<{ claimed: number; sent: number; failed: number; skipped: number }> {
    const result = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
    const now = this.now();
    if (!isAutoReminderDue(now, setting)) return result;
    const month = monthToDate(dhakaMonth(now));
    const [preview, done] = await Promise.all([
      this.previewReminders(madrasaId, { minDueMonths: setting.minDueMonths, template: setting.template }),
      this.repository.autoRemindedMemberIds(madrasaId, month),
    ]);
    const production = env.nodeEnv === "production";
    for (const r of preview.recipients) {
      if (done.has(r.memberId)) continue;
      const logId = await this.repository.claimAutoReminder(madrasaId, r.memberId, month);
      if (logId === null) continue; // another instance got it
      result.claimed++;
      if (!production) {
        logger.info("[donor-member auto reminder skipped outside production]", { madrasaId, to: r.phone, message: r.text });
        await this.repository.finishReminderLog(logId, "SKIPPED", "non-production");
        result.skipped++;
        continue;
      }
      const res = await this.sender(madrasaId, null, r.phone, r.text);
      await this.repository.finishReminderLog(logId, res.ok ? "SENT" : "FAILED", res.ok ? null : res.error ?? "failed");
      if (res.ok) result.sent++;
      else result.failed++;
    }
    return result;
  }
}

export const donorMemberOpsService = new DonorMemberOpsService();
