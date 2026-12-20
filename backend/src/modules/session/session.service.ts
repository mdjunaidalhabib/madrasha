import { ApiError, BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { logger } from "../../shared/logger/logger";
import { sessionRepository, SessionRepository } from "./session.repository";
import { CreateSessionRequestDto, UpdateSessionRequestDto } from "./session.dto";
import { t } from "../../shared/i18n";
import { TransactionClient } from "../../shared/database/transaction";

const isEmpty = (value: unknown) => value === undefined || value === null || String(value).trim() === "";

const friendlyFailure = (logTag: string, err: unknown, friendlyMessage: string): never => {
  logger.error(logTag, err);
  throw new ApiError(friendlyMessage, 500);
};

const parseDate = (value: unknown, label: string): Date => {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new BadRequestError(t({ bn: `${label} সঠিক নয়`, en: `${label} is invalid` }));
  return date;
};

/** Four-digit years written in a session name ("সেশন ২০২৬", "2026-27",
 * "১৪৪৭ হিজরি"), Bangla digits normalised. */
const yearsInName = (name: string): string[] => {
  const ascii = name.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  return ascii.match(/(?<!\d)\d{4}(?!\d)/g) ?? [];
};

export class SessionService {
  constructor(private readonly repository: SessionRepository = sessionRepository) {}

  async list(madrasaId: number, activeOnly = false, divisionId?: number | null, forAdmission = false) {
    try {
      return await this.repository.findSessions(madrasaId, activeOnly, divisionId, forAdmission);
    } catch (err) {
      return friendlyFailure("listSessions error:", err, t({ bn: "সেশন লোড করা যায়নি", en: "Failed to load sessions" }));
    }
  }

  /** division_ids (or legacy division_id) -> sorted unique ids of বিভাগ this
   *  madrasa really has; undefined when the request doesn't touch them. */
  private async parseDivisionIds(madrasaId: number, dto: UpdateSessionRequestDto): Promise<number[] | undefined> {
    let raw: unknown[];
    if (dto.division_ids !== undefined) raw = Array.isArray(dto.division_ids) ? dto.division_ids : [];
    else if (dto.division_id !== undefined) raw = isEmpty(dto.division_id) ? [] : [dto.division_id];
    else return undefined;
    const ids = [...new Set(raw.filter((v) => !isEmpty(v)).map(Number))];
    if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new BadRequestError(t({ bn: "সঠিক বিভাগ নির্বাচন করুন", en: "Select valid divisions" }));
    }
    const owned = new Set(await this.repository.findTenantDivisionIds(madrasaId, ids));
    if (ids.some((id) => !owned.has(id))) {
      throw new BadRequestError(t({ bn: "নির্বাচিত একটি বিভাগ এই প্রতিষ্ঠানে নেই", en: "A selected division does not belong to this institution" }));
    }
    return ids.sort((a, b) => a - b);
  }

  private async divisionNames(madrasaId: number, ids: number[]) {
    const names = await this.repository.findDivisionNames(madrasaId, ids);
    return ids.map((id) => names.get(id) ?? String(id)).join(", ");
  }

  /** One name may repeat only across sessions whose বিভাগ don't overlap
   *  (e.g. "২০২৬" for নূরানী and a separate "২০২৬" for স্কুল শাখা). */
  private async assertNameFree(madrasaId: number, name: string, divisionIds: number[], excludeId?: number) {
    if (await this.repository.findNameClash(madrasaId, name, divisionIds, excludeId)) {
      throw new ConflictError(
        t({
          bn: `"${name}" নামে এই বিভাগের একটি শিক্ষাবর্ষ আগে থেকেই আছে — অন্য নাম দিন বা আগেরটিতেই বিভাগ যুক্ত করুন`,
          en: `A session named "${name}" already exists for these divisions — use another name or add the divisions to the existing one`,
        }),
      );
    }
  }

  /** A বিভাগ belongs to only one শিক্ষাবর্ষ at a time: no other session whose
   *  dates overlap may cover it. "সকল বিভাগ" needs every বিভাগ free (no
   *  same-time session at all). `checkIds` limits the check to the বিভাগ
   *  being added (an edit that only adds some). */
  private async assertDivisionsFree(
    madrasaId: number,
    divisionIds: number[],
    startDate: Date,
    endDate: Date,
    { excludeId, checkIds = divisionIds }: { excludeId?: number; checkIds?: number[] } = {},
  ) {
    const others = await this.repository.findDateOverlapping(madrasaId, startDate, endDate, excludeId);
    if (!others.length) return;
    if (!divisionIds.length) {
      const names = others.map((o) => `"${o.name}"`).join(", ");
      throw new BadRequestError(
        t({
          bn: `এই সময়ে ${names} শিক্ষাবর্ষ চলছে — তাই "সকল বিভাগ" দেওয়া যাবে না। শুধু ফাঁকা বিভাগগুলো বেছে নিন।`,
          en: `${names} already runs in this period — "All divisions" can't be used. Pick only the free divisions.`,
        }),
      );
    }
    const check = new Set(checkIds);
    for (const other of others) {
      const otherIds = other.divisions.map((d) => d.divisionId);
      const clash = otherIds.length ? otherIds.filter((id) => check.has(id)) : [...check];
      if (!clash.length) continue;
      const names = await this.divisionNames(madrasaId, clash);
      throw new BadRequestError(
        t({
          bn: otherIds.length
            ? `${names} বিভাগ আগে থেকেই "${other.name}" শিক্ষাবর্ষে আছে — একই সময়ে একটি বিভাগ দুই শিক্ষাবর্ষে থাকতে পারে না।`
            : `"${other.name}" শিক্ষাবর্ষটি এই সময়ে সকল বিভাগের জন্য — আগে সেটি এডিট করে নির্দিষ্ট বিভাগ বেছে দিন, তারপর বাকি বিভাগ দিয়ে নতুন শিক্ষাবর্ষ করুন।`,
          en: otherIds.length
            ? `${names} is already in the session "${other.name}" — a division can't be in two sessions at the same time.`
            : `"${other.name}" covers all divisions in this period — edit it to pick specific divisions first, then create a session for the rest.`,
        }),
      );
    }
  }

  /** Makes `session` the one current (or admission-open) session for each
   *  বিভাগ it covers. Sessions it fully replaces are switched off; one that
   *  also covers other বিভাগ can't be half switched off, so that is refused
   *  with the exact fix instead of silently leaving those বিভাগ without a
   *  current session. */
  private async takeOverStateOnTx(
    tx: TransactionClient,
    madrasaId: number,
    session: { id: number; divisionIds: number[] },
    state: "isActive" | "isAdmissionOpen",
    { dryRun = false }: { dryRun?: boolean } = {},
  ) {
    const others = await this.repository.findOverlappingOnTx(tx, madrasaId, session.divisionIds, state, session.id);
    const mine = new Set(session.divisionIds);
    const replaced: number[] = [];
    for (const other of others) {
      const otherIds = other.divisions.map((d) => d.divisionId);
      const extra = otherIds.filter((id) => !mine.has(id));
      if (session.divisionIds.length && extra.length) {
        const shared = otherIds.filter((id) => mine.has(id));
        const [extraNames, sharedNames] = await Promise.all([
          this.divisionNames(madrasaId, extra),
          this.divisionNames(madrasaId, shared),
        ]);
        const what = state === "isActive"
          ? { bn: "চলতি শিক্ষাবর্ষ", en: "current session" }
          : { bn: "ভর্তি চালু থাকা শিক্ষাবর্ষ", en: "admission-open session" };
        throw new BadRequestError(
          t({
            bn: `"${other.name}" শিক্ষাবর্ষটি ${extraNames} বিভাগেরও ${what.bn} — তাই এটি পুরোপুরি বদলানো যাচ্ছে না। হয় এই শিক্ষাবর্ষে ${extraNames} বিভাগও যুক্ত করুন, নয়তো "${other.name}" থেকে ${sharedNames} বিভাগ সরিয়ে নিন (দরকার হলে আগে ওই বিভাগের শিক্ষার্থীদের প্রমোশন করুন)।`,
            en: `"${other.name}" is also the ${what.en} of ${extraNames} — it can't be replaced only partly. Either add ${extraNames} to this session too, or remove ${sharedNames} from "${other.name}" (promote those students first if needed).`,
          }),
        );
      }
      replaced.push(other.id);
    }
    if (!dryRun) await this.repository.clearStateOnTx(tx, replaced, state);
  }

  /** Runs the takeover checks without changing anything - so a refused
   *  switch never leaves half-done side effects (e.g. copied fees). */
  private assertCanTakeOver(madrasaId: number, session: { id: number; divisionIds: number[] }, state: "isActive" | "isAdmissionOpen") {
    return this.repository.runTransaction((tx) => this.takeOverStateOnTx(tx, madrasaId, session, state, { dryRun: true }));
  }

  async create(madrasaId: number, dto: CreateSessionRequestDto) {
    if (isEmpty(dto.name) || isEmpty(dto.start_date) || isEmpty(dto.end_date)) {
      throw new BadRequestError(t({ bn: "নাম, start_date ও end_date আবশ্যক", en: "name, start_date and end_date are required" }));
    }
    const startDate = parseDate(dto.start_date, "start_date");
    const endDate = parseDate(dto.end_date, "end_date");
    if (startDate >= endDate) throw new BadRequestError(t({ bn: "শুরুর তারিখ অবশ্যই শেষের তারিখের আগে হতে হবে", en: "start_date must be before end_date" }));

    const name = String(dto.name).trim();
    const divisionIds = (await this.parseDivisionIds(madrasaId, dto)) ?? [];
    await this.assertDivisionsFree(madrasaId, divisionIds, startDate, endDate);
    await this.assertNameFree(madrasaId, name, divisionIds);

    let created: { id: number };
    try {
      created = await this.repository.runTransaction(async (tx) => {
        const session = await tx.session.create({ data: { madrasaId, name, startDate, endDate } });
        await this.repository.replaceDivisionsOnTx(tx, session.id, divisionIds);
        if (dto.is_active) {
          await this.takeOverStateOnTx(tx, madrasaId, { id: session.id, divisionIds }, "isActive");
          return this.repository.setCurrentOnTx(tx, session.id);
        }
        return session;
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return friendlyFailure("createSession error:", err, t({ bn: "সেশন তৈরি করা যায়নি", en: "Failed to create session" }));
    }
    // Created straight as the current session: start it with the previous
    // session's fees (an upcoming one gets them when admission opens / it
    // is made current instead).
    if (dto.is_active) await this.carryFeesInto(madrasaId, created.id, "create");
    return this.repository.findSessionForTenant(created.id, madrasaId);
  }

  /** নতুন সেশন ডিফল্টভাবে আগের সেশনের ফি নিয়ে শুরু হয় (see
   * FeeService.ensureSessionFeeStructures) - never blocks the session action. */
  private async carryFeesInto(madrasaId: number, sessionId: number, tag: string) {
    try {
      const { feeService } = await import("../fee/fee.service");
      await feeService.ensureSessionFeeStructures(madrasaId, sessionId);
    } catch (err) {
      logger.error(`CARRY SESSION FEES (${tag}) ERROR:`, err);
    }
  }

  async update(id: number, madrasaId: number, dto: UpdateSessionRequestDto) {
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = String(dto.name).trim();
    if (dto.start_date !== undefined) data.startDate = parseDate(dto.start_date, "start_date");
    if (dto.end_date !== undefined) data.endDate = parseDate(dto.end_date, "end_date");
    const nextDivisionIds = await this.parseDivisionIds(madrasaId, dto);

    if (!Object.keys(data).length && nextDivisionIds === undefined) {
      throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));
    }

    const existing = await this.repository.findSessionForTenant(id, madrasaId);
    if (!existing) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));

    // Only one date sent: check it against the stored other date, so an edit
    // can never leave end before start (which would silently stop billing).
    const name = (data.name as string | undefined) ?? existing.name;
    const startDate = (data.startDate as Date | undefined) ?? existing.startDate;
    const endDate = (data.endDate as Date | undefined) ?? existing.endDate;
    if (startDate >= endDate) {
      throw new BadRequestError(t({ bn: "শুরুর তারিখ অবশ্যই শেষের তারিখের আগে হতে হবে", en: "start_date must be before end_date" }));
    }
    await this.assertEditKeepsHistory(id, madrasaId, existing, { name, startDate, endDate });

    const divisionIds = nextDivisionIds ?? existing.divisionIds;
    const divisionsChanged = nextDivisionIds !== undefined && divisionIds.join(",") !== existing.divisionIds.join(",");
    if (divisionsChanged) await this.assertDivisionChangeKeepsStudents(id, madrasaId, existing.name, divisionIds);
    // Same-time শিক্ষাবর্ষ may not share a বিভাগ. With unchanged dates only
    // the newly added বিভাগ are checked, so older data stays editable.
    const datesChanged =
      startDate.getTime() !== new Date(existing.startDate).getTime() ||
      endDate.getTime() !== new Date(existing.endDate).getTime();
    const added = divisionIds.filter((d) => !existing.divisionIds.includes(d));
    if (datesChanged || (divisionsChanged && (!divisionIds.length || added.length))) {
      await this.assertDivisionsFree(madrasaId, divisionIds, startDate, endDate, {
        excludeId: id,
        checkIds: datesChanged ? divisionIds : added,
      });
    }
    if (data.name !== undefined || divisionsChanged) await this.assertNameFree(madrasaId, name, divisionIds, id);

    try {
      await this.repository.runTransaction(async (tx) => {
        if (Object.keys(data).length) {
          const result = await this.repository.updateSessionOnTx(tx, id, madrasaId, data);
          if (!result.count) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));
        }
        if (!divisionsChanged) return;
        await this.repository.replaceDivisionsOnTx(tx, id, divisionIds);
        // A current / admission-open session that now covers more বিভাগ
        // takes that role over for them too (same rule as set-current).
        if (existing.isActive) await this.takeOverStateOnTx(tx, madrasaId, { id, divisionIds }, "isActive");
        if (existing.isAdmissionOpen) await this.takeOverStateOnTx(tx, madrasaId, { id, divisionIds }, "isAdmissionOpen");
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return friendlyFailure("updateSession error:", err, t({ bn: "সেশন আপডেট করা যায়নি", en: "Failed to update session" }));
    }
  }

  /** A বিভাগ can't be taken off a session while its students still study in
   *  that session - they would be left in a session that isn't theirs. */
  private async assertDivisionChangeKeepsStudents(id: number, madrasaId: number, sessionName: string, divisionIds: number[]) {
    if (!divisionIds.length) return; // সকল বিভাগ covers every student
    const groups = await this.repository.countStudentsOutsideDivisions(id, madrasaId, divisionIds);
    if (!groups.length) return;
    const names = await this.repository.findDivisionNames(madrasaId, groups.map((g) => g.divisionId));
    const bn = groups.map((g) => `${names.get(g.divisionId) ?? g.divisionId} (${g._count._all} জন)`).join(", ");
    const en = groups.map((g) => `${names.get(g.divisionId) ?? g.divisionId} (${g._count._all})`).join(", ");
    throw new BadRequestError(
      t({
        bn: `"${sessionName}" শিক্ষাবর্ষে এখনও এই বিভাগের শিক্ষার্থী আছে: ${bn} — তাই এই বিভাগ সরানো যাবে না। আগে তাদের প্রমোশন/অন্য শিক্ষাবর্ষে স্থানান্তর করুন (ট্র্যাশে থাকা শিক্ষার্থীরাও গণনায় আছে)।`,
        en: `Session "${sessionName}" still has students of: ${en} — so that division can't be removed. Promote or move them to another session first (trashed students count too).`,
      }),
    );
  }

  /** A session that already holds a year's records (students, fee
   * structures/invoices, exam candidates) must not be "turned into" another
   * year by editing it - e.g. সেশন ২০২৬ renamed/re-dated to 2027 in December.
   * That would relabel the whole 2026 history as 2027, stop the current
   * month's billing (today falls outside the new dates) and orphan invoices
   * whose due dates no longer fall inside the session. A fresh session with
   * no data yet can still be edited freely, and safe edits (spelling fixes,
   * extending the end date, moving the start earlier) stay allowed. */
  private async assertEditKeepsHistory(
    id: number,
    madrasaId: number,
    existing: { name: string; startDate: Date; endDate: Date; isActive: boolean },
    next: { name: string; startDate: Date; endDate: Date },
  ) {
    const oldYears = yearsInName(existing.name);
    const newYears = new Set(yearsInName(next.name));
    const yearChanged = oldYears.some((y) => !newYears.has(y));
    const datesChanged =
      next.startDate.getTime() !== existing.startDate.getTime() || next.endDate.getTime() !== existing.endDate.getTime();
    if (!yearChanged && !datesChanged) return;

    const usage = await this.repository.findUsageForEdit(id, madrasaId, existing);
    if (!usage.hasData) return;

    const newSessionHint = {
      bn: " — নতুন বছরের জন্য নতুন সেশন তৈরি করুন, সেশন পেজ থেকে ভর্তি চালু করুন, আর বছর শুরু হলে প্রমোশন করুন বা নতুন সেশনকে চলতি সেশন করুন।",
      en: " — create a new session for the new year, open admissions for it from the session page, and promote students or make it current when the year begins.",
    };
    const block = (bn: string, en: string): never => {
      throw new BadRequestError(t({ bn: bn + newSessionHint.bn, en: en + newSessionHint.en }));
    };

    if (yearChanged) {
      // Name exactly what is still linked - students deleted from the list
      // sit in the trash and still belong to this session, which is
      // otherwise invisible to the admin ("I deleted everyone, so what's left?").
      const c: Partial<NonNullable<typeof usage.counts>> = usage.counts ?? {};
      const bn: string[] = [];
      const en: string[] = [];
      if (c.activeStudents) { bn.push(`${c.activeStudents} জন শিক্ষার্থী`); en.push(`${c.activeStudents} student(s)`); }
      if (c.trashedStudents) { bn.push(`ট্র্যাশে ${c.trashedStudents} জন শিক্ষার্থী`); en.push(`${c.trashedStudents} student(s) in the trash`); }
      if (c.rejectedStudents) { bn.push(`${c.rejectedStudents}টি বাতিল হওয়া ভর্তির আবেদন`); en.push(`${c.rejectedStudents} rejected admission(s)`); }
      if (c.invoices) { bn.push(`${c.invoices}টি ফি ইনভয়েস`); en.push(`${c.invoices} fee invoice(s)`); }
      if (c.examCandidates) { bn.push(`${c.examCandidates}টি পরীক্ষার্থী রেকর্ড`); en.push(`${c.examCandidates} exam candidate record(s)`); }
      block(
        `"${existing.name}" সেশনে এখনও যুক্ত আছে: ${bn.join(", ")} — তাই এর নামের বছর বদলানো যাবে না। সত্যিই খালি করতে চাইলে ট্র্যাশ ও বাতিল আবেদন থেকে স্থায়ীভাবে মুছে ফেলুন`,
        `Session "${existing.name}" is still linked to: ${en.join(", ")} — so the year in its name can't be changed. To really empty it, permanently delete them from the trash and rejected admissions`,
      );
    }

    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const covers = (range: { startDate: Date; endDate: Date }, time: number) =>
      range.startDate.getTime() <= time && time <= range.endDate.getTime();
    if (existing.isActive && covers(existing, today) && !covers(next, today)) {
      block(
        "এটি চলতি সেশন এবং নতুন তারিখে আজকের দিন বাদ পড়ে যাচ্ছে — এতে শিক্ষার্থীদের এই মাসের ফি তৈরি হওয়া বন্ধ হয়ে যাবে",
        "This is the current session and the new dates leave out today — monthly fees would stop being billed for its students",
      );
    }
    if (
      (usage.firstDue && next.startDate.getTime() > usage.firstDue.getTime()) ||
      (usage.lastDue && next.endDate.getTime() < usage.lastDue.getTime())
    ) {
      block(
        "এই সেশনের কিছু ইনভয়েস নতুন তারিখের বাইরে পড়ে যাচ্ছে — তারিখ এমনভাবে দিন যাতে আগের ইনভয়েসগুলো সেশনের মধ্যেই থাকে",
        "Some of this session's invoices would fall outside the new dates — keep its existing invoices inside the session",
      );
    }
  }

  /** Transactionally makes this the one-and-only current session for its
   * division (see Session.isActive - "active" now means "current"). */
  async setCurrent(id: number, madrasaId: number) {
    const session = await this.repository.findSessionForTenant(id, madrasaId);
    if (!session) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));

    await this.assertCanTakeOver(madrasaId, session, "isActive");

    // Before switching, while the outgoing session is still current: a new
    // session without fees starts with the current session's fees.
    if (!session.isActive) await this.carryFeesInto(madrasaId, id, "set-current");

    try {
      await this.repository.runTransaction(async (tx) => {
        await this.takeOverStateOnTx(tx, madrasaId, session, "isActive");
        await this.repository.setCurrentOnTx(tx, id);
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return friendlyFailure("setCurrentSession error:", err, t({ bn: "চলতি সেশন নির্ধারণ করা যায়নি", en: "Failed to set current session" }));
    }

    // সেশন পরিবর্তন (with or without promotion): students already in the new
    // current session get their open earlier-session dues shown as আগের
    // সেশনের বকেয়া. Idempotent, pointer-only; runs in the background so a
    // large session never slows the switch, and never fails it.
    if (!session.isActive) void this.carryDuesInto(madrasaId, id);
  }

  private async carryDuesInto(madrasaId: number, sessionId: number) {
    try {
      const { carryForwardService } = await import("../fee/carry-forward.service");
      await carryForwardService.carryForSession(madrasaId, sessionId, { source: "SESSION_CHANGE" });
    } catch (err) {
      logger.error("CARRY FORWARD DUES (set-current) ERROR:", err);
    }
  }

  /** Opens (or closes) admissions for an upcoming session while the
   * current session keeps running. Opening is transactional and exclusive
   * per বিভাগ - an admission-open session it fully replaces is closed
   * first (see takeOverStateOnTx) - and is refused for the current session itself, since admissions
   * into the current session never need a switch. */
  async setAdmissionOpen(id: number, madrasaId: number, open: boolean) {
    const session = await this.repository.findSessionForTenant(id, madrasaId);
    if (!session) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));
    if (open && session.isActive) {
      throw new BadRequestError(
        t({
          bn: "চলতি সেশনে ভর্তি সবসময়ই চালু থাকে — আগামী সেশনের জন্য ভর্তি চালু করুন",
          en: "Admissions are always open for the current session — open them for an upcoming session instead",
        }),
      );
    }

    try {
      await this.repository.runTransaction(async (tx) => {
        if (open) await this.takeOverStateOnTx(tx, madrasaId, session, "isAdmissionOpen");
        await this.repository.setAdmissionOpenOnTx(tx, id, open);
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return friendlyFailure(
        "setAdmissionOpen error:",
        err,
        t({ bn: "ভর্তির অবস্থা পরিবর্তন করা যায়নি", en: "Failed to change admission status" }),
      );
    }

    // Opening admission for a session with no fees set up yet: carry the
    // current session's fees over so approved applicants get billed (see
    // FeeService.ensureSessionFeeStructures). Never blocks the toggle.
    if (open) await this.carryFeesInto(madrasaId, id, "admission open");
  }

  async delete(id: number, madrasaId: number) {
    const session = await this.repository.findSessionForTenant(id, madrasaId);
    if (!session) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));

    const { activeStudentCount, rejectedStudentCount, trashedStudentCount, feeStructureCount, invoicedFeeStructureCount } =
      await this.repository.countReferencingRows(id, madrasaId);
    if (activeStudentCount > 0) {
      throw new BadRequestError(
        t({ bn: `এই সেশনে এখনও ${activeStudentCount} জন শিক্ষার্থী যুক্ত আছে — মুছে ফেলার আগে তাদের অন্য সেশনে সরিয়ে নিন`, en: `${activeStudentCount} student(s) are still in this session — move them to another session before deleting it` }),
      );
    }
    // রিজেক্টেড ভর্তির আবেদন কোনো তালিকায়ই দেখা যায় না (ছাত্র তালিকা শুধু
    // APPROVED দেখায়, পেন্ডিং-আবেদন পেজ শুধু PENDING) - তাই "সরিয়ে নিন" বলার
    // বদলে "বাতিল হওয়া আবেদন" পেজে (দেখুন RejectedAdmissionsPage) পাঠানো হয়,
    // যেখান থেকে পুনরায় অনুমোদন বা স্থায়ীভাবে মুছে ফেলা যায়।
    if (rejectedStudentCount > 0) {
      throw new BadRequestError(
        t({ bn: `এই সেশনে ${rejectedStudentCount}টি বাতিল হওয়া ভর্তির আবেদন যুক্ত আছে — এগুলো কোনো তালিকায় দেখা যায় না, সেশন মুছে ফেলার আগে এগুলো মুছে ফেলুন`, en: `${rejectedStudentCount} rejected admission application(s) are linked to this session — they don't appear in any list; delete them before deleting the session` }),
      );
    }
    // ছাত্র তালিকায় দেখা না গেলেও (ট্র্যাশে থাকা অবস্থায়) sessionId এখনও এই
    // সেশনকে পয়েন্ট করে (onDelete: Restrict), তাই স্থায়ীভাবে না মুছলে/
    // পুনরুদ্ধার না করলে সেশন ডিলিট আটকে যায় - অ্যাডমিনকে সেটা স্পষ্ট করে বলা হচ্ছে।
    if (trashedStudentCount > 0) {
      throw new BadRequestError(
        t({ bn: `এই সেশনের ${trashedStudentCount} জন শিক্ষার্থী ট্র্যাশে আছে — সেশন মুছে ফেলার আগে ট্র্যাশ থেকে তাদের স্থায়ীভাবে মুছে ফেলুন অথবা পুনরুদ্ধার করে অন্য সেশনে সরিয়ে নিন`, en: `${trashedStudentCount} student(s) of this session are in the trash — permanently delete them from the trash, or restore and move them to another session, before deleting the session` }),
      );
    }
    if (invoicedFeeStructureCount > 0) {
      // ইনভয়েস/পেমেন্ট রেকর্ড থাকা ফি কাঠামো কখনও bulk-delete করা হয় না -
      // হিসাবের ইতিহাস সুরক্ষিত রাখতে এখানে কোনো "মুছে ফেলুন" অপশন নেই।
      throw new BadRequestError(
        t({ bn: `এই সেশনে ${feeStructureCount}টি ফি কাঠামোর মধ্যে ${invoicedFeeStructureCount}টিতে প্রকৃত ইনভয়েস/পেমেন্ট রেকর্ড আছে — হিসাবের তথ্য সুরক্ষার জন্য এই সেশনটি মুছে ফেলা যাবে না`, en: `${invoicedFeeStructureCount} of the ${feeStructureCount} fee structures in this session have real invoice/payment records — this session cannot be deleted to protect accounting data` }),
      );
    }
    if (feeStructureCount > 0) {
      throw new BadRequestError(
        t({ bn: `এই সেশনে ${feeStructureCount}টি ফি কাঠামো যুক্ত আছে (কোনো ইনভয়েস তৈরি হয়নি) — সেশন মুছে ফেলার আগে এগুলো মুছে ফেলুন`, en: `${feeStructureCount} fee structure(s) are linked to this session (no invoices created) — delete them before deleting the session` }),
      );
    }

    try {
      const result = await this.repository.deleteSession(id, madrasaId);
      if (!result.count) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      return friendlyFailure("deleteSession error:", err, t({ bn: "সেশন মুছতে সমস্যা হয়েছে", en: "Failed to delete the session" }));
    }
  }

  /** One-click cleanup for the "fee structures block this session's delete"
   * case surfaced by `delete()` above - only ever offered to the client
   * when invoicedFeeStructureCount is 0, and the repository query itself
   * re-checks that (see SessionRepository.deleteUnusedFeeStructuresForSession). */
  async deleteUnusedFeeStructures(id: number, madrasaId: number) {
    const session = await this.repository.findSessionForTenant(id, madrasaId);
    if (!session) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));

    const result = await this.repository.deleteUnusedFeeStructuresForSession(id, madrasaId);
    return result.count;
  }
}

export const sessionService = new SessionService();
