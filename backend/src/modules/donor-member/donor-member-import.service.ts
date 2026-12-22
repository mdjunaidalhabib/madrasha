import { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logActivity } from "../../shared/utils/activity.util";
import { MEMBER_NO_START, SERIAL_RETRY_LIMIT } from "./donor-member.constants";
import type { ApplyBody, CandidatesQuery } from "./donor-member-import.dto";
import { MAX_IMPORT_ACCOUNT_IDS } from "./donor-member-import.dto";
import {
  donorMemberImportRepository,
  DonorMemberImportRepository,
  ImportAccountRow,
} from "./donor-member-import.repository";
import {
  CandidateGroup,
  duplicateAccountIds,
  groupImportRows,
  groupMatchesSearch,
  ImportSourceRow,
  legacyReceiptNo,
} from "./donor-member-import.rules";
import type { Tx } from "./donor-member.repository";
import { dateToDay, dayToDate, dhakaMonth, DonorFrequencyKey, monthToDate, nextSerial, toBnDigits } from "./donor-member.rules";

/** Activity entity - in the "donor-members" family, so the auto-logger skips its generic row. */
export const DONOR_IMPORT_ACTIVITY = "donor-members/import";

/** Lines listed per member in the one activity row of an apply. */
const MAX_LOG_LINES = 100;

const isUniqueViolation = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const taka = (n: number) => `${Math.round(n * 100) / 100} টাকা`;

const toSourceRow = (a: ImportAccountRow): ImportSourceRow => ({
  id: a.id,
  entryDate: dateToDay(a.entryDate),
  amount: Number(a.amount ?? 0),
  fund: a.fund,
  category: a.category,
  receiptNo: a.receiptNo,
  description: a.description,
  paymentMethod: a.paymentMethod,
  donorName: a.donorName,
  mobile: a.mobile,
  address: a.address,
});

export interface ApplyMemberResult {
  memberNo: number;
  name: string;
  created: boolean;
  payments: number;
  total: number;
}

export interface ApplyResult {
  /** New members created. */
  created: number;
  /** Existing members that got entries linked. */
  linked: number;
  /** DonorPayment (legacy) rows created = entries linked. */
  payments: number;
  /** Requested entries skipped (already linked, not a live income entry, or ৳0). */
  skipped: number;
  skippedAccountIds: number[];
  total: number;
  members: ApplyMemberResult[];
}

export class DonorMemberImportService {
  constructor(
    private readonly repository: DonorMemberImportRepository = donorMemberImportRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async allGroups(madrasaId: number, query: CandidatesQuery): Promise<CandidateGroup[]> {
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestError(t({ bn: "শুরুর তারিখ শেষের তারিখের পরে হতে পারে না", en: "From date must not be after to date" }));
    }
    const [accounts, members] = await Promise.all([
      this.repository.findCandidateAccounts(madrasaId, {
        from: query.from ? dayToDate(query.from) : undefined,
        to: query.to ? dayToDate(query.to) : undefined,
        fund: query.fund,
      }),
      this.repository.findMembersForMatch(madrasaId),
    ]);
    return groupImportRows(accounts.map(toSourceRow), members);
  }

  /** GET /import/candidates */
  async candidates(madrasaId: number, query: CandidatesQuery) {
    const groups = (await this.allGroups(madrasaId, query)).filter(
      (g) => g.count >= (query.minCount ?? 1) && groupMatchesSearch(g, query.search),
    );
    return { groups, totalGroups: groups.length };
  }

  /** GET /import/candidates/:key/entries - same filters as the list (from/to/fund). */
  async entries(madrasaId: number, key: string, query: CandidatesQuery) {
    const accounts = await this.repository.findCandidateAccounts(madrasaId, {
      from: query.from ? dayToDate(query.from) : undefined,
      to: query.to ? dayToDate(query.to) : undefined,
      fund: query.fund,
    });
    const group = groupImportRows(accounts.map(toSourceRow), []).find((g) => g.key === key);
    if (!group) throw new NotFoundError(t({ bn: "এই দাতার কোনো আমদানিযোগ্য এন্ট্রি পাওয়া যায়নি", en: "No importable entries for this donor" }));
    // Oldest first (the group's own order).
    const byId = new Map(accounts.map((a) => [a.id, a]));
    return group.accountIds
      .map((id) => byId.get(id)!)
      .map((a) => ({
        id: a.id,
        entryDate: dateToDay(a.entryDate),
        amount: Number(a.amount ?? 0),
        fund: a.fund,
        category: a.category,
        receiptNo: a.receiptNo,
        description: a.description,
        paymentMethod: a.paymentMethod,
      }));
  }

