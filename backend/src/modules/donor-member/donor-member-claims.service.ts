import { reportSms } from "../../shared/notifications/sms-report";
import { firstOneSmsText } from "../../shared/utils/sms-segment.util";
import { env } from "../../shared/config/env";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { t, tFor } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { resolveDefaultLanguage } from "../../shared/utils/institution.util";
import { notificationService } from "../notifications/notification.service";
import { DONOR_PORTAL_ACTIVITY, DONOR_PORTAL_CODES } from "../donor-portal/donor-portal.constants";
import { ClaimRow } from "../donor-portal/donor-portal.repository";
import { portalClaimDTO } from "../donor-portal/donor-portal.service";
import { donorMemberClaimsRepository, DonorMemberClaimsRepository } from "./donor-member-claims.repository";
import type { ApproveClaimBody, ClaimListQuery, RejectClaimBody } from "./donor-member-claims.dto";
import { FULL_SCOPE } from "./donor-member-ops.rules";
import { dateToDay } from "./donor-member.rules";
import { donorMemberService, DonorMemberService } from "./donor-member.service";

const METHOD_LABEL_BN: Record<string, string> = { bkash: "বিকাশ", nagad: "নগদ (Nagad)", rocket: "রকেট", bank: "ব্যাংক", other: "অন্যান্য" };
const methodLabel = (m: string) => METHOD_LABEL_BN[m] ?? m;
const taka = (n: number) => `${n} টাকা`;

const claimNotFound = () => new NotFoundError(t({ bn: "অনলাইন আবেদনটি পাওয়া যায়নি", en: "Claim not found" }));
const notPending = () =>
  new ConflictError(t({ bn: "আবেদনটি আগেই যাচাই করা হয়েছে", en: "This claim was already reviewed" }), { code: DONOR_PORTAL_CODES.CLAIM_NOT_PENDING });

/** "অনলাইন আবেদন — বিকাশ, TrxID ABC123, প্রেরক 017…" (payment + Account note). */
export const claimNote = (claim: Pick<ClaimRow, "method" | "trxId" | "senderNumber" | "note">) =>
  [
    `অনলাইন আবেদন — ${methodLabel(claim.method)}`,
    claim.trxId ? `TrxID ${claim.trxId}` : null,
    claim.senderNumber ? `প্রেরক ${claim.senderNumber}` : null,
    claim.note ? `সদস্যের নোট: ${claim.note}` : null,
  ]
    .filter(Boolean)
    .join(", ")
    .slice(0, 500);

export class DonorMemberClaimsService {
  constructor(
    private readonly repository: DonorMemberClaimsRepository = donorMemberClaimsRepository,
    private readonly members: Pick<DonorMemberService, "collect"> = donorMemberService,
    private readonly sendSms: (madrasaId: number, userId: number | null, phone: string, message: string) => Promise<void> = async (
      madrasaId,
      userId,
      phone,
      message,
    ) => {
      await notificationService.send(madrasaId, userId ?? undefined, { channel: "SMS", recipients: [phone], message });
    },
    private readonly isProduction: () => boolean = () => env.nodeEnv === "production",
  ) {}

  private adminDTO(c: ClaimRow, names: Map<number, string>) {
    const base = portalClaimDTO(c);
    return {
      id: base.id,
      member: { memberNo: c.member.memberNo, name: c.member.name, phone: c.member.phone },
      amount: base.amount,
      method: base.method,
      senderNumber: base.senderNumber,
      trxId: base.trxId,
      paidOn: base.paidOn,
      note: base.note,
      status: base.status,
      createdAt: base.createdAt,
      reviewedByName: c.reviewedById ? names.get(c.reviewedById) ?? null : null,
      reviewedAt: c.reviewedAt?.toISOString() ?? null,
      rejectReason: base.rejectReason,
      paymentId: base.paymentId,
      receiptNo: base.receiptNo,
      submittedPhone: c.submittedPhone,
    };
  }

