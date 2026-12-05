import { Prisma } from "@prisma/client";
import { ApiError, BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { logger } from "../../shared/logger/logger";
import { sessionRepository, SessionRepository } from "./session.repository";
import { CreateSessionRequestDto, UpdateSessionRequestDto } from "./session.dto";
import { t } from "../../shared/i18n";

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

  async create(madrasaId: number, dto: CreateSessionRequestDto) {
    if (isEmpty(dto.name) || isEmpty(dto.start_date) || isEmpty(dto.end_date)) {
      throw new BadRequestError(t({ bn: "নাম, start_date ও end_date আবশ্যক", en: "name, start_date and end_date are required" }));
    }
    const startDate = parseDate(dto.start_date, "start_date");
    const endDate = parseDate(dto.end_date, "end_date");
    if (startDate >= endDate) throw new BadRequestError(t({ bn: "শুরুর তারিখ অবশ্যই শেষের তারিখের আগে হতে হবে", en: "start_date must be before end_date" }));

    const divisionId =
      dto.division_id === undefined || dto.division_id === null || dto.division_id === ""
        ? null
        : Number(dto.division_id);

    try {
      const created = await this.repository.runTransaction(async (tx) => {
        const session = await tx.session.create({
          data: {
            madrasaId,
            divisionId,
            name: String(dto.name).trim(),
            startDate,
            endDate,
          },
        });
        if (dto.is_active) {
          await this.repository.unsetCurrentOnTx(tx, madrasaId, divisionId);
          return this.repository.setCurrentOnTx(tx, session.id);
        }
        return session;
      });
      // Created straight as the current session: start it with the previous
      // session's fees (an upcoming one gets them when admission opens / it
      // is made current instead).
      if (dto.is_active) await this.carryFeesInto(madrasaId, created.id, "create");
      return created;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError(t({ bn: "এই নামে একটি সেশন ইতিমধ্যে আছে", en: "A session with this name already exists" }));
      }
      return friendlyFailure("createSession error:", err, t({ bn: "সেশন তৈরি করা যায়নি", en: "Failed to create session" }));
    }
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
    if (dto.division_id !== undefined) {
      data.divisionId = dto.division_id === null || dto.division_id === "" ? null : Number(dto.division_id);
    }

    if (!Object.keys(data).length) throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));

    // Only one date sent: check it against the stored other date, so an edit
    // can never leave end before start (which would silently stop billing).
    if (data.startDate || data.endDate || data.name !== undefined) {
      const existing = await this.repository.findSessionForTenant(id, madrasaId);
      if (!existing) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));
      const startDate = (data.startDate as Date | undefined) ?? existing.startDate;
      const endDate = (data.endDate as Date | undefined) ?? existing.endDate;
      if (startDate >= endDate) {
        throw new BadRequestError(t({ bn: "শুরুর তারিখ অবশ্যই শেষের তারিখের আগে হতে হবে", en: "start_date must be before end_date" }));
      }
      await this.assertEditKeepsHistory(id, madrasaId, existing, {
        name: (data.name as string | undefined) ?? existing.name,
        startDate,
        endDate,
      });
    }

    try {
      const result = await this.repository.updateSession(id, madrasaId, data);
      if (!result.count) throw new NotFoundError(t({ bn: "সেশন পাওয়া যায়নি", en: "Session not found" }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError(t({ bn: "এই নামে একটি সেশন ইতিমধ্যে আছে", en: "A session with this name already exists" }));
      }
      return friendlyFailure("updateSession error:", err, t({ bn: "সেশন আপডেট করা যায়নি", en: "Failed to update session" }));
    }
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

    // Before switching, while the outgoing session is still current: a new
    // session without fees starts with the current session's fees.
    if (!session.isActive) await this.carryFeesInto(madrasaId, id, "set-current");

    try {
      await this.repository.runTransaction(async (tx) => {
        await this.repository.unsetCurrentOnTx(tx, madrasaId, session.divisionId);
        await this.repository.setCurrentOnTx(tx, id);
      });
    } catch (err) {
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
   * per division bucket - any other admission-open session there is closed
   * first - and is refused for the current session itself, since admissions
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
        if (open) await this.repository.closeAdmissionOnTx(tx, madrasaId, session.divisionId);
        await this.repository.setAdmissionOpenOnTx(tx, id, open);
      });
    } catch (err) {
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