  /** POST /import/apply - everything in one transaction; one activity row. */
  async apply(madrasaId: number, userId: number | null, body: ApplyBody): Promise<ApplyResult> {
    const dup = duplicateAccountIds(body.items);
    if (dup.length) {
      throw new BadRequestError(
        t({
          bn: `একই এন্ট্রি একাধিক দাতার সাথে দেওয়া হয়েছে (আইডি: ${dup.slice(0, 10).join(", ")})`,
          en: `The same entry was given for more than one donor (ids: ${dup.slice(0, 10).join(", ")})`,
        }),
      );
    }
    const totalIds = body.items.reduce((sum, item) => sum + item.accountIds.length, 0);
    if (totalIds > MAX_IMPORT_ACCOUNT_IDS) {
      throw new BadRequestError(
        t({ bn: `একবারে সর্বোচ্চ ${toBnDigits(MAX_IMPORT_ACCOUNT_IDS)}টি এন্ট্রি আমদানি করা যায়`, en: `At most ${MAX_IMPORT_ACCOUNT_IDS} entries per import` }),
      );
    }

    let result: ApplyResult | null = null;
    for (let attempt = 0; attempt < SERIAL_RETRY_LIMIT && !result; attempt++) {
      try {
        result = await this.repository.runTransaction((tx) => this.applyInTx(tx, madrasaId, userId, body));
      } catch (err) {
        // memberNo raced a normal create, or an entry got linked meanwhile -
        // retry: the linked entry is then skipped, memberNo re-allocated.
        if (!isUniqueViolation(err)) throw err;
      }
    }
    if (!result) throw new ConflictError(t({ bn: "আমদানি সম্পন্ন করা যায়নি — আবার চেষ্টা করুন", en: "Could not complete the import — please retry" }));

    await this.logApply(madrasaId, userId, result);
    return result;
  }

