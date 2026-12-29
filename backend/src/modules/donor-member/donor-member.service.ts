import { reportSms } from "../../shared/notifications/sms-report";
import { firstOneSmsText } from "../../shared/utils/sms-segment.util";
import { Prisma } from "@prisma/client";
import { env } from "../../shared/config/env";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors";
import { currentLanguage, t, tFor } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { resolveDefaultLanguage } from "../../shared/utils/institution.util";
import { parsePersonQuery } from "../../shared/utils/person-search.util";
import { notificationService } from "../notifications/notification.service";
import {
  DONOR_ACTIVITY,
  MAX_REPORT_PAYMENTS,
  MAX_REPORT_RANGE_DAYS,
  MEMBER_NO_START,
  RECEIPT_NO_START,
  SERIAL_RETRY_LIMIT,
} from "./donor-member.constants";
import type {
  CollectionQuery,
  CreateMemberBody,
  DuesQuery,
  ListQuery,
  PaymentBody,
  PledgeBody,
  TypeBody,
  UpdateMemberBody,
  WaiverBody,
} from "./donor-member.dto";
import {
  donorMemberRepository,
  DonorMemberRepository,
  MemberRow,
  PaymentAggregate,
  PaymentRow,
  PledgeRow,
  Tx,
  TypeRow,
} from "./donor-member.repository";
import {
  accruedPeriods,
  amountInWordsBn,
  buildStatement,
  dateToDay,
  dayToDate,
  dhakaMonth,
  dhakaToday,
  DonorFrequencyKey,
  DonorStatusKey,
  isAccruedPeriod,
  Lang,
  monthIndex,
  monthLabel,
  monthOfDate,
  monthToDate,
  nextSerial,
  openPledgeOf,
  periodLabel,
  periodsCoveredByPayment,
  planPledgeChange,
  planStatusClose,
  PledgeLike,
  StatementResult,
  toBnDigits,
} from "./donor-member.rules";
import { donorMemberOpsRepository, DonorMemberOpsRepository } from "./donor-member-ops.repository";
import { BookRange, checkLeaf, DonorScope, FULL_SCOPE, isCashMethod, isOwnScope, memberInScope, resolveBookForLeaf } from "./donor-member-ops.rules";

/** Who is calling (scope = আদায়কারী own-members restriction; canManage = donor_member.manage). */
export interface DonorActor {
  scope?: DonorScope;
  canManage?: boolean;
}

/** Internal collect options (Phase 3 অনলাইন আবেদন approval). source PORTAL =
 * never cash; onCreated runs inside the payment transaction (throw = roll back). */
export interface DonorCollectOptions {
  source?: "OFFICE" | "PORTAL";
  onCreated?: (tx: Tx, payment: PaymentRow) => Promise<void>;
}

/* ================= labels ================= */

const FREQUENCY_LABEL_BN: Record<DonorFrequencyKey, string> = {
  MONTHLY: "মাসিক",
  QUARTERLY: "ত্রৈমাসিক",
  YEARLY: "বাৎসরিক",
  ONE_TIME: "এককালীন",
};
const STATUS_LABEL_BN: Record<DonorStatusKey, string> = {
  ACTIVE: "সক্রিয়",
  INACTIVE: "নিষ্ক্রিয়",
  DECEASED: "মৃত",
  CANCELLED: "বাতিল",
};

const noLinkedCollector = () =>
  new ForbiddenError(
    t({
      bn: "আপনার অ্যাকাউন্টের সাথে কোনো আদায়কারী যুক্ত নেই — প্রতিষ্ঠানের অ্যাডমিনকে জানান",
      en: "No collector is linked to your account — ask the institution admin",
    }),
  );

const leafTakenError = (leafNo: number, bookNo: string, kind: "USED" | "VOID"): never => {
  throw new ConflictError(
    kind === "VOID"
      ? t({ bn: `বই ${bookNo}-এর পাতা নং ${leafNo} বাতিল করা হয়েছে — অন্য পাতা নং দিন`, en: `Leaf ${leafNo} of book ${bookNo} is voided — use another` })
      : t({ bn: `বই ${bookNo}-এর পাতা নং ${leafNo} আগেই অন্য রসিদে ব্যবহৃত হয়েছে`, en: `Leaf ${leafNo} of book ${bookNo} is already used` }),
  );
};

const memberNotFound = () => new NotFoundError(t({ bn: "দাতা সদস্য পাওয়া যায়নি", en: "Donor member not found" }));
const typeNotFound = () => new NotFoundError(t({ bn: "সদস্যের ধরণ পাওয়া যায়নি", en: "Member type not found" }));
const paymentNotFound = () => new NotFoundError(t({ bn: "চাঁদার রসিদ পাওয়া যায়নি", en: "Payment not found" }));

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const taka = (n: number) => `${n} টাকা`;

/* ================= DTO helpers ================= */

export const toPledgeLike = (p: PledgeRow): PledgeLike => ({
  amount: Number(p.amount),
  frequency: p.frequency as DonorFrequencyKey,
  startMonth: monthOfDate(p.startMonth),
  endMonth: p.endMonth ? monthOfDate(p.endMonth) : null,
});

const pledgeDTO = (p: PledgeRow) => ({
  id: p.id,
  amount: Number(p.amount),
  frequency: p.frequency,
  startMonth: monthOfDate(p.startMonth),
  endMonth: p.endMonth ? monthOfDate(p.endMonth) : null,
  createdAt: p.createdAt.toISOString(),
});

const typeDTO = (type: TypeRow) => ({
  id: type.id,
  name: type.name,
  frequency: type.frequency,
  defaultAmount: Number(type.defaultAmount),
  fundName: type.fundName,
  categoryName: type.categoryName,
  sortOrder: type.sortOrder,
  isActive: type.isActive,
});

const lang = (): Lang => currentLanguage();

/** totalPaid = allocatable (non-legacy) payments; legacyPaid = পুরনো (IMPORT) history, reported only. */
export const statementOf = (
  member: Pick<MemberRow, "pledges" | "waivers">,
  totalPaid: number,
  currentMonth: string,
  l: Lang = lang(),
  legacyPaid = 0,
) =>
  buildStatement({
    pledges: member.pledges.map(toPledgeLike),
    waivedPeriods: member.waivers.map((w) => monthOfDate(w.periodStart)),
    totalPaid,
    legacyPaid,
    currentMonth,
    lang: l,
  });

/** "জানুয়ারি ২০২৬, ফেব্রুয়ারি ২০২৬" or "জানুয়ারি ২০২৬ – জুন ২০২৬ (৬টি)". */
export const coveredText = (periods: { label: string }[], l: Lang = "bn"): string => {
  if (!periods.length) return l === "bn" ? "অগ্রিম" : "Advance";
  if (periods.length <= 3) return periods.map((p) => p.label).join(", ");
  const count = l === "bn" ? `${toBnDigits(periods.length)}টি` : `${periods.length} periods`;
  return `${periods[0].label} – ${periods[periods.length - 1].label} (${count})`;
};

export class DonorMemberService {
  constructor(
    private readonly repository: DonorMemberRepository = donorMemberRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly sendSms: (madrasaId: number, userId: number | null, phone: string, message: string) => Promise<void> = async (
      madrasaId,
      userId,
      phone,
      message,
    ) => {
      await notificationService.send(madrasaId, userId ?? undefined, { channel: "SMS", recipients: [phone], message });
    },
    private readonly ops: DonorMemberOpsRepository = donorMemberOpsRepository,
  ) {}

