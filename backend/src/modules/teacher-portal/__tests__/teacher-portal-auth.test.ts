import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));

import { teacherAuthMiddleware } from "../../../shared/middleware/teacherAuth.middleware";
import { authMiddleware } from "../../../shared/middleware/auth.middleware";
import { teacherPortalRepository } from "../teacher-portal.repository";
import { teacherCredentialVersion } from "../teacher-portal.session";
import { generateToken } from "../../../shared/utils/jwt.util";

const account = (over: Record<string, unknown> = {}) => ({
  id: 4, madrasaId: 2, teacherId: 9, phone: "01712345678", passwordHash: "hash", mustChangePassword: false,
  isActive: true, teacher: { id: 9, nameBn: "আব্দুল্লাহ", isActive: 1, deletedAt: null }, ...over,
});
const tokenFor = (over: Record<string, unknown> = {}) =>
  generateToken({ type: "teacher", teacherId: 9, madrasaId: 2, credentialVersion: teacherCredentialVersion("hash"), ...over });
const run = async (token: string, path = "/me") => {
  const req: any = { headers: { authorization: `Bearer ${token}` }, tenant: { madrasa_id: 2 }, path, originalUrl: `/api/teacher-portal${path}`, method: "GET" };
  const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  await teacherAuthMiddleware(req, res, next);
  return { req, res, next };
};

afterEach(() => vi.restoreAllMocks());

describe("teacher portal auth middleware", () => {
  it("lets a valid token through and attaches the teacher with its live name", async () => {
    vi.spyOn(teacherPortalRepository, "findAccountByTeacherId").mockResolvedValue(account() as any);
    const { req, next } = await run(tokenFor());
    expect(next).toHaveBeenCalled();
    expect(req.teacher).toMatchObject({ teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" });
  });

  it("only allows /change-password while the default password is in use", async () => {
    vi.spyOn(teacherPortalRepository, "findAccountByTeacherId").mockResolvedValue(account({ mustChangePassword: true }) as any);
    const blocked = await run(tokenFor(), "/marks/tasks");
    expect(blocked.res.status).toHaveBeenCalledWith(403);
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "TEACHER_PASSWORD_CHANGE_REQUIRED" }));
    expect(blocked.next).not.toHaveBeenCalled();
    const allowed = await run(tokenFor(), "/change-password");
    expect(allowed.next).toHaveBeenCalled();
  });

  it("revokes tokens after a reset, a disable, or for another tenant / token type", async () => {
    vi.spyOn(teacherPortalRepository, "findAccountByTeacherId").mockResolvedValue(account({ passwordHash: "new-hash" }) as any);
    expect((await run(tokenFor())).res.status).toHaveBeenCalledWith(401);

    vi.spyOn(teacherPortalRepository, "findAccountByTeacherId").mockResolvedValue(account({ isActive: false }) as any);
    const disabled = await run(tokenFor());
    expect(disabled.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "TEACHER_PORTAL_DISABLED" }));

    expect((await run(tokenFor({ madrasaId: 3 }))).res.status).toHaveBeenCalledWith(401);
    expect((await run(tokenFor({ type: "guardian" }))).res.status).toHaveBeenCalledWith(401);
  });

  it("admin authMiddleware rejects teacher tokens", async () => {
    const req: any = { headers: { authorization: `Bearer ${tokenFor()}` }, originalUrl: "/api/dashboard", method: "GET" };
    const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    await authMiddleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