  private async applyInTx(tx: Tx, madrasaId: number, userId: number | null, body: ApplyBody): Promise<ApplyResult> {
    const allIds = body.items.flatMap((item) => item.accountIds);
    const accounts = new Map((await this.repository.findIncomeAccounts(tx, madrasaId, allIds)).map((a) => [a.id, a]));
    const currentMonth = dhakaMonth(this.now());

    const out: ApplyResult = { created: 0, linked: 0, payments: 0, skipped: 0, skippedAccountIds: [], total: 0, members: [] };
    let nextNo: number | null = null;

    for (const item of body.items) {
      const usable = item.accountIds
        .map((id) => accounts.get(id))
        .filter((a): a is NonNullable<typeof a> => !!a && !a.donorPayment && Number(a.amount ?? 0) > 0);
      const usableIds = new Set(usable.map((a) => a.id));
      for (const id of item.accountIds) {
        if (!usableIds.has(id)) out.skippedAccountIds.push(id);
      }
      // Nothing left to link - never create an empty member for it.
      if (!usable.length) continue;
      usable.sort((a, b) => (dateToDay(a.entryDate) ?? "").localeCompare(dateToDay(b.entryDate) ?? "") || a.id - b.id);

      let member: { id: number; memberNo: number; name: string };
      let created = false;
      if (item.memberNo) {
        const found = await this.repository.findMemberByNo(tx, madrasaId, item.memberNo);
        if (!found) {
          throw new NotFoundError(t({ bn: `সদস্য নং ${item.memberNo} পাওয়া যায়নি`, en: `Member no ${item.memberNo} not found` }));
        }
        member = found;
      } else {
        const c = item.create!;
        const type = c.typeId ? await this.repository.findType(tx, madrasaId, c.typeId) : null;
        if (c.typeId && !type) throw new NotFoundError(t({ bn: "সদস্যের ধরণ পাওয়া যায়নি", en: "Member type not found" }));
        const area = c.areaId ? await this.repository.findArea(tx, madrasaId, c.areaId) : null;
        if (c.areaId && !area) throw new NotFoundError(t({ bn: "এলাকা পাওয়া যায়নি", en: "Area not found" }));
        let collectorId: number | null = area?.defaultCollectorId ?? null;
        if (c.collectorId) {
          const collector = await this.repository.findCollector(tx, madrasaId, c.collectorId);
          if (!collector) throw new NotFoundError(t({ bn: "আদায়কারী পাওয়া যায়নি", en: "Collector not found" }));
          collectorId = collector.id;
        } else if (c.collectorId === null) {
          collectorId = null;
        }
        if (nextNo === null) nextNo = nextSerial(await this.repository.maxMemberNo(tx, madrasaId), MEMBER_NO_START);
        const firstDate = usable[0].entryDate ?? null;
        member = await this.repository.createMember(tx, {
          madrasaId,
          memberNo: nextNo++,
          name: c.name,
          phone: c.phone ?? null,
          address: c.address ?? null,
          typeId: type?.id ?? null,
          areaId: area?.id ?? null,
          area: area?.name ?? null,
          collectorId,
          // যোগদান = the first old entry's date (the ID card shows its year).
          joinDate: firstDate,
          status: "ACTIVE",
          smsOptIn: true,
          createdById: userId,
        });
        if (c.pledge) {
          await this.repository.createPledge(tx, {
            madrasaId,
            memberId: member.id,
            amount: c.pledge.amount,
            frequency: (c.pledge.frequency ?? (type?.frequency as DonorFrequencyKey | undefined) ?? "MONTHLY") as DonorFrequencyKey,
            startMonth: monthToDate(c.pledge.startMonth ?? currentMonth),
            endMonth: null,
            createdById: userId,
          });
        }
        created = true;
      }

      await this.repository.createPayments(
        tx,
        usable.map((a) => ({
          madrasaId,
          memberId: member.id,
          amount: a.amount ?? 0,
          paidOn: a.entryDate ?? dayToDate(a.createdAt.toISOString().slice(0, 10)),
          method: a.paymentMethod ?? null,
          receiptNo: legacyReceiptNo(a.id),
          accountId: a.id,
          note: a.description ? a.description.slice(0, 500) : null,
          // History only: no collector / hand-over / receipt book, never cash in hand.
          collectedById: null,
          collectorId: null,
          bookId: null,
          bookReceiptNo: null,
          handoverId: null,
          isCash: false,
          source: "IMPORT",
          isLegacy: true,
        })),
      );

      const total = usable.reduce((sum, a) => sum + Math.round(Number(a.amount ?? 0) * 100), 0) / 100;
      if (created) out.created++;
      else out.linked++;
      out.payments += usable.length;
      out.total = Math.round((out.total + total) * 100) / 100;
      out.members.push({ memberNo: member.memberNo, name: member.name, created, payments: usable.length, total });
    }
    out.skipped = out.skippedAccountIds.length;
    return out;
  }

  private async logApply(madrasaId: number, userId: number | null, r: ApplyResult) {
    if (!r.payments && !r.skipped) return;
    const lines = r.members
      .slice(0, MAX_LOG_LINES)
      .map(
        (m, i) =>
          `    ${i + 1}. সদস্য নং ${m.memberNo}, ${m.name}${m.created ? " (নতুন)" : ""} — ${toBnDigits(m.payments)}টি এন্ট্রি, ${taka(m.total)}`,
      );
    if (r.members.length > MAX_LOG_LINES) lines.push(`    … আরও ${toBnDigits(r.members.length - MAX_LOG_LINES)} জন`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "CREATE",
      entity: DONOR_IMPORT_ACTIVITY,
      details: [
        `পুরনো দাতা আমদানি — ${toBnDigits(r.created)} জন সদস্য তৈরি, ${toBnDigits(r.payments)} টি এন্ট্রি যুক্ত`,
        `বিদ্যমান সদস্যে যুক্ত: ${toBnDigits(r.linked)} জন, মোট পরিমাণ: ${taka(r.total)}`,
        ...(r.skipped ? [`বাদ পড়েছে: ${toBnDigits(r.skipped)} টি এন্ট্রি (আগেই যুক্ত / মুছে ফেলা / আয় নয়)`] : []),
        ...lines,
        "যুক্ত এন্ট্রিগুলো হিসাব বিভাগে লক থাকবে — সদস্যের পাতা থেকে সংযোগ বিচ্ছিন্ন করলে আবার সম্পাদনা করা যাবে",
      ].join("\n"),
    });
  }
}

export const donorMemberImportService = new DonorMemberImportService();