  async list(madrasaId: number, query: ClaimListQuery) {
    const [{ rows, total }, counts] = await Promise.all([
      this.repository.list(madrasaId, query.status, (query.page - 1) * query.pageSize, query.pageSize),
      this.repository.counts(madrasaId),
    ]);
    const names = await this.repository.userNames(rows.map((r) => r.reviewedById ?? 0));
    return {
      items: rows.map((r) => this.adminDTO(r, names)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      pendingCount: counts.PENDING,
      counts,
    };
  }

  async pendingCount(madrasaId: number) {
    return { count: await this.repository.pendingCount(madrasaId) };
  }

  private async requirePending(madrasaId: number, id: number) {
    const claim = await this.repository.find(madrasaId, id);
    if (!claim || claim.member.deletedAt) throw claimNotFound();
    if (claim.status !== "PENDING") throw notPending();
    return claim;
  }

  /**
   * Creates the payment through the normal collect logic (source PORTAL,
   * method = claim method, never cash, no আদায়কারী/receipt-book leaf) and
   * flips the claim to APPROVED inside the same transaction - a second
   * approver loses the race and the whole payment rolls back.
   */
  async approve(madrasaId: number, userId: number | null, id: number, body: ApproveClaimBody) {
    const claim = await this.requirePending(madrasaId, id);
    const amount = body.amount ?? Number(claim.amount);
    const paidOn = body.paidOn ?? (dateToDay(claim.paidOn) as string);
    const result = await this.members.collect(
      madrasaId,
      userId,
      claim.member.memberNo,
      {
        amount,
        paidOn,
        method: claim.method,
        note: claimNote(claim),
        fundName: body.fundName ?? null,
        categoryName: body.categoryName ?? null,
        sendSms: body.sendSms,
        collectorId: null,
        bookId: null,
        bookReceiptNo: null,
        force: false,
      },
      { scope: FULL_SCOPE, canManage: false },
      {
        source: "PORTAL",
        onCreated: async (tx, payment) => {
          if (!(await this.repository.markApproved(tx, madrasaId, claim.id, payment.id, userId))) throw notPending();
        },
      },
    );

    const changed = amount !== Number(claim.amount) || paidOn !== dateToDay(claim.paidOn);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_PORTAL_ACTIVITY.CLAIM_APPROVE,
      entity_id: claim.id,
      details: [
        `দাতা সদস্যের অনলাইন চাঁদা আবেদন অনুমোদন করা হয়েছে — সদস্য নং ${claim.member.memberNo}, নাম: ${claim.member.name}`,
        `মাধ্যম: ${methodLabel(claim.method)}${claim.trxId ? `, TrxID: ${claim.trxId}` : ""}${claim.senderNumber ? `, প্রেরক: ${claim.senderNumber}` : ""}`,
        changed
          ? `আবেদনে: ${taka(Number(claim.amount))} (${dateToDay(claim.paidOn)}) → গ্রহণ: ${taka(amount)} (${paidOn})`
          : `পরিমাণ: ${taka(amount)}, তারিখ: ${paidOn}`,
        `রসিদ নং: ${result.payment.receiptNo}`,
      ].join("\n"),
    });

    const updated = await this.repository.find(madrasaId, claim.id);
    const names = await this.repository.userNames(userId ? [userId] : []);
    return {
      claim: updated ? this.adminDTO(updated, names) : null,
      payment: result.payment,
      receipt: result.receipt,
      smsQueued: result.smsQueued,
    };
  }

  async reject(madrasaId: number, userId: number | null, id: number, body: RejectClaimBody) {
    const claim = await this.requirePending(madrasaId, id);
    if (!(await this.repository.markRejected(madrasaId, claim.id, body.reason, userId))) throw notPending();

    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_PORTAL_ACTIVITY.CLAIM_REJECT,
      entity_id: claim.id,
      details: [
        `দাতা সদস্যের অনলাইন চাঁদা আবেদন বাতিল করা হয়েছে — সদস্য নং ${claim.member.memberNo}, নাম: ${claim.member.name}`,
        `পরিমাণ: ${taka(Number(claim.amount))}, মাধ্যম: ${methodLabel(claim.method)}${claim.trxId ? `, TrxID: ${claim.trxId}` : ""}`,
        `কারণ: ${body.reason}`,
      ].join("\n"),
    });

    const phone = claim.submittedPhone || claim.member.phone;
    const smsQueued = Boolean(body.sendSms && claim.member.smsOptIn && phone);
    if (smsQueued && this.isProduction()) reportSms("queued");
    if (smsQueued) void this.sendRejectSms(madrasaId, userId, claim, body.reason, phone as string);

    const updated = await this.repository.find(madrasaId, claim.id);
    const names = await this.repository.userNames(userId ? [userId] : []);
    return { claim: updated ? this.adminDTO(updated, names) : null, smsQueued };
  }

  /** Fire-and-forget; real sends only in production, always via NotificationService (billing gate + log). */
  private async sendRejectSms(madrasaId: number, userId: number | null, claim: ClaimRow, reason: string, phone: string) {
    try {
      const madrasa = await this.repository.findMadrasaForSms(madrasaId);
      const smsLang = resolveDefaultLanguage(madrasa?.institutionType ?? "MADRASA", madrasa?.defaultLanguage);
      const prefix = madrasa?.name ? `${madrasa.name}: ` : "";
      const amount = Number(claim.amount);
      const text = tFor(smsLang, {
          bn: `${claim.member.name}, ৳${amount} চাঁদার আবেদন বাতিল। কারণ: ${reason}`,
          en: `Dear ${claim.member.name}, your online payment claim of Tk ${amount}${claim.trxId ? ` (TrxID ${claim.trxId})` : ""} could not be accepted. Reason: ${reason}. Please contact the office if needed.`,
        });
      const message = firstOneSmsText(prefix + text, text);
      if (!this.isProduction()) {
        logger.info("[donor-member claim SMS skipped outside production]", { madrasaId, to: phone, message });
        return;
      }
      await this.sendSms(madrasaId, userId, phone, message);
    } catch (err) {
      logger.error("Donor claim reject SMS failed", { madrasaId, reason: (err as Error)?.message });
    }
  }
}

export const donorMemberClaimsService = new DonorMemberClaimsService();
