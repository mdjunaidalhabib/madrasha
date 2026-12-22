import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../../../shared/utils/hash.util", () => ({
  hashPassword: vi.fn(async (p: string) => `h:${p}`),
  comparePassword: vi.fn(async (p: string, h: string) => h === `h:${p}`),
}));
vi.mock("../../../shared/utils/jwt.util", () => ({
  generateToken: vi.fn((payload: Record<string, unknown>) => JSON.stringify(payload)),
  verifyToken: vi.fn((token: string) => JSON.parse(token)),
}));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn(async () => undefined) }));

import { DonorPortalService, donorPortalService } from "../donor-portal.service";
import { donorCredentialVersion, normalizeBdMobile } from "../donor-portal.session";
import { claimBodySchema } from "../donor-portal.dto";
import { donorPortalAuth } from "../donor-portal.auth";
import type { DonorPortalRepository } from "../donor-portal.repository";

const NOW = new Date("2026-06-15T04:00:00.000Z"); // 15 Jun 2026, Dhaka
const PHONE = "01711223344";

const account = (o: Record<string, unknown> = {}) => ({
  id: 7,
  madrasaId: 2,
  phone: PHONE,
  passwordHash: "h:3344",
  mustChangePassword: true,
  isActive: true,
  lastLoginAt: null,
  failedLoginAttempts: 0,
  lockedUntil: null as Date | null,
  passwordResetAt: null,
  passwordResetById: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...o,
});

const phoneMember = (o: Record<string, unknown> = {}) => ({ id: 9, memberNo: 101, status: "ACTIVE", phone: "+880 1711-223344", altPhone: null, ...o });

const claimRow = (o: Record<string, unknown> = {}) => ({
  id: 3,
  memberId: 9,
  amount: new Prisma.Decimal(500),
  method: "bkash",
  senderNumber: "01800000000",
  trxId: "ABC123",
  paidOn: new Date("2026-06-14T00:00:00.000Z"),
  note: null,
  status: "PENDING",
  reviewedById: null,
  reviewedAt: null,
  rejectReason: null,
  paymentId: null,
  submittedPhone: PHONE,
  createdAt: NOW,
  member: { id: 9, memberNo: 101, name: "করিম", phone: PHONE, altPhone: null, smsOptIn: true, deletedAt: null, status: "ACTIVE" },
  payment: null,
  ...o,
});

const makeRepo = () => ({
  isModuleAvailable: vi.fn(async () => true),
  findSetting: vi.fn(async () => ({ madrasaId: 2, enabled: true, allowOnlineClaim: true, payInstructions: "০১৭... নম্বরে পাঠান", updatedAt: NOW }) as any),
  upsertSetting: vi.fn(),
  findMadrasaPublic: vi.fn(async () => ({
    name: "দারুল উলুম",
    slug: "darul",
    customDomain: null,
    reportLogo: null,
    websiteSettings: { logoUrl: "https://x/logo.png" },
    websiteDonations: {
      allowed: true,
      config: {
        published: true,
        title: "দান",
        description: "",
        instructions: "",
        contactPhone: "",
        checkoutUrl: "",
        methods: [{ type: "bkash", accountName: "মাদ্রাসা", accountNumber: "01700000000", details: "", accountType: "merchant" }],
      },
    },
  }) as any),
  membersByPhone: vi.fn(async () => [phoneMember()] as any[]),
  findMemberContactByNo: vi.fn(async () => ({ id: 9, memberNo: 101, name: "করিম", phone: "01711-223344", altPhone: null, status: "ACTIVE" }) as any),
  findPaymentMemberId: vi.fn(async () => ({ memberId: 9 }) as any),
  findAccountByPhone: vi.fn(async () => null as any),
  findAccountById: vi.fn(async () => account() as any),
  createAccount: vi.fn(async (madrasaId: number, phone: string, passwordHash: string) => account({ madrasaId, phone, passwordHash }) as any),
  recordFailedLogin: vi.fn(),
  recordSuccessfulLogin: vi.fn(),
  updatePassword: vi.fn(),
  resetPassword: vi.fn(),
  countPendingClaims: vi.fn(async () => 0),
  findClaimByTrx: vi.fn(async () => null as any),
  createClaim: vi.fn(async (data: Record<string, unknown>) => claimRow({ trxId: data.trxId, method: data.method }) as any),
  listClaimsForMembers: vi.fn(async () => [claimRow()] as any[]),
});