  private currentMonth() {
    return dhakaMonth(this.now());
  }

  private memberDTO(member: MemberRow, agg: PaymentAggregate | undefined, statement: StatementResult) {
    const open = openPledgeOf(member.pledges.map((p) => ({ ...toPledgeLike(p), row: p })));
    return {
      id: member.id,
      memberNo: member.memberNo,
      typeId: member.typeId,
      type: member.type ? typeDTO(member.type) : null,
      name: member.name,
      phone: member.phone,
      altPhone: member.altPhone,
      address: member.address,
      areaId: member.areaId ?? null,
      area: member.areaRef ? { id: member.areaRef.id, name: member.areaRef.name } : null,
      areaName: member.area,
      collectorId: member.collectorId ?? null,
      collector: member.collector ? { id: member.collector.id, name: member.collector.name } : null,
      photoUrl: member.photoUrl,
      referenceName: member.referenceName,
      joinDate: dateToDay(member.joinDate),
      status: member.status,
      smsOptIn: member.smsOptIn,
      note: member.note,
      createdAt: member.createdAt.toISOString(),
      updatedAt: member.updatedAt.toISOString(),
      currentPledge: open ? pledgeDTO(open.row) : null,
      totals: statement.totals,
      dueCount: statement.dueCount,
      lastPaidOn: dateToDay(agg?.lastPaidOn ?? null),
    };
  }

  /** 404 also when the member is outside an আদায়কারী's own scope (never reveal it exists). */
  private async requireMember(madrasaId: number, memberNo: number, scope: DonorScope = FULL_SCOPE) {
    const member = await this.repository.findMemberByNo(madrasaId, memberNo);
    if (!member || !memberInScope(scope, member.collectorId)) throw memberNotFound();
    return member;
  }

  private async requireType(madrasaId: number, typeId: number | null | undefined) {
    if (!typeId) return null;
    const type = await this.repository.findType(madrasaId, typeId);
    if (!type) throw typeNotFound();
    return type;
  }

  private async totalPaid(madrasaId: number, memberId: number) {
    return (await this.repository.paymentAggregates(madrasaId, [memberId])).get(memberId);
  }

  userNames(ids: number[]) {
    return this.repository.userNames(ids);
  }

  madrasaForSms(madrasaId: number) {
    return this.repository.findMadrasaForSms(madrasaId);
  }

  /* ================= types ================= */

  async listTypes(madrasaId: number) {
    const rows = await this.repository.listTypes(madrasaId);
    return rows.map((row) => ({ ...typeDTO(row), memberCount: row.memberCount }));
  }

  private async assertTypeNameFree(madrasaId: number, name: string, exceptId?: number) {
    const clash = await this.repository.findTypeByName(madrasaId, name);
    if (clash && clash.id !== exceptId) {
      throw new ConflictError(t({ bn: "এই নামে একটি সদস্যের ধরণ আগে থেকেই আছে", en: "A member type with this name already exists" }));
    }
  }

