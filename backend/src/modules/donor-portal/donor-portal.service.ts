import { Prisma } from "@prisma/client";
import { ApiError, BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { comparePassword, hashPassword } from "../../shared/utils/hash.util";
import { generateToken } from "../../shared/utils/jwt.util";
import { logActivity } from "../../shared/utils/activity.util";
import { publicDonationConfig } from "../public-website/website-donation.service";
import { donorMemberService, DonorMemberService, toPledgeLike } from "../donor-member/donor-member.service";
import { FULL_SCOPE } from "../donor-member/donor-member-ops.rules";
import { dateToDay, dayToDate, dhakaToday, openPledgeOf } from "../donor-member/donor-member.rules";
import {
  ACCOUNT_LOCKOUT_DURATION_MS,
  CLAIM_MAX_AGE_DAYS,
  CLAIM_MAX_PENDING_PER_MEMBER,
  DONOR_PORTAL_ACTIVITY,
  DONOR_PORTAL_CODES,
  DONOR_PORTAL_TOKEN_EXPIRY,
  DONOR_TOKEN_TYPE,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from "./donor-portal.constants";
import type { ClaimBody, PortalSettingsBody } from "./donor-portal.dto";
import { ClaimRow, donorPortalRepository, DonorPortalRepository, PhoneMemberRow } from "./donor-portal.repository";
import { defaultDonorPassword, donorCredentialVersion, DonorPortalSession, DonorPortalToken, normalizeBdMobile } from "./donor-portal.session";

/* ================= errors ================= */

export const portalDisabledError = () =>
  new ApiError(
    t({ bn: "এই প্রতিষ্ঠানের দাতা সদস্য পোর্টাল এখন চালু নেই", en: "The donor member portal is not available for this institution" }),
    HttpStatus.FORBIDDEN,
    { code: DONOR_PORTAL_CODES.PORTAL_DISABLED },
  );

const invalidLogin = () =>
  new BadRequestError(t({ bn: "মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়", en: "Mobile number or password is incorrect" }), {
    code: DONOR_PORTAL_CODES.LOGIN_INVALID,
  });

const lockedError = (lockedUntil: Date, fresh: boolean) => {
  const minutes = fresh ? ACCOUNT_LOCKOUT_DURATION_MS / 60000 : Math.ceil((lockedUntil.getTime() - Date.now()) / 60000);
  return new BadRequestError(
    fresh
      ? t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। অ্যাকাউন্টটি ${minutes} মিনিটের জন্য লক করা হয়েছে।`, en: `Too many failed attempts. Account locked for ${minutes} minutes.` })
      : t({ bn: `অনেকবার ভুল চেষ্টা হয়েছে। ${minutes} মিনিট পর আবার চেষ্টা করুন।`, en: `Too many failed attempts. Try again in ${minutes} minute(s).` }),
    { code: DONOR_PORTAL_CODES.LOGIN_LOCKED, lockedUntil: lockedUntil.toISOString() },
  );
};

const memberNotFound = () => new NotFoundError(t({ bn: "দাতা সদস্য পাওয়া যায়নি", en: "Donor member not found" }));

const isUniqueViolation = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const duplicateTrx = () =>
  new ConflictError(
    t({ bn: "এই ট্রানজেকশন আইডি (TrxID) দিয়ে আগেই একটি আবেদন জমা হয়েছে", en: "A claim with this transaction ID was already submitted" }),
    { code: DONOR_PORTAL_CODES.DUPLICATE_TRX },
  );

/* ================= DTOs ================= */

/** Portal-side claim shape (also reused by the admin list for the common fields). */
export const portalClaimDTO = (c: ClaimRow) => ({
  id: c.id,
  memberNo: c.member.memberNo,
  memberName: c.member.name,
  amount: Number(c.amount),
  method: c.method,
  senderNumber: c.senderNumber,
  trxId: c.trxId,
  paidOn: dateToDay(c.paidOn) as string,
  note: c.note,
  status: c.status,
  rejectReason: c.rejectReason,
  createdAt: c.createdAt.toISOString(),
  receiptNo: c.payment && !c.payment.deletedAt ? c.payment.receiptNo : null,
  paymentId: c.payment && !c.payment.deletedAt ? c.payment.id : null,
});

type StatementPayment = Record<string, unknown> & { id: number; receiptNo: string; amount: number; paidOn: string; method: string | null };

/** Admin statement payment → portal payment (no collector / account / note / handover internals). */
export const portalPaymentDTO = (p: StatementPayment) => ({
  id: p.id,
  receiptNo: p.receiptNo,
  amount: p.amount,
  paidOn: p.paidOn,
  method: p.method,
  fundName: (p.fundName as string | null | undefined) ?? null,
  categoryName: (p.categoryName as string | null | undefined) ?? null,
  source: ((p.source as string | undefined) ?? ((p.legacy ?? p.isLegacy) ? "IMPORT" : "OFFICE")) as "OFFICE" | "PORTAL" | "IMPORT",
  legacy: Boolean(p.legacy ?? p.isLegacy ?? false),
});

export class DonorPortalService {
  constructor(
    private readonly repository: DonorPortalRepository = donorPortalRepository,
    private readonly members: Pick<DonorMemberService, "computeAll" | "statement" | "receipt"> = donorMemberService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /* ================= availability ================= */

  async portalState(madrasaId: number) {
    const [available, setting] = await Promise.all([this.repository.isModuleAvailable(madrasaId), this.repository.findSetting(madrasaId)]);
    return {
      available,
      enabled: available && Boolean(setting?.enabled),
      allowOnlineClaim: setting ? setting.allowOnlineClaim : true,
      payInstructions: setting?.payInstructions ?? null,
    };
  }

  /** 403 PORTAL_DISABLED unless FULL + donor_member module active + portal switched on. */
  async assertEnabled(madrasaId: number) {
    const state = await this.portalState(madrasaId);
    if (!state.enabled) throw portalDisabledError();
    return state;
  }

  /** Public: always 200 so the portal can show its friendly notice. */
  async config(madrasaId: number) {
    const [state, madrasa] = await Promise.all([this.portalState(madrasaId), this.repository.findMadrasaPublic(madrasaId)]);
    const donation = state.enabled ? publicDonationConfig(madrasa?.websiteDonations ?? null) : null;
    return {
      enabled: state.enabled,
      allowOnlineClaim: state.enabled && state.allowOnlineClaim,
      payInstructions: state.enabled ? state.payInstructions : null,
      madrasa: madrasa ? { name: madrasa.name, logoUrl: madrasa.websiteSettings?.logoUrl || madrasa.reportLogo || null } : null,
      methods: (donation?.methods ?? []).map((m) => ({
        type: m.type,
        accountName: m.accountName,
        accountNumber: m.accountNumber,
        details: m.details,
        ...(m.accountType ? { accountType: m.accountType } : {}),
        ...(m.bankName ? { bankName: m.bankName } : {}),
        ...(m.branchName ? { branchName: m.branchName } : {}),
        ...(m.routingNumber ? { routingNumber: m.routingNumber } : {}),
      })),
    };
  }

  /* ================= phone → members ================= */

  /** Every live member (any status) of this phone (phone OR altPhone). */
  async membersOfPhone(madrasaId: number, phone: string): Promise<PhoneMemberRow[]> {
    const rows = await this.repository.membersByPhone(madrasaId, phone);
    return rows.filter((m) => normalizeBdMobile(m.phone) === phone || normalizeBdMobile(m.altPhone) === phone);
  }

  /** A phone may log in while at least one of its members is not CANCELLED. */
  private static canLogin(members: PhoneMemberRow[]) {
    return members.some((m) => m.status !== "CANCELLED");
  }

  async memberCards(madrasaId: number, memberIds: number[]) {
    if (!memberIds.length) return [];
    const rows = await this.members.computeAll(madrasaId, FULL_SCOPE, { id: { in: memberIds } });
    return rows.map(({ member, agg, statement }) => {
      const open = openPledgeOf(member.pledges.map(toPledgeLike));
      return {
        memberNo: member.memberNo,
        name: member.name,
        photoUrl: member.photoUrl,
        status: member.status,
        type: member.type ? { id: member.type.id, name: member.type.name } : null,
        pledge: open ? { amount: open.amount, frequency: open.frequency } : null,
        totalDue: statement.totals.totalDue,
        advanceBalance: statement.totals.advanceBalance,
        lastPaidOn: dateToDay(agg?.lastPaidOn ?? null),
        area: member.areaRef ? { id: member.areaRef.id, name: member.areaRef.name } : null,
      };
    });
  }

  private token(accountId: number, madrasaId: number, passwordHash: string) {
    const payload: DonorPortalToken = { type: DONOR_TOKEN_TYPE, accountId, madrasaId, credentialVersion: donorCredentialVersion(passwordHash) };
    return generateToken({ ...payload }, DONOR_PORTAL_TOKEN_EXPIRY);
  }

  /* ================= auth ================= */

  /**
   * Mirrors GuardianService.login (same lockout), plus lazy account creation:
   * the first attempt for a phone that belongs to a member creates the
   * account with the default password (last 4 digits) so failed attempts are
   * counted from the very first try. Every "no" is the same generic message
   * (no phone enumeration; no remaining-attempts count either).
   */
  async login(madrasaId: number, rawPhone: string, password: string) {
    const phone = normalizeBdMobile(rawPhone);
    if (!phone) throw invalidLogin();
    const members = await this.membersOfPhone(madrasaId, phone);
    let account = await this.repository.findAccountByPhone(madrasaId, phone);
    if (!DonorPortalService.canLogin(members) || (account && !account.isActive)) throw invalidLogin();
    if (!account) account = await this.repository.createAccount(madrasaId, phone, await hashPassword(defaultDonorPassword(phone)));

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) throw lockedError(account.lockedUntil, false);

    if (!(await comparePassword(password, account.passwordHash))) {
      // Once the lock expires, start a fresh allowance of failed attempts.
      const attempts = (account.lockedUntil ? 0 : account.failedLoginAttempts) + 1;
      const lockedUntil = attempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + ACCOUNT_LOCKOUT_DURATION_MS) : null;
      await this.repository.recordFailedLogin(account.id, attempts, lockedUntil);
      if (lockedUntil) throw lockedError(lockedUntil, true);
      throw invalidLogin();
    }

    await this.repository.recordSuccessfulLogin(account.id);
    return {
      token: this.token(account.id, madrasaId, account.passwordHash),
      mustChangePassword: account.mustChangePassword,
      phone,
      members: await this.memberCards(madrasaId, members.map((m) => m.id)),
    };
  }

  /** Token check for donorPortalAuth: live account, current credential, phone still owns a member. */
  async authenticate(decoded: unknown, madrasaId: number) {
    const payload = decoded as Partial<DonorPortalToken> | null;
    if (!payload || payload.type !== DONOR_TOKEN_TYPE || payload.madrasaId !== madrasaId || !payload.accountId) return null;
    const account = await this.repository.findAccountById(Number(payload.accountId), madrasaId);
    if (!account || !account.isActive || payload.credentialVersion !== donorCredentialVersion(account.passwordHash)) return null;
    if (!DonorPortalService.canLogin(await this.membersOfPhone(madrasaId, account.phone))) return null;
    return account;
  }

  async changePassword(session: DonorPortalSession, currentPassword: string, newPassword: string) {
    const account = await this.repository.findAccountById(session.accountId, session.madrasaId);
    if (!account || !account.isActive) throw new NotFoundError(t({ bn: "পোর্টাল অ্যাকাউন্ট পাওয়া যায়নি", en: "Portal account not found" }));
    if (!(await comparePassword(currentPassword, account.passwordHash))) {
      throw new BadRequestError(t({ bn: "বর্তমান পাসওয়ার্ড সঠিক নয়", en: "Current password is incorrect" }));
    }
    if (newPassword === defaultDonorPassword(account.phone)) {
      throw new BadRequestError(t({ bn: "মোবাইল নম্বরের শেষ ৪ সংখ্যা নতুন পাসওয়ার্ড হিসেবে দেওয়া যাবে না", en: "The last 4 digits of the phone cannot be the new password" }));
    }
    if (newPassword === currentPassword) {
      throw new BadRequestError(t({ bn: "নতুন পাসওয়ার্ড বর্তমান পাসওয়ার্ড থেকে ভিন্ন হতে হবে", en: "The new password must differ from the current one" }));
    }
    const passwordHash = await hashPassword(newPassword);
    await this.repository.updatePassword(account.id, passwordHash);
    return { token: this.token(account.id, session.madrasaId, passwordHash) };
  }

  /* ================= data ================= */

  async me(session: DonorPortalSession) {
    const members = await this.membersOfPhone(session.madrasaId, session.phone);
    return { phone: session.phone, members: await this.memberCards(session.madrasaId, members.map((m) => m.id)) };
  }

  /** 404 for a member of another phone (never reveal it exists). */
  private async requireOwnMember(session: DonorPortalSession, memberNo: number) {
    const members = await this.membersOfPhone(session.madrasaId, session.phone);
    const member = members.find((m) => m.memberNo === memberNo);
    if (!member) throw memberNotFound();
    return { member, members };
  }

  async statement(session: DonorPortalSession, memberNo: number) {
    await this.requireOwnMember(session, memberNo);
    const s = await this.members.statement(session.madrasaId, memberNo);
    const m = s.member;
    return {
      member: {
        memberNo: m.memberNo,
        name: m.name,
        phone: m.phone,
        address: m.address,
        photoUrl: m.photoUrl,
        status: m.status,
        type: m.type ? { id: m.type.id, name: m.type.name } : null,
        area: m.area,
        joinDate: m.joinDate,
        currentPledge: m.currentPledge,
        totals: m.totals,
        dueCount: m.dueCount,
        lastPaidOn: m.lastPaidOn,
      },
      pledges: s.pledges,
      periods: s.periods,
      payments: (s.payments as unknown as StatementPayment[]).map(portalPaymentDTO),
      waivers: s.waivers,
      totals: s.totals,
    };
  }

  async receipt(session: DonorPortalSession, paymentId: number) {
    const members = await this.membersOfPhone(session.madrasaId, session.phone);
    const payment = await this.repository.findPaymentMemberId(session.madrasaId, paymentId);
    if (!payment || !members.some((m) => m.id === payment.memberId)) {
      throw new NotFoundError(t({ bn: "চাঁদার রসিদ পাওয়া যায়নি", en: "Payment not found" }));
    }
    const receipt = await this.members.receipt(session.madrasaId, paymentId);
    const { collectedByName: _collectedBy, note: _note, ...rest } = receipt as typeof receipt & { note?: unknown; collectedByName?: unknown };
    return rest;
  }

  async listClaims(session: DonorPortalSession) {
    const members = await this.membersOfPhone(session.madrasaId, session.phone);
    const rows = await this.repository.listClaimsForMembers(session.madrasaId, members.map((m) => m.id));
    return rows.map(portalClaimDTO);
  }

  async submitClaim(session: DonorPortalSession, memberNo: number, body: ClaimBody) {
    const state = await this.assertEnabled(session.madrasaId);
    if (!state.allowOnlineClaim) {
      throw new ApiError(t({ bn: "অনলাইনে চাঁদা জমার আবেদন এখন বন্ধ আছে", en: "Online payment claims are switched off" }), HttpStatus.FORBIDDEN, {
        code: DONOR_PORTAL_CODES.CLAIM_DISABLED,
      });
    }
    const { member } = await this.requireOwnMember(session, memberNo);
    if (member.status === "CANCELLED") {
      throw new BadRequestError(t({ bn: "এই সদস্যপদ বাতিল — আবেদন করা যাবে না", en: "This membership is cancelled" }));
    }

    const today = dhakaToday(this.now());
    const earliest = dateToDay(new Date(dayToDate(today).getTime() - CLAIM_MAX_AGE_DAYS * 86_400_000)) as string;
    if (body.paidOn > today) throw new BadRequestError(t({ bn: "ভবিষ্যতের তারিখ দেওয়া যাবে না", en: "The date cannot be in the future" }));
    if (body.paidOn < earliest) {
      throw new BadRequestError(t({ bn: `${CLAIM_MAX_AGE_DAYS} দিনের বেশি পুরনো লেনদেনের আবেদন করা যাবে না — অফিসে যোগাযোগ করুন`, en: `Payments older than ${CLAIM_MAX_AGE_DAYS} days cannot be claimed — contact the office` }));
    }

    const pending = await this.repository.countPendingClaims(session.madrasaId, member.id);
    if (pending >= CLAIM_MAX_PENDING_PER_MEMBER) {
      throw new ConflictError(
        t({ bn: `যাচাইয়ের অপেক্ষায় ইতিমধ্যে ${CLAIM_MAX_PENDING_PER_MEMBER}টি আবেদন আছে — সেগুলো যাচাই হওয়া পর্যন্ত অপেক্ষা করুন`, en: `${CLAIM_MAX_PENDING_PER_MEMBER} claims are already waiting for verification` }),
        { code: DONOR_PORTAL_CODES.TOO_MANY_PENDING },
      );
    }
    if (body.trxId && (await this.repository.findClaimByTrx(session.madrasaId, body.method, body.trxId))) throw duplicateTrx();

    try {
      const row = await this.repository.createClaim({
        madrasaId: session.madrasaId,
        memberId: member.id,
        amount: body.amount,
        method: body.method,
        senderNumber: body.senderNumber,
        trxId: body.trxId,
        paidOn: dayToDate(body.paidOn),
        note: body.note,
        submittedPhone: session.phone,
      });
      return portalClaimDTO(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateTrx();
      throw err;
    }
  }

  /* ================= admin (perm donor_member.manage) ================= */

  private portalUrl(madrasa: { slug: string; customDomain: string | null } | null) {
    if (!madrasa) return { portalUrl: null, portalPath: null };
    const domain = madrasa.customDomain?.trim();
    const portalPath = domain ? "/donor" : `/${madrasa.slug}/donor`;
    const base = domain ? `https://${domain}` : (process.env.PUBLIC_SITE_URL || "").replace(/\/+$/, "");
    return { portalUrl: base ? `${base}${portalPath}` : null, portalPath };
  }

  async getSettings(madrasaId: number) {
    const [setting, madrasa, available] = await Promise.all([
      this.repository.findSetting(madrasaId),
      this.repository.findMadrasaPublic(madrasaId),
      this.repository.isModuleAvailable(madrasaId),
    ]);
    return {
      enabled: Boolean(setting?.enabled),
      allowOnlineClaim: setting ? setting.allowOnlineClaim : true,
      payInstructions: setting?.payInstructions ?? null,
      available,
      hasPaymentMethods: Boolean(publicDonationConfig(madrasa?.websiteDonations ?? null)?.methods.length),
      ...this.portalUrl(madrasa ? { slug: madrasa.slug, customDomain: madrasa.customDomain } : null),
    };
  }

  async updateSettings(madrasaId: number, userId: number | null, body: PortalSettingsBody) {
    const before = await this.repository.findSetting(madrasaId);
    await this.repository.upsertSetting(madrasaId, {
      enabled: body.enabled,
      allowOnlineClaim: body.allowOnlineClaim,
      payInstructions: body.payInstructions,
    });
    const onOff = (v: boolean) => (v ? "চালু" : "বন্ধ");
    const lines = ["দাতা সদস্য পোর্টালের সেটিংস আপডেট করা হয়েছে"];
    const wasEnabled = Boolean(before?.enabled);
    const wasClaim = before ? before.allowOnlineClaim : true;
    lines.push(wasEnabled !== body.enabled ? `পোর্টাল: ${onOff(wasEnabled)} → ${onOff(body.enabled)}` : `পোর্টাল: ${onOff(body.enabled)}`);
    lines.push(
      wasClaim !== body.allowOnlineClaim
        ? `অনলাইন চাঁদা জমার আবেদন: ${onOff(wasClaim)} → ${onOff(body.allowOnlineClaim)}`
        : `অনলাইন চাঁদা জমার আবেদন: ${onOff(body.allowOnlineClaim)}`,
    );
    if ((before?.payInstructions ?? null) !== body.payInstructions) lines.push("পেমেন্ট নির্দেশনা পরিবর্তন করা হয়েছে");
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: DONOR_PORTAL_ACTIVITY.PORTAL_SETTINGS,
      details: lines.join("\n"),
    });
    return this.getSettings(madrasaId);
  }

  private async memberPhone(madrasaId: number, memberNo: number) {
    const member = await this.repository.findMemberContactByNo(madrasaId, memberNo);
    if (!member) throw memberNotFound();
    const phone = normalizeBdMobile(member.phone) ?? normalizeBdMobile(member.altPhone);
    return { member, phone };
  }

  async accountStatus(madrasaId: number, memberNo: number) {
    const { phone } = await this.memberPhone(madrasaId, memberNo);
    const account = phone ? await this.repository.findAccountByPhone(madrasaId, phone) : null;
    return {
      phone,
      hasAccount: Boolean(account),
      mustChangePassword: account ? account.mustChangePassword : true,
      lastLoginAt: account?.lastLoginAt?.toISOString() ?? null,
      isActive: account ? account.isActive : true,
      lockedUntil: account?.lockedUntil && account.lockedUntil.getTime() > Date.now() ? account.lockedUntil.toISOString() : null,
      passwordResetAt: account?.passwordResetAt?.toISOString() ?? null,
    };
  }

  /** Back to the default password (last 4 digits), must change again, lockout cleared. */
  async resetPassword(madrasaId: number, actorId: number | null, memberNo: number) {
    const { member, phone } = await this.memberPhone(madrasaId, memberNo);
    if (!phone) {
      throw new BadRequestError(t({ bn: "এই সদস্যের সঠিক মোবাইল নম্বর নেই — আগে মোবাইল নম্বর যোগ করুন", en: "This member has no valid mobile number — add one first" }));
    }
    const temporaryPassword = defaultDonorPassword(phone);
    await this.repository.resetPassword(madrasaId, phone, await hashPassword(temporaryPassword), actorId, {
      memberId: member.id,
      text: [
        `দাতা সদস্য পোর্টালের পাসওয়ার্ড রিসেট করা হয়েছে — সদস্য নং ${member.memberNo}, নাম: ${member.name}`,
        `মোবাইল: ${phone} (প্রথম পাসওয়ার্ড: মোবাইল নম্বরের শেষ ৪ সংখ্যা, লগইনের পর বদলাতে হবে)`,
      ].join("\n"),
    });
    return { phone, temporaryPassword };
  }
}

export const donorPortalService = new DonorPortalService();
