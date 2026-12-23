import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/utils/hash.util", () => ({
  comparePassword: vi.fn(async (password: string, hash: string) => hash === `hash:${password}`),
  hashPassword: vi.fn(async (password: string) => `hash:${password}`),
}));
vi.mock("../../../shared/utils/jwt.util", () => ({ generateToken: vi.fn(() => "token"), verifyToken: vi.fn() }));
vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));

import { TeacherPortalService } from "../teacher-portal.service";
import { TEACHER_PORTAL_CODES } from "../teacher-portal.constants";
import { generateToken } from "../../../shared/utils/jwt.util";

const now = new Date("2026-12-23T10:00:00Z");
const teacher = (over = {}) => ({ id: 9, madrasaId: 2, nameBn: "আব্দুল্লাহ", nameEn: null, phone: "01712345678", image: null, designation: "শিক্ষক", isActive: 1, deletedAt: null, ...over });
const account = (over: Record<string, unknown> = {}) => ({
  id: 4, madrasaId: 2, teacherId: 9, phone: "01712345678", passwordHash: "hash:5678", mustChangePassword: true,
  isActive: true, failedLoginAttempts: 0, lockedUntil: null, teacher: teacher(), ...over,
});

function repository(over: Record<string, unknown> = {}) {
  return {
    findAccountByPhone: vi.fn(async () => null as any),
    findAccountByTeacherId: vi.fn(async () => null as any),
    findTeachersByPhone: vi.fn(async () => [] as any[]),
    createAccount: vi.fn(async (_m: number, teacherId: number, phone: string, passwordHash: string) => account({ teacherId, phone, passwordHash })),
    recordFailedLogin: vi.fn(),
    recordSuccessfulLogin: vi.fn(),
    updatePassword: vi.fn(),
    logPortalActivity: vi.fn(),
    ...over,
  };
}
const service = (repo: ReturnType<typeof repository>) => new TeacherPortalService(repo as any, {} as any);

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe("teacher portal login", () => {
  it("lazily provisions an account for exactly one active teacher with the default password", async () => {
    const repo = repository({ findTeachersByPhone: vi.fn(async () => [{ id: 9, nameBn: "আব্দুল্লাহ", phone: "8801712345678", isActive: 1 }]) });
    const result = await service(repo).login(2, "+880 1712-345678", "5678");
    expect(repo.createAccount).toHaveBeenCalledWith(2, 9, "01712345678", "hash:5678");
    expect(result.teacher).toMatchObject({ id: 9, phone: "01712345678", mustChangePassword: true });
    expect(generateToken).toHaveBeenCalledWith(expect.objectContaining({ type: "teacher", teacherId: 9, madrasaId: 2, credentialVersion: expect.any(String) }), "30d");
    expect(repo.recordSuccessfulLogin).toHaveBeenCalledWith(4);
  });

  it("counts a wrong default password against the freshly provisioned account", async () => {
    const repo = repository({ findTeachersByPhone: vi.fn(async () => [{ id: 9, nameBn: "ক", phone: "01712345678", isActive: 1 }]) });
    await expect(service(repo).login(2, "01712345678", "0000")).rejects.toMatchObject({
      details: { code: TEACHER_PORTAL_CODES.LOGIN_INVALID, remainingAttempts: 4 },
    });
    expect(repo.createAccount).toHaveBeenCalled();
    expect(repo.recordFailedLogin).toHaveBeenCalledWith(4, 1, null);
  });

  it("refuses a phone shared by several active teachers without creating anything", async () => {
    const repo = repository({
      findTeachersByPhone: vi.fn(async () => [
        { id: 9, nameBn: "ক", phone: "01712345678", isActive: 1 },
        { id: 10, nameBn: "খ", phone: "01712345678", isActive: 1 },
      ]),
    });
    await expect(service(repo).login(2, "01712345678", "5678")).rejects.toMatchObject({
      statusCode: 400,
      details: { code: TEACHER_PORTAL_CODES.PHONE_AMBIGUOUS },
    });
    expect(repo.createAccount).not.toHaveBeenCalled();
  });

  it("ignores inactive duplicates and numbers that only share the suffix", async () => {
    const repo = repository({
      findTeachersByPhone: vi.fn(async () => [
        { id: 9, nameBn: "ক", phone: "01712345678", isActive: 1 },
        { id: 10, nameBn: "খ", phone: "01712345678", isActive: 2 },
        { id: 11, nameBn: "গ", phone: "991712345678", isActive: 1 },
      ]),
    });
    await service(repo).login(2, "01712345678", "5678");
    expect(repo.createAccount).toHaveBeenCalledWith(2, 9, "01712345678", "hash:5678");
  });

  it("rejects unknown or malformed phones generically", async () => {
    const repo = repository();
    await expect(service(repo).login(2, "01712345678", "5678")).rejects.toMatchObject({ details: { code: TEACHER_PORTAL_CODES.LOGIN_INVALID } });
    await expect(service(repo).login(2, "12345", "5678")).rejects.toMatchObject({ details: { code: TEACHER_PORTAL_CODES.LOGIN_INVALID } });
  });

  it("blocks a disabled account and an inactive teacher only after the password matched", async () => {
    const disabled = repository({ findAccountByPhone: vi.fn(async () => account({ isActive: false })) });
    await expect(service(disabled).login(2, "01712345678", "5678")).rejects.toMatchObject({ statusCode: 403, details: { code: TEACHER_PORTAL_CODES.PORTAL_DISABLED } });
    await expect(service(disabled).login(2, "01712345678", "wrong")).rejects.toMatchObject({ details: { code: TEACHER_PORTAL_CODES.LOGIN_INVALID } });

    const inactive = repository({ findAccountByPhone: vi.fn(async () => account({ teacher: teacher({ isActive: 2 }) })) });
    await expect(service(inactive).login(2, "01712345678", "5678")).rejects.toMatchObject({ statusCode: 403, details: { code: TEACHER_PORTAL_CODES.TEACHER_INACTIVE } });
    expect(inactive.recordSuccessfulLogin).not.toHaveBeenCalled();
  });

  it("locks the account on the fifth failure and keeps refusing until the deadline", async () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const repo = repository({ findAccountByPhone: vi.fn(async () => account({ failedLoginAttempts: 4 })) });
    await expect(service(repo).login(2, "01712345678", "wrong")).rejects.toMatchObject({
      details: { code: TEACHER_PORTAL_CODES.LOGIN_LOCKED, lockedUntil: "2026-12-23T10:15:00.000Z" },
    });
    expect(repo.recordFailedLogin).toHaveBeenCalledWith(4, 5, new Date("2026-12-23T10:15:00Z"));

    const locked = repository({ findAccountByPhone: vi.fn(async () => account({ lockedUntil: new Date("2026-12-23T10:05:00Z") })) });
    await expect(service(locked).login(2, "01712345678", "5678")).rejects.toMatchObject({ details: { code: TEACHER_PORTAL_CODES.LOGIN_LOCKED } });
    expect(locked.recordFailedLogin).not.toHaveBeenCalled();
  });

  it("reuses the teacher's existing account when its stored phone is stale", async () => {
    const repo = repository({
      findTeachersByPhone: vi.fn(async () => [{ id: 9, nameBn: "ক", phone: "01712345678", isActive: 1 }]),
      findAccountByTeacherId: vi.fn(async () => account({ phone: "01800000000" })),
    });
    await service(repo).login(2, "01712345678", "5678");
    expect(repo.createAccount).not.toHaveBeenCalled();
    expect(repo.recordSuccessfulLogin).toHaveBeenCalledWith(4);
  });
});

describe("teacher portal change password", () => {
  it("rejects the default password, then logs the change with teacher details", async () => {
    const repo = repository({ findAccountByTeacherId: vi.fn(async () => account()) });
    const actor = { teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" };
    await expect(service(repo).changePassword(actor, "5678")).rejects.toMatchObject({ statusCode: 400 });
    const result = await service(repo).changePassword(actor, "new-secret");
    expect(result.token).toBe("token");
    expect(repo.updatePassword).toHaveBeenCalledWith(4, "hash:new-secret");
    expect(repo.logPortalActivity).toHaveBeenCalledWith(expect.objectContaining({
      madrasaId: 2, entity: "teacher-portal/password/change", details: { teacherId: 9, teacherName: "আব্দুল্লাহ" },
    }));
  });
});