const makeMembers = () => ({
  computeAll: vi.fn(async () => [
    {
      member: {
        memberNo: 101,
        name: "করিম",
        photoUrl: null,
        status: "ACTIVE",
        type: { id: 4, name: "মাসিক" },
        pledges: [{ id: 1, amount: new Prisma.Decimal(100), frequency: "MONTHLY", startMonth: new Date("2026-01-01T00:00:00Z"), endMonth: null, createdAt: NOW }],
        areaRef: { id: 2, name: "মিরপুর" },
      },
      agg: { lastPaidOn: new Date("2026-05-10T00:00:00Z") },
      statement: { totals: { totalDue: 300, advanceBalance: 0 } },
    },
  ]) as any,
  statement: vi.fn(async () => ({
    member: { memberNo: 101, name: "করিম", phone: PHONE, address: null, photoUrl: null, status: "ACTIVE", type: null, area: null, joinDate: null, currentPledge: null, totals: {}, dueCount: 3, lastPaidOn: null, note: "গোপন", collector: { id: 1, name: "রহিম" } },
    pledges: [],
    periods: [],
    payments: [
      { id: 50, receiptNo: "1", amount: 100, paidOn: "2026-05-10", method: "নগদ", note: "ভিতরের নোট", collectedByName: "হিসাবরক্ষক", collectorId: 1, isCash: true, handoverId: null, fundName: "সাধারণ", categoryName: "দান", source: "OFFICE", legacy: false },
      { id: 51, receiptNo: "I-77", amount: 500, paidOn: "2025-01-10", method: null, note: null, collectedByName: null, isLegacy: true },
    ],
    waivers: [],
    totals: { pledged: 600, paid: 100, waived: 0, totalDue: 500, advanceBalance: 0 },
  })) as any,
  receipt: vi.fn(async () => ({ receiptNo: "1", amount: 100, collectedByName: "হিসাবরক্ষক", note: "x", member: { memberNo: 101 } })) as any,
});

let repo: ReturnType<typeof makeRepo>;
let members: ReturnType<typeof makeMembers>;
let service: DonorPortalService;
const session = { accountId: 7, madrasaId: 2, phone: PHONE };

