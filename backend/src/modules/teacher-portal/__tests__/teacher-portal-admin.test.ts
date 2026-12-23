import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));
vi.mock("../../../shared/utils/hash.util", () => ({ hashPassword: vi.fn(async (p: string) => `hash:${p}`), comparePassword: vi.fn() }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { TeacherPortalAdminService } from "../../teacher/teacher-portal-admin.service";
import { teacherPortalRepository } from "../teacher-portal.repository";
import { prisma } from "../../../shared/database/prisma";
import { logActivity } from "../../../shared/utils/activity.util";

afterEach(() => vi.restoreAllMocks());

const teacherRow = (over: Record<string, unknown> = {}) => ({ id: 9, nameBn: "আব্দুল্লাহ", phone: "8801712345678", isActive: 1, portalAccount: null, ...over });

describe("admin teacher portal controls", () => {
  it("reset gives the last 4 digits again and routes through the repository reset", async () => {
    const repo = { findTeacherForAdmin: vi.fn(async () => teacherRow()), resetPassword: vi.fn() };
    const result = await new TeacherPortalAdminService(repo as any).resetPassword(2, 9, 3);
    expect(result).toEqual({ phone: "01712345678", temporaryPassword: "5678" });
    expect(repo.resetPassword).toHaveBeenCalledWith(expect.objectContaining({
      madrasaId: 2, teacherId: 9, phone: "01712345678", passwordHash: "hash:5678", actorId: 3, entity: "teachers/portal/reset-password",
    }));
  });

  it("repository reset forces a password change, clears the lock and audits", async () => {
    const tx = { teacherPortalAccount: { upsert: vi.fn(async () => ({ id: 4 })) }, activityLog: { create: vi.fn() } };
    vi.spyOn(prisma, "$transaction").mockImplementation(async (fn: any) => fn(tx));
    await teacherPortalRepository.resetPassword({ madrasaId: 2, teacherId: 9, teacherName: "আব্দুল্লাহ", phone: "01712345678", passwordHash: "h", actorId: 3, entity: "teachers/portal/reset-password" });
    const args = (tx.teacherPortalAccount.upsert.mock.calls as any[])[0][0];
    expect(args.where).toEqual({ teacherId: 9 });
    expect(args.update).toMatchObject({ passwordHash: "h", mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null, passwordResetById: 3, phone: "01712345678" });
    expect(args.update.passwordResetAt).toBeInstanceOf(Date);
    expect(args.create).toMatchObject({ madrasaId: 2, teacherId: 9, mustChangePassword: true });
    const log = (tx.activityLog.create.mock.calls as any[])[0][0].data;
    expect(log).toMatchObject({ madrasaId: 2, userId: 3, entity: "teachers/portal/reset-password", entityId: 9 });
    expect(JSON.parse(log.details)).toMatchObject({ teacherId: 9, teacherName: "আব্দুল্লাহ" });
    expect(JSON.parse(log.details)).not.toHaveProperty("temporaryPassword");
  });

  it("refuses a teacher without a mobile number", async () => {
    const repo = { findTeacherForAdmin: vi.fn(async () => teacherRow({ phone: null })), resetPassword: vi.fn() };
    await expect(new TeacherPortalAdminService(repo as any).resetPassword(2, 9, 3)).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.resetPassword).not.toHaveBeenCalled();
  });

  it("disabling a teacher who never logged in creates a disabled account (no lazy bypass)", async () => {
    const repo = {
      findTeacherForAdmin: vi.fn(async () => teacherRow()),
      createAccount: vi.fn(async () => ({ id: 4, isActive: true })),
      setActive: vi.fn(),
    };
    await new TeacherPortalAdminService(repo as any).setStatus(2, 9, false, 3);
    expect(repo.createAccount).toHaveBeenCalledWith(2, 9, "01712345678", "hash:5678");
    expect(repo.setActive).toHaveBeenCalledWith(4, false);
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ entity: "teachers/portal/status", user_id: 3, entity_id: 9 }));
  });

  it("phone sync never throws on a collision", async () => {
    const repo = { syncPhone: vi.fn(async () => "collision") };
    await expect(new TeacherPortalAdminService(repo as any).syncPhone(2, 9, "01712345678")).resolves.toBeUndefined();
    repo.syncPhone.mockRejectedValueOnce(new Error("db"));
    await expect(new TeacherPortalAdminService(repo as any).syncPhone(2, 9, "01712345678")).resolves.toBeUndefined();
  });
});