  async createType(madrasaId: number, userId: number | null, body: TypeBody) {
    await this.assertTypeNameFree(madrasaId, body.name);
    const max = await this.repository.maxTypeSortOrder(madrasaId);
    const created = await this.repository.createType({
      madrasaId,
      name: body.name,
      frequency: body.frequency,
      defaultAmount: body.defaultAmount,
      fundName: body.fundName ?? null,
      categoryName: body.categoryName ?? null,
      isActive: body.isActive ?? true,
      sortOrder: (max ?? 0) + 1,
    });
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.TYPE,
      entity_id: created.id,
      details: `সদস্যের ধরণ যোগ করা হয়েছে — ${created.name}, ${FREQUENCY_LABEL_BN[created.frequency as DonorFrequencyKey]}, ডিফল্ট চাঁদা: ${taka(Number(created.defaultAmount))}, ফান্ড: ${show(created.fundName)}, খাত: ${show(created.categoryName)}`,
    });
    return { ...typeDTO(created), memberCount: 0 };
  }

  async updateType(madrasaId: number, userId: number | null, id: number, body: TypeBody) {
    const existing = await this.repository.findType(madrasaId, id);
    if (!existing) throw typeNotFound();
    await this.assertTypeNameFree(madrasaId, body.name, id);
    const updated = await this.repository.updateType(id, {
      name: body.name,
      frequency: body.frequency,
      defaultAmount: body.defaultAmount,
      fundName: body.fundName ?? null,
      categoryName: body.categoryName ?? null,
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    });
    const before = typeDTO(existing);
    const after = typeDTO(updated);
    const changes = [
      ["নাম", before.name, after.name],
      ["মেয়াদ", FREQUENCY_LABEL_BN[before.frequency as DonorFrequencyKey], FREQUENCY_LABEL_BN[after.frequency as DonorFrequencyKey]],
      ["ডিফল্ট চাঁদা", taka(before.defaultAmount), taka(after.defaultAmount)],
      ["ফান্ড", show(before.fundName), show(after.fundName)],
      ["খাত", show(before.categoryName), show(after.categoryName)],
      ["অবস্থা", before.isActive ? "সক্রিয়" : "নিষ্ক্রিয়", after.isActive ? "সক্রিয়" : "নিষ্ক্রিয়"],
    ]
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b]) => `${label}: ${a} → ${b}`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.TYPE,
      entity_id: id,
      details: [`সদস্যের ধরণ আপডেট করা হয়েছে — ${existing.name}`, ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"])].join("\n"),
    });
    const counts = await this.repository.countMembersOfType(madrasaId, id);
    return { ...after, memberCount: counts };
  }

  async deleteType(madrasaId: number, userId: number | null, id: number) {
    const existing = await this.repository.findType(madrasaId, id);
    if (!existing) throw typeNotFound();
    const used = await this.repository.countMembersOfType(madrasaId, id);
    if (used > 0) {
      throw new ConflictError(
        t({
          bn: `এই ধরণের ${toBnDigits(used)} জন সদস্য আছেন — আগে তাদের ধরণ পরিবর্তন করুন অথবা ধরণটি নিষ্ক্রিয় করুন`,
          en: `${used} member(s) use this type — change their type first or deactivate it`,
        }),
      );
    }
    await this.repository.deleteType(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.TYPE,
      entity_id: id,
      details: `সদস্যের ধরণ মুছে ফেলা হয়েছে — ${existing.name}`,
    });
    return { id };
  }

  async reorderTypes(madrasaId: number, userId: number | null, ids: number[]) {
    const unique = [...new Set(ids)];
    const types = await this.repository.listTypes(madrasaId);
    const known = new Set(types.map((tp) => tp.id));
    if (unique.some((id) => !known.has(id))) throw typeNotFound();
    // Types missing from the request keep their relative order after the given ones.
    const rest = types.map((tp) => tp.id).filter((id) => !unique.includes(id));
    await this.repository.reorderTypes(madrasaId, [...unique, ...rest]);
    const byId = new Map(types.map((tp) => [tp.id, tp.name]));
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.TYPE,
      details: `সদস্যের ধরণের ক্রম পরিবর্তন করা হয়েছে\n${[...unique, ...rest].map((id, i) => `${i + 1}. ${byId.get(id)}`).join("\n")}`,
    });
    return this.listTypes(madrasaId);
  }

  /* ================= members ================= */

  async nextMemberNo(madrasaId: number) {
    const max = await this.repository.maxMemberNo(madrasaId);
    return { memberNo: nextSerial(max, MEMBER_NO_START) };
  }

  /**
   * Every live member (within `scope`) with its due picture - the list,
   * reports, summary, collectors and reminders all build on this.
   */
  async computeAll(madrasaId: number, scope: DonorScope = FULL_SCOPE, where: Prisma.DonorMemberWhereInput = {}) {
    if (isOwnScope(scope) && scope.collectorId == null) return [];
    const scoped = isOwnScope(scope) ? { ...where, collectorId: scope.collectorId } : where;
    const [members, aggs] = await Promise.all([
      this.repository.findAllMembers(madrasaId, scoped),
      this.repository.paymentAggregates(madrasaId),
    ]);
    const currentMonth = this.currentMonth();
    const l = lang();
    return members.map((member) => {
      const agg = aggs.get(member.id);
      return { member, agg, statement: statementOf(member, agg?.total ?? 0, currentMonth, l, agg?.legacyTotal ?? 0) };
    });
  }

  async list(madrasaId: number, query: ListQuery, scope: DonorScope = FULL_SCOPE) {
    const all = await this.computeAll(madrasaId, scope);
    const search = (query.search || "").trim().toLowerCase();
    const parsed = parsePersonQuery(query.search);
    const area = (query.area || "").trim().toLowerCase();

    const filtered = all.filter(({ member, statement }) => {
      if (query.status && member.status !== query.status) return false;
      if (query.typeId && member.typeId !== query.typeId) return false;
      if (area && (member.area || "").trim().toLowerCase() !== area) return false;
      if (query.areaId && member.areaId !== query.areaId) return false;
      if (query.collectorId && member.collectorId !== query.collectorId) return false;
      if (query.due === "only" && statement.totals.totalDue <= 0) return false;
      if (search) {
        // নাম / সদস্য নং / ফোন only.
        // Same rules as the shared people search (person-search.util.ts):
        // text → name; digits → সদস্য নং exact, phone once it looks like a mobile.
        if (!parsed) return true;
        const phoneHit = (phone: string | null) =>
          parsed.kind === "digits" && !!parsed.phone && (phone || "").replace(/[\s+\-()]/g, "").includes(parsed.phone);
        const hit =
          parsed.kind === "text"
            ? member.name.toLowerCase().includes(search)
            : parsed.registrationNo === member.memberNo || phoneHit(member.phone) || phoneHit(member.altPhone);
        if (!hit) return false;
      }
      return true;
    });

    const start = (query.page - 1) * query.pageSize;
    const items = filtered.slice(start, start + query.pageSize).map(({ member, agg, statement }) => {
      const open = openPledgeOf(member.pledges.map(toPledgeLike));
      return {
        memberNo: member.memberNo,
        name: member.name,
        phone: member.phone,
        area: member.areaRef ? { id: member.areaRef.id, name: member.areaRef.name } : null,
        areaName: member.area,
        collector: member.collector ? { id: member.collector.id, name: member.collector.name } : null,
        photoUrl: member.photoUrl,
        status: member.status,
        type: member.type ? { id: member.type.id, name: member.type.name } : null,
        pledge: open ? { amount: open.amount, frequency: open.frequency } : null,
        totalDue: statement.totals.totalDue,
        advanceBalance: statement.totals.advanceBalance,
        dueCount: statement.dueCount,
        lastPaidOn: dateToDay(agg?.lastPaidOn ?? null),
      };
    });

    return {
      items,
      total: filtered.length,
      page: query.page,
      pageSize: query.pageSize,
      summary: {
        members: all.length,
        active: all.filter(({ member }) => member.status === "ACTIVE").length,
        totalDue: Math.round(all.reduce((sum, { statement }) => sum + statement.totals.totalDue, 0) * 100) / 100,
      },
    };
  }

  async detail(madrasaId: number, memberNo: number, scope: DonorScope = FULL_SCOPE) {
    const member = await this.requireMember(madrasaId, memberNo, scope);
    const agg = await this.totalPaid(madrasaId, member.id);
    return this.memberDTO(member, agg, statementOf(member, agg?.total ?? 0, this.currentMonth(), lang(), agg?.legacyTotal ?? 0));
  }

  private async detailById(madrasaId: number, id: number) {
    const member = await this.repository.findMemberById(madrasaId, id);
    if (!member) throw memberNotFound();
    const agg = await this.totalPaid(madrasaId, member.id);
    return this.memberDTO(member, agg, statementOf(member, agg?.total ?? 0, this.currentMonth(), lang(), agg?.legacyTotal ?? 0));
  }

  /** Profile columns from a body; with `existing`, omitted keys keep their stored value. */
  /**
   * এলাকা + আদায়কারী of a create/update body. areaId wins over the legacy
   * `area` text; an unknown text auto-creates the area. Omitted keys keep the
   * stored value (update) / nothing (create - collector then defaults from
   * the area's default collector).
   */
  private async resolvePlacement(madrasaId: number, userId: number | null, body: UpdateMemberBody, existing?: MemberRow) {
    let areaId: number | null = existing?.areaId ?? null;
    let area: string | null = existing?.area ?? null;
    let areaDefaultCollectorId: number | null = null;
    let areaChanged = false;
    if (body.areaId) {
      const row = await this.ops.findArea(madrasaId, body.areaId);
      if (!row) throw new NotFoundError(t({ bn: "এলাকা পাওয়া যায়নি", en: "Area not found" }));
      areaId = row.id;
      area = row.name;
      areaDefaultCollectorId = row.defaultCollectorId;
      areaChanged = true;
    } else if (body.area) {
      const { row, created } = await this.ops.ensureArea(madrasaId, body.area);
      if (created) {
        await logActivity({
          madrasa_id: madrasaId,
          user_id: userId,
          action: "CREATE",
          entity: DONOR_ACTIVITY.AREA,
          entity_id: row.id,
          details: `দাতা সদস্যের এলাকা যোগ করা হয়েছে (সদস্যের ফর্ম থেকে) — ${row.name}`,
        });
      }
      areaId = row.id;
      area = row.name;
      areaDefaultCollectorId = row.defaultCollectorId;
      areaChanged = true;
    } else if (body.areaId === null || body.area === null) {
      areaId = null;
      area = null;
      areaChanged = true;
    }

    let collectorId: number | null = existing?.collectorId ?? null;
    if (body.collectorId !== undefined) {
      collectorId = body.collectorId ?? null;
      if (collectorId) {
        const collector = await this.ops.findCollector(madrasaId, collectorId);
        if (!collector) throw new NotFoundError(t({ bn: "আদায়কারী পাওয়া যায়নি", en: "Collector not found" }));
      }
    } else if (!existing && areaChanged) {
      collectorId = areaDefaultCollectorId;
    }
    return { areaId, area, collectorId };
  }

  private memberData(body: UpdateMemberBody, existing: MemberRow | undefined, placement: { areaId: number | null; area: string | null; collectorId: number | null }) {
    const pick = <K extends "phone" | "altPhone" | "address" | "photoUrl" | "referenceName" | "note">(key: K) =>
      body[key] !== undefined ? (body[key] ?? null) : existing ? existing[key] : null;
    return {
      typeId: body.typeId !== undefined ? (body.typeId ?? null) : existing ? existing.typeId : null,
      name: body.name,
      phone: pick("phone"),
      altPhone: pick("altPhone"),
      address: pick("address"),
      area: placement.area,
      areaId: placement.areaId,
      collectorId: placement.collectorId,
      photoUrl: pick("photoUrl"),
      referenceName: pick("referenceName"),
      joinDate: body.joinDate !== undefined ? (body.joinDate ? dayToDate(body.joinDate) : null) : existing ? existing.joinDate : null,
      note: pick("note"),
    };
  }

  private async assertMemberNoFree(madrasaId: number, memberNo: number, exceptId?: number) {
    const taken = await this.repository.memberNoTaken(madrasaId, memberNo, exceptId);
    if (taken) {
      throw new ConflictError(
        taken.deletedAt
          ? t({ bn: "এই সদস্য নং ট্র্যাশে থাকা একজন সদস্যের — অন্য নং দিন", en: "This member no belongs to a member in trash — use another" })
          : t({ bn: "এই সদস্য নং আগে থেকেই ব্যবহৃত হচ্ছে", en: "This member no is already in use" }),
      );
    }
  }

  async create(madrasaId: number, userId: number | null, body: CreateMemberBody) {
    const type = await this.requireType(madrasaId, body.typeId);
    if (body.memberNo) await this.assertMemberNoFree(madrasaId, body.memberNo);

    const currentMonth = this.currentMonth();
    const status = (body.status ?? "ACTIVE") as DonorStatusKey;

    // Pledge: explicit fields win, then the type's defaults; startMonth =
    // join month or the current month. pledge: null = no pledge at all.
    let pledge: { amount: number; frequency: DonorFrequencyKey; startMonth: string } | null = null;
    if (body.pledge !== null) {
      const amount = body.pledge?.amount ?? (type ? Number(type.defaultAmount) : 0);
      const frequency = (body.pledge?.frequency ?? type?.frequency ?? "MONTHLY") as DonorFrequencyKey;
      const startMonth = body.pledge?.startMonth ?? (body.joinDate ? body.joinDate.slice(0, 7) : currentMonth);
      if (amount > 0) pledge = { amount, frequency, startMonth };
      else if (body.pledge) {
        throw new BadRequestError(t({ bn: "অঙ্গীকারের চাঁদার পরিমাণ দিন", en: "Enter the pledge amount" }));
      }
    }
    const closeAt = pledge && status !== "ACTIVE" ? planStatusClose([{ id: 0, ...pledge, endMonth: null }], "ACTIVE", status, currentMonth) : null;
    const placement = await this.resolvePlacement(madrasaId, userId, body);

    let created: { id: number; memberNo: number } | null = null;
    for (let attempt = 0; attempt < SERIAL_RETRY_LIMIT && !created; attempt++) {
      try {
        created = await this.repository.runTransaction(async (tx) => {
          const memberNo = body.memberNo ?? nextSerial(await this.repository.maxMemberNo(madrasaId, tx), MEMBER_NO_START);
          const row = await this.repository.createMember(tx, {
            madrasaId,
            memberNo,
            ...this.memberData(body, undefined, placement),
            status,
            smsOptIn: body.smsOptIn ?? true,
            createdById: userId,
          });
          if (pledge) {
            await this.repository.createPledge(tx, {
              madrasaId,
              memberId: row.id,
              amount: pledge.amount,
              frequency: pledge.frequency,
              startMonth: monthToDate(pledge.startMonth),
              endMonth: closeAt ? monthToDate(closeAt.endMonth) : null,
              createdById: userId,
            });
          }
          return row;
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        if (body.memberNo) throw new ConflictError(t({ bn: "এই সদস্য নং আগে থেকেই ব্যবহৃত হচ্ছে", en: "This member no is already in use" }));
      }
    }
    if (!created) throw new ConflictError(t({ bn: "সদস্য নং তৈরি করা যায়নি — আবার চেষ্টা করুন", en: "Could not assign a member no — please retry" }));
    const collectorName = placement.collectorId ? (await this.ops.findCollector(madrasaId, placement.collectorId))?.name : null;

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.MEMBER,
      entity_id: created.id,
      details: [
        `দাতা সদস্য যোগ করা হয়েছে — সদস্য নং ${created.memberNo}, নাম: ${body.name}`,
        `ফোন: ${show(body.phone)}, এলাকা: ${show(placement.area)}, আদায়কারী: ${show(collectorName)}, ধরণ: ${show(type?.name)}`,
        pledge
          ? `অঙ্গীকার: ${taka(pledge.amount)} (${FREQUENCY_LABEL_BN[pledge.frequency]}), শুরু: ${monthLabel(pledge.startMonth)}`
          : "অঙ্গীকার: —",
      ].join("\n"),
    });
    return this.detailById(madrasaId, created.id);
  }

  async update(madrasaId: number, userId: number | null, memberNo: number, body: UpdateMemberBody) {
    const member = await this.requireMember(madrasaId, memberNo);
    const type = body.typeId !== undefined ? await this.requireType(madrasaId, body.typeId) : member.type;
    const newNo = body.memberNo ?? member.memberNo;
    if (newNo !== member.memberNo) await this.assertMemberNoFree(madrasaId, newNo, member.id);

    const fromStatus = member.status as DonorStatusKey;
    const toStatus = (body.status ?? fromStatus) as DonorStatusKey;
    const close = planStatusClose(
      member.pledges.map((p) => ({ id: p.id, ...toPledgeLike(p) })),
      fromStatus,
      toStatus,
      this.currentMonth(),
    );

    const data = this.memberData(body, member, await this.resolvePlacement(madrasaId, userId, body, member));
    try {
      await this.repository.runTransaction(async (tx) => {
        await this.repository.updateMember(tx, member.id, {
          ...data,
          memberNo: newNo,
          status: toStatus,
          ...(body.smsOptIn !== undefined ? { smsOptIn: body.smsOptIn } : {}),
        });
        if (close) await this.repository.updatePledge(tx, close.closeId, { endMonth: monthToDate(close.endMonth) });
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই সদস্য নং আগে থেকেই ব্যবহৃত হচ্ছে", en: "This member no is already in use" }));
      throw err;
    }

    const changes: string[] = [];
    const diff = (label: string, a: unknown, b: unknown) => {
      if (show(a) !== show(b)) changes.push(`${label}: ${show(a)} → ${show(b)}`);
    };
    diff("সদস্য নং", member.memberNo, newNo);
    diff("নাম", member.name, data.name);
    diff("ধরণ", member.type?.name, type?.name);
    diff("ফোন", member.phone, data.phone);
    diff("বিকল্প ফোন", member.altPhone, data.altPhone);
    diff("ঠিকানা", member.address, data.address);
    diff("এলাকা", member.area, data.area);
    if ((member.collectorId ?? null) !== data.collectorId) {
      const after = data.collectorId ? (await this.ops.findCollector(madrasaId, data.collectorId))?.name : null;
      diff("আদায়কারী", member.collector?.name, after);
    }
    diff("রেফারেন্স", member.referenceName, data.referenceName);
    diff("যোগদানের তারিখ", dateToDay(member.joinDate), dateToDay(data.joinDate));
    diff("অবস্থা", STATUS_LABEL_BN[fromStatus], STATUS_LABEL_BN[toStatus]);
    if (body.smsOptIn !== undefined) diff("SMS", member.smsOptIn ? "চালু" : "বন্ধ", body.smsOptIn ? "চালু" : "বন্ধ");
    diff("নোট", member.note, data.note);
    if (member.photoUrl !== data.photoUrl) changes.push("ছবি পরিবর্তন করা হয়েছে");
    if (close) changes.push(`অঙ্গীকার বন্ধ: ${monthLabel(close.endMonth)} পর্যন্ত`);

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.MEMBER,
      entity_id: member.id,
      details: [
        `দাতা সদস্যের তথ্য আপডেট করা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        ...(changes.length ? changes : ["কোনো তথ্য পরিবর্তন হয়নি"]),
      ].join("\n"),
    });
    return this.detailById(madrasaId, member.id);
  }

  async remove(madrasaId: number, userId: number | null, memberNo: number) {
    const member = await this.requireMember(madrasaId, memberNo);
    await this.repository.softDeleteMember(madrasaId, member.id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.MEMBER,
      entity_id: member.id,
      details: [
        `দাতা সদস্য মুছে ফেলা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        "কাজ: ট্র্যাশে সরানো হয়েছে — চাইলে ট্র্যাশ থেকে পুনরুদ্ধার করা যাবে",
      ].join("\n"),
    });
    return { memberNo: member.memberNo };
  }

  /* ================= pledge / statement ================= */

  async statement(madrasaId: number, memberNo: number, scope: DonorScope = FULL_SCOPE) {
    const member = await this.requireMember(madrasaId, memberNo, scope);
    return this.statementFor(madrasaId, member);
  }

  private async statementFor(madrasaId: number, member: MemberRow) {
    const [agg, payments] = await Promise.all([
      this.totalPaid(madrasaId, member.id),
      this.repository.listMemberPayments(madrasaId, member.id),
    ]);
    const statement = statementOf(member, agg?.total ?? 0, this.currentMonth(), lang(), agg?.legacyTotal ?? 0);
    const names = await this.repository.userNames(payments.map((p) => p.collectedById ?? 0));
    return {
      member: this.memberDTO(member, agg, statement),
      pledges: member.pledges.map(pledgeDTO),
      periods: statement.periods,
      payments: payments.map((p) => this.paymentDTO(p, names)),
      waivers: member.waivers.map((w) => ({ id: w.id, periodStart: monthOfDate(w.periodStart), reason: w.reason })),
      totals: statement.totals,
    };
  }

  private paymentDTO(p: PaymentRow, names: Map<number, string>) {
    return {
      id: p.id,
      receiptNo: p.receiptNo,
      amount: Number(p.amount),
      paidOn: dateToDay(p.paidOn) as string,
      method: p.method,
      note: p.note,
      fundName: p.account?.fund ?? null,
      categoryName: p.account?.category ?? null,
      collectedByName: p.collectedById ? names.get(p.collectedById) ?? null : null,
      collectorId: p.collectorId,
      collectorName: p.collector?.name ?? null,
      bookId: p.bookId,
      bookNo: p.book?.bookNo ?? null,
      bookReceiptNo: p.bookReceiptNo,
      isCash: p.isCash,
      handoverId: p.handoverId,
      /** OFFICE | PORTAL | IMPORT */
      source: p.source,
      /** পুরনো (imported) entry: history only, never allocated to periods. */
      legacy: p.isLegacy,
      createdAt: p.createdAt.toISOString(),
    };
  }

  async changePledge(madrasaId: number, userId: number | null, memberNo: number, body: PledgeBody) {
    const member = await this.requireMember(madrasaId, memberNo);
    if (member.status !== "ACTIVE") {
      throw new BadRequestError(
        t({
          bn: "সক্রিয় নয় এমন সদস্যের অঙ্গীকার পরিবর্তন করা যায় না — আগে সদস্যের অবস্থা সক্রিয় করুন",
          en: "Only an active member's pledge can be changed — make the member active first",
        }),
      );
    }
    const existing = member.pledges.map((p) => ({ id: p.id, ...toPledgeLike(p) }));
    const open = openPledgeOf(existing);
    const plan = planPledgeChange(existing, body.startMonth);

    await this.repository.runTransaction(async (tx) => {
      if (plan.kind === "replace") {
        await this.repository.updatePledge(tx, plan.replaceId, {
          amount: body.amount,
          frequency: body.frequency,
          startMonth: monthToDate(body.startMonth),
          endMonth: null,
        });
        return;
      }
      if (plan.kind === "close_and_insert") {
        await this.repository.updatePledge(tx, plan.closeId, { endMonth: monthToDate(plan.endMonth) });
      }
      await this.repository.createPledge(tx, {
        madrasaId,
        memberId: member.id,
        amount: body.amount,
        frequency: body.frequency,
        startMonth: monthToDate(body.startMonth),
        endMonth: null,
        createdById: userId,
      });
    });

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_ACTIVITY.PLEDGE,
      entity_id: member.id,
      details: [
        `দাতা সদস্যের অঙ্গীকার পরিবর্তন করা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        `অঙ্গীকার: ${open ? `${taka(open.amount)} (${FREQUENCY_LABEL_BN[open.frequency]})` : "—"} → ${taka(body.amount)} (${FREQUENCY_LABEL_BN[body.frequency]})`,
        `শুরু: ${monthLabel(body.startMonth)}`,
      ].join("\n"),
    });

    return this.statement(madrasaId, member.memberNo);
  }

  async addWaiver(madrasaId: number, userId: number | null, memberNo: number, body: WaiverBody) {
    const member = await this.requireMember(madrasaId, memberNo);
    const pledges = member.pledges.map(toPledgeLike);
    if (!isAccruedPeriod(pledges, body.periodStart, this.currentMonth())) {
      throw new BadRequestError(t({ bn: "এই মাসে কোনো বকেয়া চাঁদা নেই — মাফ করা যাবে না", en: "No due period starts in this month — nothing to waive" }));
    }
    const period = accruedPeriods(pledges, this.currentMonth()).find((p) => p.periodStart === body.periodStart)!;
    try {
      await this.repository.createWaiver({
        madrasaId,
        memberId: member.id,
        periodStart: monthToDate(body.periodStart),
        reason: body.reason,
        createdById: userId,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(t({ bn: "এই মাসের চাঁদা আগেই মাফ করা হয়েছে", en: "This period is already waived" }));
      throw err;
    }
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.WAIVER,
      entity_id: member.id,
      details: [
        `দাতা সদস্যের চাঁদা মাফ করা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        `মেয়াদ: ${periodLabel(body.periodStart, period.frequency)}, পরিমাণ: ${taka(period.amountCents / 100)}`,
        `কারণ: ${body.reason}`,
      ].join("\n"),
    });
    return this.statement(madrasaId, member.memberNo);
  }

  async removeWaiver(madrasaId: number, userId: number | null, id: number) {
    const waiver = await this.repository.findWaiver(madrasaId, id);
    if (!waiver) throw new NotFoundError(t({ bn: "মাফের তথ্য পাওয়া যায়নি", en: "Waiver not found" }));
    await this.repository.deleteWaiver(id);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.WAIVER,
      entity_id: id,
      details: [
        `দাতা সদস্যের চাঁদা মাফ বাতিল করা হয়েছে — সদস্য নং ${waiver.member.memberNo}, নাম: ${waiver.member.name}`,
        `মেয়াদ: ${monthLabel(monthOfDate(waiver.periodStart))}, কারণ ছিল: ${waiver.reason}`,
      ].join("\n"),
    });
    return this.statement(madrasaId, waiver.member.memberNo);
  }

  /* ================= payments ================= */

  private buildReceipt(
    member: Pick<MemberRow, "memberNo" | "name" | "phone" | "address">,
    payment: PaymentRow,
    before: StatementResult,
    after: StatementResult,
    collectedByName: string | null,
  ) {
    const covered = periodsCoveredByPayment(before, after);
    const coveredSet = new Set(covered);
    const coveredPeriods = after.periods.filter((p) => coveredSet.has(p.periodStart));
    const amount = Number(payment.amount);
    return {
      receiptNo: payment.receiptNo,
      paidOn: dateToDay(payment.paidOn) as string,
      amount,
      amountInWords: amountInWordsBn(amount),
      member: { memberNo: member.memberNo, name: member.name, phone: member.phone, address: member.address },
      periodsCovered: covered,
      periodsCoveredText: coveredText(coveredPeriods, lang()),
      method: payment.method,
      note: payment.note,
      fundName: payment.account?.fund ?? null,
      categoryName: payment.account?.category ?? null,
      collectedByName,
      collectorName: payment.collector?.name ?? null,
      bookNo: payment.book?.bookNo ?? null,
      bookReceiptNo: payment.bookReceiptNo,
      totalDueAfter: after.totals.totalDue,
      advanceAfter: after.totals.advanceBalance,
    };
  }

  /** Who received the money: forced for an own-scoped collector, else body → member's collector. */
  private async resolvePaymentCollector(madrasaId: number, body: PaymentBody, member: MemberRow, scope: DonorScope) {
    if (isOwnScope(scope)) {
      if (scope.collectorId == null) throw noLinkedCollector();
      return scope.collectorId;
    }
    const collectorId = body.collectorId !== undefined ? (body.collectorId ?? null) : (member.collectorId ?? null);
    if (collectorId && body.collectorId) {
      const collector = await this.ops.findCollector(madrasaId, collectorId);
      if (!collector) throw new NotFoundError(t({ bn: "আদায়কারী পাওয়া যায়নি", en: "Collector not found" }));
    }
    return collectorId;
  }

  /** Validates the manual receipt-book leaf (outside the transaction; USED/VOID re-checked inside). */
  private async resolveLeaf(madrasaId: number, body: PaymentBody, collectorId: number | null, canManage: boolean) {
    if (!body.bookReceiptNo) {
      if (body.bookId) throw new BadRequestError(t({ bn: "রসিদ বইয়ের পাতা নং দিন", en: "Enter the receipt leaf no" }));
      return null;
    }
    const leafNo = body.bookReceiptNo;
    let book: BookRange | null;
    if (body.bookId) {
      const row = await this.ops.findBook(madrasaId, body.bookId);
      if (!row) throw new NotFoundError(t({ bn: "রসিদ বই পাওয়া যায়নি", en: "Receipt book not found" }));
      book = { id: row.id, bookNo: row.bookNo, startNo: row.startNo, endNo: row.endNo, status: row.status, collectorId: row.collectorId };
    } else {
      const books = await this.ops.bookRanges(madrasaId);
      book = resolveBookForLeaf(leafNo, books, collectorId);
      if (!book) {
        throw new BadRequestError(t({ bn: `পাতা নং ${leafNo} কোনো রসিদ বইয়ের মধ্যে নেই`, en: `Leaf ${leafNo} is not in any receipt book` }));
      }
    }
    const taken = await this.ops.leafTaken(madrasaId, book.id, leafNo);
    const problems = checkLeaf({
      leafNo,
      book,
      paymentCollectorId: collectorId,
      usedLeaves: new Set(taken === "USED" ? [leafNo] : []),
      voidLeaves: new Set(taken === "VOID" ? [leafNo] : []),
    });
    for (const problem of problems) {
      if (problem.code === "OUT_OF_RANGE") {
        throw new BadRequestError(
          t({
            bn: `পাতা নং ${leafNo} বই ${book.bookNo}-এর সীমার (${book.startNo}–${book.endNo}) বাইরে`,
            en: `Leaf ${leafNo} is outside book ${book.bookNo} (${book.startNo}–${book.endNo})`,
          }),
        );
      }
      if (problem.code === "BOOK_NOT_ACTIVE") {
        throw new BadRequestError(
          t({
            bn: `রসিদ বই ${book.bookNo} এখন সক্রিয় নয় (${problem.status === "RETURNED" ? "ফেরত দেওয়া" : "বন্ধ"}) — এতে নতুন রসিদ লেখা যাবে না`,
            en: `Receipt book ${book.bookNo} is not active — no new receipts can be written in it`,
          }),
        );
      }
      if (problem.code === "VOID") leafTakenError(leafNo, book.bookNo, "VOID");
      if (problem.code === "USED") leafTakenError(leafNo, book.bookNo, "USED");
      if (problem.code === "OTHER_COLLECTOR" && !(body.force && canManage)) {
        throw new ConflictError(
          t({
            bn: `রসিদ বই ${book.bookNo} অন্য একজন আদায়কারীকে দেওয়া — ${canManage ? "তবুও রাখতে চাইলে নিশ্চিত করুন" : "সঠিক বইয়ের পাতা নং দিন"}`,
            en: `Receipt book ${book.bookNo} is assigned to another collector${canManage ? " — confirm to use it anyway" : ""}`,
          }),
          { code: "BOOK_OTHER_COLLECTOR", bookId: book.id, canForce: canManage },
        );
      }
    }
    return { bookId: book.id, bookNo: book.bookNo, leafNo };
  }

  async collect(
    madrasaId: number,
    userId: number | null,
    memberNo: number,
    body: PaymentBody,
    actor: DonorActor = {},
    options: DonorCollectOptions = {},
  ) {
    const scope = actor.scope ?? FULL_SCOPE;
    const member = await this.requireMember(madrasaId, memberNo, scope);
    const collectorId = await this.resolvePaymentCollector(madrasaId, body, member, scope);
    const leaf = await this.resolveLeaf(madrasaId, body, collectorId, Boolean(actor.canManage) && !isOwnScope(scope));
    const source = options.source ?? "OFFICE";
    // An approved online claim never passed through anyone's hands as cash.
    const isCash = source === "PORTAL" ? false : isCashMethod(body.method);
    const fundName = body.fundName ?? member.type?.fundName ?? null;
    const categoryName = body.categoryName ?? member.type?.categoryName ?? null;
    if (!fundName || !categoryName) {
      throw new BadRequestError(t({ bn: "ফান্ড ও খাত নির্বাচন করুন", en: "Select a fund and a category" }));
    }
    const paidOn = body.paidOn ?? dhakaToday(this.now());
    const currentMonth = this.currentMonth();
    const paidBefore = (await this.totalPaid(madrasaId, member.id))?.total ?? 0;
    const before = statementOf(member, paidBefore, currentMonth, "bn");
    const after = statementOf(member, paidBefore + body.amount, currentMonth, "bn");
    const coveredSet = new Set(periodsCoveredByPayment(before, after));
    const periodsText = coveredText(after.periods.filter((p) => coveredSet.has(p.periodStart)), "bn");
    const description = `দাতা সদস্য চাঁদা — সদস্য নং ${member.memberNo} (${periodsText})`.slice(0, 255);

    let payment: PaymentRow | null = null;
    for (let attempt = 0; attempt < SERIAL_RETRY_LIMIT && !payment; attempt++) {
      try {
        payment = await this.repository.runTransaction(async (tx) => {
          const receiptNo = String(Math.max(RECEIPT_NO_START, (await this.repository.maxReceiptNo(tx, madrasaId)) + 1));
          const account = await this.repository.createAccount(tx, {
            madrasaId,
            type: "income",
            amount: body.amount,
            fund: fundName,
            category: categoryName,
            description,
            receiptNo: `DM-${receiptNo}`,
            donorName: member.name,
            mobile: member.phone,
            address: member.address,
            paymentMethod: body.method ?? null,
            note: body.note ?? null,
            entryDate: dayToDate(paidOn),
            entryTime: new Date(`1970-01-01T${new Date(this.now().getTime() + 6 * 3600 * 1000).toISOString().slice(11, 19)}Z`),
            createdBy: userId,
          });
          if (leaf) {
            // Same-leaf race: re-check inside the transaction (a partial unique
            // index backs this up at the DB level).
            const taken = await this.ops.leafTaken(madrasaId, leaf.bookId, leaf.leafNo, tx);
            if (taken) leafTakenError(leaf.leafNo, leaf.bookNo, taken);
          }
          const created = await this.repository.createPayment(tx, {
            madrasaId,
            memberId: member.id,
            amount: body.amount,
            paidOn: dayToDate(paidOn),
            method: body.method ?? null,
            receiptNo,
            accountId: account.id,
            note: body.note ?? null,
            collectedById: userId,
            collectorId,
            bookId: leaf?.bookId ?? null,
            bookReceiptNo: leaf?.leafNo ?? null,
            isCash,
            source,
          });
          if (options.onCreated) await options.onCreated(tx, created);
          return created;
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    if (!payment) throw new ConflictError(t({ bn: "রসিদ নং তৈরি করা যায়নি — আবার চেষ্টা করুন", en: "Could not assign a receipt no — please retry" }));

    const names = await this.repository.userNames(userId ? [userId] : []);
    const collectedByName = userId ? names.get(userId) ?? null : null;
    const receipt = this.buildReceipt(member, payment, statementOf(member, paidBefore, currentMonth), statementOf(member, paidBefore + body.amount, currentMonth), collectedByName);

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_ACTIVITY.PAYMENT,
      entity_id: payment.id,
      details: [
        `দাতা সদস্যের চাঁদা গ্রহণ করা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        `পরিমাণ: ${taka(body.amount)}, রসিদ নং: ${payment.receiptNo}, তারিখ: ${paidOn}, পদ্ধতি: ${show(body.method)}`,
        `ফান্ড: ${fundName}, খাত: ${categoryName}`,
        `আদায়কারী: ${show(payment.collector?.name)}${leaf ? `, রসিদ বই: ${leaf.bookNo}, পাতা নং: ${leaf.leafNo}` : ""}${isCash ? "" : " (নগদ নয়)"}`,
        `মেয়াদ: ${periodsText}`,
        `বকেয়া রইল: ${taka(after.totals.totalDue)}${after.totals.advanceBalance > 0 ? `, অগ্রিম: ${taka(after.totals.advanceBalance)}` : ""}`,
      ].join("\n"),
    });

    const smsQueued = Boolean(body.sendSms && member.smsOptIn && member.phone);
    if (smsQueued && env.nodeEnv === "production") reportSms("queued");
    if (smsQueued) void this.sendThankYouSms(madrasaId, userId, member, body.amount, payment.receiptNo);

    return { payment: this.paymentDTO(payment, names), receipt, smsQueued };
  }

  /** Fire-and-forget thank-you SMS (institution default language). Real
   * sends only in production - like the other automatic SMS - and always
   * through NotificationService (billing gate + NotificationLog). */
  private async sendThankYouSms(
    madrasaId: number,
    userId: number | null,
    member: Pick<MemberRow, "name" | "phone">,
    amount: number,
    receiptNo: string,
  ) {
    try {
      const madrasa = await this.repository.findMadrasaForSms(madrasaId);
      const smsLang = resolveDefaultLanguage(madrasa?.institutionType ?? "MADRASA", madrasa?.defaultLanguage);
      const isMadrasa = (madrasa?.institutionType ?? "MADRASA") === "MADRASA";
      const prefix = madrasa?.name ? `${madrasa.name}: ` : "";
      const text = tFor(smsLang, {
          bn: `${member.name}, চাঁদা ৳${amount} জমা হয়েছে, রসিদ ${receiptNo}। ${isMadrasa ? "জাযাকাল্লাহ।" : "ধন্যবাদ।"}`,
          en: `Dear ${member.name}, your contribution of Tk ${amount} has been received (receipt no ${receiptNo}). ${isMadrasa ? "JazakAllahu khairan." : "Thank you."}`,
        });
      const message = firstOneSmsText(prefix + text, text);
      if (env.nodeEnv !== "production") {
        logger.info("[donor-member SMS skipped outside production]", { madrasaId, to: member.phone, message });
        return;
      }
      await this.sendSms(madrasaId, userId, member.phone as string, message);
    } catch (err) {
      logger.error("Donor member thank-you SMS failed", { madrasaId, reason: (err as Error)?.message });
    }
  }

  async receipt(madrasaId: number, paymentId: number, scope: DonorScope = FULL_SCOPE) {
    const payment = await this.repository.findPayment(madrasaId, paymentId);
    if (!payment || !memberInScope(scope, payment.member.collectorId)) throw paymentNotFound();
    const member = payment.member;
    // As of when the receipt was first printed (payment's own month), with
    // only the payments made before it - a reprint matches the original.
    const asOfMonth = dhakaMonth(payment.createdAt);
    const paidBefore = await this.repository.sumPaymentsBefore(madrasaId, member.id, payment);
    const before = statementOf(member, paidBefore, asOfMonth);
    // A পুরনো (IMPORT) payment is never allocated, so it covers no period.
    const after = statementOf(member, paidBefore + (payment.isLegacy ? 0 : Number(payment.amount)), asOfMonth);
    const names = await this.repository.userNames(payment.collectedById ? [payment.collectedById] : []);
    const receipt = this.buildReceipt(member, payment, before, after, payment.collectedById ? names.get(payment.collectedById) ?? null : null);
    return payment.isLegacy
      ? { ...receipt, periodsCoveredText: t({ bn: "পুরনো দান (হিসাব থেকে আমদানি)", en: "Old donation (imported from accounts)" }), legacy: true }
      : receipt;
  }

  async deletePayment(madrasaId: number, userId: number | null, paymentId: number) {
    const payment = await this.repository.findPayment(madrasaId, paymentId);
    if (!payment) throw paymentNotFound();
    if (payment.isLegacy) return this.unlinkLegacyPayment(madrasaId, userId, payment);
    if (payment.handoverId) {
      throw new ConflictError(
        t({
          bn: "এই রসিদের টাকা আদায়কারী জমা দিয়ে ফেলেছেন — আগে সংশ্লিষ্ট জমাটি বাতিল করুন",
          en: "This payment's cash was already handed over — cancel that hand-over first",
        }),
      );
    }
    await this.repository.softDeletePayment(madrasaId, payment.id, payment.accountId);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.PAYMENT,
      entity_id: payment.id,
      details: [
        `দাতা সদস্যের চাঁদার রসিদ মুছে ফেলা হয়েছে — সদস্য নং ${payment.member.memberNo}, নাম: ${payment.member.name}`,
        `রসিদ নং: ${payment.receiptNo}, পরিমাণ: ${taka(Number(payment.amount))}, তারিখ: ${dateToDay(payment.paidOn)}`,
        "হিসাব বিভাগের সংশ্লিষ্ট আয় এন্ট্রিও মুছে ফেলা হয়েছে",
      ].join("\n"),
    });
    return { id: payment.id, memberNo: payment.member.memberNo };
  }

  /**
   * পুরনো (IMPORT) payment delete = unlink: only the DonorPayment row goes
   * (hard delete). The Account row was never ours - it stays as it is and
   * becomes editable in accounts again.
   */
  private async unlinkLegacyPayment(
    madrasaId: number,
    userId: number | null,
    payment: { id: number; receiptNo: string; amount: Prisma.Decimal; paidOn: Date; accountId: number | null; member: { memberNo: number; name: string } },
  ) {
    const removed = await this.repository.unlinkLegacyPayment(madrasaId, payment.id);
    if (!removed) throw paymentNotFound();
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "DELETE",
      entity: DONOR_ACTIVITY.PAYMENT,
      entity_id: payment.id,
      details: [
        `দাতা সদস্যের পুরনো দানের সংযোগ বিচ্ছিন্ন করা হয়েছে — সদস্য নং ${payment.member.memberNo}, নাম: ${payment.member.name}`,
        `হিসাব এন্ট্রি আইডি: ${show(payment.accountId)}, পরিমাণ: ${taka(Number(payment.amount))}, তারিখ: ${dateToDay(payment.paidOn)}`,
        "হিসাব বিভাগের আয় এন্ট্রিটি অপরিবর্তিত আছে — এখন সেখান থেকে সম্পাদনা করা যাবে",
      ].join("\n"),
    });
    return { id: payment.id, memberNo: payment.member.memberNo, unlinked: true };
  }

  /* ================= reports ================= */

  async duesReport(madrasaId: number, query: DuesQuery) {
    const all = await this.computeAll(madrasaId);
    const area = (query.area || "").trim().toLowerCase();
    const rows = all
      .filter(({ member, statement }) => {
        if (statement.totals.totalDue <= 0) return false;
        if (query.typeId && member.typeId !== query.typeId) return false;
        if (area && (member.area || "").trim().toLowerCase() !== area) return false;
        if (query.areaId && member.areaId !== query.areaId) return false;
        if (query.collectorId && member.collectorId !== query.collectorId) return false;
        if (query.minMonths && statement.dueCount < query.minMonths) return false;
        return true;
      })
      .map(({ member, agg, statement }) => ({
        memberNo: member.memberNo,
        name: member.name,
        phone: member.phone,
        area: member.area,
        areaId: member.areaId ?? null,
        collectorId: member.collectorId ?? null,
        collectorName: member.collector?.name ?? null,
        typeName: member.type?.name ?? null,
        status: member.status,
        dueMonths: statement.dueCount,
        totalDue: statement.totals.totalDue,
        lastPaidOn: dateToDay(agg?.lastPaidOn ?? null),
      }));
    return {
      rows,
      totals: {
        members: rows.length,
        dueMonths: rows.reduce((sum, r) => sum + r.dueMonths, 0),
        totalDue: Math.round(rows.reduce((sum, r) => sum + r.totalDue, 0) * 100) / 100,
      },
    };
  }

  async collectionReport(madrasaId: number, query: CollectionQuery) {
    const today = dhakaToday(this.now());
    const from = query.from ?? `${today.slice(0, 7)}-01`;
    const to = query.to ?? today;
    if (from > to) throw new BadRequestError(t({ bn: "শুরুর তারিখ শেষের তারিখের পরে হতে পারে না", en: "From date must not be after to date" }));
    const days = (dayToDate(to).getTime() - dayToDate(from).getTime()) / 86_400_000;
    if (days > MAX_REPORT_RANGE_DAYS) throw new BadRequestError(t({ bn: "তারিখের সীমা অনেক বড়", en: "Date range is too large" }));

    const filter = { areaId: query.areaId, collectorId: query.collectorId };
    const payments = await this.repository.findPaymentsInRange(madrasaId, dayToDate(from), dayToDate(to), MAX_REPORT_PAYMENTS + 1, filter);
    const truncated = payments.length > MAX_REPORT_PAYMENTS;
    // Totals always from the DB (the list is capped).
    const totalAmount = await this.repository.sumPaymentsInRange(madrasaId, dayToDate(from), dayToDate(to), filter);

    const l = lang();
    const groups = new Map<string, { key: string; label: string; count: number; cents: number; order: number }>();
    for (const p of payments.slice(0, MAX_REPORT_PAYMENTS)) {
      let key: string;
      let label: string;
      let order: number;
      if (query.groupBy === "type") {
        key = p.member.typeId ? String(p.member.typeId) : "none";
        label = p.member.type?.name ?? t({ bn: "ধরণ নেই", en: "No type" });
        order = p.member.typeId ? 0 : 1;
      } else if (query.groupBy === "collector") {
        key = p.collectorId ? String(p.collectorId) : "none";
        label = p.collector?.name ?? t({ bn: "আদায়কারী নেই", en: "No collector" });
        order = p.collectorId ? 0 : 1;
      } else if (query.groupBy === "area") {
        const area = (p.member.area || "").trim();
        key = area || "none";
        label = area || t({ bn: "এলাকা নেই", en: "No area" });
        order = area ? 0 : 1;
      } else {
        key = monthOfDate(p.paidOn);
        label = monthLabel(key, l);
        order = monthIndex(key);
      }
      const g = groups.get(key) ?? { key, label, count: 0, cents: 0, order };
      g.count++;
      g.cents += Math.round(Number(p.amount) * 100);
      groups.set(key, g);
    }
    const rows = [...groups.values()]
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map((g) => ({ key: g.key, label: g.label, count: g.count, amount: g.cents / 100 }));

    return {
      from,
      to,
      groupBy: query.groupBy,
      rows,
      total: totalAmount,
      count: rows.reduce((sum, r) => sum + r.count, 0),
      truncated,
      payments: payments.slice(0, MAX_REPORT_PAYMENTS).map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        paidOn: dateToDay(p.paidOn) as string,
        amount: Number(p.amount),
        method: p.method,
        memberNo: p.member.memberNo,
        name: p.member.name,
        area: p.member.area,
        typeName: p.member.type?.name ?? null,
        bookReceiptNo: p.bookReceiptNo ?? null,
        collectorId: p.collectorId ?? null,
        collectorName: p.collector?.name ?? null,
        source: p.source,
        legacy: p.isLegacy,
      })),
    };
  }

  async summary(madrasaId: number) {
    const all = await this.computeAll(madrasaId);
    const currentMonth = this.currentMonth();
    const today = dhakaToday(this.now());
    const monthStart = dayToDate(`${currentMonth}-01`);
    let targetCents = 0;
    for (const { member } of all) {
      if (member.status !== "ACTIVE") continue;
      for (const p of accruedPeriods(member.pledges.map(toPledgeLike), currentMonth)) {
        if (p.periodStart === currentMonth) targetCents += p.amountCents;
      }
    }
    const [monthCollected, newThisMonth] = await Promise.all([
      this.repository.sumPaymentsInRange(madrasaId, monthStart, dayToDate(today)),
      // createdAt is an instant: the Dhaka month starts at 18:00 UTC the day before.
      this.repository.countMembersCreatedSince(madrasaId, new Date(monthStart.getTime() - 6 * 3600 * 1000)),
    ]);
    return {
      month: currentMonth,
      activeMembers: all.filter(({ member }) => member.status === "ACTIVE").length,
      monthTarget: targetCents / 100,
      monthCollected,
      totalDue: Math.round(all.reduce((sum, { statement }) => sum + statement.totals.totalDue, 0) * 100) / 100,
      newThisMonth,
    };
  }
}

export const donorMemberService = new DonorMemberService();