beforeEach(() => {
  vi.clearAllMocks();
  repo = makeRepo();
  members = makeMembers();
  service = new DonorPortalService(repo as unknown as DonorPortalRepository, members, () => NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("normalizeBdMobile", () => {
  it.each([
    ["01711223344", PHONE],
    ["+880 1711-223344", PHONE],
    ["8801711223344", PHONE],
    ["1711223344", PHONE],
    ["01211223344", null],
    ["12345", null],
    [null, null],
  ])("%s → %s", (input, out) => expect(normalizeBdMobile(input)).toBe(out));
});

describe("login (mirrors guardian)", () => {
  it("first login with the last 4 digits creates the account and must change", async () => {
    const res = await service.login(2, "+8801711223344", "3344");
    expect(repo.createAccount).toHaveBeenCalledWith(2, PHONE, "h:3344");
    expect(res.mustChangePassword).toBe(true);
    expect(res.phone).toBe(PHONE);
    expect(JSON.parse(res.token)).toEqual({ type: "donor", accountId: 7, madrasaId: 2, credentialVersion: donorCredentialVersion("h:3344") });
    expect(res.members).toEqual([
      expect.objectContaining({ memberNo: 101, totalDue: 300, pledge: { amount: 100, frequency: "MONTHLY" }, lastPaidOn: "2026-05-10", area: { id: 2, name: "মিরপুর" } }),
    ]);
    expect(repo.recordSuccessfulLogin).toHaveBeenCalledWith(7);
  });

  it("unknown phone / invalid phone → the same generic error, no account created", async () => {
    repo.membersByPhone.mockResolvedValue([]);
    await expect(service.login(2, PHONE, "3344")).rejects.toMatchObject({ statusCode: 400, details: { code: "DONOR_LOGIN_INVALID" } });
    await expect(service.login(2, "abc", "3344")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_INVALID" } });
    expect(repo.createAccount).not.toHaveBeenCalled();
  });

  it("phones whose members are all CANCELLED cannot log in", async () => {
    repo.membersByPhone.mockResolvedValue([phoneMember({ status: "CANCELLED" })]);
    await expect(service.login(2, PHONE, "3344")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_INVALID" } });
  });

  it("ignores members whose stored number only shares the last digits", async () => {
    repo.membersByPhone.mockResolvedValue([phoneMember({ phone: "01911223344" })]);
    await expect(service.login(2, PHONE, "3344")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_INVALID" } });
  });

  it("a wrong first password still creates the account so the attempt counts (no remaining count leaked)", async () => {
    const err = await service.login(2, PHONE, "0000").catch((e) => e);
    expect(repo.createAccount).toHaveBeenCalled();
    expect(repo.recordFailedLogin).toHaveBeenCalledWith(7, 1, null);
    expect(err.details).toEqual({ code: "DONOR_LOGIN_INVALID" });
  });

  it("locks on the fifth failure and keeps refusing the right password until then", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    repo.findAccountByPhone.mockResolvedValue(account({ failedLoginAttempts: 4 }));
    await expect(service.login(2, PHONE, "bad")).rejects.toMatchObject({
      details: { code: "DONOR_LOGIN_LOCKED", lockedUntil: "2026-06-15T04:15:00.000Z" },
    });
    expect(repo.recordFailedLogin).toHaveBeenCalledWith(7, 5, new Date("2026-06-15T04:15:00.000Z"));

    repo.findAccountByPhone.mockResolvedValue(account({ failedLoginAttempts: 5, lockedUntil: new Date("2026-06-15T04:10:00.000Z") }));
    await expect(service.login(2, PHONE, "3344")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_LOCKED" } });
    expect(repo.recordSuccessfulLogin).not.toHaveBeenCalled();
  });

  it("an expired lock starts a fresh allowance", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    repo.findAccountByPhone.mockResolvedValue(account({ failedLoginAttempts: 5, lockedUntil: new Date("2026-06-15T03:00:00.000Z") }));
    await expect(service.login(2, PHONE, "bad")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_INVALID" } });
    expect(repo.recordFailedLogin).toHaveBeenCalledWith(7, 1, null);
  });

  it("a deactivated account is refused like a wrong password", async () => {
    repo.findAccountByPhone.mockResolvedValue(account({ isActive: false }));
    await expect(service.login(2, PHONE, "3344")).rejects.toMatchObject({ details: { code: "DONOR_LOGIN_INVALID" } });
  });
});

describe("session (credentialVersion + mustChange gate)", () => {
  const tokenFor = (hash: string, o: Record<string, unknown> = {}) => ({ type: "donor", accountId: 7, madrasaId: 2, credentialVersion: donorCredentialVersion(hash), ...o });

  it("accepts the current credential only", async () => {
    expect(await service.authenticate(tokenFor("h:3344"), 2)).toMatchObject({ id: 7 });
    // Admin reset / password change → new hash → the old token is revoked.
    repo.findAccountById.mockResolvedValue(account({ passwordHash: "h:3344-reset" }));
    expect(await service.authenticate(tokenFor("h:3344"), 2)).toBeNull();
  });

  it("rejects guardian/admin tokens, other tenants and phones without members", async () => {
    expect(await service.authenticate({ ...tokenFor("h:3344"), type: "guardian" }, 2)).toBeNull();
    expect(await service.authenticate(tokenFor("h:3344"), 3)).toBeNull();
    repo.membersByPhone.mockResolvedValue([phoneMember({ status: "CANCELLED" })]);
    expect(await service.authenticate(tokenFor("h:3344"), 2)).toBeNull();
  });

  const run = async (path: string, mustChange: boolean) => {
    vi.spyOn(donorPortalService, "authenticate").mockResolvedValue(account({ mustChangePassword: mustChange }) as any);
    const res = { locals: {} as Record<string, unknown>, status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    await donorPortalAuth({ headers: { authorization: `Bearer ${JSON.stringify(tokenFor("h:3344"))}` }, path, tenant: { madrasa_id: 2 } } as any, res as any, next);
    return { res, next };
  };

  it("403 DONOR_PASSWORD_CHANGE_REQUIRED everywhere but change-password while mustChange", async () => {
    const blocked = await run("/me", true);
    expect(blocked.res.status).toHaveBeenCalledWith(403);
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "DONOR_PASSWORD_CHANGE_REQUIRED" }));
    expect(blocked.next).not.toHaveBeenCalled();

    const allowed = await run("/change-password", true);
    expect(allowed.next).toHaveBeenCalled();
    expect(allowed.res.locals.donorPortal).toEqual({ accountId: 7, madrasaId: 2, phone: PHONE });

    expect((await run("/me", false)).next).toHaveBeenCalled();
  });

  it("401 without a valid session", async () => {
    vi.spyOn(donorPortalService, "authenticate").mockResolvedValue(null);
    const res = { locals: {}, status: vi.fn().mockReturnThis(), json: vi.fn() };
    await donorPortalAuth({ headers: { authorization: "Bearer {}" }, path: "/me", tenant: { madrasa_id: 2 } } as any, res as any, vi.fn());
    expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe("change password", () => {
  it("needs the current password, refuses the default, returns a token for the new credential", async () => {
    await expect(service.changePassword(session, "wrong", "secret12")).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.changePassword(session, "3344", "3344")).rejects.toMatchObject({ statusCode: 400 });
    const res = await service.changePassword(session, "3344", "secret12");
    expect(repo.updatePassword).toHaveBeenCalledWith(7, "h:secret12");
    expect(JSON.parse(res.token).credentialVersion).toBe(donorCredentialVersion("h:secret12"));
  });
});

describe("portal data scope", () => {
  it("statement only for own members, without internal fields", async () => {
    await expect(service.statement(session, 999)).rejects.toMatchObject({ statusCode: 404 });
    const s = await service.statement(session, 101);
    expect(members.statement).toHaveBeenCalledWith(2, 101);
    expect(s.payments[0]).toEqual({ id: 50, receiptNo: "1", amount: 100, paidOn: "2026-05-10", method: "নগদ", fundName: "সাধারণ", categoryName: "দান", source: "OFFICE", legacy: false });
    expect(s.payments[1]).toMatchObject({ source: "IMPORT", legacy: true });
    expect(s.member).not.toHaveProperty("note");
    expect(s.member).not.toHaveProperty("collector");
  });

  it("receipt only for a payment of an own member", async () => {
    repo.findPaymentMemberId.mockResolvedValueOnce({ memberId: 99 });
    await expect(service.receipt(session, 50)).rejects.toMatchObject({ statusCode: 404 });
    const r = await service.receipt(session, 50);
    expect(r).not.toHaveProperty("collectedByName");
    expect(r).not.toHaveProperty("note");
  });

  it("claims list covers the phone's members", async () => {
    const list = await service.listClaims(session);
    expect(repo.listClaimsForMembers).toHaveBeenCalledWith(2, [9]);
    expect(list[0]).toMatchObject({ memberNo: 101, amount: 500, paidOn: "2026-06-14", receiptNo: null });
  });
});

describe("claim submit", () => {
  const body = (o: Record<string, unknown> = {}) => claimBodySchema.parse({ amount: 500, method: "bkash", trxId: " abc 123 ", paidOn: "2026-06-14", ...o });

  it("trxId is required unless method is other, and is normalised", () => {
    expect(body().trxId).toBe("ABC123");
    expect(claimBodySchema.safeParse({ amount: 1, method: "nagad", paidOn: "2026-06-14" }).success).toBe(false);
    expect(claimBodySchema.safeParse({ amount: 1, method: "other", paidOn: "2026-06-14" }).success).toBe(true);
    expect(claimBodySchema.safeParse({ amount: 0, method: "other", paidOn: "2026-06-14" }).success).toBe(false);
  });

  it("creates a PENDING claim for an own member", async () => {
    const claim = await service.submitClaim(session, 101, body());
    expect(repo.createClaim).toHaveBeenCalledWith(expect.objectContaining({ madrasaId: 2, memberId: 9, amount: 500, method: "bkash", trxId: "ABC123", submittedPhone: PHONE }));
    expect(claim).toMatchObject({ status: "PENDING", trxId: "ABC123" });
  });

  it("409 on a duplicate TrxID (pre-check and DB race)", async () => {
    repo.findClaimByTrx.mockResolvedValueOnce({ id: 1 });
    await expect(service.submitClaim(session, 101, body())).rejects.toMatchObject({ statusCode: 409, details: { code: "DUPLICATE_TRX" } });
    repo.createClaim.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6" }));
    await expect(service.submitClaim(session, 101, body())).rejects.toMatchObject({ statusCode: 409 });
  });

  it("date window: not in the future, at most 60 days back", async () => {
    await expect(service.submitClaim(session, 101, body({ paidOn: "2026-06-16" }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.submitClaim(session, 101, body({ paidOn: "2026-04-15" }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.submitClaim(session, 101, body({ paidOn: "2026-04-16" }))).resolves.toBeTruthy();
  });

  it("at most 5 pending per member", async () => {
    repo.countPendingClaims.mockResolvedValueOnce(5);
    await expect(service.submitClaim(session, 101, body())).rejects.toMatchObject({ statusCode: 409, details: { code: "TOO_MANY_PENDING_CLAIMS" } });
  });

  it("refused when online claims are off, the portal is off, or the member is not own", async () => {
    repo.findSetting.mockResolvedValueOnce({ madrasaId: 2, enabled: true, allowOnlineClaim: false, payInstructions: null, updatedAt: NOW });
    await expect(service.submitClaim(session, 101, body())).rejects.toMatchObject({ statusCode: 403, details: { code: "CLAIM_DISABLED" } });
    repo.findSetting.mockResolvedValueOnce({ madrasaId: 2, enabled: false, allowOnlineClaim: true, payInstructions: null, updatedAt: NOW });
    await expect(service.submitClaim(session, 101, body())).rejects.toMatchObject({ statusCode: 403, details: { code: "PORTAL_DISABLED" } });
    await expect(service.submitClaim(session, 102, body())).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.createClaim).not.toHaveBeenCalled();
  });
});

describe("config + availability", () => {
  it("returns the published website donation methods when enabled", async () => {
    const config = await service.config(2);
    expect(config).toMatchObject({ enabled: true, allowOnlineClaim: true, madrasa: { name: "দারুল উলুম", logoUrl: "https://x/logo.png" } });
    expect(config.methods).toEqual([{ type: "bkash", accountName: "মাদ্রাসা", accountNumber: "01700000000", details: "", accountType: "merchant" }]);
  });

  it("disabled when the module/package is unavailable even if switched on", async () => {
    repo.isModuleAvailable.mockResolvedValue(false);
    const config = await service.config(2);
    expect(config).toMatchObject({ enabled: false, methods: [], payInstructions: null });
    await expect(service.assertEnabled(2)).rejects.toMatchObject({ statusCode: 403, details: { code: "PORTAL_DISABLED" } });
  });
});

describe("admin reset", () => {
  it("resets the member's phone account to the last 4 digits", async () => {
    const res = await service.resetPassword(2, 1, 101);
    expect(res).toEqual({ phone: PHONE, temporaryPassword: "3344" });
    expect(repo.resetPassword).toHaveBeenCalledWith(2, PHONE, "h:3344", 1, expect.objectContaining({ memberId: 9 }));
  });

  it("400 when the member has no valid mobile", async () => {
    repo.findMemberContactByNo.mockResolvedValueOnce({ id: 9, memberNo: 101, name: "করিম", phone: "123", altPhone: null, status: "ACTIVE" });
    await expect(service.resetPassword(2, 1, 101)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("account status", async () => {
    repo.findAccountByPhone.mockResolvedValueOnce(account({ mustChangePassword: false, lastLoginAt: NOW }));
    expect(await service.accountStatus(2, 101)).toMatchObject({ phone: PHONE, hasAccount: true, mustChangePassword: false, lastLoginAt: NOW.toISOString(), isActive: true });
  });
});
