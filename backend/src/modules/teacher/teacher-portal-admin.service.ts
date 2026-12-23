import { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { hashPassword } from "../../shared/utils/hash.util";
import { TEACHER_PORTAL_ADMIN_ACTIVITY } from "../teacher-portal/teacher-portal.constants";
import { teacherPortalRepository, TeacherPortalRepository } from "../teacher-portal/teacher-portal.repository";
import { defaultTeacherPassword, normalizeBdMobile } from "../teacher-portal/teacher-portal.session";

const teacherNotFound = () => new NotFoundError(t({ bn: "শিক্ষক পাওয়া যায়নি", en: "Teacher not found" }));

/** Admin controls of a teacher's শিক্ষক পোর্টাল login (teachers.update). */
export class TeacherPortalAdminService {
  constructor(private readonly repository: TeacherPortalRepository = teacherPortalRepository) {}

  private loginPhoneOf(phone: string | null | undefined) {
    if (!String(phone ?? "").trim()) throw new BadRequestError(t({ bn: "শিক্ষকের মোবাইল নম্বর নেই", en: "The teacher has no mobile number" }));
    const normalized = normalizeBdMobile(phone);
    if (!normalized) throw new BadRequestError(t({ bn: "শিক্ষকের মোবাইল নম্বরটি সঠিক নয়", en: "The teacher's mobile number is not valid" }));
    return normalized;
  }

  async getStatus(madrasaId: number, teacherId: number) {
    const teacher = await this.repository.findTeacherForAdmin(madrasaId, teacherId);
    if (!teacher) throw teacherNotFound();
    const account = teacher.portalAccount;
    return {
      hasAccount: !!account,
      // No account yet = the teacher can still log in with the default password (lazy provisioning).
      isActive: account ? account.isActive : true,
      phone: teacher.phone,
      loginPhone: account?.phone ?? normalizeBdMobile(teacher.phone),
      mustChangePassword: account ? account.mustChangePassword : true,
      lastLoginAt: account?.lastLoginAt ?? null,
      lockedUntil: account?.lockedUntil && account.lockedUntil.getTime() > Date.now() ? account.lockedUntil : null,
      passwordResetAt: account?.passwordResetAt ?? null,
    };
  }

  /** Password = last 4 digits again, first-login flow again (must change), lock cleared. */
  async resetPassword(madrasaId: number, teacherId: number, actorId: number) {
    const teacher = await this.repository.findTeacherForAdmin(madrasaId, teacherId);
    if (!teacher) throw teacherNotFound();
    const phone = this.loginPhoneOf(teacher.phone);
    const temporaryPassword = defaultTeacherPassword(phone);
    try {
      await this.repository.resetPassword({
        madrasaId,
        teacherId,
        teacherName: teacher.nameBn,
        phone,
        passwordHash: await hashPassword(temporaryPassword),
        actorId,
        entity: TEACHER_PORTAL_ADMIN_ACTIVITY.RESET_PASSWORD,
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError(t({ bn: "এই মোবাইল নম্বরে অন্য একজন শিক্ষকের পোর্টাল অ্যাকাউন্ট আছে", en: "Another teacher's portal account already uses this mobile number" }));
      }
      throw err;
    }
    return { phone, temporaryPassword };
  }

  /** On/off switch. Turning off a teacher who never logged in creates a
   * (disabled) account, so lazy provisioning can't bypass the switch. */
  async setStatus(madrasaId: number, teacherId: number, isActive: boolean, actorId: number) {
    const teacher = await this.repository.findTeacherForAdmin(madrasaId, teacherId);
    if (!teacher) throw teacherNotFound();
    let account = teacher.portalAccount;
    if (!account && !isActive) {
      const phone = this.loginPhoneOf(teacher.phone);
      const created = await this.repository.createAccount(madrasaId, teacherId, phone, await hashPassword(defaultTeacherPassword(phone)));
      if (!created) {
        throw new ConflictError(t({ bn: "এই মোবাইল নম্বরে অন্য একজন শিক্ষকের পোর্টাল অ্যাকাউন্ট আছে", en: "Another teacher's portal account already uses this mobile number" }));
      }
      account = created;
    }
    if (account && account.isActive !== isActive) await this.repository.setActive(account.id, isActive);

    await logActivity({
      madrasa_id: madrasaId,
      user_id: actorId,
      action: "UPDATE",
      entity: TEACHER_PORTAL_ADMIN_ACTIVITY.STATUS,
      entity_id: teacherId,
      details: JSON.stringify({ teacherId, teacherName: teacher.nameBn, isActive }),
    });
    return this.getStatus(madrasaId, teacherId);
  }

  /** Called after a teacher's phone changes: keep the login phone in step.
   * Never fails the teacher update - a collision keeps the old login phone. */
  async syncPhone(madrasaId: number, teacherId: number, rawPhone: string | null | undefined) {
    const phone = normalizeBdMobile(rawPhone);
    if (!phone) return;
    try {
      const outcome = await this.repository.syncPhone(madrasaId, teacherId, phone);
      if (outcome === "collision") {
        logger.warn("Teacher portal phone sync skipped: phone already used by another account", { madrasaId, teacherId });
      }
    } catch (err) {
      logger.error("Teacher portal phone sync failed", { madrasaId, teacherId, err });
    }
  }
}

export const teacherPortalAdminService = new TeacherPortalAdminService();
